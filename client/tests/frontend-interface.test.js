import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const controls = readFileSync(new URL('../src/controls.jsx', import.meta.url), 'utf8');

test('only three big tabs: Make Videos, My Queue, Setup', () => {
  for (const label of ['Make Videos', 'My Queue', 'Setup']) assert.ok(main.includes(label), label);
  for (const gone of ["'Accounts'", "'Create'", "'Queue'", "'Settings'", 'HomeSummary', 'RouteSelector']) {
    assert.ok(!main.includes(gone), `old UI gone: ${gone}`);
  }
  assert.ok(main.includes('bottom-nav'));
  assert.ok(main.includes('Log out'));
});

test('wizard steps in order with one huge start button', () => {
  const order = [
    'Paste an account link', 'Tick the videos you want',
    'Choose schedule and who makes the videos', 'Start: make'
  ];
  let at = -1;
  for (const text of order) {
    const next = main.indexOf(text);
    assert.ok(next > at, `step order: ${text}`);
    at = next;
  }
  assert.ok(main.includes('Load all videos'));
  assert.ok(main.includes('Or make from one video'));
  assert.ok(main.includes('See progress in My Queue'));
  assert.ok(main.includes('Do this now'));
  assert.ok(main.includes('selected'));
});

test('sort, search, select all on saved videos', () => {
  for (const label of ['Sort by', 'Newest first', 'Oldest first', 'Most viewed',
    'Search videos', 'Select all', 'Select shown', 'saved videos']) {
    assert.ok(main.includes(label), label);
  }
  assert.ok(main.includes('/api/source-posts'));
  assert.ok(main.includes('/api/channels/load'));
  assert.ok(main.includes('schedule-plan'));
});

test('generation choice is two big radio cards', () => {
  assert.ok(main.includes('Muse makes it'));
  assert.ok(main.includes('AI API makes it'));
  assert.ok(main.includes('role="radio"'));
  assert.ok(main.includes("generationRoute"));
});

test('queue shows plain status, progress, copyright, pause/resume', () => {
  for (const label of ['Waiting for Muse', 'Making video', 'Copyright test',
    'Scheduled for', 'Uploaded', 'Pause everything', 'Resume everything',
    'Watch on YouTube', 'role="progressbar"']) {
    assert.ok(main.includes(label), label);
  }
  assert.ok(main.includes('/api/queue'));
  assert.ok(main.includes('/api/management/pause'));
  assert.ok(main.includes('/api/management/resume'));
});

test('setup checklist: youtube, maker, defaults, keys', () => {
  for (const label of ['Connect your YouTube channel', 'Who makes the videos?',
    'Defaults', 'Keys', 'Not done', 'Redirect URI', 'Create token',
    'Fact-check gate']) {
    assert.ok(main.includes(label), label);
  }
  assert.ok(main.includes('/api/youtube/status'));
  assert.ok(main.includes('/api/extension/token'));
  assert.ok(main.includes('/api/secrets'));
});

test('state survives tab switch and reload, hash routing', () => {
  assert.ok(main.includes('page-hidden'));
  assert.ok(main.includes('visited'));
  assert.ok(main.includes('ytstudio.wizard.v2'));
  assert.ok(main.includes('hashchange'));
  for (const hash of ["'make'", "'queue'", "'setup'"]) assert.ok(main.includes(hash), hash);
});

test('light theme, big text, no dark navy, no tiny text', () => {
  assert.ok(css.includes('--bg: #f6f4ef'));
  assert.ok(css.includes('font-size: 17px'));
  assert.ok(!/#14213d|#101a2e|dark navy/i.test(css));
  assert.ok(!/font-size:\s*1[12]px/.test(css), 'no 11-12px text');
  assert.ok(css.includes('position: sticky'));
  assert.ok(css.includes('overflow-x: clip'));
  assert.ok(css.includes('toast-bar'));
});

test('no native select/checkbox/date/time controls', () => {
  const ui = main + controls;
  assert.ok(!/<select[\s>]/.test(ui));
  assert.ok(!/type="(checkbox|date|time|datetime-local|range)"/.test(ui));
  assert.ok(main.includes('CustomSelect'));
  assert.ok(main.includes('CustomCheckbox'));
  assert.ok(main.includes('CustomDate'));
  assert.ok(main.includes('CustomTime'));
});

test('full auto is the default one-press flow, manual tick-select is optional', () => {
  // Full Auto box comes before the manual wizard steps.
  assert.ok(main.indexOf('Start Full Auto') < main.indexOf('Tick the videos you want'));
  for (const label of [
    'Full Auto — everything automatic', '/api/full-auto/start', '/api/full-auto',
    'Watching this account: new videos add automatically',
    'Pause Full Auto', 'Resume Full Auto', 'Next upload:',
    'Choose videos myself (optional)', 'manualOpen'
  ]) assert.ok(main.includes(label), label);
  assert.ok(main.includes('perDay: 1'));
  assert.ok(css.includes('.full-auto-summary'));
});
