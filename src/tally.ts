import type { ArchetypeTally, FightRecord } from './types.ts';

/**
 * Compute archetype win/loss tallies from fight records. Only fights with a
 * determinable victor whose name matches a listed bot count toward wins;
 * their opponents count as losses.
 */
export function computeTallies(records: FightRecord[]): ArchetypeTally[] {
  const map = new Map<string, { wins: number; losses: number; fights: number }>();
  const bump = (archetype: string, key: 'wins' | 'losses' | 'fights') => {
    const entry = map.get(archetype) ?? { wins: 0, losses: 0, fights: 0 };
    entry[key] += 1;
    map.set(archetype, entry);
  };

  for (const record of records) {
    const victorName = record.victor.toLowerCase();
    const hasVictor =
      victorName !== 'unknown' &&
      record.bots.some((b) => b.name.toLowerCase() === victorName);
    for (const bot of record.bots) {
      bump(bot.archetype, 'fights');
      if (!hasVictor) continue;
      bump(
        bot.archetype,
        bot.name.toLowerCase() === victorName ? 'wins' : 'losses',
      );
    }
  }

  return [...map.entries()]
    .map(([archetype, t]) => ({
      archetype: archetype as ArchetypeTally['archetype'],
      ...t,
      winRate: t.wins + t.losses > 0 ? t.wins / (t.wins + t.losses) : 0,
    }))
    .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
}
