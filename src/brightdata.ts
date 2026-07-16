import { bdclient } from '@brightdata/sdk';
import { config } from './config.ts';

let client: bdclient | null = null;

export function getBrightDataClient(): bdclient {
  client ??= new bdclient({ apiKey: config.brightDataKey });
  return client;
}

export async function closeBrightDataClient(): Promise<void> {
  await client?.close();
  client = null;
}

/**
 * Run a Google search through the Bright Data SERP API and return the raw
 * response serialized to a string. The parsed shape varies by vertical and
 * SDK version, so callers extract what they need from the text.
 */
export async function serpSearch(query: string): Promise<string> {
  const bd = getBrightDataClient();
  const result = await bd.search.google(query, { format: 'json' });
  return typeof result === 'string' ? result : JSON.stringify(result);
}
