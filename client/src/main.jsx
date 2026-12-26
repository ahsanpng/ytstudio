// Six-step system interface:
// 1 Load account videos -> 2 Save in system -> 3 Generate (Muse extension
// or AI API) -> 4 Copyright test -> 5 Schedule -> 6 Upload at slot time.
// All logic lives in the backend; this file only renders and sends input.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import {
  CustomCheckbox, CustomDate, CustomDateTime, CustomFile, CustomNumber,
  CustomSelect, CustomTime, DialogHost, confirmDialog
} from './controls.jsx';

// Navigation follows the work flow: load first, then make, then post.
const VIEWS = [
  ['accounts', 'Accounts', '1 · Load videos'],
  ['create', 'Create', '2 · Make video'],
  ['queue', 'Queue', '3 · Schedule & upload'],
  ['setup', 'Setup', 'Connect channel'],
  ['settings', 'Settings', 'Defaults']
];
// Work must survive tab switches and reloads: pages stay mounted (hidden)
// once visited, the page is in the URL hash, and key form/selection state
// is saved to localStorage and restored (ids re-validated against the
// loaded data, so stale selections drop out instead of breaking).
const VIEW_IDS = VIEWS.map(([id]) => id);
const viewFromHash = () => {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (VIEW_IDS.includes(hash)) return hash;
  const requested = new URLSearchParams(window.location.search).get('view');
  return VIEW_IDS.includes(requested) ? requested : 'accounts';
};
const readSaved = (key, fallback) => {
  try { return { ...fallback, ...(JSON.parse(localStorage.getItem(key)) || {}) }; }
  catch { return fallback; }
};
const writeSaved = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full/blocked */ }
};
const ACCOUNTS_KEY = 'ytstudio.accounts.v1';
const CREATE_KEY = 'ytstudio.create.v1';
const fmtDate = value => value ? new Date(value).toLocaleString('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
}) : '—';
const stageLabel = stage => String(stage || '').replaceAll('_', ' ')
  .replace(/\b\w/g, letter => letter.toUpperCase());
const STEPS = ['Load', 'Save', 'Generate', 'Copyright test', 'Schedule', 'Upload'];
const stagePlain = stage => ({
  loaded: 'Saved, waiting to start', downloading: 'Downloading reference',
  downloaded: 'Reference downloaded', seo_extracted: 'Details saved',
  ai_recreating: 'Making the new video', rendering: 'Making the new video',
  copyright_check: 'Copyright test', held: 'Held — needs attention',
  scheduled: 'Scheduled, waiting for upload time', uploaded: 'Uploaded to YouTube',
  failed: 'Failed — press Retry', needs_check: 'Upload uncertain — check YouTube first'
}[stage] || stageLabel(stage));
const stageNext = (item, blockers) => {
  if (item.stage === 'uploaded') return 'Done. Watch it on YouTube.';
  if (item.stage === 'held' || item.stage === 'failed') return item.reason || 'Press Retry to try again.';
  if (item.stage === 'scheduled') return 'It uploads by itself at the scheduled time.';
  if (item.reason) return item.reason;
  if (blockers?.length) return `Waiting: ${blockers[0]}`;
  return 'The system is working on it. Nothing for you to do.';
};
const stageStep = stage => ({
  loaded: 2, downloading: 2, downloaded: 2, seo_extracted: 2,
  ai_recreating: 3, rendering: 3, copyright_check: 4, held: 4,
  scheduled: 5, uploaded: 6, failed: 3, needs_check: 6
}[stage] || 1);
function Stepper({ current = 1, done = false }) {
  return (
    <ol className="stepper" aria-label="System steps">
      {STEPS.map((label, index) => (
        <li key={label} className={
          done || index + 1 < current ? 'step done' : index + 1 === current ? 'step current' : 'step'}>
          <span className="step-dot">{done || index + 1 < current ? '✓' : index + 1}</span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}
function PageHead({ title, intro }) {
  return (<div><h1>{title}</h1><p className="page-intro">{intro}</p></div>);
}
const fmtDuration = seconds => {
  const total = Number(seconds) || 0;
  if (!total) return '';
  return `${Math.floor(total / 60)}:${String(Math.round(total % 60)).padStart(2, '0')}`;
};
const fmtViews = value => {
  const number = Number(value) || 0;
  if (number >= 1e6) return `${(number / 1e6).toFixed(1)}M views`;
  if (number >= 1e3) return `${(number / 1e3).toFixed(1)}K views`;
  return number ? `${number} views` : '';
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ytstudio' },
    ...options,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${response.status}).`),
      { status: response.status });
  }
  return data;
}
function uploadBytes(path, file) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'ytstudio');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'video.mp4'));
    xhr.onload = () => {
      let body = {};
      try { body = JSON.parse(xhr.responseText || '{}'); } catch { body = {}; }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body);
      return reject(new Error(body.error || `Upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection.'));
    xhr.send(file);
  });
}

function Toasts({ toasts }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map(toast => (
        <div key={toast.id} className={`toast ${toast.kind}`}>
          <span>{toast.text}</span>
          <span className="toast-bar" style={{ animationDuration: `${toast.ms}ms` }} />
        </div>
      ))}
    </div>
  );
}

function VideoCard({ post, selected, onToggle, onPreview }) {
  const views = fmtViews(post.views ?? post.metrics?.views);
  const likes = Number(post.likes ?? post.metrics?.likes) || 0;
  const duration = fmtDuration(post.durationSeconds ?? post.metrics?.durationSeconds);
  return (
    <article className={`video-card ${selected ? 'selected' : ''}`}>
      <button type="button" className="thumb" onClick={() => onPreview(post)}
        aria-label={`Preview ${post.title || 'video'}`}>
        {post.thumbnailUrl
          ? <img src={post.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
          : <span className="thumb-empty">▶</span>}
        <span className="play">▶</span>
        {duration && <span className="duration-badge">{duration}</span>}
      </button>
      <div className="video-meta">
        <strong title={post.title}>{post.title || 'Video'}</strong>
        <span>{[views, likes ? `${likes.toLocaleString()} likes` : '',
          post.publishedAt ? fmtDate(post.publishedAt) : ''].filter(Boolean).join(' · ')}</span>
        {post.savedState && <span className={`pill state-${post.savedState}`}>
          {post.savedState === 'new' ? 'Saved · new'
            : post.savedState === 'done' ? 'Done' : `Queued${post.queueStage ? ` · ${stageLabel(post.queueStage)}` : ''}`}
        </span>}
      </div>
      {onToggle && (
        <CustomCheckbox checked={Boolean(selected)} onChange={() => onToggle(post.id)} label="Select" />
      )}
    </article>
  );
}

function PreviewModal({ post, onClose }) {
  if (!post) return null;
  const url = post.url || post.sourceUrl || '';
  let embed = '';
  const yt = url.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{6,})/);
  const tt = url.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/);
  if (yt) embed = `https://www.youtube.com/embed/${yt[1]}`;
  else if (tt) embed = `https://www.tiktok.com/embed/v2/${tt[1]}`;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={event => event.stopPropagation()}>
        <div className="modal-head">
          <strong>{post.title || post.sourceTitle || 'Video'}</strong>
          <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        </div>
        {embed
          ? <iframe title="Video preview" src={embed} allow="autoplay; encrypted-media" allowFullScreen />
          : post.thumbnailUrl
            ? <img className="modal-img" src={post.thumbnailUrl} alt="" referrerPolicy="no-referrer" />
            : <p className="muted">No preview.</p>}
        {url && <a className="btn" href={url} target="_blank" rel="noreferrer">Open post</a>}
      </div>
    </div>
  );
}

// Step 3 route: Muse extension (default) or any AI provider API.
function RouteSelector({ notify, compact = false }) {
  const [settings, setSettings] = useState(null);
  useEffect(() => {
    api('/api/dashboard').then(data => setSettings(data.settings || {})).catch(() => {});
  }, []);
  if (!settings) return null;
  const route = settings.generationRoute || (settings.aiVideoProvider ? 'ai_api' : 'extension');
  const save = async patch => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: {
          generationRoute: next.generationRoute || route,
          aiVideoProvider: next.aiVideoProvider || '',
          aiVideoModel: next.aiVideoModel || ''
        }
      });
      notify('Generation route saved.');
    } catch (error) { notify(error.message, 'error'); }
  };
  return (
    <div className={compact ? 'route-box' : 'card'}>
      <h2>Make video with</h2>
      <div className="toolbar-grid">
        <label className="field"><span>Generation route</span>
        <CustomSelect value={route} ariaLabel="Generation route"
          onChange={value => save({ generationRoute: value })} options={[
            { value: 'extension', label: 'Muse extension (default)' },
            { value: 'ai_api', label: 'AI API' }
          ]} /></label>
        {route === 'ai_api' && (
          <>
            <label className="field"><span>AI video provider</span>
            <CustomSelect value={settings.aiVideoProvider || ''} ariaLabel="AI video provider"
              onChange={value => save({ generationRoute: 'ai_api', aiVideoProvider: value })} options={[
                { value: '', label: 'Choose provider' }, { value: 'runway', label: 'Runway' },
                { value: 'luma', label: 'Luma' }, { value: 'kling', label: 'Kling' },
                { value: 'custom', label: 'Custom endpoint' }
              ]} /></label>
            <label className="field"><span>Model (optional)</span>
            <input value={settings.aiVideoModel || ''} placeholder="Model name"
              onChange={event => setSettings({ ...settings, aiVideoModel: event.target.value })}
              onBlur={() => save({})} /></label>
          </>
        )}
      </div>
      <p className="muted">{route === 'extension'
        ? 'Jobs wait in the extension queue. Muse makes the video and returns it through the extension.'
        : 'Jobs generate through the provider API. Add the AI video key in Setup.'}</p>
    </div>
  );
}

function HomeSummary({ notify }) {
  const [home, setHome] = useState(null);
  useEffect(() => {
    api('/api/home').then(setHome).catch(() => {});
  }, [notify]);
  if (!home) return null;
  const cards = [
    ['Accounts', home.accounts], ['Saved videos', home.savedVideos],
    ['In queue', home.inQueue], ['Scheduled', home.scheduled],
    ['Uploaded', home.uploaded], ['Waiting to generate', home.waitingGeneration]
  ];
  return (
    <div className="card">
      <Stepper current={home.savedVideos ? 3 : 1} />
      <div className="summary-grid">
        {cards.map(([label, value]) => (
          <div key={label} className="summary-card"><strong>{value}</strong><span>{label}</span></div>
        ))}
      </div>
      <p className="muted">
        Generate with: {home.generationRoute?.label}
        {home.nextUploadAt ? ` · Next upload ${fmtDate(home.nextUploadAt)}` : ''}
      </p>
      {home.blockers?.length > 0 && (
        <div className="row wrap">{home.blockers.map(text => (
          <span key={text} className="pill warn">{text}</span>))}</div>
      )}
    </div>
  );
}

function CreatePage({ notify, goQueue }) {
  const savedForm = useRef(readSaved(CREATE_KEY, { link: '', when: 'now', publishAt: '' })).current;
  const [link, setLink] = useState(savedForm.link || '');
  const [when, setWhen] = useState(savedForm.when === 'later' ? 'later' : 'now');
  const [publishAt, setPublishAt] = useState(savedForm.publishAt || '');
  useEffect(() => { writeSaved(CREATE_KEY, { link, when, publishAt }); }, [link, when, publishAt]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const slot = () => (when === 'now' ? 'now' : (publishAt ? new Date(publishAt).toISOString() : 'now'));

  const submitLink = async () => {
    if (!link.trim()) return notify('Paste a reference video link.', 'error');
    setBusy(true);
    try {
      const data = await api('/api/reference', { method: 'POST', body: { url: link.trim(), publishAt: slot() } });
      setResult(data);
      notify(data.note || 'Reference video is in the queue.');
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };
  const submitFile = async files => {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const data = await uploadBytes(
        `/api/reference/upload?filename=${encodeURIComponent(file.name)}&publishAt=${encodeURIComponent(slot())}`, file);
      setResult(data);
      notify(data.note || 'Reference video is in the queue.');
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <section className="page">
      <PageHead title="Create a new video"
        intro="Give one reference video. The system makes a new original video, runs the copyright test, then posts it at your chosen time. To load a whole account, use Accounts." />
      <HomeSummary notify={notify} />
      <div className="card">
        <label className="field">
          <span>Reference video link</span>
          <input value={link} onChange={event => setLink(event.target.value)}
            placeholder="TikTok / YouTube / Instagram / Facebook video link" />
        </label>
        <div className="toolbar-grid">
          <label className="field"><span>When to post</span>
          <CustomSelect value={when} onChange={setWhen} ariaLabel="When to post" options={[
            { value: 'now', label: 'Post as soon as ready' },
            { value: 'later', label: 'Schedule for later' }
          ]} /></label>
          {when === 'later' && (
            <label className="field"><span>Publish date and time</span>
            <CustomDateTime value={publishAt} onChange={setPublishAt} ariaLabel="Publish time" /></label>
          )}
        </div>
        <div className="row">
          <button type="button" className="btn primary big" disabled={busy} onClick={submitLink}>
            {busy ? 'Working…' : 'Make new AI video'}
          </button>
          <CustomFile onFiles={submitFile} buttonText="Upload reference video" disabled={busy} />
        </div>
      </div>
      <RouteSelector notify={notify} />
      {result?.item && (
        <div className="card">
          <strong>{result.post?.title || 'Reference video'}</strong>
          <Stepper current={stageStep(result.item.stage)} done={result.item.stage === 'uploaded'} />
          <p className="muted">Stage: {stageLabel(result.item.stage)}
            {result.item.reason ? ` — ${result.item.reason}` : ''}</p>
          <button type="button" className="btn" onClick={goQueue}>Open queue</button>
        </div>
      )}
    </section>
  );
}

function AccountsPage({ notify, goQueue }) {
  const savedWork = useRef(readSaved(ACCOUNTS_KEY, {
    link: '', sourceId: '', selected: [], selectAll: false, sort: 'all',
    search: '', stateFilter: 'all', perDay: 2, startDate: '', time: '19:00',
    timezone: 'Asia/Karachi'
  })).current;
  const [link, setLink] = useState(savedWork.link || '');
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState([]);
  const [source, setSource] = useState(null);
  const [posts, setPosts] = useState([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState(() => new Set(savedWork.selected || []));
  const [selectAll, setSelectAll] = useState(Boolean(savedWork.selectAll));
  const [sort, setSort] = useState(savedWork.sort || 'all');
  const [search, setSearch] = useState(savedWork.search || '');
  const [stateFilter, setStateFilter] = useState(savedWork.stateFilter || 'all');
  const [counts, setCounts] = useState(null);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [preview, setPreview] = useState(null);
  const [perDay, setPerDay] = useState(savedWork.perDay || 2);
  const [startDate, setStartDate] = useState(savedWork.startDate || '');
  const [time, setTime] = useState(savedWork.time || '19:00');
  const [timezone, setTimezone] = useState(savedWork.timezone || 'Asia/Karachi');

  const loadSources = useCallback(async () => {
    const data = await api('/api/watcher');
    setSources(data.sources || []);
    return data.sources || [];
  }, []);
  useEffect(() => {
    // Restore the account that was open before a reload, with its saved
    // sort/search/filter/selection. Selection ids are pruned to videos
    // that still exist in the loaded list.
    loadSources().then(async list => {
      const item = list.find(entry => entry.id === savedWork.sourceId);
      if (!item) return;
      setSource(item);
      const data = await loadPosts(item.id, {
        sort: savedWork.sort || 'all', search: savedWork.search || '',
        state: savedWork.stateFilter || 'all'
      }).catch(() => null);
      if (data && !savedWork.selectAll) {
        const existing = new Set((data.posts || []).map(post => post.id));
        setSelected(current => new Set([...current].filter(id => existing.has(id))));
      }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    writeSaved(ACCOUNTS_KEY, {
      link, sourceId: source?.id || savedWork.sourceId || '',
      selected: [...selected], selectAll, sort, search, stateFilter,
      perDay, startDate, time, timezone
    });
  }, [link, source, selected, selectAll, sort, search, stateFilter,
    perDay, startDate, time, timezone]);

  const loadPosts = useCallback(async (sourceId, options = {}) => {
    const { sort: nextSort = 'all', search: nextSearch = '', state: nextState = 'all', offset = 0 } = options;
    setLoadingPosts(true);
    try {
      const query = new URLSearchParams({
        sourceId, sort: nextSort, state: nextState, limit: '100', offset: String(offset)
      });
      if (nextSearch.trim()) query.set('search', nextSearch.trim());
      const data = await api(`/api/source-posts?${query}`);
      setPosts(current => (offset ? [...current, ...data.posts] : data.posts));
      setTotal(data.total);
      setCounts(data.counts || null);
      return data;
    } finally { setLoadingPosts(false); }
  }, []);
  const reload = (patch = {}) => {
    if (!source) return;
    loadPosts(source.id, { sort, search, state: stateFilter, ...patch })
      .catch(error => notify(error.message, 'error'));
  };

  const fetchAccount = async () => {
    if (!link.trim()) return notify('Paste an account link.', 'error');
    setBusy(true);
    try {
      const data = await api('/api/channels/load', { method: 'POST', body: { url: link.trim() } });
      setSource(data.source);
      setSelected(new Set()); setSelectAll(false);
      setSort('all'); setSearch(''); setStateFilter('all');
      await loadSources();
      await loadPosts(data.source.id);
      notify(data.note || `Loaded ${data.total} videos.`);
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };
  const openSource = async item => {
    setSource(item);
    setSelected(new Set()); setSelectAll(false);
    setSort('all'); setSearch(''); setStateFilter('all');
    try { await loadPosts(item.id); } catch (error) { notify(error.message, 'error'); }
  };
  const toggle = id => { setSelected(current => {
    const next = new Set(selectAll ? posts.map(post => post.id) : current);
    setSelectAll(false);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }); };
  const createPlan = async useAll => {
    if (!source) return;
    if (!useAll && !selected.size) return notify('Select videos first, or use all.', 'error');
    setBusy(true);
    try {
      const data = await api(`/api/sources/${encodeURIComponent(source.id)}/schedule-plan`, {
        method: 'POST',
        body: { postIds: useAll ? [] : [...selected], perDay, startDate, times: [time], timezone }
      });
      notify(data.note);
      goQueue();
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };

  const selectedCount = selectAll ? (counts?.all ?? total) : selected.size;
  return (
    <section className="page">
      <PageHead title="Accounts"
        intro="Step 1: paste any account link. The system loads all its videos and saves them here. Then select videos and schedule them." />
      <Stepper current={source ? 2 : 1} />
      <div className="card">
        <h2>1. Load videos from an account</h2>
        <label className="field"><span>Account link</span>
          <small>TikTok, YouTube, Instagram or Facebook profile link</small>
          <input value={link} onChange={event => setLink(event.target.value)}
            placeholder="https://www.tiktok.com/@username"
            onKeyDown={event => event.key === 'Enter' && fetchAccount()} />
        </label>
        <div className="row wrap">
          <button type="button" className="btn primary big" disabled={busy} onClick={fetchAccount}>
            {busy ? 'Fetching all videos…' : 'Fetch all videos'}
          </button>
        </div>
        {sources.length > 0 && (
          <>
            <p className="muted"><strong>Saved accounts</strong> — open one to see its videos:</p>
            <div className="row wrap">
              {sources.map(item => (
                <button key={item.id} type="button"
                  className={`btn ${source?.id === item.id ? 'primary' : ''}`}
                  onClick={() => openSource(item)}>
                  {item.platform}: {item.handle || item.name || item.accountId}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {!source && (
        <div className="empty">
          <strong>No account open yet</strong>
          <p>Paste an account link above and press “Fetch all videos”, or open a saved account.</p>
        </div>
      )}

      {source && (
        <>
          <div className="card">
            <h2>2. Saved videos</h2>
            <p>
              <strong>{counts ? counts.all : total} saved videos</strong>
              {counts && <span className="muted">
                {' '}· {counts.new} new · {counts.queued} queued · {counts.done} done · showing {total}
              </span>}
            </p>
            <div className="toolbar-grid">
              <label className="field"><span>Search saved videos</span>
                <input value={search} placeholder="Type a title word, press Enter"
                  onChange={event => setSearch(event.target.value)}
                  onKeyDown={event => event.key === 'Enter' && reload({ search })} />
              </label>
              <label className="field"><span>Sort videos by</span>
                <CustomSelect value={sort} ariaLabel="Sort videos" options={[
                  { value: 'all', label: 'All' }, { value: 'newest', label: 'Newest' },
                  { value: 'oldest', label: 'Oldest' }, { value: 'views', label: 'Most viewed' },
                  { value: 'least_views', label: 'Least viewed' }, { value: 'most_liked', label: 'Most liked' },
                  { value: 'longest', label: 'Longest' }, { value: 'shortest', label: 'Shortest' }
                ]} onChange={value => { setSort(value); reload({ sort: value }); }} />
              </label>
              <label className="field"><span>Show</span>
                <CustomSelect value={stateFilter} ariaLabel="Filter by state" options={[
                  { value: 'all', label: 'All states' }, { value: 'new', label: 'New only' },
                  { value: 'queued', label: 'Queued only' }, { value: 'done', label: 'Done only' }
                ]} onChange={value => { setStateFilter(value); reload({ state: value }); }} />
              </label>
            </div>
            <div className="row wrap">
              <button type="button" className="btn" onClick={() => reload({ search })}>Search</button>
              <button type="button" className="btn" disabled={busy} onClick={async () => {
                setBusy(true);
                try {
                  const data = await api(`/api/sources/${encodeURIComponent(source.id)}/check`, { method: 'POST', body: {} });
                  notify(data.note || 'Checked for new videos.');
                  reload();
                } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
              }}>Check for new videos</button>
            </div>
          </div>

          {loadingPosts && <p className="muted">Loading saved videos…</p>}
          {!loadingPosts && !posts.length && (
            <div className="empty">
              <strong>No saved videos match</strong>
              <p>Clear the search and filters, or check for new videos.</p>
              <button type="button" className="btn" onClick={() => {
                setSearch(''); setStateFilter('all'); setSort('all');
                reload({ search: '', state: 'all', sort: 'all' });
              }}>Show all saved videos</button>
            </div>
          )}
          <div className="video-grid">
            {posts.map(post => (
              <VideoCard key={post.id} post={post} selected={selectAll || selected.has(post.id)}
                onToggle={toggle} onPreview={setPreview} />
            ))}
          </div>
          {posts.length < total && (
            <button type="button" className="btn"
              onClick={() => loadPosts(source.id, { sort, search, state: stateFilter, offset: posts.length })}>
              Load more videos ({posts.length} of {total} shown)
            </button>
          )}

          <div className="select-bar">
            <strong>{selectedCount} selected</strong>
            <button type="button" className="btn" onClick={() => {
              setSelectAll(false); setSelected(new Set(posts.map(post => post.id)));
            }}>Select shown</button>
            <button type="button" className="btn" onClick={() => setSelectAll(true)}>Select all</button>
            <button type="button" className="btn" onClick={() => {
              setSelectAll(false); setSelected(new Set());
            }}>Select none</button>
          </div>

          <div className="card">
            <h2>3. Schedule the selected videos</h2>
            <p className="muted">
              Each selected video is recreated as a new original video, copyright tested,
              then uploaded at its scheduled time. Oldest videos go first.
            </p>
            <div className="plan-grid">
              <label className="field"><span>Posts per day</span>
                <CustomNumber value={perDay} min={1} max={10} onChange={setPerDay} ariaLabel="Posts per day" /></label>
              <label className="field"><span>Start date</span>
                <CustomDate value={startDate} onChange={setStartDate} ariaLabel="Start date" /></label>
              <label className="field"><span>First post time</span>
                <CustomTime value={time} onChange={setTime} ariaLabel="First post time" /></label>
              <label className="field"><span>Timezone</span>
                <input value={timezone} onChange={event => setTimezone(event.target.value)} /></label>
            </div>
            <div className="row wrap">
              <button type="button" className="btn primary big" disabled={busy || !selectedCount}
                onClick={() => createPlan(selectAll)}>
                {selectedCount
                  ? `Recreate ${selectedCount} video${selectedCount === 1 ? '' : 's'} + schedule`
                  : 'Select videos first'}
              </button>
            </div>
          </div>
        </>
      )}
      <PreviewModal post={preview} onClose={() => setPreview(null)} />
    </section>
  );
}

function QueuePage({ notify, refreshKey = 0 }) {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [paused, setPaused] = useState(false);
  const [queueInfo, setQueueInfo] = useState({});
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);

  const load = useCallback(async () => {
    const data = await api('/api/queue');
    setItems(data.items || []);
    setCounts(data.counts || {});
    setPaused(Boolean(data.paused));
    setQueueInfo(data);
  }, []);
  // Loads once on first visit; tab returns keep the loaded list.
  // refreshKey only changes after an action that adds queue items.
  useEffect(() => { load().catch(error => notify(error.message, 'error')); }, [load, notify, refreshKey]);

  const act = async (path, body = {}) => {
    setBusy(true);
    try {
      const data = await api(path, { method: 'POST', body });
      notify(data.note || 'Done.');
      await load();
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <section className="page">
      <PageHead title="Queue"
        intro="Every video being made, tested, scheduled and uploaded. Each row shows its stage and what happens next." />
      <div className="card">
        <Stepper current={items.length ? 3 : 1} />
        <p className="muted">
          Generate with: {queueInfo.generationRoute?.label || 'Muse extension'}
          {queueInfo.nextUploadAt ? ` · Next upload ${fmtDate(queueInfo.nextUploadAt)}` : ''}
          {queueInfo.uploaded ? ` · ${queueInfo.uploaded} uploaded` : ''}
        </p>
        {queueInfo.blockers?.length > 0 && (
          <div className="row wrap">{queueInfo.blockers.map(text => (
            <span key={text} className="pill warn">{text}</span>))}</div>
        )}
        <div className="row wrap">
          <strong>{items.length} in queue</strong>
          {Object.entries(counts).filter(([, count]) => count > 0).map(([stage, count]) => (
            <span key={stage} className="pill">{stageLabel(stage)}: {count}</span>
          ))}
        </div>
        <div className="row wrap">
          <button type="button" className="btn primary" disabled={busy}
            onClick={() => act('/api/queue/run-now', { maxItems: 5 })}>Run now</button>
          {paused
            ? <button type="button" className="btn" disabled={busy} onClick={() => act('/api/management/resume')}>Resume</button>
            : <button type="button" className="btn" disabled={busy} onClick={() => act('/api/management/pause')}>Pause</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => load()}>Refresh</button>
        </div>
      </div>
      <div className="queue-list">
        {items.map(item => (
          <article key={item.id} className="queue-row">
            <button type="button" className="queue-thumb" onClick={() => setPreview(item)} aria-label="Preview">
              {item.thumbnailUrl
                ? <img src={item.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                : <span>▶</span>}
            </button>
            <div className="queue-meta">
              <strong>{item.generatedSeo?.title || item.sourceTitle || 'Video'}</strong>
              <span className="queue-stage">
                {stagePlain(item.stage)}
                {item.scheduledAt || item.plannedPublishAt
                  ? ` · ${item.stage === 'uploaded' ? 'Uploaded' : 'Uploads'} ${fmtDate(item.scheduledAt || item.plannedPublishAt)}` : ''}
              </span>
              <Stepper current={stageStep(item.stage)} done={item.stage === 'uploaded'} />
              <span className="row wrap">
                {item.copyright?.score !== null && item.copyright?.score !== undefined
                  ? <span className={`pill ${item.copyright.passed ? 'ok-pill' : 'warn'}`}>
                      Copyright test: risk {item.copyright.score}/100 ({item.copyright.level})
                      {item.copyright.passed ? ' · passed' : ' · held'}
                    </span>
                  : <span className="pill">Copyright test: pending</span>}
              </span>
              <span className="queue-next">Next: {stageNext(item, queueInfo.blockers)}</span>
              {item.youtubeUrl && <a href={item.youtubeUrl} target="_blank" rel="noreferrer">Watch on YouTube</a>}
            </div>
            {['failed', 'held'].includes(item.stage) && (
              <button type="button" className="btn" disabled={busy}
                onClick={() => act(`/api/management/items/${encodeURIComponent(item.id)}/retry`)}>Retry</button>
            )}
          </article>
        ))}
        {!items.length && (
          <div className="empty">
            <strong>Queue is empty</strong>
            <p>Load an account in Accounts and schedule videos, or give one reference video in Create.</p>
          </div>
        )}
      </div>
      <PreviewModal post={preview} onClose={() => setPreview(null)} />
    </section>
  );
}

const SECRET_GROUPS = [
  ['AI video provider (optional)', [
    ['AI_VIDEO_API_KEY', 'AI video key'], ['AI_VIDEO_BASE_URL', 'AI video base URL (custom/Kling)']
  ]],
  ['AI script', [['AI_API_KEY', 'AI API key']]],
  ['Storage', [
    ['CLOUDINARY_CLOUD_NAME', 'Cloudinary cloud name'],
    ['CLOUDINARY_API_KEY', 'Cloudinary API key'],
    ['CLOUDINARY_API_SECRET', 'Cloudinary API secret']
  ]],
  ['YouTube', [
    ['GOOGLE_CLIENT_ID', 'Google client ID'], ['GOOGLE_CLIENT_SECRET', 'Google client secret'],
    ['YOUTUBE_API_KEY', 'YouTube API key']
  ]],
  ['Render worker (optional)', [
    ['RENDER_WORKER_URL', 'Render worker URL'], ['RENDER_WORKER_SECRET', 'Render worker secret']
  ]]
];

function SetupPage({ notify }) {
  const [youtube, setYoutube] = useState(null);
  const [secrets, setSecrets] = useState([]);
  const [values, setValues] = useState({});
  const [settings, setSettings] = useState({});
  const [extension, setExtension] = useState(null);
  const [newToken, setNewToken] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [yt, secretData, dashboard, ext] = await Promise.all([
      api('/api/youtube/status'), api('/api/secrets'),
      api('/api/dashboard'), api('/api/extension/status')
    ]);
    setYoutube(yt);
    setSecrets(secretData.secrets || []);
    setSettings(dashboard.settings || {});
    setExtension(ext);
  }, []);
  // Loads once on first visit; tab returns keep the loaded list.
  // refreshKey only changes after an action that adds queue items.
  useEffect(() => { load().catch(error => notify(error.message, 'error')); }, [load, notify, refreshKey]);

  const connect = async () => {
    try {
      const data = await api('/api/youtube/connect');
      window.location.href = data.url;
    } catch (error) { notify(error.message, 'error'); }
  };
  const saveSecret = async key => {
    if (!values[key]) return notify('Enter a value first.', 'error');
    setBusy(true);
    try {
      const data = await api(`/api/secrets/${key}`, { method: 'PUT', body: { value: values[key], confirm: true } });
      setSecrets(data.secrets || []);
      setValues(current => ({ ...current, [key]: '' }));
      notify('Saved.');
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };
  const saveProvider = async patch => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: {
          generationRoute: next.aiVideoProvider ? 'ai_api' : (next.generationRoute || 'extension'),
          aiVideoProvider: next.aiVideoProvider || '', aiVideoModel: next.aiVideoModel || ''
        }
      });
      notify('Saved.');
    } catch (error) { notify(error.message, 'error'); }
  };
  const createToken = async () => {
    setBusy(true);
    try {
      const data = await api('/api/extension/token', { method: 'POST', body: {} });
      setNewToken(data.token);
      await load();
      notify('Token created. Copy it now.');
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };
  const revokeToken = async () => {
    if (!await confirmDialog('Revoke the extension token?')) return;
    try {
      await api('/api/extension/token', { method: 'DELETE', body: {} });
      setNewToken('');
      await load();
      notify('Token revoked.');
    } catch (error) { notify(error.message, 'error'); }
  };
  const secretState = key => secrets.find(entry => entry.key === key);

  return (
    <section className="page">
      <PageHead title="Setup"
        intro="Do these two things once: connect your YouTube channel, and connect the Muse extension (or add an AI API key). After that the system runs itself." />
      <div className={`check-item ${youtube?.connected ? 'done' : 'todo'}`}>
        <span className="check-mark">{youtube?.connected ? '✓' : '1'}</span>
        <div className="check-body">
        <h2>YouTube channel — {youtube?.connected
          ? <span className="status-done">Done</span>
          : <span className="status-todo">Not done</span>}</h2>
        {youtube?.connected
          ? <p className="muted">Connected: {youtube.channel?.channelTitle || 'channel'}
              {youtube.channel?.channelHandle ? ` (${youtube.channel.channelHandle})` : ''}</p>
          : <p className="muted">Videos cannot upload until the channel is connected.</p>}
        {!youtube?.connected && youtube?.config && !youtube.config.ready && (
          <>
            <p className="muted">One-time Google setup first, then Connect works:</p>
            <ol className="steps">
              <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Console → Credentials</a> and create a project if asked.</li>
              <li>Enable <strong>YouTube Data API v3</strong> for that project.</li>
              <li>In <strong>OAuth consent screen</strong>, choose External, fill the app name and your email, and add your own Google account under <strong>Test users</strong> (without this, Google blocks the connection).</li>
              <li>Create an <strong>OAuth client ID</strong> (type: Web application) and add this exact redirect URI:</li>
            </ol>
            <label className="field"><span>Redirect URI (copy exactly)</span>
              <input readOnly value={youtube.config.redirectUri || ''} onFocus={event => event.target.select()} /></label>
            <ol className="steps" start="5">
              <li>Paste the client ID and client secret in the YouTube section below and save both.</li>
              <li>Then click Connect YouTube and approve your channel.</li>
            </ol>
          </>
        )}
        <button type="button" className="btn primary" onClick={connect}
          disabled={!youtube?.connected && youtube?.config && !youtube.config.ready}>
          Connect YouTube
        </button>
        {!youtube?.connected && youtube?.config && !youtube.config.ready && (
          <p className="muted">Connect unlocks after the client ID and secret are saved below.</p>
        )}
        </div>
      </div>

      <div className={`check-item ${extension?.connected ? 'done' : 'todo'}`}>
        <span className="check-mark">{extension?.connected ? '✓' : '2'}</span>
        <div className="check-body">
        <h2>Muse extension — {extension?.connected
          ? <span className="status-done">Done</span>
          : <span className="status-todo">Not done</span>}</h2>
        <p className="muted">
          Muse generates the new videos through the Chrome extension.
          {extension?.connected
            ? ` Connected. ${extension.pending} job(s) waiting.`
            : ' Not connected yet.'}
        </p>
        <ol className="steps">
          <li>Download the extension folder from the repo (<code>extension/</code>).</li>
          <li>Open <code>chrome://extensions</code>, turn on Developer mode.</li>
          <li>Click “Load unpacked” and choose the <code>extension</code> folder.</li>
          <li>Create a token below, paste it in the extension with this site URL.</li>
        </ol>
        {newToken && (
          <label className="field"><span>Extension token (shown once)</span>
            <input readOnly value={newToken} onFocus={event => event.target.select()} /></label>
        )}
        <div className="row wrap">
          <button type="button" className="btn primary" disabled={busy} onClick={createToken}>
            {extension?.connected ? 'Create new token' : 'Create token'}
          </button>
          {extension?.connected && (
            <button type="button" className="btn" disabled={busy} onClick={revokeToken}>Revoke token</button>
          )}
        </div>
        </div>
      </div>

      <RouteSelector notify={notify} />
      <div className="card">
        <h2>AI video provider</h2>
        <p className="muted">Only for the AI API route. Muse extension needs no key.</p>
        <div className="toolbar-grid">
          <label className="field"><span>AI video provider</span>
          <CustomSelect value={settings.aiVideoProvider || ''} ariaLabel="AI video provider"
            onChange={value => saveProvider({ aiVideoProvider: value })} options={[
              { value: '', label: 'Choose provider' }, { value: 'runway', label: 'Runway' },
              { value: 'luma', label: 'Luma' }, { value: 'kling', label: 'Kling' },
              { value: 'custom', label: 'Custom endpoint' }
            ]} /></label>
          <label className="field"><span>Model (optional)</span>
          <input value={settings.aiVideoModel || ''} placeholder="Model name"
            onChange={event => setSettings(current => ({ ...current, aiVideoModel: event.target.value }))}
            onBlur={() => saveProvider({})} /></label>
        </div>
      </div>

      {SECRET_GROUPS.map(([group, keys]) => (
        <div className="card" key={group}>
          <h2>{group}</h2>
          {keys.map(([key, label]) => (
            <div className="row grow" key={key}>
              <label className="field grow">
                <span>{label} {secretState(key)?.configured ? '· saved' : '· not set'}</span>
                <input type="password" value={values[key] || ''} autoComplete="off"
                  onChange={event => setValues(current => ({ ...current, [key]: event.target.value }))} />
              </label>
              <button type="button" className="btn" disabled={busy} onClick={() => saveSecret(key)}>Save</button>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

function SettingsPage({ notify, user, onLogout }) {
  const [settings, setSettings] = useState(null);
  useEffect(() => {
    api('/api/dashboard').then(data => setSettings(data.settings || {}))
      .catch(error => notify(error.message, 'error'));
  }, [notify]);
  const save = async patch => {
    setSettings(current => ({ ...current, ...patch }));
    try {
      await api('/api/settings', { method: 'PUT', body: patch });
      notify('Saved.');
    } catch (error) { notify(error.message, 'error'); }
  };
  if (!settings) return <section className="page"><h1>Settings</h1><p className="muted">Loading…</p></section>;
  return (
    <section className="page">
      <PageHead title="Settings"
        intro="Default posting times. A schedule plan on the Accounts page can use different times." />
      <div className="card">
        <div className="plan-grid">
          <label className="field"><span>Posts per day</span>
            <CustomNumber value={settings.postsPerDay || 1} min={1} max={6} ariaLabel="Posts per day"
              onChange={value => save({ postsPerDay: value })} /></label>
          <label className="field"><span>Daily time</span>
            <CustomTime value={settings.dailyTime || '19:00'} ariaLabel="Daily time"
              onChange={value => save({ dailyTime: value })} /></label>
          <label className="field"><span>Timezone</span>
            <input value={settings.timezone || ''}
              onChange={event => setSettings({ ...settings, timezone: event.target.value })}
              onBlur={() => save({ timezone: settings.timezone })} /></label>
          <label className="field"><span>AI script provider</span>
            <CustomSelect value={settings.aiProvider || 'template'} ariaLabel="AI script provider"
              onChange={value => save({ aiProvider: value })} options={[
                { value: 'template', label: 'Template (Muse extension)' },
                { value: 'openai', label: 'OpenAI' }, { value: 'gemini', label: 'Gemini' },
                { value: 'custom', label: 'Custom' }
              ]} /></label>
          <label className="field"><span>AI model</span>
            <input value={settings.aiModel || ''} placeholder="Model name"
              onChange={event => setSettings({ ...settings, aiModel: event.target.value })}
              onBlur={() => save({ aiModel: settings.aiModel })} /></label>
        </div>
        <CustomCheckbox checked={settings.watcherRequireFactCheck !== false}
          label="Fact-check gate (2 sources before posting)"
          onChange={value => save({ watcherRequireFactCheck: value })} />
      </div>
      <div className="card">
        <p className="muted">Signed in as {user?.email}</p>
        <button type="button" className="btn" onClick={onLogout}>Log out</button>
      </div>
    </section>
  );
}

function AuthPage({ notify, onDone }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const data = await api(`/api/auth/${mode}`, { method: 'POST', body: { name, email, password } });
      onDone(data.user);
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <main className="auth">
      <div className="card auth-card">
        <h1>Shorts Factory</h1>
        <p className="muted">Reference video in. New AI video out. Posted for you.</p>
        {mode === 'signup' && (
          <label className="field"><span>Name</span>
            <input value={name} onChange={event => setName(event.target.value)} /></label>
        )}
        <label className="field"><span>Email</span>
          <input value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" /></label>
        <label className="field"><span>Password</span>
          <input type="password" value={password} autoComplete="current-password"
            onChange={event => setPassword(event.target.value)}
            onKeyDown={event => event.key === 'Enter' && submit()} /></label>
        <button type="button" className="btn primary" disabled={busy} onClick={submit}>
          {mode === 'login' ? 'Log in' : 'Create account'}
        </button>
        <button type="button" className="btn ghost"
          onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? 'New here? Create account' : 'Already have an account? Log in'}
        </button>
      </div>
    </main>
  );
}

function App() {
  const [user, setUser] = useState(undefined);
  const [view, setViewState] = useState(viewFromHash);
  // Pages stay mounted once visited (hidden, not unmounted), so switching
  // tabs never throws away loaded videos, selections or form input.
  const [visited, setVisited] = useState(() => new Set([viewFromHash()]));
  const [queueRefresh, setQueueRefresh] = useState(0);
  const setView = useCallback(next => {
    setVisited(current => new Set(current).add(next));
    setViewState(next);
    if (window.location.hash !== `#${next}`) window.location.hash = next;
  }, []);
  useEffect(() => {
    const onHash = () => {
      const next = viewFromHash();
      setVisited(current => new Set(current).add(next));
      setViewState(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const goQueue = useCallback(() => {
    setQueueRefresh(current => current + 1);
    setView('queue');
  }, [setView]);
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);
  const notify = useCallback((text, kind = 'ok') => {
    const id = ++toastId.current;
    const ms = kind === 'error' ? 7000 : 4000;
    setToasts(current => [...current.slice(-3), { id, text, kind, ms }]);
    setTimeout(() => setToasts(current => current.filter(toast => toast.id !== id)), ms);
  }, []);

  useEffect(() => {
    api('/api/auth/me').then(data => setUser(data.user)).catch(() => setUser(null));
  }, []);
  const logout = async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* already out */ }
    setUser(null);
  };

  if (user === undefined) return <main className="auth"><p className="muted">Loading…</p></main>;
  if (!user) {
    return (<><AuthPage notify={notify} onDone={setUser} /><Toasts toasts={toasts} /><DialogHost /></>);
  }
  return (
    <div className="shell">
      <header className="topbar">
        <strong className="brand">Shorts Factory</strong>
        <nav aria-label="Main">
          {VIEWS.map(([id, label, sub]) => (
            <button key={id} type="button" className={view === id ? 'nav active' : 'nav'}
              onClick={() => setView(id)}><strong>{label}</strong><small>{sub}</small></button>
          ))}
        </nav>
      </header>
      <main className="content">
        {visited.has('accounts') && (
          <div className={view === 'accounts' ? '' : 'page-hidden'}>
            <AccountsPage notify={notify} goQueue={goQueue} />
          </div>
        )}
        {visited.has('create') && (
          <div className={view === 'create' ? '' : 'page-hidden'}>
            <CreatePage notify={notify} goQueue={goQueue} />
          </div>
        )}
        {visited.has('queue') && (
          <div className={view === 'queue' ? '' : 'page-hidden'}>
            <QueuePage notify={notify} refreshKey={queueRefresh} />
          </div>
        )}
        {visited.has('setup') && (
          <div className={view === 'setup' ? '' : 'page-hidden'}>
            <SetupPage notify={notify} />
          </div>
        )}
        {visited.has('settings') && (
          <div className={view === 'settings' ? '' : 'page-hidden'}>
            <SettingsPage notify={notify} user={user} onLogout={logout} />
          </div>
        )}
      </main>
      <nav className="bottom-nav" aria-label="Main">
        {VIEWS.map(([id, label, sub]) => (
          <button key={id} type="button" className={view === id ? 'active' : ''}
            onClick={() => setView(id)}><strong>{label}</strong><small>{sub}</small></button>
        ))}
      </nav>
      <Toasts toasts={toasts} />
      <DialogHost />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
