import { parseArgs } from 'node:util';
import { config, preflight } from './config.ts';
import { closeBrightDataClient } from './brightdata.ts';
import {
  runSearch,
  runAnalyze,
  runPredict,
  type PipelineEvent,
} from './pipeline.ts';
import { writeReports, printSummary } from './report.ts';
import { loadAllAnalyses, loadCandidates } from './cache.ts';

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

function emit(event: PipelineEvent): void {
  switch (event.kind) {
    case 'status':
      console.error(event.message);
      break;
    case 'candidates':
      console.error(`found ${event.candidates.length} candidate videos:`);
      for (const c of event.candidates) console.error(`  ${c.url}`);
      break;
    case 'video':
      console.error(`[${event.videoId}] ${event.message}`);
      break;
    case 'skip':
      console.error(`  skipping: ${event.reason}`);
      break;
    case 'frames':
      console.error(`  analyzing ${event.count} frames with ${config.model}...`);
      break;
    case 'analysis':
      console.error(
        `  -> ${event.record.bots.map((b) => b.name).join(' vs ')}: ` +
          `${event.record.victor} by ${event.record.victoryMethod} ` +
          `(confidence ${event.record.confidence.toFixed(2)})`,
      );
      break;
  }
}

async function doPredict(): Promise<void> {
  const result = await runPredict(await loadAllAnalyses(), emit);
  const { reportPath, dataPath } = await writeReports(
    result.records,
    result.tallies,
    result.prediction,
  );
  printSummary(result.tallies, result.prediction);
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
      await runSearch(limit, flags.season, emit);
      break;
    case 'analyze': {
      const candidates = await loadCandidates();
      if (candidates.length === 0) {
        throw new Error('no cached candidates — run `search` first');
      }
      await runAnalyze(candidates, { limit, fresh: flags.fresh }, emit);
      break;
    }
    case 'predict':
      await doPredict();
      break;
    case 'run': {
      const candidates = await runSearch(limit, flags.season, emit);
      await runAnalyze(candidates, { limit, fresh: flags.fresh }, emit);
      await doPredict();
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
