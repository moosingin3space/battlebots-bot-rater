import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { youtubeDl } from 'youtube-dl-exec';
import { config } from '../config.ts';
import type { VideoCandidate } from '../types.ts';

const videoDir = () => join(config.cacheDir, 'videos');

async function findCached(videoId: string): Promise<string | null> {
  try {
    const files = await readdir(videoDir());
    const hit = files.find(
      (f) => f.startsWith(`${videoId}.`) && !f.endsWith('.part'),
    );
    return hit ? join(videoDir(), hit) : null;
  } catch {
    return null;
  }
}

/**
 * Download the video (video stream only — the agent works from frames, so
 * audio is skipped) at <=480p into the cache. Returns the local path, or
 * null if the download fails (removed, region-locked, ...) so the caller
 * can drop the candidate and continue.
 */
export async function downloadVideo(
  candidate: VideoCandidate,
): Promise<string | null> {
  const cached = await findCached(candidate.videoId);
  if (cached) return cached;

  await mkdir(videoDir(), { recursive: true });
  try {
    await youtubeDl(candidate.url, {
      format: 'bv*[height<=480]/b[height<=480]/b',
      output: join(videoDir(), '%(id)s.%(ext)s'),
      noPlaylist: true,
      quiet: true,
    });
  } catch (err) {
    console.error(`  download failed for ${candidate.videoId}: ${String(err).slice(0, 200)}`);
    return null;
  }
  return findCached(candidate.videoId);
}
