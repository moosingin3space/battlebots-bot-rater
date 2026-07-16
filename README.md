# battlebots-bot-rater

Figures out what kinds of robots perform best in BattleBots:

1. **Search** — Bright Data's SERP API finds BattleBots fight videos on YouTube.
2. **Ingest** — each video's metadata + commentary transcript comes from Bright
   Data's YouTube scraper dataset; the video itself is downloaded at ≤480p
   (via `youtube-dl-exec`'s bundled yt-dlp) and ffmpeg extracts up to 24
   scene-change keyframes.
3. **Analyze** — an OpenAI Agents SDK vision agent reconstructs each fight from
   the frames + transcript: competitors, archetypes, victor, victory method,
   and winning strategy (structured output, zod-validated).
4. **Predict** — an aggregator agent combines archetype win/loss tallies with a
   live SERP lookup of this year's roster to rank which bot archetypes (and
   specific entrants) are likely to win the current series.

## Setup

Requires Node ≥ 22.6 (runs TypeScript natively — no build step) and `ffmpeg`
on PATH. yt-dlp is bundled by `youtube-dl-exec` at install time.

```sh
aube install
cp .env.example .env   # fill in BRIGHTDATA_API_KEY and OPENAI_API_KEY
```

## Usage

```sh
aube run cli                    # full pipeline (search -> analyze -> predict)
aube run cli -- search          # just find + cache candidate videos
aube run cli -- analyze         # ingest + analyze cached candidates
aube run cli -- predict         # regenerate the prediction from cached analyses
aube run cli -- run --limit 20 --season 2025
```

Flags: `--limit N` (default 15), `--season S`, `--fresh` (ignore cached
analyses), `--help`.

## Output

- `output/report.md` — season prediction with archetype win-rate table
- `output/fights/<videoId>.md` — per-fight narrative and result
- `output/fights.json` — structured dataset (fights, tallies, prediction)

Downloads, frames, and completed analyses are cached under `.cache/` so
reruns don't re-spend Bright Data credits or OpenAI tokens.

## Development

```sh
aube run typecheck
```
