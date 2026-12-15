// Frontend smoke tests: interface-only invariants. No backend required.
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
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const clientPkg = JSON.parse(readFileSync(join(root, 'client/package.json'), 'utf8'));

test('no native select/checkbox/date/time/range/file controls or native dialogs', () => {
  for (const src of [main, controls]) {
    assert.doesNotMatch(src, /<select[\s>]/);
    assert.doesNotMatch(src, /type=["'](checkbox|date|time|datetime-local|range)["']/);
    // A file input may exist only hidden behind the custom file button.
    for (const match of src.matchAll(/<input[^>]*type=["']file["'][^>]*>/g)) {
      assert.match(match[0], /hidden/);
    }
    assert.doesNotMatch(src, /window\.(confirm|prompt|alert)\(/);
  }
});

test('no Help Center, no top-bar search, idea system removed', () => {
  assert.doesNotMatch(main, /Help Center/);
  assert.doesNotMatch(main, /Idea Lab|starter ideas/i);
});

test('compact custom UI invariants: sticky header, no horizontal scroll', () => {
  assert.match(styles, /position:\s*sticky/);
  assert.match(styles, /overflow-x:\s*(hidden|clip)/);
});

test('frontend is interface-only: no scoring/similarity/schedule/CSV logic', () => {
  for (const keyword of ['jaccard', 'zonedLocalToUtcIso', 'parseImport', 'wordsPerMinute ||', 'longestCopiedWords']) {
    assert.ok(!main.includes(keyword), `business-logic keyword still present: ${keyword}`);
  }
  // Verdicts come from backend tool endpoints.
  for (const endpoint of [
    '/api/tools/metadata-score',
    '/api/tools/bulk-validate',
    '/api/settings/defaults', '/api/copyright/test',
    '/api/copyright/history', '/api/copyright/override',
    '/api/videos/schedule-preview',
    '/api/media/download', '/api/media/tools/probe',
    '/api/media/tools/thumbnail', '/api/media/tools/extract-audio',
    '/api/media/tools/convert'
  ]) {
    assert.ok(main.includes(endpoint), `missing backend call: ${endpoint}`);
  }
});

test('Cloudinary storage fields in Setup, interface only', () => {
  for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
    assert.ok(main.includes(key), `missing ${key}`);
  }
  assert.match(main, /Video storage \(Cloudinary\)/);
  assert.match(main, /Storage not connected/);
});

test('copyright + watch copy: topic only, original, checker is not clearance', () => {
  assert.match(main, /topic only/i);
  assert.match(main, /original video/i);
  assert.match(main, /reduces risk; it is not clearance/i);
});

test('auth/session is backend cookie-only: no bearer token logic', () => {
  assert.doesNotMatch(main, /Authorization/);
  assert.doesNotMatch(main, /Bearer/);
  assert.doesNotMatch(main, /TOKEN_KEY|readStoredToken|storeToken|clearStoredToken/);
  assert.doesNotMatch(main, /sessionStorage/);
  // Only localStorage use left is the sidebar collapsed interface preference.
  const storageUses = main.match(/localStorage\.\w+\('[^']+'/g) || [];
  assert.ok(storageUses.length > 0);
  for (const use of storageUses) assert.match(use, /ytstudio-sidebar/);
  // Cookie session: credentials included + backend mutation header + me check.
  assert.match(main, /credentials: 'include'/);
  assert.match(main, /'X-Requested-With': 'ytstudio'/);
  assert.match(main, /\/api\/auth\/me/);
  assert.match(main, /\/api\/auth\/login/);
  assert.match(main, /\/api\/auth\/signup/);
  assert.match(main, /\/api\/auth\/logout/);
  assert.match(main, /SESSION_ENDED_MESSAGE/);
  assert.match(main, /ToastNotice/);
});

test('no device backup: backup is backend export/import interface', () => {
  for (const fn of ['readDeviceBackup', 'writeDeviceBackup', 'latestDeviceBackup',
    'trimWorkspaceForStorage', 'workspaceFromDashboard', 'saveDeviceBackupNow',
    'clearDeviceBackup', 'BACKUP_PREFIX']) {
    assert.ok(!main.includes(fn), `device-backup logic still present: ${fn}`);
  }
  assert.match(main, /\/api\/workspace\/export/);
  assert.match(main, /\/api\/workspace\/import/);
  assert.match(main, /data is saved in the backend database/i);
});

test('media is backend-controlled: no direct blob upload or file verdicts', () => {
  assert.doesNotMatch(main, /@vercel\/blob/);
  assert.doesNotMatch(controls, /@vercel\/blob/);
  assert.ok(!('@vercel/blob' in (clientPkg.dependencies || {})));
  assert.match(main, /\/api\/media\/upload/);
  assert.match(main, /upload-file/);
  assert.match(main, /withCredentials = true/);
  // No client-side file type/size verdicts.
  assert.doesNotMatch(main, /256 \* 1024|file\.size >|accept=/);
  assert.doesNotMatch(controls, /accept=\{/);
});

test('paste channel link: dashboard + watch entry, server-filtered grid', () => {
  assert.match(main, /Paste channel link/i);
  assert.match(main, /Load a channel/);
  assert.match(main, /\/api\/channels\/load/);
  assert.match(main, /\/api\/source-posts\?/);
  assert.match(main, /sourceId/);
  assert.match(main, /sort: channelSort/);
  assert.match(main, /load-more/);
  assert.match(main, /Loaded channel videos/);
  assert.match(main, /Search loaded videos/);
  assert.match(main, /All videos/);
  assert.match(main, /label: 'Newest'/);
  assert.match(main, /label: 'Oldest'/);
  assert.match(main, /Most viewed/);
  assert.match(main, /useState\('all'\)/); // All is the default filter
  assert.match(main, /needsVideoLinks/);
  assert.match(main, /Paste video links to load videos\./);
  assert.match(main, /Account saved\./);
  assert.doesNotMatch(main, /Research API|No token|token needed|does not allow listing|Working path/);
  assert.match(main, /Platform \/ source filter/);
  assert.match(main, /Refresh \/ check/);
  assert.match(main, /Load more from channel/);
  assert.match(main, /Create original AI video/);
  assert.match(main, /sourcePostId: postItem\.id/);
  // Entry rendered on both Dashboard (Home) and Watch Accounts (Watcher).
  assert.ok((main.match(/<PasteChannelLink/g) || []).length >= 2);
});

test('repo is frontend-only: no server/api dirs, no backend deps', () => {
  assert.equal(existsSync(join(root, 'server')), false);
  assert.equal(existsSync(join(root, 'api')), false);
  assert.deepEqual(pkg.workspaces, ['client']);
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const dep of ['express', 'mongoose', 'cors', '@vercel/blob', 'concurrently']) {
    assert.ok(!(dep in deps), `backend dep still in root package.json: ${dep}`);
    assert.ok(!(dep in { ...clientPkg.dependencies, ...clientPkg.devDependencies }),
      `backend dep still in client/package.json: ${dep}`);
  }
});

test('vercel.json: build, client/dist, /api proxy before SPA fallback, no cron', () => {
  assert.equal(vercel.buildCommand, 'npm run build');
  assert.equal(vercel.outputDirectory, 'client/dist');
  assert.equal(vercel.crons, undefined);
  assert.equal(vercel.rewrites[0].source, '/api/:path*');
  assert.equal(vercel.rewrites[0].destination, 'https://ytstudio-indol.vercel.app/api/:path*');
  assert.equal(vercel.rewrites[1].destination, '/index.html');
});

test('full auto: per-account toggle, backend queue progress, state pills', () => {
  assert.match(main, /Full Auto: oldest video first\. AI creates a new original video from the topic and posts it on your schedule without asking each time\. Copyright and fact checks must pass; risky videos are held\./);
  assert.match(main, /\/full-auto/);
  assert.match(main, /\{ enabled: checked \}/);
  assert.match(main, /\/queue/);
  for (const key of ['loaded', 'queued', 'ai_done', 'copyright_checked', 'scheduled',
    'posted', 'held', 'failed', 'needs_check']) {
    assert.ok(main.includes(`counts.${key}`), `missing queue count: ${key}`);
  }
  assert.match(main, /Next video:/);
  assert.match(main, /blockers/);
  assert.match(main, /postItem\.state/);
  assert.match(main, /<FullAuto/);
});

test('management: nav, alias, endpoints, pipeline labels, account toggle', () => {
  // Nav entry after Watch Accounts, manager alias, mobile More active state.
  assert.match(main, /\['sources', 'Watch Accounts', '◎'\],\s*\n\s*\['management', 'Management', '≡'\]/);
  assert.match(main, /manager:'management'/);
  assert.match(main, /\{view === 'management' && <Management \{\.\.\.shared\} \/>\}/);
  assert.match(main, /\['management','copyright','automation'/);
  // Backend contract endpoints only; filtering is server-side via query.
  for (const endpoint of [
    '/api/management/overview', '/api/management/pipeline?',
    '/api/management/run-now', '/api/management/pause', '/api/management/resume',
    '/management/items/', '/retry', '/management`'
  ]) {
    assert.ok(main.includes(endpoint), `missing management endpoint: ${endpoint}`);
  }
  assert.match(main, /query\.set\('stage', stage\)/);
  assert.match(main, /query\.set\('sourceId', sourceId\)/);
  assert.match(main, /query\.set\('q', search\.trim\(\)\)/);
  assert.match(main, /new URLSearchParams\(\{ sort \}\)/);
  assert.match(main, /useState\('oldest'\)/); // oldest first by default
  // Every pipeline stage card/filter label.
  for (const stage of ['loaded', 'downloading', 'downloaded', 'seo_extracted',
    'ai_recreating', 'rendering', 'copyright_check', 'scheduled', 'uploaded',
    'held', 'failed', 'needs_check']) {
    assert.ok(main.includes(`['${stage}',`), `missing management stage: ${stage}`);
  }
  for (const label of ['SEO extracted', 'AI recreating', 'Copyright check', 'Needs check',
    'Run now', 'Pause', 'Resume', 'Retry',
    'Source SEO vs Generated SEO', 'Source SEO', 'Generated SEO',
    'Generated by:', 'Template (not AI)', 'Stage history',
    'Management for this account', 'Full Auto:', 'All stages', 'All accounts',
    'Oldest first', 'Newest first', 'Search pipeline']) {
    assert.ok(main.includes(label), `missing management label: ${label}`);
  }
  // Plain-English flow copy + empty state pointing to Watch Accounts.
  assert.match(main, /downloads each watched video, saves its SEO, AI recreates a new original video, checks copyright, then schedules and uploads it itself/);
  assert.match(main, /never posted as-is/);
  assert.match(main, /No videos in Management yet/);
  assert.match(main, /Open Watch Accounts/);
  // Retry only for failed/held; per-account toggle is the custom control.
  assert.match(main, /\['failed', 'held'\]\.includes\(item\.stage\)/);
  assert.match(main, /managementEnabled/);
  // Compact wrapping styles, sticky filter bar, no horizontal overflow.
  assert.match(styles, /\.managementStageGrid \{[^}]*minmax\(min\(118px, 100%\), 1fr\)/);
  assert.match(styles, /\.managementSeoGrid \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.managementToolbar \{ position: sticky/);
});

test('removed features stay removed; core pages only, one purpose each', () => {
  for (const gone of ['ScriptRoom', 'Production board', 'Script editor', 'kanban',
    '/api/tools/variations', '/api/tools/script-check', 'function Insights',
    "view === 'analytics'", "['analytics', 'Analytics'", 'Local numbers',
    'Automatic chain', 'Advanced automation details', 'Activity history',
    'watchFirstActions', 'JourneyBar', 'FlowSteps']) {
    assert.ok(!main.includes(gone), `removed feature still present: ${gone}`);
  }
  for (const cls of ['.kanban', '.boardCard', '.scriptLayout', '.bento', '.moreGrid',
    '.homeHero', '.watchHero', '.automationHero', '.flowSteps', '.journeyBar', '.phone']) {
    assert.ok(!styles.includes(cls), `dead CSS still present: ${cls}`);
  }
  // Core nav only, in order; old views redirect to Dashboard/Automation.
  for (const label of ['Dashboard', 'Content', 'Watch Accounts', 'Management',
    'Copyright', 'Automation', 'Setup', 'Settings', 'Media tools']) {
    assert.ok(main.includes(`'${label}'`), `missing core page: ${label}`);
  }
  assert.match(main, /insights:'dashboard', analytics:'dashboard', activity:'automation'/);
  assert.match(main, /script:'dashboard', board:'dashboard'/);
  // Dashboard = status + next step + paste link; Media tools = ffmpeg only.
  assert.match(main, /YOUR NEXT STEP/);
  assert.doesNotMatch(main, /LATEST VIDEO|Needs attention|Start in one of two ways/);
  assert.match(main, /function MoreTools\(props\) \{\s+return <>\s+<PageHead eyebrow="MEDIA TOOLS"/);
  assert.match(main, /<MediaTools \{\.\.\.props\} \/>/);
  // Kept: bulk import, calendar, backup, activity log in Automation.
  for (const kept of ['Bulk import videos', 'function Calendar', '/api/workspace/export',
    '/api/workspace/import', '<ActivityTimeline data={data} />']) {
    assert.ok(main.includes(kept), `kept feature missing: ${kept}`);
  }
  // Settings backup busy state is declared exactly once (in Control).
  assert.equal((main.match(/const \[backupBusy, setBackupBusy\]/g) || []).length, 1);
});

test('loaded-video card: real thumbnail, click preview, title/views/date, compact actions', () => {
  assert.match(main, /className="channelThumb"/);
  assert.match(main, /referrerPolicy="no-referrer"/);
  assert.match(main, /setPreviewPost\(postItem\)/);
  assert.match(main, /embedUrlFor\(previewPost\)/);
  assert.match(main, /tiktok\.com\/embed\/v2/);
  assert.match(main, /realTitle/);
  assert.match(main, /views/);
  assert.match(main, /Create original AI video/);
  assert.match(main, /Copyright test/);
  assert.match(styles, /\.channelThumb \{[^}]*aspect-ratio: 4 \/ 5/);
  assert.match(styles, /\.channelThumb img \{[^}]*object-fit: cover/);
  assert.match(main, /yt-dlp ready/);
});
