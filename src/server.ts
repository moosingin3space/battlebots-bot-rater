import { createServer, type ServerResponse } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { config, preflight } from './config.ts';
import { runSearch, runAnalyze, runPredict, type PipelineEvent } from './pipeline.ts';
import { writeReports } from './report.ts';
import { loadAllAnalyses } from './cache.ts';
import {
  pageHtml,
  renderFightCard,
  renderReport,
  filledFilmstrip,
  emptyFilmstrip,
  escapeHtml,
} from './ui.ts';
import type { FightRecord } from './types.ts';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);

let running = false;

/* ---- Datastar SSE helpers ---- */

function sseHeaders(res: ServerResponse): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
}

function patchElements(res: ServerResponse, html: string, options: string[] = []): void {
  if (res.writableEnded || res.destroyed) return;
  const lines = [
    ...options.map((o) => `data: ${o}`),
    ...html.split('\n').map((l) => `data: elements ${l}`),
  ];
  res.write(`event: datastar-patch-elements\n${lines.join('\n')}\n\n`);
}

function patchSignals(res: ServerResponse, signals: Record<string, unknown>): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: datastar-patch-signals\ndata: signals ${JSON.stringify(signals)}\n\n`);
}

function status(res: ServerResponse, message: string): void {
  patchElements(res, `<div id="status">${escapeHtml(message)}</div>`);
}

function caption(res: ServerResponse, message: string): void {
  patchElements(res, `<div id="scan-caption" class="caption">${escapeHtml(message)}</div>`);
}

/* ---- pipeline run over SSE ---- */

function makeEmit(res: ServerResponse): (event: PipelineEvent) => void {
  return (event) => {
    switch (event.kind) {
      case 'status':
        status(res, event.message);
        break;
      case 'candidates':
        status(res, `found ${event.candidates.length} candidate videos`);
        break;
      case 'video':
        status(res, `[${event.videoId}] ${event.message}`);
        caption(res, event.title ?? event.message);
        patchElements(res, emptyFilmstrip());
        break;
      case 'skip':
        status(res, `skipped ${event.videoId}: ${event.reason}`);
        break;
      case 'frames':
        patchElements(res, filledFilmstrip(event.videoId, event.count));
        caption(
          res,
          `${config.model} is examining ${event.count} spliced keyframes…`,
        );
        break;
      case 'analysis': {
        const r = event.record;
        status(
          res,
          `${r.bots.map((b) => b.name).join(' vs ')}: ${r.victor} by ${r.victoryMethod}`,
        );
        patchElements(res, renderFightCard(r), ['selector #fights', 'mode append']);
        break;
      }
    }
  };
}

async function handleStart(res: ServerResponse, body: string): Promise<void> {
  sseHeaders(res);
  if (running) {
    status(res, 'a run is already in progress');
    res.end();
    return;
  }
  running = true;

  let limit = 10;
  try {
    const signals = JSON.parse(body);
    if (Number.isFinite(Number(signals.limit))) {
      limit = Math.min(50, Math.max(1, Number(signals.limit)));
    }
  } catch {
    // no signals body — keep default
  }

  const emit = makeEmit(res);
  try {
    patchSignals(res, { running: true });
    patchElements(res, '<section id="fights"></section>');
    patchElements(res, '<div id="report"></div>');
    caption(res, 'searching for fight tape…');

    const candidates = await runSearch(limit, undefined, emit);
    await runAnalyze(candidates, { limit }, emit);
    const result = await runPredict(await loadAllAnalyses(), emit);
    await writeReports(result.records, result.tallies, result.prediction);

    patchElements(
      res,
      renderReport(result.tallies, result.prediction, result.records.length),
    );
    status(res, `done — analyzed ${result.records.length} fights`);
  } catch (err) {
    status(res, `error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    running = false;
    patchSignals(res, { running: false });
    res.end();
  }
}

/* ---- static + frame routes ---- */

async function serveFrame(
  res: ServerResponse,
  videoId: string,
  index: number,
): Promise<void> {
  const dir = join(config.cacheDir, 'frames', videoId);
  const files = (await readdir(dir)).filter((f) => f.endsWith('.jpg')).sort();
  const file = files[index];
  if (!file) throw new Error('no such frame');
  const data = await readFile(join(dir, file));
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=3600' });
  res.end(data);
}

async function lastReportHtml(): Promise<string | null> {
  try {
    const raw = await readFile(join(config.outputDir, 'fights.json'), 'utf8');
    const { fights, tallies, prediction } = JSON.parse(raw);
    return renderReport(tallies, prediction, (fights as FightRecord[]).length);
  } catch {
    return null;
  }
}

const FRAME_ROUTE = /^\/frames\/([A-Za-z0-9_-]{11})\/(\d{1,3})$/;

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`);

  (async () => {
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pageHtml(await lastReportHtml()));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/datastar.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(await readFile('public/datastar.js'));
      return;
    }
    const frame = url.pathname.match(FRAME_ROUTE);
    if (req.method === 'GET' && frame) {
      await serveFrame(res, frame[1], Number.parseInt(frame[2], 10));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/start') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => void handleStart(res, body));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  })().catch((err) => {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
    if (!res.writableEnded) res.end(`error: ${String(err)}`);
  });
});

preflight();
server.listen(PORT, () => {
  console.error(`battlebots-bot-rater UI at http://localhost:${PORT}`);
});
