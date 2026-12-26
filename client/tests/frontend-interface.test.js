// New-system frontend smoke tests: interface-only invariants.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const main = readFileSync(join(root, 'client/src/main.jsx'), 'utf8');
const controls = readFileSync(join(root, 'client/src/controls.jsx'), 'utf8');
const styles = readFileSync(join(root, 'client/src/styles.css'), 'utf8');
const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));

test('only the five new pages exist', () => {
  for (const label of ['Create', 'Accounts', 'Queue', 'Setup', 'Settings']) {
    assert.ok(main.includes(`'${label}'`), `missing page ${label}`);
  }
  for (const old of ['Watch Accounts', 'Media tools', 'Help Center', 'Idea Lab']) {
    assert.ok(!main.includes(old), `old page still present: ${old}`);
  }
  // Nav is exactly the five pages (stepper labels are not pages).
  // Nav is in flow order with plain subtitles: load, make, post, setup, settings.
  assert.match(main, /\['accounts', 'Accounts', '1 · Load videos'\]/);
  assert.match(main, /\['create', 'Create', '2 · Make video'\]/);
  assert.match(main, /\['queue', 'Queue', '3 · Schedule & upload'\]/);
});

test('three flows call the backend endpoints', () => {
  for (const endpoint of [
    '/api/reference', '/api/reference/upload', '/api/channels/load',
    '/api/source-posts', '/schedule-plan', '/api/queue', '/api/queue/run-now',
    '/api/management/pause', '/api/management/resume',
    '/api/extension/status', '/api/extension/token',
    '/api/youtube/status', '/api/youtube/connect', '/api/secrets/'
  ]) {
    assert.ok(main.includes(endpoint), `missing backend call: ${endpoint}`);
  }
});

test('no native select/checkbox/date/time/range controls or dialogs', () => {
  for (const src of [main, controls]) {
    assert.doesNotMatch(src, /<select[\s>]/);
    assert.doesNotMatch(src, /type=["'](checkbox|date|time|datetime-local|range)["']/);
    for (const match of src.matchAll(/<input[^>]*type=["']file["'][^>]*>/g)) {
      assert.match(match[0], /hidden/);
    }
    assert.doesNotMatch(src, /window\.(confirm|prompt|alert)\(/);
  }
});

test('compact UI: sticky header, no horizontal scroll, toast timeline', () => {
  assert.match(styles, /position:\s*sticky/);
  assert.match(styles, /overflow-x:\s*(hidden|clip)/);
  assert.match(styles, /toast-shrink/);
  assert.match(main, /referrerPolicy="no-referrer"/);
});

test('extension is MV3 with popup jobs UI', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'extension/manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.action.default_popup, 'popup.html');
  for (const file of ['popup.html', 'popup.js', 'popup.css', 'README.md']) {
    assert.ok(existsSync(join(root, 'extension', file)), `missing extension/${file}`);
  }
  const popup = readFileSync(join(root, 'extension/popup.js'), 'utf8');
  for (const endpoint of ['/api/extension/jobs', '/claim', '/submit', '/upload', '/fail']) {
    assert.ok(popup.includes(endpoint), `extension missing ${endpoint}`);
  }
  assert.match(readFileSync(join(root, 'extension/README.md'), 'utf8'), /Load unpacked/);
});

test('api proxy stays same-origin to the backend', () => {
  const rewrite = vercel.rewrites.find(entry => entry.source === '/api/:path*');
  assert.ok(rewrite);
  assert.match(rewrite.destination, /ytstudio-indol\.vercel\.app\/api/);
});

test('six-step flow is visible: stepper, route selector, sorts, state filter', () => {
  for (const label of ['Load', 'Save', 'Generate', 'Copyright test', 'Schedule', 'Upload']) {
    assert.ok(main.includes(`'${label}'`), `missing step ${label}`);
  }
  for (const text of [
    'Muse extension (default)', 'AI API', 'generationRoute',
    'Least viewed', 'Most liked', 'Longest', 'Shortest',
    'All states', 'Select shown', 'Select all', 'Select none',
    'Search saved videos', 'Saved videos', 'Waiting to generate',
    'Copyright test: risk', '/api/home', 'state: nextState'
  ]) {
    assert.ok(main.includes(text), `missing six-step UI: ${text}`);
  }
  assert.match(styles, /\.stepper/);
  assert.match(styles, /\.summary-grid/);
});

test('readable UI: big text, dark controls with light text, labelled fields', () => {
  // Base font 16px, no tiny essential text.
  assert.match(styles, /body \{[^}]*font-size: 16px/);
  assert.doesNotMatch(styles, /font-size: (11|12)px/);
  // The invisible-text bug: white control backgrounds with near-white text.
  assert.doesNotMatch(styles, /background: white/);
  assert.doesNotMatch(styles, /#fffaf0/);
  assert.match(styles, /--ink: #ffffff/);
  assert.match(styles, /--muted: #c9d2e4/);
  // No blanket centre alignment.
  assert.doesNotMatch(styles, /p, small, strong[^}]*text-align: center/);
  // Labels above inputs, not placeholder-only.
  for (const label of ['Account link', 'Search saved videos', 'Sort videos by',
    'Posts per day', 'Start date', 'First post time', 'Generation route']) {
    assert.ok(main.includes(`<span>${label}</span>`), `missing label ${label}`);
  }
  // Logical Accounts order: load -> saved -> grid -> select bar -> schedule.
  const order = ['1. Load videos from an account', '2. Saved videos',
    'className="video-grid"', 'className="select-bar"', '3. Schedule the selected videos'];
  const positions = order.map(text => main.indexOf(text));
  assert.ok(positions.every((pos, i) => pos >= 0 && (i === 0 || pos > positions[i - 1])),
    'Accounts sections out of order');
  // Setup checklist + mobile bottom nav with labels.
  assert.ok(main.includes('check-item'));
  assert.ok(main.includes('Not done'));
  assert.ok(main.includes('bottom-nav'));
  assert.match(styles, /\.bottom-nav/);
});

test('page switches keep work: keep-alive pages, hash routing, saved state', () => {
  // Pages stay mounted (hidden) once visited instead of unmounting.
  assert.match(main, /visited\.has\('accounts'\)/);
  assert.match(main, /page-hidden/);
  assert.match(styles, /\.page-hidden \{ display: none; \}/);
  assert.doesNotMatch(main, /\{view === 'accounts' && <AccountsPage/);
  // Hash routing per page, refresh/back keeps the page.
  assert.match(main, /viewFromHash/);
  assert.match(main, /window\.location\.hash = next/);
  assert.match(main, /addEventListener\('hashchange'/);
  // Key work persists across reload and is restored + validated.
  for (const text of ['ytstudio.accounts.v1', 'ytstudio.create.v1',
    'localStorage.getItem', 'localStorage.setItem',
    'sourceId: source?.id', 'selected: [...selected]',
    'existing.has(id)', 'savedWork.sourceId']) {
    assert.ok(main.includes(text), `missing persistence: ${text}`);
  }
  // Queue does not refetch on tab return; only action refresh / button.
  assert.match(main, /refreshKey/);
});
