import { z } from 'zod';

export const ARCHETYPES = [
  'vertical-spinner',
  'horizontal-spinner',
  'drum-eggbeater',
  'flipper-launcher',
  'hammer-axe',
  'control-grappler',
  'crusher',
  'wedge-rammer',
  'multibot',
  'other',
] as const;

export const ArchetypeSchema = z.enum(ARCHETYPES);
export type Archetype = z.infer<typeof ArchetypeSchema>;

export interface VideoCandidate {
  videoId: string;
  url: string;
}

export interface VideoMetadata {
  videoId: string;
  url: string;
  title: string | null;
  description: string | null;
  channel: string | null;
  views: number | null;
  lengthSeconds: number | null;
  transcript: string | null;
}

export const BotSchema = z.object({
  name: z
    .string()
    .describe('The robot\'s name as identified from the video, or "unknown"'),
  archetype: ArchetypeSchema.describe('The closest matching bot archetype'),
  weapon: z.string().describe('Short description of the primary weapon'),
});

export const FightAnalysisSchema = z.object({
  bots: z
    .array(BotSchema)
    .describe('The competitors in this fight (usually two)'),
  narrative: z
    .string()
    .describe(
      'A paragraph explaining what happens over the course of the fight, based on the frames and commentary',
    ),
  victor: z
    .string()
    .describe('Name of the winning bot, or "unknown" if undeterminable'),
  victoryMethod: z.enum(['KO', 'judges', 'unknown']),
  winningStrategy: z
    .string()
    .describe('The strategy the victor used to win, in one or two sentences'),
  confidence: z
    .number()
    .describe('Confidence in the victor determination, from 0 to 1'),
});

export type FightAnalysis = z.infer<typeof FightAnalysisSchema>;

export interface FightRecord extends FightAnalysis {
  videoId: string;
  url: string;
  title: string | null;
}

export const PredictionReportSchema = z.object({
  rankedArchetypes: z.array(
    z.object({
      archetype: ArchetypeSchema,
      rank: z.number().describe('1 = most likely to win this year'),
      reasoning: z.string(),
    }),
  ),
  favoredBots: z
    .array(
      z.object({
        name: z.string(),
        archetype: ArchetypeSchema,
        reasoning: z.string(),
      }),
    )
    .describe(
      'Specific bots from the current season roster expected to do well; empty if the roster could not be found',
    ),
  summary: z
    .string()
    .describe('Overall prediction narrative for this year\'s series'),
  caveats: z
    .array(z.string())
    .describe('Limitations: sample size, seasons covered, data quality'),
});

export type PredictionReport = z.infer<typeof PredictionReportSchema>;

export interface ArchetypeTally {
  archetype: Archetype;
  wins: number;
  losses: number;
  fights: number;
  winRate: number;
}
