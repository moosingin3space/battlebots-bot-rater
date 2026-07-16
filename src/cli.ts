import { parseArgs } from 'node:util';
import { config, preflight } from './config.ts';
import { closeBrightDataClient } from './brightdata.ts';
import { searchFightVideos, looksLikeSingleFight } from './search.ts';
import { fetchMetadata } from './ingest/metadata.ts';
import { downloadVideo } from './ingest/download.ts';
import { extractFrames } from './ingest/frames.ts';
import { analyzeFight } from './agents/fightAnalyst.ts';
import { predictSeason } from './agents/predictor.ts';
import { computeTallies } from './tally.ts';
import { writeReports, printSummary } from './report.ts';
import {
  loadAnalysis,
  saveAnalysis,
  loadAllAnalyses,
  saveCandidates,
  loadCandidates,
} from './cache.ts';
import type { FightRecord, VideoCandidate } from './types.ts';

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    limit: { type: 'string', default: '15' },
    season: { type: 'string' },
    fresh: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const command = positionals[0] ?? 'run';
const limit = Number.parseInt(flags.limit, 10);

function usage(): void {
  console.log(`battlebots-bot-rater

Usage: node src/cli.ts [command] [flags]

Commands:
  run       full pipeline: search -> analyze -> predict (default)
  search    find fight videos via Bright Data SERP, cache the candidate list
  analyze   download + extract frames + agent analysis for cached candidates
  predict   aggregate cached analyses into the season prediction report

Flags:
  --limit N     max videos to ingest (default 15)
  --season S    scope search queries to a season, e.g. --season 2025
  --fresh       re-analyze videos even if a cached analysis exists
  -h, --help    show this help`);
}

async function doSearch(): Promise<VideoCandidate[]> {
  console.error(`searching for BattleBots fight videos (limit ${limit})...`);
  const candidates = await searchFightVideos(limit, flags.season);
  if (candidates.length === 0) {
    throw new Error('SERP search returned no YouTube candidates');
  }
  await saveCandidates(candidates);
  console.error(`found ${candidates.length} candidate videos:`);
  for (const c of candidates) console.error(`  ${c.url}`);
  return candidates;
}

async function doAnalyze(candidates: VideoCandidate[]): Promise<FightRecord[]> {
  const records: FightRecord[] = [];
  let ingested = 0;

  for (const candidate of candidates) {
    if (ingested >= limit) break;

    if (!flags.fresh) {
      const cached = await loadAnalysis(candidate.videoId);
      if (cached) {
        console.error(`[${candidate.videoId}] cached — ${cached.title ?? 'untitled'}`);
        records.push(cached);
        ingested++;
        continue;
      }
    }

    console.error(`[${candidate.videoId}] fetching metadata...`);
    const meta = await fetchMetadata(candidate);

    if (!looksLikeSingleFight(meta.title)) {
      console.error(`  skipping (not a single fight): ${meta.title}`);
      continue;
    }
    if (meta.lengthSeconds && meta.lengthSeconds > config.maxVideoSeconds) {
      console.error(`  skipping (too long: ${meta.lengthSeconds}s): ${meta.title}`);
      continue;
    }

    console.error(`  downloading: ${meta.title ?? candidate.url}`);
    const videoPath = await downloadVideo(candidate);
    if (!videoPath) continue;

    console.error('  extracting frames...');
    let frames: string[];
    try {
      frames = await extractFrames(candidate.videoId, videoPath);
    } catch (err) {
      console.error(`  frame extraction failed: ${String(err)}`);
      continue;
    }
    console.error(`  analyzing ${frames.length} frames with ${config.model}...`);

    try {
      const record = await analyzeFight(meta, frames);
      await saveAnalysis(record);
      records.push(record);
      ingested++;
      console.error(
        `  -> ${record.bots.map((b) => b.name).join(' vs ')}: ` +
          `${record.victor} by ${record.victoryMethod} (confidence ${record.confidence.toFixed(2)})`,
      );
    } catch (err) {
      console.error(`  analysis failed: ${String(err)}`);
    }
  }
  return records;
}

async function doPredict(records: FightRecord[]): Promise<void> {
  records = records.filter((r) => r.bots.length > 0);
  if (records.length === 0) {
    throw new Error('no fight analyses available — run `analyze` first');
  }
  console.error(`predicting from ${records.length} analyzed fights...`);
  const tallies = computeTallies(records);
  const prediction = await predictSeason(records, tallies);
  const { reportPath, dataPath } = await writeReports(records, tallies, prediction);
  printSummary(tallies, prediction);
  console.error(`wrote ${reportPath} and ${dataPath}`);
}

async function main(): Promise<void> {
  if (flags.help || command === 'help') {
    usage();
    return;
  }
  preflight();

  switch (command) {
    case 'search':
      await doSearch();
      break;
    case 'analyze': {
      const candidates = await loadCandidates();
      if (candidates.length === 0) {
        throw new Error('no cached candidates — run `search` first');
      }
      await doAnalyze(candidates);
      break;
    }
    case 'predict':
      await doPredict(await loadAllAnalyses());
      break;
    case 'run': {
      const candidates = await doSearch();
      const records = await doAnalyze(candidates);
      await doPredict(records);
      break;
    }
    default:
      usage();
      process.exit(1);
  }
}

main()
  .catch((err) => {
    console.error(String(err instanceof Error ? err.message : err));
    process.exitCode = 1;
  })
  .finally(() => closeBrightDataClient());
