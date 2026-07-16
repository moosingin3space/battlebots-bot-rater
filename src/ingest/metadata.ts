import { setTimeout as sleep } from 'node:timers/promises';
import { config } from '../config.ts';
import type { VideoCandidate, VideoMetadata } from '../types.ts';

const API = 'https://api.brightdata.com/datasets/v3';

function authHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${config.brightDataKey}`,
    'Content-Type': 'application/json',
  };
}

function toRecord(candidate: VideoCandidate, row: any): VideoMetadata {
  return {
    videoId: candidate.videoId,
    url: candidate.url,
    title: row?.title ?? null,
    description: row?.description ?? null,
    channel: row?.youtuber ?? row?.channel_name ?? row?.channel ?? null,
    views: row?.views ?? null,
    lengthSeconds: parseLength(row?.video_length),
    transcript: row?.transcript ?? row?.formatted_transcript ?? null,
  };
}

function parseLength(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    // "12:34" or "1:02:34"
    const parts = value.split(':').map(Number);
    if (parts.every((p) => Number.isFinite(p))) {
      return parts.reduce((acc, p) => acc * 60 + p, 0);
    }
  }
  return null;
}

async function pollSnapshot(snapshotId: string): Promise<any[]> {
  const deadline = Date.now() + 3 * 60 * 1000;
  while (Date.now() < deadline) {
    await sleep(5000);
    const res = await fetch(`${API}/snapshot/${snapshotId}?format=json`, {
      headers: authHeaders(),
    });
    if (res.status === 202) continue; // still building
    if (!res.ok) throw new Error(`snapshot fetch failed: ${res.status}`);
    return (await res.json()) as any[];
  }
  throw new Error('timed out waiting for Bright Data snapshot');
}

/**
 * Fetch YouTube video metadata (title, description, transcript, ...) via
 * Bright Data's YouTube video dataset. Non-fatal per video: failures return
 * a record with null fields so the pipeline can continue on frames alone.
 */
export async function fetchMetadata(
  candidate: VideoCandidate,
): Promise<VideoMetadata> {
  try {
    const res = await fetch(
      `${API}/scrape?dataset_id=${config.youtubeDatasetId}&include_errors=true`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ input: [{ url: candidate.url }] }),
      },
    );
    const text = await res.text();
    if (!res.ok) throw new Error(`scrape failed: ${res.status} ${text.slice(0, 200)}`);

    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      // NDJSON: one record per line
      parsed = text
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l));
    }

    if (parsed?.snapshot_id) {
      parsed = await pollSnapshot(parsed.snapshot_id);
    }
    const row = Array.isArray(parsed) ? parsed[0] : parsed;
    return toRecord(candidate, row);
  } catch (err) {
    console.error(`  metadata failed for ${candidate.videoId}: ${String(err)}`);
    return toRecord(candidate, null);
  }
}
