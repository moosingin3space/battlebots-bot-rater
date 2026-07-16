import { Agent, run, tool } from '@openai/agents';
import { z } from 'zod';
import { serpSearch } from '../brightdata.ts';
import { config } from '../config.ts';
import {
  PredictionReportSchema,
  type ArchetypeTally,
  type FightRecord,
  type PredictionReport,
} from '../types.ts';

const currentYear = new Date().getFullYear();

const searchCurrentSeason = tool({
  name: 'search_web',
  description:
    'Search Google (via the Bright Data SERP API) for current information, ' +
    `e.g. the BattleBots ${currentYear} season competitor roster or bracket.`,
  parameters: z.object({
    query: z.string().describe('The Google search query'),
  }),
  execute: async ({ query }) => {
    try {
      const raw = await serpSearch(query);
      return raw.slice(0, 8000);
    } catch (err) {
      return `search failed: ${String(err)}`;
    }
  },
});

const INSTRUCTIONS = `You are a BattleBots analyst predicting which kinds of
robots are likely to win this year's (${currentYear}) series.

You are given structured analyses of past fights and precomputed archetype
win/loss tallies. Use the search_web tool to look up this year's competitor
roster or bracket; if you can find it, name specific entrants whose archetype
and demonstrated strategy match what has been winning. If the roster cannot be
found, make archetype-level predictions only and say so in the caveats.

Ground every ranking in the evidence provided (win rates, victory methods,
winning strategies observed). Be explicit about small sample sizes.`;

const predictor = new Agent({
  name: 'BattleBots season predictor',
  model: config.model,
  instructions: INSTRUCTIONS,
  tools: [searchCurrentSeason],
  outputType: PredictionReportSchema,
});

export async function predictSeason(
  records: FightRecord[],
  tallies: ArchetypeTally[],
): Promise<PredictionReport> {
  const fightSummaries = records.map((r) => ({
    title: r.title,
    bots: r.bots,
    victor: r.victor,
    victoryMethod: r.victoryMethod,
    winningStrategy: r.winningStrategy,
    confidence: r.confidence,
  }));

  const input = [
    `Archetype tallies (wins/losses/win rate):`,
    JSON.stringify(tallies, null, 2),
    ``,
    `Analyzed fights (${records.length}):`,
    JSON.stringify(fightSummaries, null, 2),
  ].join('\n');

  const result = await run(predictor, input, { maxTurns: 10 });
  return PredictionReportSchema.parse(result.finalOutput);
}
