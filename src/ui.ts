import type {
  ArchetypeTally,
  FightRecord,
  PredictionReport,
} from './types.ts';

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const FILMSTRIP_SLOTS = 8;

export function emptyFilmstrip(): string {
  const slots = Array.from(
    { length: FILMSTRIP_SLOTS },
    () => '<div class="frame shimmer"></div>',
  ).join('');
  return `<div id="filmstrip" class="filmstrip">${slots}</div>`;
}

/** Filmstrip populated with real extracted keyframes, sampled across the video. */
export function filledFilmstrip(videoId: string, frameCount: number): string {
  const slots = Array.from({ length: FILMSTRIP_SLOTS }, (_, i) => {
    const idx = Math.floor((i * (frameCount - 1)) / (FILMSTRIP_SLOTS - 1));
    return `<div class="frame"><img src="/frames/${videoId}/${idx}" alt="keyframe ${idx}"></div>`;
  }).join('');
  return `<div id="filmstrip" class="filmstrip">${slots}</div>`;
}

export function renderFightCard(r: FightRecord): string {
  const bots = r.bots
    .map(
      (b) =>
        `<span class="bot-chip">${escapeHtml(b.name)} <em>${escapeHtml(b.archetype)}</em></span>`,
    )
    .join(' vs ');
  return `<article class="fight-card">
  <h3><a href="${escapeHtml(r.url)}" target="_blank" rel="noreferrer">${escapeHtml(r.title ?? r.videoId)}</a></h3>
  <p class="matchup">${bots}</p>
  <p class="verdict">🏆 <strong>${escapeHtml(r.victor)}</strong> by ${escapeHtml(r.victoryMethod)}
    <span class="conf">(confidence ${r.confidence.toFixed(2)})</span></p>
  <p class="strategy">${escapeHtml(r.winningStrategy)}</p>
  <details><summary>Fight narrative</summary><p>${escapeHtml(r.narrative)}</p></details>
</article>`;
}

export function renderReport(
  tallies: ArchetypeTally[],
  prediction: PredictionReport,
  fightCount: number,
): string {
  const rows = tallies
    .map(
      (t) => `<tr><td>${escapeHtml(t.archetype)}</td><td>${t.wins}</td><td>${t.losses}</td>
      <td>${t.fights}</td><td>${(t.winRate * 100).toFixed(0)}%</td></tr>`,
    )
    .join('');
  const ranked = [...prediction.rankedArchetypes]
    .sort((a, b) => a.rank - b.rank)
    .map(
      (r) =>
        `<li><strong>${escapeHtml(r.archetype)}</strong> — ${escapeHtml(r.reasoning)}</li>`,
    )
    .join('');
  const favored = prediction.favoredBots.length
    ? `<ul>${prediction.favoredBots
        .map(
          (b) =>
            `<li><strong>${escapeHtml(b.name)}</strong> (${escapeHtml(b.archetype)}) — ${escapeHtml(b.reasoning)}</li>`,
        )
        .join('')}</ul>`
    : '<p><em>Current season roster could not be confirmed; see caveats.</em></p>';
  const caveats = prediction.caveats
    .map((c) => `<li>${escapeHtml(c)}</li>`)
    .join('');

  return `<div id="report" class="report">
  <h2>Season prediction</h2>
  <p class="summary">${escapeHtml(prediction.summary)}</p>
  <h3>Ranked archetypes</h3>
  <ol>${ranked}</ol>
  <h3>Favored bots this season</h3>
  ${favored}
  <h3>Evidence — archetype record across ${fightCount} fights</h3>
  <div class="table-wrap"><table>
    <thead><tr><th>Archetype</th><th>Wins</th><th>Losses</th><th>Fights seen</th><th>Win rate</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  <h3>Caveats</h3>
  <ul>${caveats}</ul>
</div>`;
}

export function pageHtml(initialReport: string | null): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BattleBots Bot Rater</title>
<script type="module" src="/datastar.js"></script>
<style>
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body {
  margin: 0; min-height: 100vh; font: 16px/1.5 system-ui, sans-serif;
  background: radial-gradient(ellipse at top, #1c2333 0%, #0b0e16 60%);
  color: #e6e9f0;
}
main { max-width: 900px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
h1 { font-size: 1.6rem; letter-spacing: .04em; }
h1 span { color: #ffb020; }
a { color: #7fb4ff; }
button {
  font: inherit; font-weight: 700; padding: .6rem 1.6rem; border-radius: 8px;
  border: 1px solid #ffb020; background: linear-gradient(#ffb020, #e08900);
  color: #1a1408; cursor: pointer;
}
button:disabled { filter: grayscale(.8); opacity: .6; cursor: wait; }
input[type=number] {
  font: inherit; width: 5rem; padding: .5rem; border-radius: 8px;
  border: 1px solid #39405577; background: #141926; color: inherit;
}
#controls { display: flex; gap: 1rem; align-items: center; margin: 1.5rem 0 1rem; }
#status { color: #9aa3b5; min-height: 1.5em; font-variant-numeric: tabular-nums; }

/* ---- scanner animation ---- */
#scanner { margin: 1.5rem 0; }
.arena {
  position: relative; padding: 96px 18px 14px; border-radius: 14px;
  background: #10141f; border: 1px solid #272f44; overflow: hidden;
}
.bot {
  position: absolute; top: 12px; left: calc(50% - 55px); width: 110px; height: 74px;
  animation: patrol 5s ease-in-out infinite alternate;
}
.chassis {
  position: absolute; top: 22px; left: 10px; width: 90px; height: 34px;
  background: linear-gradient(#8a93a8, #4a5266); border-radius: 8px 14px 6px 6px;
  border: 1px solid #232a3c;
}
.disc {
  position: absolute; top: 4px; left: 26px; width: 40px; height: 40px; border-radius: 50%;
  background: conic-gradient(#ffb020 0 25%, #57411a 0 50%, #ffb020 0 75%, #57411a 0);
  animation: spin .35s linear infinite; border: 2px solid #2a2415;
}
.wheel { position: absolute; top: 50px; width: 22px; height: 22px; border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #3d4455, #12151f 70%);
  border: 2px solid #202638; animation: spin 1s linear infinite; }
.w1 { left: 16px; } .w2 { left: 72px; }
.beam {
  position: absolute; top: 72px; left: 53px; width: 4px; height: 46px;
  background: linear-gradient(#ff3b3b, #ff3b3b00);
  filter: drop-shadow(0 0 6px #ff3b3b); animation: flicker .18s steps(2) infinite;
}
.filmstrip {
  position: relative; display: flex; gap: 6px; padding: 10px 4px;
  border-block: 6px solid;
  border-image: repeating-linear-gradient(90deg, #0006 0 10px, #fff2 10px 16px) 6;
  background: #0a0d14; border-radius: 4px;
}
.frame { flex: 1; aspect-ratio: 16/9; background: #181d2b; overflow: hidden; border-radius: 2px; }
.frame img { width: 100%; height: 100%; object-fit: cover; }
.shimmer { position: relative; }
.shimmer::after {
  content: ""; position: absolute; inset: 0;
  background: linear-gradient(100deg, transparent 30%, #ffffff14 50%, transparent 70%);
  animation: shimmer 1.6s linear infinite;
}
.caption { text-align: center; color: #9aa3b5; font-size: .9rem; margin-top: .6rem; }
@keyframes patrol { from { transform: translateX(-290px); } to { transform: translateX(290px); } }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes flicker { 50% { opacity: .55; } }
@keyframes shimmer { to { transform: translateX(100%); } }
@media (prefers-reduced-motion: reduce) {
  .bot, .disc, .wheel, .beam, .shimmer::after { animation: none; }
}

/* ---- results ---- */
.fight-card {
  background: #131828; border: 1px solid #272f44; border-radius: 12px;
  padding: 1rem 1.25rem; margin: 1rem 0;
}
.fight-card h3 { margin: 0 0 .5rem; font-size: 1.05rem; }
.bot-chip { background: #1d2436; border-radius: 999px; padding: .15rem .7rem; }
.bot-chip em { color: #ffb020; font-style: normal; font-size: .85em; }
.verdict .conf { color: #9aa3b5; font-size: .9em; }
.strategy { color: #c6cddc; }
details summary { cursor: pointer; color: #7fb4ff; }
.report { background: #131828; border: 1px solid #272f44; border-radius: 12px; padding: 1.25rem 1.5rem; margin-top: 2rem; }
.table-wrap { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: .4rem .8rem; border-bottom: 1px solid #272f44; }
th { color: #ffb020; }
</style>
</head>
<body data-signals="{running: false, limit: 10}">
<main>
  <h1>⚙️ BattleBots <span>Bot Rater</span></h1>
  <p>Finds fight videos with Bright Data, splices out keyframes with ffmpeg the way a
  scout would flip through tape, has a vision agent call each fight, then predicts
  this season's winning archetypes.</p>

  <div id="controls">
    <label>Videos <input type="number" min="1" max="50" data-bind:limit></label>
    <button data-on:click="@post('/start')" data-attr:disabled="$running">
      Start analysis
    </button>
  </div>
  <div id="status">Idle — press Start.</div>

  <section id="scanner" data-show="$running" style="display:none">
    <div class="arena">
      <div class="bot">
        <div class="beam"></div>
        <div class="chassis"></div>
        <div class="disc"></div>
        <div class="wheel w1"></div><div class="wheel w2"></div>
      </div>
      ${emptyFilmstrip()}
      <div id="scan-caption" class="caption">warming up…</div>
    </div>
  </section>

  <section id="fights"></section>
  ${initialReport ?? '<div id="report"></div>'}
</main>
</body>
</html>`;
}
