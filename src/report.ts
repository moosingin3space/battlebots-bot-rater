import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.ts';
import type {
  ArchetypeTally,
  FightRecord,
  PredictionReport,
} from './types.ts';

function fightMarkdown(r: FightRecord): string {
  const bots = r.bots
    .map((b) => `- **${b.name}** — ${b.archetype} (${b.weapon})`)
    .join('\n');
  return `# ${r.title ?? r.videoId}

${r.url}

## Competitors

${bots}

## What happened

${r.narrative}

## Result

**Victor:** ${r.victor} (${r.victoryMethod}, confidence ${r.confidence.toFixed(2)})

**Winning strategy:** ${r.winningStrategy}
`;
}

function tallyTable(tallies: ArchetypeTally[]): string {
  const rows = tallies.map(
    (t) =>
      `| ${t.archetype} | ${t.wins} | ${t.losses} | ${t.fights} | ${(t.winRate * 100).toFixed(0)}% |`,
  );
  return [
    '| Archetype | Wins | Losses | Fights seen | Win rate |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');
}

function reportMarkdown(
  prediction: PredictionReport,
  tallies: ArchetypeTally[],
  fightCount: number,
): string {
  const ranked = [...prediction.rankedArchetypes]
    .sort((a, b) => a.rank - b.rank)
    .map((r) => `${r.rank}. **${r.archetype}** — ${r.reasoning}`)
    .join('\n');
  const favored = prediction.favoredBots.length
    ? prediction.favoredBots
        .map((b) => `- **${b.name}** (${b.archetype}) — ${b.reasoning}`)
        .join('\n')
    : '_Current season roster could not be confirmed; see caveats._';
  const caveats = prediction.caveats.map((c) => `- ${c}`).join('\n');

  return `# BattleBots ${new Date().getFullYear()} Season Prediction

${prediction.summary}

## Ranked archetypes

${ranked}

## Favored bots this season

${favored}

## Evidence: archetype record across ${fightCount} analyzed fights

${tallyTable(tallies)}

## Caveats

${caveats}
`;
}

export async function writeReports(
  records: FightRecord[],
  tallies: ArchetypeTally[],
  prediction: PredictionReport,
): Promise<{ reportPath: string; dataPath: string }> {
  const fightsDir = join(config.outputDir, 'fights');
  await mkdir(fightsDir, { recursive: true });

  await Promise.all(
    records.map((r) =>
      writeFile(join(fightsDir, `${r.videoId}.md`), fightMarkdown(r)),
    ),
  );

  const dataPath = join(config.outputDir, 'fights.json');
  await writeFile(
    dataPath,
    JSON.stringify({ fights: records, tallies, prediction }, null, 2),
  );

  const reportPath = join(config.outputDir, 'report.md');
  await writeFile(
    reportPath,
    reportMarkdown(prediction, tallies, records.length),
  );

  return { reportPath, dataPath };
}

export function printSummary(
  tallies: ArchetypeTally[],
  prediction: PredictionReport,
): void {
  console.log('\n=== Archetype records ===');
  for (const t of tallies) {
    console.log(
      `  ${t.archetype.padEnd(20)} ${t.wins}W-${t.losses}L  (${(t.winRate * 100).toFixed(0)}%)`,
    );
  }
  console.log('\n=== Prediction ===');
  for (const r of [...prediction.rankedArchetypes].sort((a, b) => a.rank - b.rank)) {
    console.log(`  ${r.rank}. ${r.archetype}`);
  }
  console.log(`\n${prediction.summary}\n`);
}
