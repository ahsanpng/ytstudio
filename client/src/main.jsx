// Shorts Factory — dead-simple wizard interface.
// Three tabs only: Make Videos (numbered steps), My Queue, Setup.
// All logic lives in the backend; this file only renders and sends input.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import {
  CustomCheckbox, CustomDate, CustomFile, CustomNumber, CustomSelect,
  CustomTime, DialogHost, confirmDialog
} from './controls.jsx';

const TABS = [
  ['make', 'Make Videos'],
  ['queue', 'My Queue'],
  ['setup', 'Setup']
];
const TAB_IDS = TABS.map(([id]) => id);
// Old links still land somewhere sensible.
const LEGACY = { accounts: 'make', create: 'make', settings: 'setup' };
const tabFromHash = () => {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (TAB_IDS.includes(hash)) return hash;
  if (LEGACY[hash]) return LEGACY[hash];
  return 'make';
};

// Work survives tab switches (pages stay mounted, hidden) and reloads
// (key form/selection state in localStorage, ids re-validated on load).
const WIZARD_KEY = 'ytstudio.wizard.v2';
const readSaved = (key, fallback) => {
  try { return { ...fallback, ...(JSON.parse(localStorage.getItem(key)) || {}) }; }
  catch { return fallback; }
};
const writeSaved = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* blocked */ }
};

const fmtDate = value => value ? new Date(value).toLocaleString('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
}) : '';
const fmtDay = value => value ? new Date(value).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric'
}) : '';
const fmtViews = value => {
  const n = Number(value) || 0;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M views`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K views`;
  return n ? `${n} views` : 'No view count';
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
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
        {embed
          ? <iframe title="Video preview" src={embed} allow="autoplay; encrypted-media" allowFullScreen />
          : post.thumbnailUrl
            ? <img className="modal-img" src={post.thumbnailUrl} alt="" referrerPolicy="no-referrer" />
            : <p className="hint">No preview for this video.</p>}
        {url && <a className="btn" href={url} target="_blank" rel="noreferrer">Open original post</a>}
      </div>
    </div>
  );
}

// One numbered wizard step. Only the next step is highlighted.
function Step({ number, title, state, children }) {
  return (
    <section className={`step-card ${state}`} aria-label={`Step ${number}: ${title}`}>
      <div className="step-head">
        <span className="step-number">{state === 'done' ? '✓' : number}</span>
        <h2>{title}</h2>
        {state === 'current' && <span className="badge now">Do this now</span>}
        {state === 'done' && <span className="badge done">Done</span>}
      </div>
      {children}
    </section>
  );
}

function MakeVideos({ notify, goQueue }) {
  const saved = useRef(readSaved(WIZARD_KEY, {
    link: '', sourceId: '', selected: [], selectAll: false, sort: 'newest',
    search: '', perDay: 1, startDate: '', time: '19:00', timezone: 'Asia/Karachi',
    route: 'extension', refLink: '', scheduleTouched: false
  })).current;
  const [link, setLink] = useState(saved.link || '');
  const [sources, setSources] = useState([]);
  const [source, setSource] = useState(null);
  const [posts, setPosts] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState(null);
  const [selected, setSelected] = useState(() => new Set(saved.selected || []));
  const [selectAll, setSelectAll] = useState(Boolean(saved.selectAll));
  const [sort, setSort] = useState(saved.sort || 'newest');
  const [search, setSearch] = useState(saved.search || '');
  const [perDay, setPerDay] = useState(saved.perDay || 1);
  const [startDate, setStartDate] = useState(saved.startDate || '');
  const [time, setTime] = useState(saved.time || '19:00');
  const [timezone, setTimezone] = useState(saved.timezone || 'Asia/Karachi');
  const [route, setRoute] = useState(saved.route === 'ai_api' ? 'ai_api' : 'extension');
  const [scheduleTouched, setScheduleTouched] = useState(Boolean(saved.scheduleTouched));
  const [refLink, setRefLink] = useState(saved.refLink || '');
  const [busy, setBusy] = useState('');
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [preview, setPreview] = useState(null);
  const [started, setStarted] = useState(null);
  const [fullAuto, setFullAuto] = useState([]);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    writeSaved(WIZARD_KEY, {
      link, sourceId: source?.id || saved.sourceId || '', selected: [...selected],
      selectAll, sort, search, perDay, startDate, time, timezone, route,
      refLink, scheduleTouched
    });
  }, [link, source, selected, selectAll, sort, search, perDay, startDate,
    time, timezone, route, refLink, scheduleTouched]);

  const loadPosts = useCallback(async (sourceId, options = {}) => {
    const { sort: s = 'newest', search: q = '', offset = 0 } = options;
    setLoadingPosts(true);
    try {
      const query = new URLSearchParams({
        sourceId, sort: s, state: 'all', limit: '100', offset: String(offset)
      });
      if (q.trim()) query.set('search', q.trim());
      const data = await api(`/api/source-posts?${query}`);
      setPosts(current => (offset ? [...current, ...(data.posts || [])] : (data.posts || [])));
      setTotal(data.total || 0);
      setCounts(data.counts || null);
      return data;
    } finally { setLoadingPosts(false); }
  }, []);
  const loadSources = useCallback(async () => {
    const data = await api('/api/watcher');
    setSources(data.sources || []);
    return data.sources || [];
  }, []);

  const loadFullAuto = useCallback(async () => {
    const data = await api('/api/full-auto');
    setFullAuto(data.accounts || []);
    return data.accounts || [];
  }, []);
  useEffect(() => { loadFullAuto().catch(() => {}); }, [loadFullAuto]);

  // Restore the open account + selection after a reload.
  useEffect(() => {
    loadSources().then(async list => {
      const item = list.find(entry => entry.id === saved.sourceId);
      if (!item) return;
      setSource(item);
      const data = await loadPosts(item.id, { sort: saved.sort || 'newest', search: saved.search || '' })
        .catch(() => null);
      if (data && !saved.selectAll) {
        const existing = new Set((data.posts || []).map(post => post.id));
        setSelected(current => new Set([...current].filter(id => existing.has(id))));
      }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reload = (patch = {}) => {
    if (!source) return;
    loadPosts(source.id, { sort, search, ...patch })
      .catch(error => notify(error.message, 'error'));
  };

  const loadAccount = async () => {
    if (!link.trim()) return notify('Paste an account link first.', 'error');
    setBusy('load');
    try {
      const data = await api('/api/channels/load', { method: 'POST', body: { url: link.trim() } });
      setSource(data.source);
      setSelected(new Set()); setSelectAll(false); setStarted(null);
      setSort('newest'); setSearch('');
      await loadSources();
      await loadPosts(data.source.id, { sort: 'newest' });
      notify(data.note || `Loaded ${data.total} videos.`);
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(''); }
  };
  const openSource = async item => {
    setSource(item);
    setSelected(new Set()); setSelectAll(false); setStarted(null);
    setSort('newest'); setSearch('');
    try { await loadPosts(item.id, { sort: 'newest' }); }
    catch (error) { notify(error.message, 'error'); }
  };
  const toggle = id => {
    setSelected(current => {
      const next = new Set(selectAll ? posts.map(post => post.id) : current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setSelectAll(false);
  };

  const saveRoute = async nextRoute => {
    setRoute(nextRoute);
    setScheduleTouched(true);
    try {
      const dashboard = await api('/api/dashboard').catch(() => ({}));
      const settings = dashboard.settings || {};
      await api('/api/settings', {
        method: 'PUT',
        body: {
          generationRoute: nextRoute,
          aiVideoProvider: settings.aiVideoProvider || '',
          aiVideoModel: settings.aiVideoModel || ''
        }
      });
    } catch (error) { notify(error.message, 'error'); }
  };

  const selectedCount = selectAll ? (counts?.all ?? total) : selected.size;
  const start = async () => {
    if (!source || !selectedCount) return;
    setBusy('start');
    try {
      await saveRoute(route);
      const data = await api(`/api/sources/${encodeURIComponent(source.id)}/schedule-plan`, {
        method: 'POST',
        body: {
          postIds: selectAll ? [] : [...selected],
          perDay, startDate, times: [time], timezone
        }
      });
      setStarted(data.note || `${selectedCount} videos are in My Queue.`);
      notify(data.note || 'Started. See progress in My Queue.');
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(''); }
  };

  // Full Auto: one press. Backend loads, saves, queues all oldest-first,
  // copyright tests each, uploads at slot times. Nothing else to do.
  const startFullAuto = async () => {
    if (!link.trim()) return notify('Paste an account link first.', 'error');
    setBusy('fullauto');
    try {
      const data = await api('/api/full-auto/start', {
        method: 'POST',
        body: { url: link.trim(), perDay, time, timezone, route, watchNew: true }
      });
      setStarted(data.note);
      notify(data.note);
      await loadFullAuto();
      await loadSources();
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(''); }
  };
  const fullAutoAction = async (account, action, body = {}) => {
    setBusy(`fa-${account.sourceId}`);
    try {
      const data = await api(
        `/api/sources/${encodeURIComponent(account.sourceId)}/full-auto/${action}`,
        { method: 'POST', body });
      notify(data.note || 'Done.');
      await loadFullAuto();
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(''); }
  };

  const makeOne = async () => {
    if (!refLink.trim()) return notify('Paste one video link first.', 'error');
    setBusy('one');
    try {
      await saveRoute(route);
      const data = await api('/api/reference', {
        method: 'POST', body: { url: refLink.trim(), publishAt: 'now' }
      });
      setStarted(data.note || 'One video is in My Queue.');
      notify(data.note || 'Started. See progress in My Queue.');
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(''); }
  };
  const makeOneFile = async files => {
    const file = files?.[0];
    if (!file) return;
    setBusy('one');
    try {
      await saveRoute(route);
      const data = await uploadBytes(
        `/api/reference/upload?filename=${encodeURIComponent(file.name)}&publishAt=now`, file);
      setStarted(data.note || 'One video is in My Queue.');
      notify(data.note || 'Started. See progress in My Queue.');
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(''); }
  };

  const currentStep = started ? 4
    : !source ? 1
    : !selectedCount ? 2
    : scheduleTouched ? 4 : 3;
  const stepState = n => (n < currentStep || (started && n === 4) ? 'done'
    : n === currentStep ? 'current' : 'waiting');

  return (
    <section className="page">
      <h1>Make videos</h1>
      <p className="intro">
        Paste an account link and press one button. The system loads every
        video, makes new original videos, copyright tests each one, and
        uploads them on schedule. You do nothing else.
      </p>

      <section className="step-card current full-auto-box" aria-label="Full Auto">
        <div className="step-head">
          <span className="step-number">▶</span>
          <h2>Full Auto — everything automatic</h2>
          <span className="badge now">Recommended</span>
        </div>
        <label className="field">
          <span>Account link</span>
          <input value={link} onChange={event => setLink(event.target.value)}
            placeholder="https://www.tiktok.com/@username"
            onKeyDown={event => event.key === 'Enter' && startFullAuto()} />
          <small>TikTok, YouTube, Instagram or Facebook profile link. All its videos load, save and queue oldest-first.</small>
        </label>
        <div className="schedule-grid">
          <label className="field">
            <span>Videos per day</span>
            <CustomNumber value={perDay} min={1} max={10} ariaLabel="Videos per day"
              onChange={value => setPerDay(value)} />
          </label>
          <label className="field">
            <span>Upload time</span>
            <CustomTime value={time} ariaLabel="Upload time"
              onChange={value => setTime(value)} />
          </label>
          <label className="field">
            <span>Timezone</span>
            <input value={timezone} onChange={event => setTimezone(event.target.value)} />
          </label>
        </div>
        <p className="field-label">Who makes the new videos?</p>
        <div className="route-cards" role="radiogroup" aria-label="Who makes the new videos">
          <button type="button" role="radio" aria-checked={route === 'extension'}
            className={`route-card ${route === 'extension' ? 'active' : ''}`}
            onClick={() => saveRoute('extension')}>
            <strong>Muse makes it</strong>
            <span>Through the Chrome extension. No API key needed.</span>
          </button>
          <button type="button" role="radio" aria-checked={route === 'ai_api'}
            className={`route-card ${route === 'ai_api' ? 'active' : ''}`}
            onClick={() => saveRoute('ai_api')}>
            <strong>AI API makes it</strong>
            <span>Runway, Luma, Kling or a custom API. Add the key in Setup.</span>
          </button>
        </div>
        <button type="button" className="btn primary huge" disabled={busy === 'fullauto'}
          onClick={startFullAuto}>
          {busy === 'fullauto'
            ? 'Starting Full Auto… loading all videos, this can take a minute'
            : 'Start Full Auto'}
        </button>
        <small className="hint">
          New videos on this account will add to the queue automatically.
        </small>
        {fullAuto.map(account => (
          <div key={account.sourceId} className="full-auto-summary">
            <strong>{account.platform}: {account.name || account.handle}</strong>
            <div className="summary-grid">
              <span><b>{account.totalVideos}</b> videos</span>
              <span><b>{account.done}</b> done</span>
              <span><b>{account.queued}</b> in queue</span>
              <span>Next upload: <b>{account.nextUploadAt ? fmtDate(account.nextUploadAt) : '—'}</b></span>
              <span>{account.config
                ? `${account.config.perDay}/day at ${account.config.time} (${account.config.timezone})`
                : ''}</span>
              <span>{account.paused ? 'Paused' : 'Running'}</span>
            </div>
            <CustomCheckbox checked={Boolean(account.watching)}
              label="Watching this account: new videos add automatically"
              onChange={value => fullAutoAction(account, 'watch', { watchNew: value })} />
            <div className="row wrap">
              {account.paused
                ? <button type="button" className="btn primary"
                    disabled={busy === `fa-${account.sourceId}`}
                    onClick={() => fullAutoAction(account, 'resume')}>Resume Full Auto</button>
                : <button type="button" className="btn"
                    disabled={busy === `fa-${account.sourceId}`}
                    onClick={() => fullAutoAction(account, 'pause')}>Pause Full Auto</button>}
              <button type="button" className="btn" onClick={goQueue}>See progress in My Queue</button>
              <button type="button" className="btn" onClick={() => loadFullAuto().catch(() => {})}>Refresh status</button>
            </div>
          </div>
        ))}
      </section>

      <button type="button" className="btn manual-toggle" aria-expanded={manualOpen}
        onClick={() => setManualOpen(open => !open)}>
        {manualOpen ? 'Hide manual choices' : 'Choose videos myself (optional)'}
      </button>
      {manualOpen && (<>

      <Step number={1} title="Paste an account link" state={stepState(1)}>
        <label className="field">
          <span>Account link</span>
          <input value={link} onChange={event => setLink(event.target.value)}
            placeholder="https://www.tiktok.com/@username"
            onKeyDown={event => event.key === 'Enter' && loadAccount()} />
          <small>TikTok, YouTube, Instagram or Facebook profile link. All its videos load and save here.</small>
        </label>
        <button type="button" className="btn primary huge" disabled={busy === 'load'} onClick={loadAccount}>
          {busy === 'load' ? 'Loading all videos… this can take a minute' : 'Load all videos'}
        </button>
        {sources.length > 0 && (
          <div className="saved-accounts">
            <span>Your saved accounts:</span>
            <div className="row wrap">
              {sources.map(item => (
                <button key={item.id} type="button"
                  className={`btn chip ${source?.id === item.id ? 'chip-active' : ''}`}
                  onClick={() => openSource(item)}>
                  {item.platform}: {item.handle || item.name || item.accountId}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="or-box">
          <strong>Or make from one video</strong>
          <label className="field">
            <span>One video link</span>
            <input value={refLink} onChange={event => setRefLink(event.target.value)}
              placeholder="Paste one TikTok / YouTube / Instagram / Facebook video link" />
          </label>
          <div className="row wrap">
            <button type="button" className="btn" disabled={busy === 'one'} onClick={makeOne}>
              {busy === 'one' ? 'Starting…' : 'Make 1 video from this link'}
            </button>
            <CustomFile onFiles={makeOneFile} buttonText="Upload one video file" disabled={busy === 'one'} />
          </div>
          <small>It posts as soon as it is ready. Who makes it is chosen in Step 3.</small>
        </div>
      </Step>

      <Step number={2} title="Tick the videos you want" state={stepState(2)}>
        {!source && <p className="hint">Load an account in Step 1 first. Its saved videos will appear here.</p>}
        {source && (
          <>
            <p className="big-count">
              {counts ? counts.all : total} saved videos
              {counts && <span className="hint"> · {counts.new} new · {counts.queued} in queue · {counts.done} done</span>}
            </p>
            <div className="toolbar">
              <label className="field grow">
                <span>Search videos</span>
                <input value={search} placeholder="Type a word from the title, press Enter"
                  onChange={event => setSearch(event.target.value)}
                  onKeyDown={event => event.key === 'Enter' && reload({ search })} />
              </label>
              <label className="field">
                <span>Sort by</span>
                <CustomSelect value={sort} ariaLabel="Sort videos" options={[
                  { value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' },
                  { value: 'views', label: 'Most viewed' }, { value: 'least_views', label: 'Least viewed' },
                  { value: 'most_liked', label: 'Most liked' }, { value: 'longest', label: 'Longest' },
                  { value: 'shortest', label: 'Shortest' }, { value: 'all', label: 'All (load order)' }
                ]} onChange={value => { setSort(value); reload({ sort: value }); }} />
              </label>
              <button type="button" className="btn toolbar-btn" onClick={() => reload({ search })}>Search</button>
              <button type="button" className="btn toolbar-btn" disabled={busy === 'check'} onClick={async () => {
                setBusy('check');
                try {
                  const data = await api(`/api/sources/${encodeURIComponent(source.id)}/check`,
                    { method: 'POST', body: {} });
                  notify(data.note || 'Checked for new videos.');
                  reload();
                } catch (error) { notify(error.message, 'error'); } finally { setBusy(''); }
              }}>Check for new videos</button>
            </div>
            {loadingPosts && <p className="hint">Loading saved videos…</p>}
            {!loadingPosts && !posts.length && (
              <div className="empty">
                <strong>No videos match your search</strong>
                <button type="button" className="btn" onClick={() => {
                  setSearch(''); reload({ search: '' });
                }}>Show all saved videos</button>
              </div>
            )}
            <div className="video-grid">
              {posts.map(post => {
                const isSelected = selectAll || selected.has(post.id);
                return (
                  <article key={post.id} className={`video-card ${isSelected ? 'selected' : ''}`}>
                    <button type="button" className="thumb" onClick={() => setPreview(post)}
                      aria-label={`Preview ${post.title || 'video'}`}>
                      {post.thumbnailUrl
                        ? <img src={post.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                        : <span className="thumb-empty">▶</span>}
                      <span className="play">▶</span>
                    </button>
                    <div className="video-meta">
                      <strong title={post.title}>{post.title || 'Video'}</strong>
                      <span>{fmtViews(post.views ?? post.metrics?.views)}
                        {post.publishedAt ? ` · ${fmtDay(post.publishedAt)}` : ''}</span>
                      {post.savedState && post.savedState !== 'new' && (
                        <span className="badge soft">
                          {post.savedState === 'done' ? 'Already done' : 'Already in queue'}
                        </span>
                      )}
                    </div>
                    <CustomCheckbox checked={isSelected} onChange={() => toggle(post.id)}
                      label={isSelected ? 'Selected' : 'Select this video'} />
                  </article>
                );
              })}
            </div>
            {posts.length < total && (
              <button type="button" className="btn"
                onClick={() => loadPosts(source.id, { sort, search, offset: posts.length })}>
                Show more videos ({posts.length} of {total} shown)
              </button>
            )}
            <div className="select-bar">
              <strong>{selectedCount} selected</strong>
              <button type="button" className="btn" onClick={() => setSelectAll(true)}>Select all</button>
              <button type="button" className="btn" onClick={() => {
                setSelectAll(false); setSelected(new Set(posts.map(post => post.id)));
              }}>Select shown</button>
              <button type="button" className="btn" onClick={() => {
                setSelectAll(false); setSelected(new Set());
              }}>Clear</button>
            </div>
          </>
        )}
      </Step>

      <Step number={3} title="Choose schedule and who makes the videos" state={stepState(3)}>
        <div className="schedule-grid">
          <label className="field">
            <span>Videos per day</span>
            <CustomNumber value={perDay} min={1} max={10} ariaLabel="Videos per day"
              onChange={value => { setPerDay(value); setScheduleTouched(true); }} />
          </label>
          <label className="field">
            <span>Start date</span>
            <CustomDate value={startDate} ariaLabel="Start date"
              onChange={value => { setStartDate(value); setScheduleTouched(true); }} />
            <small>Leave empty to start today.</small>
          </label>
          <label className="field">
            <span>Upload time</span>
            <CustomTime value={time} ariaLabel="Upload time"
              onChange={value => { setTime(value); setScheduleTouched(true); }} />
          </label>
          <label className="field">
            <span>Timezone</span>
            <input value={timezone} onChange={event => {
              setTimezone(event.target.value); setScheduleTouched(true);
            }} />
          </label>
        </div>
        <p className="field-label">Who makes the new videos?</p>
        <div className="route-cards" role="radiogroup" aria-label="Who makes the new videos">
          <button type="button" role="radio" aria-checked={route === 'extension'}
            className={`route-card ${route === 'extension' ? 'active' : ''}`}
            onClick={() => saveRoute('extension')}>
            <strong>Muse makes it</strong>
            <span>Through the Chrome extension. No API key needed. Set it up once in Setup.</span>
          </button>
          <button type="button" role="radio" aria-checked={route === 'ai_api'}
            className={`route-card ${route === 'ai_api' ? 'active' : ''}`}
            onClick={() => saveRoute('ai_api')}>
            <strong>AI API makes it</strong>
            <span>Runway, Luma, Kling or a custom API. Add the key in Setup.</span>
          </button>
        </div>
      </Step>

      <Step number={4} title="Start" state={stepState(4)}>
        {started ? (
          <div className="success-box">
            <strong>✓ Started</strong>
            <p>{started}</p>
            <p>Each video is made, copyright tested, then uploaded at its scheduled time.</p>
            <button type="button" className="btn primary huge" onClick={goQueue}>
              See progress in My Queue
            </button>
          </div>
        ) : (
          <>
            <p className="hint">
              {selectedCount
                ? `${selectedCount} video${selectedCount === 1 ? '' : 's'} will be made new, copyright tested, and uploaded ${perDay} per day at ${time}.`
                : 'Tick videos in Step 2 first. Then this button starts everything.'}
            </p>
            <button type="button" className="btn primary huge" disabled={!selectedCount || busy === 'start'}
              onClick={start}>
              {busy === 'start' ? 'Starting…'
                : selectedCount
                  ? `Start: make ${selectedCount} video${selectedCount === 1 ? '' : 's'} and schedule them`
                  : 'Start (select videos first)'}
            </button>
          </>
        )}
      </Step>
      </>)}
      <PreviewModal post={preview} onClose={() => setPreview(null)} />
    </section>
  );
}

// Plain status words + progress percent per backend stage.
const queueStatus = item => {
  const reason = String(item.reason || '');
  switch (item.stage) {
    case 'uploaded': return ['Uploaded ✓', 100];
    case 'scheduled': return [`Scheduled for ${fmtDate(item.scheduledAt || item.plannedPublishAt)}`, 85];
    case 'copyright_check': return ['Copyright test', 70];
    case 'held': return ['Copyright test held — needs attention', 70];
    case 'failed': return ['Failed — press Retry', 40];
    case 'needs_check': return ['Upload uncertain — check YouTube first', 95];
    case 'ai_recreating':
    case 'rendering':
      return /extension|Muse/i.test(reason) ? ['Waiting for Muse', 40] : ['Making video', 50];
    default: return ['Waiting to start', 15];
  }
};

function MyQueue({ notify, refreshKey = 0 }) {
  const [items, setItems] = useState([]);
  const [paused, setPaused] = useState(false);
  const [info, setInfo] = useState({});
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const load = useCallback(async () => {
    const data = await api('/api/queue');
    setItems(data.items || []);
    setPaused(Boolean(data.paused));
    setInfo(data);
  }, []);
  useEffect(() => { load().catch(error => notify(error.message, 'error')); },
    [load, notify, refreshKey]);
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
      <h1>My Queue</h1>
      <p className="intro">
        Every video being made, copyright tested, scheduled and uploaded.
        You do not need to do anything here — just watch the progress.
      </p>
      {info.blockers?.length > 0 && (
        <div className="warning-box">
          <strong>Waiting for setup:</strong>
          <ul>{info.blockers.map(text => <li key={text}>{text}</li>)}</ul>
          <span>Fix it in the Setup tab. Videos continue by themselves after that.</span>
        </div>
      )}
      <div className="row wrap queue-actions">
        <strong>{items.length} video{items.length === 1 ? '' : 's'} in queue</strong>
        {info.nextUploadAt && <span className="hint">Next upload: {fmtDate(info.nextUploadAt)}</span>}
        <span className="spacer" />
        {paused
          ? <button type="button" className="btn primary" disabled={busy}
              onClick={() => act('/api/management/resume')}>Resume everything</button>
          : <button type="button" className="btn" disabled={busy}
              onClick={() => act('/api/management/pause')}>Pause everything</button>}
        <button type="button" className="btn" disabled={busy}
          onClick={() => act('/api/queue/run-now', { maxItems: 5 })}>Run now</button>
        <button type="button" className="btn" disabled={busy} onClick={() => load()}>Refresh</button>
      </div>
      {paused && <p className="warning-box">Paused. Nothing will be made or uploaded until you press Resume.</p>}
      <div className="queue-list">
        {items.map(item => {
          const [status, percent] = queueStatus(item);
          return (
            <article key={item.id} className="queue-row">
              <button type="button" className="queue-thumb" onClick={() => setPreview(item)}
                aria-label="Preview video">
                {item.thumbnailUrl
                  ? <img src={item.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  : <span>▶</span>}
              </button>
              <div className="queue-meta">
                <strong>{item.generatedSeo?.title || item.sourceTitle || 'Video'}</strong>
                <span className="queue-status">{status}</span>
                <div className="progress" role="progressbar" aria-valuenow={percent}
                  aria-valuemin={0} aria-valuemax={100} aria-label={status}>
                  <span style={{ width: `${percent}%` }} />
                </div>
                {item.copyright?.score !== null && item.copyright?.score !== undefined
                  ? <span className={`badge ${item.copyright.passed ? 'done' : 'warn'}`}>
                      Copyright test {item.copyright.passed ? 'passed' : 'held'} · risk {item.copyright.score}/100
                    </span>
                  : <span className="badge soft">Copyright test not done yet</span>}
                {item.reason && item.stage !== 'uploaded' && <span className="hint">{item.reason}</span>}
                {item.youtubeUrl && (
                  <a href={item.youtubeUrl} target="_blank" rel="noreferrer">Watch on YouTube ↗</a>
                )}
              </div>
              {['failed', 'held'].includes(item.stage) && (
                <button type="button" className="btn" disabled={busy}
                  onClick={() => act(`/api/management/items/${encodeURIComponent(item.id)}/retry`)}>
                  Retry
                </button>
              )}
            </article>
          );
        })}
        {!items.length && (
          <div className="empty">
            <strong>Nothing here yet</strong>
            <p>Go to Make Videos, paste an account link and press Start Full Auto.</p>
          </div>
        )}
      </div>
      <PreviewModal post={preview} onClose={() => setPreview(null)} />
    </section>
  );
}

const SECRET_FIELDS = [
  ['GOOGLE_CLIENT_ID', 'Google client ID'],
  ['GOOGLE_CLIENT_SECRET', 'Google client secret'],
  ['YOUTUBE_API_KEY', 'YouTube API key (optional)'],
  ['AI_VIDEO_API_KEY', 'AI video key (only for AI API route)'],
  ['AI_VIDEO_BASE_URL', 'AI video base URL (custom / Kling only)'],
  ['AI_API_KEY', 'AI script key (optional)'],
  ['CLOUDINARY_CLOUD_NAME', 'Cloudinary cloud name'],
  ['CLOUDINARY_API_KEY', 'Cloudinary API key'],
  ['CLOUDINARY_API_SECRET', 'Cloudinary API secret']
];

function Setup({ notify }) {
  const [youtube, setYoutube] = useState(null);
  const [extension, setExtension] = useState(null);
  const [secrets, setSecrets] = useState([]);
  const [values, setValues] = useState({});
  const [settings, setSettings] = useState(null);
  const [newToken, setNewToken] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [yt, ext, secretData, dashboard] = await Promise.all([
      api('/api/youtube/status'), api('/api/extension/status'),
      api('/api/secrets'), api('/api/dashboard')
    ]);
    setYoutube(yt);
    setExtension(ext);
    setSecrets(secretData.secrets || []);
    setSettings(dashboard.settings || {});
  }, []);
  useEffect(() => { load().catch(error => notify(error.message, 'error')); }, [load, notify]);

  const saveSettings = async patch => {
    setSettings(current => ({ ...current, ...patch }));
    try {
      await api('/api/settings', { method: 'PUT', body: patch });
      notify('Saved.');
    } catch (error) { notify(error.message, 'error'); }
  };
  const saveSecret = async key => {
    if (!values[key]) return notify('Type the value first.', 'error');
    setBusy(true);
    try {
      const data = await api(`/api/secrets/${key}`,
        { method: 'PUT', body: { value: values[key], confirm: true } });
      setSecrets(data.secrets || []);
      setValues(current => ({ ...current, [key]: '' }));
      notify('Saved.');
      await load();
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };
  const connect = async () => {
    try {
      const data = await api('/api/youtube/connect');
      window.location.href = data.url;
    } catch (error) { notify(error.message, 'error'); }
  };
  const createToken = async () => {
    setBusy(true);
    try {
      const data = await api('/api/extension/token', { method: 'POST', body: {} });
      setNewToken(data.token);
      await load();
      notify('Token created. Copy it now, it is shown once.');
    } catch (error) { notify(error.message, 'error'); } finally { setBusy(false); }
  };
  const revokeToken = async () => {
    if (!await confirmDialog('Remove the extension token? The extension will stop working.')) return;
    try {
      await api('/api/extension/token', { method: 'DELETE', body: {} });
      setNewToken('');
      await load();
      notify('Token removed.');
    } catch (error) { notify(error.message, 'error'); }
  };
  const copyText = async text => {
    try { await navigator.clipboard.writeText(text); notify('Copied.'); }
    catch { notify('Copy failed. Select the text and copy it.', 'error'); }
  };
  const secretSaved = key => secrets.find(entry => entry.key === key)?.configured;
  const route = settings?.generationRoute || (settings?.aiVideoProvider ? 'ai_api' : 'extension');
  const makerDone = route === 'ai_api'
    ? Boolean(settings?.aiVideoProvider && secretSaved('AI_VIDEO_API_KEY'))
    : Boolean(extension?.connected);

  return (
    <section className="page">
      <h1>Setup</h1>
      <p className="intro">Do these once. After that, videos make and upload by themselves.</p>

      <section className={`check-card ${youtube?.connected ? 'done' : ''}`}>
        <div className="step-head">
          <span className="step-number">{youtube?.connected ? '✓' : '1'}</span>
          <h2>Connect your YouTube channel</h2>
          <span className={`badge ${youtube?.connected ? 'done' : 'warn'}`}>
            {youtube?.connected ? 'Done' : 'Not done'}
          </span>
        </div>
        {youtube?.connected
          ? <p>Connected: <strong>{youtube.channel?.channelTitle || 'your channel'}</strong>
              {youtube.channel?.channelHandle ? ` (${youtube.channel.channelHandle})` : ''}</p>
          : <p>Videos cannot upload until your channel is connected.</p>}
        {!youtube?.connected && youtube?.config && !youtube.config.ready && (
          <>
            <p><strong>First do this one-time Google setup:</strong></p>
            <ol className="numbered">
              <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Console → Credentials</a>. Create a project if asked.</li>
              <li>Enable <strong>YouTube Data API v3</strong> for that project.</li>
              <li>Open <strong>OAuth consent screen</strong>, choose External, fill app name and your email, and add your own Google account under <strong>Test users</strong>.</li>
              <li>Create an <strong>OAuth client ID</strong> (type: Web application). Add this exact redirect URI:</li>
            </ol>
            <div className="row wrap">
              <label className="field grow">
                <span>Redirect URI</span>
                <input readOnly value={youtube.config.redirectUri || ''}
                  onFocus={event => event.target.select()} />
              </label>
              <button type="button" className="btn toolbar-btn"
                onClick={() => copyText(youtube.config.redirectUri || '')}>Copy</button>
            </div>
            <ol className="numbered" start="5">
              <li>Save the client ID and client secret in “Keys” below.</li>
              <li>Then press Connect YouTube and approve your channel.</li>
            </ol>
          </>
        )}
        <button type="button" className="btn primary huge" onClick={connect}
          disabled={!youtube?.connected && youtube?.config && !youtube.config.ready}>
          {youtube?.connected ? 'Reconnect YouTube' : 'Connect YouTube'}
        </button>
        {!youtube?.connected && youtube?.config && !youtube.config.ready && (
          <p className="hint">This button unlocks after the client ID and secret are saved below.</p>
        )}
      </section>

      <section className={`check-card ${makerDone ? 'done' : ''}`}>
        <div className="step-head">
          <span className="step-number">{makerDone ? '✓' : '2'}</span>
          <h2>Who makes the videos?</h2>
          <span className={`badge ${makerDone ? 'done' : 'warn'}`}>{makerDone ? 'Done' : 'Not done'}</span>
        </div>
        <div className="route-cards" role="radiogroup" aria-label="Who makes the videos">
          <button type="button" role="radio" aria-checked={route === 'extension'}
            className={`route-card ${route === 'extension' ? 'active' : ''}`}
            onClick={() => saveSettings({ generationRoute: 'extension' })}>
            <strong>Muse makes it (extension)</strong>
            <span>No API key. Install the Chrome extension once.</span>
          </button>
          <button type="button" role="radio" aria-checked={route === 'ai_api'}
            className={`route-card ${route === 'ai_api' ? 'active' : ''}`}
            onClick={() => saveSettings({ generationRoute: 'ai_api' })}>
            <strong>AI API makes it</strong>
            <span>Runway, Luma, Kling or custom. Needs an API key.</span>
          </button>
        </div>
        {route === 'extension' ? (
          <>
            <p>{extension?.connected
              ? `Extension connected. ${extension.pending} job(s) waiting for Muse.`
              : 'Extension is not connected yet.'}</p>
            <ol className="numbered">
              <li>Get the <code>extension</code> folder from the project (ask Muse for the ready ZIP).</li>
              <li>Open <code>chrome://extensions</code> in Chrome and turn on <strong>Developer mode</strong>.</li>
              <li>Click <strong>Load unpacked</strong> and choose the <code>extension</code> folder.</li>
              <li>Press “Create token” below. Paste the token and this site address into the extension, then Save.</li>
            </ol>
            {newToken && (
              <div className="row wrap">
                <label className="field grow">
                  <span>Your extension token (shown once)</span>
                  <input readOnly value={newToken} onFocus={event => event.target.select()} />
                </label>
                <button type="button" className="btn toolbar-btn" onClick={() => copyText(newToken)}>Copy</button>
              </div>
            )}
            <div className="row wrap">
              <button type="button" className="btn primary" disabled={busy} onClick={createToken}>
                {extension?.connected ? 'Create a new token' : 'Create token'}
              </button>
              {extension?.connected && (
                <button type="button" className="btn" disabled={busy} onClick={revokeToken}>Remove token</button>
              )}
            </div>
          </>
        ) : (
          <div className="schedule-grid">
            <label className="field">
              <span>AI video provider</span>
              <CustomSelect value={settings?.aiVideoProvider || ''} ariaLabel="AI video provider"
                onChange={value => saveSettings({ generationRoute: 'ai_api', aiVideoProvider: value })}
                options={[
                  { value: '', label: 'Choose provider' }, { value: 'runway', label: 'Runway' },
                  { value: 'luma', label: 'Luma' }, { value: 'kling', label: 'Kling' },
                  { value: 'custom', label: 'Custom endpoint' }
                ]} />
            </label>
            <label className="field">
              <span>Model (optional)</span>
              <input value={settings?.aiVideoModel || ''} placeholder="Model name"
                onChange={event => setSettings(current => ({ ...current, aiVideoModel: event.target.value }))}
                onBlur={() => saveSettings({ aiVideoModel: settings?.aiVideoModel || '' })} />
            </label>
            <p className="hint">Save the AI video key in “Keys” below.</p>
          </div>
        )}
      </section>

      <section className="check-card">
        <div className="step-head">
          <span className="step-number">3</span>
          <h2>Defaults</h2>
        </div>
        {settings && (
          <>
            <div className="schedule-grid">
              <label className="field">
                <span>Videos per day</span>
                <CustomNumber value={settings.postsPerDay || 1} min={1} max={6} ariaLabel="Videos per day"
                  onChange={value => saveSettings({ postsPerDay: Number(value) })} />
              </label>
              <label className="field">
                <span>Upload time</span>
                <CustomTime value={settings.dailyTime || '19:00'} ariaLabel="Upload time"
                  onChange={value => saveSettings({ dailyTime: value })} />
              </label>
              <label className="field">
                <span>Timezone</span>
                <input value={settings.timezone || ''}
                  onChange={event => setSettings(current => ({ ...current, timezone: event.target.value }))}
                  onBlur={() => saveSettings({ timezone: settings.timezone })} />
              </label>
            </div>
            <CustomCheckbox checked={settings.watcherRequireFactCheck !== false}
              label="Fact-check gate: need 2 sources before posting"
              onChange={value => saveSettings({ watcherRequireFactCheck: value })} />
          </>
        )}
      </section>

      <section className="check-card">
        <div className="step-head">
          <span className="step-number">4</span>
          <h2>Keys</h2>
        </div>
        <p className="hint">Keys are saved write-only. They are never shown again.</p>
        {SECRET_FIELDS.map(([key, label]) => (
          <div className="row wrap secret-row" key={key}>
            <label className="field grow">
              <span>{label} — {secretSaved(key) ? 'saved ✓' : 'not set'}</span>
              <input type="password" value={values[key] || ''} autoComplete="off"
                placeholder={secretSaved(key) ? 'Saved. Type to replace.' : 'Paste here'}
                onChange={event => setValues(current => ({ ...current, [key]: event.target.value }))} />
            </label>
            <button type="button" className="btn toolbar-btn" disabled={busy}
              onClick={() => saveSecret(key)}>Save</button>
          </div>
        ))}
      </section>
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
      <div className="auth-card">
        <div className="brand-mark" aria-hidden="true">▶</div>
        <h1>Shorts Factory</h1>
        <p className="intro">Load an account. New videos are made, tested and uploaded for you.</p>
        {mode === 'signup' && (
          <label className="field"><span>Your name</span>
            <input value={name} onChange={event => setName(event.target.value)} /></label>
        )}
        <label className="field"><span>Email</span>
          <input value={email} autoComplete="email"
            onChange={event => setEmail(event.target.value)} /></label>
        <label className="field"><span>Password</span>
          <input type="password" value={password} autoComplete="current-password"
            onChange={event => setPassword(event.target.value)}
            onKeyDown={event => event.key === 'Enter' && submit()} /></label>
        <button type="button" className="btn primary huge" disabled={busy} onClick={submit}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create my account'}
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
  const [tab, setTabState] = useState(tabFromHash);
  const [visited, setVisited] = useState(() => new Set([tabFromHash()]));
  const [queueRefresh, setQueueRefresh] = useState(0);
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);
  const notify = useCallback((text, kind = 'ok') => {
    const id = ++toastId.current;
    const ms = kind === 'error' ? 7000 : 4000;
    setToasts(current => [...current.slice(-3), { id, text, kind, ms }]);
    setTimeout(() => setToasts(current => current.filter(toast => toast.id !== id)), ms);
  }, []);
  const setTab = useCallback(next => {
    setVisited(current => new Set(current).add(next));
    setTabState(next);
    if (window.location.hash !== `#${next}`) window.location.hash = next;
  }, []);
  useEffect(() => {
    const onHash = () => {
      const next = tabFromHash();
      setVisited(current => new Set(current).add(next));
      setTabState(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const goQueue = useCallback(() => {
    setQueueRefresh(current => current + 1);
    setTab('queue');
  }, [setTab]);
  useEffect(() => {
    api('/api/auth/me').then(data => setUser(data.user)).catch(() => setUser(null));
  }, []);
  const logout = async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* already out */ }
    setUser(null);
  };

  if (user === undefined) return <main className="auth"><p className="intro">Loading…</p></main>;
  if (!user) {
    return (<><AuthPage notify={notify} onDone={setUser} /><Toasts toasts={toasts} /><DialogHost /></>);
  }
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark" aria-hidden="true">▶</span> Shorts Factory</div>
        <nav className="tabs" aria-label="Main">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" className={tab === id ? 'tab active' : 'tab'}
              aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="user-box">
          <span title={user.email}>{user.name || user.email}</span>
          <button type="button" className="btn small" onClick={logout}>Log out</button>
        </div>
      </header>
      <main className="content">
        {visited.has('make') && (
          <div className={tab === 'make' ? '' : 'page-hidden'}>
            <MakeVideos notify={notify} goQueue={goQueue} />
          </div>
        )}
        {visited.has('queue') && (
          <div className={tab === 'queue' ? '' : 'page-hidden'}>
            <MyQueue notify={notify} refreshKey={queueRefresh} />
          </div>
        )}
        {visited.has('setup') && (
          <div className={tab === 'setup' ? '' : 'page-hidden'}>
            <Setup notify={notify} />
          </div>
        )}
      </main>
      <nav className="bottom-nav" aria-label="Main">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? 'tab active' : 'tab'}
            aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>
      <Toasts toasts={toasts} />
      <DialogHost />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
