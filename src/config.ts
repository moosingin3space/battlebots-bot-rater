import { spawnSync } from 'node:child_process';

try {
  process.loadEnvFile();
} catch {
  // no .env file; rely on the process environment
}

function requireEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }
  console.error(
    `Missing required environment variable ${names[0]}. ` +
      'Copy .env.example to .env and fill in your keys.',
  );
  process.exit(1);
}

export const config = {
  // lazy so `--help` and key-free stages work without credentials
  get brightDataKey(): string {
    return requireEnv('BRIGHTDATA_API_KEY', 'BRIGHTDATA_API_TOKEN');
  },
  get openaiKey(): string {
    return requireEnv('OPENAI_API_KEY');
  },
  model: process.env.OPENAI_MODEL ?? 'gpt-5.5',
  cacheDir: '.cache',
  outputDir: 'output',
  // YouTube video dataset (returns metadata + transcript)
  youtubeDatasetId: 'gd_lk56epmy2i5g7lzu0k',
  maxFrames: 1000,
  maxVideoSeconds: 20 * 60,
};

export function preflight(): void {
  void config.brightDataKey; // fail fast on missing credentials
  void config.openaiKey;
  const ffmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (ffmpeg.error || ffmpeg.status !== 0) {
    console.error('ffmpeg not found on PATH — install it to extract frames.');
    process.exit(1);
  }
  console.error(`preflight: ${ffmpeg.stdout.split('\n')[0]}`);
}
