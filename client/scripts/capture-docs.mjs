// Captures the README screenshots and demo video from the running app, using your installed Chrome or Edge.
//
//   1. cd server && npm run demo        (API with sample data, no MongoDB needed)
//   2. cd client && npm run dev         (the app on http://localhost:5173)
//   3. cd client && npm run docs:capture
//
// Output: docs/screenshots/*.png, docs/demo.mp4 and docs/demo.gif (the last two need ffmpeg on the PATH).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const DOCS = path.resolve('..', 'docs');
const SHOTS = path.join(DOCS, 'screenshots');
const FRAMES = path.join(DOCS, '.frames');

const browserCandidates = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];
const executablePath = browserCandidates.find((p) => p && existsSync(p));
if (!executablePath) {
  console.error('No Chrome or Edge found. Set CHROME_PATH to the browser executable.');
  process.exit(1);
}

rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });
mkdirSync(SHOTS, { recursive: true });

const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 820, height: 700, deviceScaleFactor: 2 });

let frame = 0;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Saves one video frame, and also a named README screenshot when a name is given. */
async function snap(name) {
  await pause(250); // let the UI settle
  const file = path.join(FRAMES, `frame_${String(++frame).padStart(3, '0')}.png`);
  await page.screenshot({ path: file });
  if (name) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

try {
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.waitForSelector('form.card');
  await snap('login');

  await page.type('input[type=email]', 'demo@example.com', { delay: 15 });
  await page.type('input[type=password]', 'demo-password', { delay: 15 });
  await snap();
  await page.click('form.card button[type=submit]');
  await page.waitForSelector('ul.tasks');
  await snap('board');

  await page.type('[aria-label="New task title"]', 'Ship version 1.0', { delay: 15 });
  await page.select('[aria-label="Priority"]', 'high');
  await snap();
  await page.click('form.row button[type=submit]');
  await page.waitForFunction(() => document.body.innerText.includes('Ship version 1.0'));
  await snap('add-task');

  await page.click('[aria-label="Start Plan next sprint"]');
  await page.waitForFunction(() => document.body.innerText.includes('In progress: 2'));
  await snap();

  await page.select('[aria-label="Filter by status"]', 'done');
  await snap('filter-done');

  await page.select('[aria-label="Filter by status"]', 'all');
  await page.type('[aria-label="Search tasks"]', 'review', { delay: 15 });
  await snap('search');

  await page.click('button.link'); // Log out
  await page.waitForSelector('form.card');
  await snap();
} finally {
  await browser.close();
}

const frames = readdirSync(FRAMES).length;
console.log(`Saved ${frames} frames and screenshots in ${SHOTS}`);

const ffmpegOk = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
if (!ffmpegOk) {
  console.log('ffmpeg not found: skipping demo.mp4 and demo.gif. The frames are kept in docs/.frames');
} else {
  const input = ['-y', '-loglevel', 'error', '-framerate', '0.7', '-i', path.join(FRAMES, 'frame_%03d.png')];
  const mp4 = spawnSync('ffmpeg', [...input, '-vf', 'scale=1000:-2,format=yuv420p', '-r', '25', '-movflags', '+faststart', path.join(DOCS, 'demo.mp4')]);
  const gif = spawnSync('ffmpeg', [...input, '-vf', 'scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse', '-loop', '0', path.join(DOCS, 'demo.gif')]);
  if (mp4.status !== 0 || gif.status !== 0) console.error('ffmpeg failed:', String(mp4.stderr) + String(gif.stderr));
  else rmSync(FRAMES, { recursive: true, force: true });
}
