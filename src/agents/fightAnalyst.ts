import { Agent, run, type AgentInputItem } from '@openai/agents';
import { config } from '../config.ts';
import {
  ARCHETYPES,
  FightAnalysisSchema,
  type FightRecord,
  type VideoMetadata,
} from '../types.ts';

const INSTRUCTIONS = `You are an expert BattleBots fight analyst. You are given
keyframes from a single BattleBots match video in chronological order, plus any
available title, description, and commentary transcript.

Reconstruct what happens in the fight:
- Identify the competing robots (names from graphics/commentary when visible,
  otherwise "unknown") and classify each into exactly one archetype:
  ${ARCHETYPES.join(', ')}.
- Narrate the key beats of the fight in order.
- Determine the victor and whether it was a knockout or a judges' decision.
  Commentary transcripts and end-of-fight graphics are strong evidence; frames
  showing an immobilized or destroyed bot are too.
- Describe the winning strategy (e.g. weapon-on-weapon aggression, wedge
  control and pinning, disabling the opponent's weapon first).
- Report your confidence in the victor call from 0 to 1. If the video turns
  out not to be a single fight, set victor to "unknown" with low confidence.`;

const analyst = new Agent({
  name: 'BattleBots fight analyst',
  model: config.model,
  instructions: INSTRUCTIONS,
  outputType: FightAnalysisSchema,
});

export async function analyzeFight(
  meta: VideoMetadata,
  frames: string[],
): Promise<FightRecord> {
  const contextLines = [
    `Video title: ${meta.title ?? '(unavailable)'}`,
    `Channel: ${meta.channel ?? '(unavailable)'}`,
    `Description: ${(meta.description ?? '(unavailable)').slice(0, 1500)}`,
    `Commentary transcript: ${(meta.transcript ?? '(unavailable)').slice(0, 12000)}`,
    `The ${frames.length} images that follow are keyframes in chronological order.`,
  ];

  const input: AgentInputItem[] = [
    {
      role: 'user',
      content: [
        { type: 'input_text', text: contextLines.join('\n\n') },
        ...frames.map((b64) => ({
          type: 'input_image' as const,
          image: `data:image/jpeg;base64,${b64}`,
          detail: 'low',
        })),
      ],
    },
  ];

  const result = await run(analyst, input);
  const analysis = FightAnalysisSchema.parse(result.finalOutput);
  return {
    videoId: meta.videoId,
    url: meta.url,
    title: meta.title,
    ...analysis,
  };
}
