import { spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.ts';

function runFfmpeg(args: string[]): void {
  const res = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(`ffmpeg failed: ${res.stderr?.slice(0, 300)}`);
  }
}

async function jpegs(dir: string): Promise<string[]> {
  const files = await readdir(dir);
  return files
    .filter((f) => f.endsWith('.jpg'))
    .sort()
    .map((f) => join(dir, f));
}

/**
 * Extract up to `maxFrames` keyframes: scene-change detection first, with a
 * fixed-interval fallback when the video has too few hard cuts. Returns the
 * frames as base64-encoded JPEGs in chronological order.
 */
export async function extractFrames(
  videoId: string,
  videoPath: string,
): Promise<string[]> {
  const dir = join(config.cacheDir, 'frames', videoId);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  runFfmpeg([
    '-i', videoPath,
    '-vf', "select='gt(scene,0.3)',scale=768:-2",
    '-fps_mode', 'vfr',
    '-frames:v', String(config.maxFrames),
    join(dir, 'scene-%03d.jpg'),
  ]);

  let files = await jpegs(dir);
  if (files.length < 8) {
    // few hard cuts (single continuous shot) — sample every 8 seconds
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    runFfmpeg([
      '-i', videoPath,
      '-vf', 'fps=1/8,scale=768:-2',
      '-frames:v', String(config.maxFrames),
      join(dir, 'interval-%03d.jpg'),
    ]);
    files = await jpegs(dir);
  }

  return Promise.all(
    files.map(async (f) => (await readFile(f)).toString('base64')),
  );
}
