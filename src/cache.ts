import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.ts';
import type { FightRecord, VideoCandidate } from './types.ts';

const analysesDir = () => join(config.cacheDir, 'analyses');
const candidatesPath = () => join(config.cacheDir, 'candidates.json');

export async function loadAnalysis(
  videoId: string,
): Promise<FightRecord | null> {
  try {
    const raw = await readFile(join(analysesDir(), `${videoId}.json`), 'utf8');
    return JSON.parse(raw) as FightRecord;
  } catch {
    return null;
  }
}

export async function saveAnalysis(record: FightRecord): Promise<void> {
  await mkdir(analysesDir(), { recursive: true });
  await writeFile(
    join(analysesDir(), `${record.videoId}.json`),
    JSON.stringify(record, null, 2),
  );
}

export async function loadAllAnalyses(): Promise<FightRecord[]> {
  try {
    const files = await readdir(analysesDir());
    const records = await Promise.all(
      files
        .filter((f) => f.endsWith('.json'))
        .map(async (f) =>
          JSON.parse(await readFile(join(analysesDir(), f), 'utf8')),
        ),
    );
    return records as FightRecord[];
  } catch {
    return [];
  }
}

export async function saveCandidates(
  candidates: VideoCandidate[],
): Promise<void> {
  await mkdir(config.cacheDir, { recursive: true });
  await writeFile(candidatesPath(), JSON.stringify(candidates, null, 2));
}

export async function loadCandidates(): Promise<VideoCandidate[]> {
  try {
    return JSON.parse(await readFile(candidatesPath(), 'utf8'));
  } catch {
    return [];
  }
}
