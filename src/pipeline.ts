import { config } from './config.ts';
import { searchFightVideos, looksLikeSingleFight } from './search.ts';
import { fetchMetadata } from './ingest/metadata.ts';
import { downloadVideo } from './ingest/download.ts';
import { extractFrames } from './ingest/frames.ts';
import { analyzeFight } from './agents/fightAnalyst.ts';
import { predictSeason } from './agents/predictor.ts';
import { computeTallies } from './tally.ts';
import { loadAnalysis, saveAnalysis, saveCandidates } from './cache.ts';
import type {
  ArchetypeTally,
  FightRecord,
  PredictionReport,
  VideoCandidate,
} from './types.ts';

export type PipelineEvent =
  | { kind: 'status'; message: string }
  | { kind: 'candidates'; candidates: VideoCandidate[] }
  | { kind: 'video'; videoId: string; title: string | null; message: string }
  | { kind: 'skip'; videoId: string; reason: string }
  | { kind: 'frames'; videoId: string; count: number }
  | { kind: 'analysis'; record: FightRecord };

export type Emit = (event: PipelineEvent) => void;

export interface PipelineResult {
  records: FightRecord[];
  tallies: ArchetypeTally[];
  prediction: PredictionReport;
}

export interface AnalyzeOptions {
  limit: number;
  fresh?: boolean;
}

export async function runSearch(
  limit: number,
  season: string | undefined,
  emit: Emit,
): Promise<VideoCandidate[]> {
  emit({
    kind: 'status',
    message: `searching for BattleBots fight videos (limit ${limit})...`,
  });
  const candidates = await searchFightVideos(limit, season);
  if (candidates.length === 0) {
    throw new Error('SERP search returned no YouTube candidates');
  }
  await saveCandidates(candidates);
  emit({ kind: 'candidates', candidates });
  return candidates;
}

export async function runAnalyze(
  candidates: VideoCandidate[],
  { limit, fresh }: AnalyzeOptions,
  emit: Emit,
): Promise<FightRecord[]> {
  const records: FightRecord[] = [];
  let ingested = 0;

  for (const candidate of candidates) {
    if (ingested >= limit) break;

    if (!fresh) {
      const cached = await loadAnalysis(candidate.videoId);
      if (cached) {
        emit({
          kind: 'video',
          videoId: candidate.videoId,
          title: cached.title,
          message: `cached — ${cached.title ?? 'untitled'}`,
        });
        records.push(cached);
        ingested++;
        continue;
      }
    }

    emit({
      kind: 'video',
      videoId: candidate.videoId,
      title: null,
      message: 'fetching metadata...',
    });
    const meta = await fetchMetadata(candidate);

    if (!looksLikeSingleFight(meta.title)) {
      emit({
        kind: 'skip',
        videoId: candidate.videoId,
        reason: `not a single fight: ${meta.title}`,
      });
      continue;
    }
    if (meta.lengthSeconds && meta.lengthSeconds > config.maxVideoSeconds) {
      emit({
        kind: 'skip',
        videoId: candidate.videoId,
        reason: `too long (${meta.lengthSeconds}s): ${meta.title}`,
      });
      continue;
    }

    emit({
      kind: 'video',
      videoId: candidate.videoId,
      title: meta.title,
      message: `downloading: ${meta.title ?? candidate.url}`,
    });
    const videoPath = await downloadVideo(candidate);
    if (!videoPath) {
      emit({
        kind: 'skip',
        videoId: candidate.videoId,
        reason: 'download failed',
      });
      continue;
    }

    emit({
      kind: 'video',
      videoId: candidate.videoId,
      title: meta.title,
      message: 'extracting frames...',
    });
    let frames: string[];
    try {
      frames = await extractFrames(candidate.videoId, videoPath);
    } catch (err) {
      emit({
        kind: 'skip',
        videoId: candidate.videoId,
        reason: `frame extraction failed: ${String(err)}`,
      });
      continue;
    }
    emit({ kind: 'frames', videoId: candidate.videoId, count: frames.length });

    try {
      const record = await analyzeFight(meta, frames);
      await saveAnalysis(record);
      records.push(record);
      ingested++;
      emit({ kind: 'analysis', record });
    } catch (err) {
      emit({
        kind: 'skip',
        videoId: candidate.videoId,
        reason: `analysis failed: ${String(err)}`,
      });
    }
  }
  return records;
}

export async function runPredict(
  allRecords: FightRecord[],
  emit: Emit,
): Promise<PipelineResult> {
  const records = allRecords.filter((r) => r.bots.length > 0);
  if (records.length === 0) {
    throw new Error('no fight analyses available — run `analyze` first');
  }
  emit({
    kind: 'status',
    message: `predicting from ${records.length} analyzed fights...`,
  });
  const tallies = computeTallies(records);
  const prediction = await predictSeason(records, tallies);
  return { records, tallies, prediction };
}
