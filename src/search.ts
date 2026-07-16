import { serpSearch } from './brightdata.ts';
import type { VideoCandidate } from './types.ts';

const YOUTUBE_ID_RE =
  /(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/g;

function defaultQueries(season?: string): string[] {
  const scope = season ? `BattleBots ${season}` : 'BattleBots';
  return [
    `${scope} full fight site:youtube.com`,
    `${scope} vs full match site:youtube.com`,
    `BattleBots championship fight site:youtube.com`,
  ];
}

/**
 * Find BattleBots fight videos via the Bright Data SERP API. YouTube video
 * IDs are extracted from wherever they appear in the response, which keeps
 * this resilient to SERP result-shape differences across verticals.
 */
export async function searchFightVideos(
  limit: number,
  season?: string,
): Promise<VideoCandidate[]> {
  const seen = new Set<string>();
  const candidates: VideoCandidate[] = [];

  for (const query of defaultQueries(season)) {
    if (candidates.length >= limit * 2) break; // headroom for later filtering
    let raw: string;
    try {
      raw = await serpSearch(query);
    } catch (err) {
      console.error(`  search failed for "${query}": ${String(err)}`);
      continue;
    }
    for (const match of raw.matchAll(YOUTUBE_ID_RE)) {
      const videoId = match[1];
      if (seen.has(videoId)) continue;
      seen.add(videoId);
      candidates.push({
        videoId,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      });
    }
  }

  return candidates;
}

/**
 * Title-based filter applied after metadata is available: keep individual
 * fights, drop compilations/reactions/shorts.
 */
export function looksLikeSingleFight(title: string | null): boolean {
  if (!title) return true; // no signal — keep and let analysis decide
  const t = title.toLowerCase();
  const blocked = [
    'compilation',
    'top 10',
    'top ten',
    'reaction',
    'best of',
    'every ',
    'all the',
    'knockouts from',
    'highlights',
    'trailer',
    'teaser',
    'promo',
    'full episode',
  ];
  if (blocked.some((b) => t.includes(b))) return false;
  return true;
}
