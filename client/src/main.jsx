import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { CustomAccordion, CustomCheckbox, CustomDate, CustomDateTime, CustomFile, CustomNumber, CustomRange, CustomSelect, CustomTime, DialogHost, confirmDialog, promptDialog } from './controls.jsx';

const VIEWS = [
  ['dashboard', 'Dashboard', '▦'], ['content', 'Content', '▤'], ['sources', 'Watch Accounts', '◎'],
  ['copyright', 'Copyright', '⛨'], ['automation', 'Automation', '↻'], ['analytics', 'Analytics', '⌁'],
  ['setup', 'Setup', '✓'], ['settings', 'Settings', '⚙'], ['more', 'More tools', '•••']
];
const MOBILE_VIEWS = [
  ['dashboard', 'Dashboard'], ['content', 'Content'], ['createMenu', 'Create'], ['sources', 'Watch'], ['more', 'More']
];
const FLOW_STEPS = [
  ['1', 'Watch another account', 'Choose a TikTok, YouTube, Instagram, or Facebook account to watch.'],
  ['2', 'Fetch new posts', 'The system finds new post topics. It does not copy the post.'],
  ['3', 'AI creates original video', 'AI writes a new script and prepares new visuals, voice, and captions.'],
  ['4', 'Copyright + fact check', 'Check similarity, licences, and facts before approval.'],
  ['5', 'Schedule / upload', 'Approve the finished video and choose when it should post.']
];
const VIEW_ALIASES = { home:'dashboard', today:'dashboard', watcher:'sources', create:'content', review:'content', publish:'content', schedule:'content', calendar:'content', control:'settings', ideas:'dashboard', idea:'dashboard', script:'more', board:'more', insights:'analytics', activity:'more' };
const VALID_VIEWS = VIEWS.map(([id]) => id);
const normalizeView = view => {
  const next = VIEW_ALIASES[view] || view;
  return VALID_VIEWS.includes(next) ? next : 'dashboard';
};
const STAGES = ['idea', 'script', 'fact_check', 'visuals_voice', 'render', 'self_check', 'approval', 'scheduled', 'uploaded'];
const stageLabel = stage => stage === 'idea' ? 'Topic' : stage.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const fmtDate = value => value ? new Date(value).toLocaleString('en-GB', {
  timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
}) : 'Not scheduled';
const words = text => String(text || '').trim().split(/\s+/).filter(Boolean).length;
// Interface only: every score/verdict is computed by the backend and merely
// displayed here. riskOf only picks the backend's field name.
const riskOf = report => report?.riskScore ?? report?.score ?? '—';
const checkLabel = check => Array.isArray(check) ? check[0] : (check?.label || check?.title || check?.id || 'Check');
const checkPassed = check => Array.isArray(check) ? Boolean(check[1]) : Boolean(check?.passed ?? check?.pass);

async function copyText(text, setToast, label = 'Copied') {
  try { await navigator.clipboard.writeText(text); setToast(`${label} to clipboard.`); }
  catch { setToast('Copy failed. Select the text and copy it manually.'); }
}
function downloadJson(name, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  URL.revokeObjectURL(url);
}
// Auth/session, database, and media are backend-owned. The frontend only
// renders the interface and sends user input to same-origin /api (proxied
// to the backend). The backend sets an HttpOnly session cookie on
// login/signup; no session value is ever read or stored here.
const PUBLIC_AUTH_PATHS = ['/api/auth/login', '/api/auth/signup'];
const SESSION_ENDED_MESSAGE = 'Your session ended on the backend. Sign in again; your data is saved in the backend database.';
const authExpiredError = message => Object.assign(new Error(message || SESSION_ENDED_MESSAGE), { authExpired: true });
const transientError = message => Object.assign(new Error(message), { transient: true });
const formatBytes = bytes => {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};
// Sends raw file bytes to a backend media endpoint. The backend validates
// type/size, stores the file, and returns its result (e.g. { fileUrl }) or
// a setup/validation error, which is shown verbatim. XHR is used only so
// the interface can show upload progress; the cookie session rides along.
function uploadFileBytes(path, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'ytstudio');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'upload'));
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress?.(Math.round(event.loaded / event.total * 100));
    };
    xhr.onload = () => {
      let body = {};
      try { body = JSON.parse(xhr.responseText || '{}'); } catch { body = {}; }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body);
      if (xhr.status === 401) return reject(authExpiredError(body.error));
      if (xhr.status >= 500) return reject(transientError(body.error || `Backend upload failed (${xhr.status}).`));
      return reject(new Error(body.error || `Backend upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(transientError('Could not reach the backend to upload the file. You are still signed in — check your connection and try again.'));
    xhr.send(file);
  });
}
function randomBase64(bytes = 32) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...data));
}
function randomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  return [...crypto.getRandomValues(new Uint8Array(24))].map(n => chars[n % chars.length]).join('');
}

function Ring({ value, label }) {
  const pct = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="ringWrap">
      <div className="ring" style={{ background: `conic-gradient(var(--coral) ${pct * 3.6}deg, #eadfce 0deg)` }}>
        <span>{pct}%</span>
      </div>
      <small>{label}</small>
    </div>
  );
}
function Bar({ label, value, max = 100, tone = '' }) {
  return (
    <div className="barRow">
      <span>{label}</span>
      <div className="barTrack"><i className={tone} style={{ width: `${Math.min(100, (value / Math.max(1, max)) * 100)}%` }} /></div>
      <strong>{value}</strong>
    </div>
  );
}
function Pill({ children, tone = '' }) { return <span className={`pill ${tone}`}>{children}</span>; }

function ToastNotice({ message, tone, duration, noticeKey, onClose }) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(duration);
  const startedRef = useRef(Date.now());
  useEffect(() => { remainingRef.current = duration; startedRef.current = Date.now(); setPaused(false); }, [noticeKey, duration]);
  useEffect(() => {
    if (paused) {
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedRef.current));
      return undefined;
    }
    startedRef.current = Date.now();
    const timer = setTimeout(onClose, remainingRef.current);
    return () => clearTimeout(timer);
  }, [paused, noticeKey, onClose]);
  return (
    <div className={`toastNotice ${tone}`} role={tone === 'bad' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <span>{message}</span>
      <button type="button" aria-label="Dismiss notification" onClick={onClose}>×</button>
      <i key={noticeKey} className="toastProgress"
        style={{ animationDuration: `${duration}ms`, animationPlayState: paused ? 'paused' : 'running' }} />
    </div>
  );
}

function App() {
  const params = new URLSearchParams(location.search);
  const [view, setRawView] = useState(normalizeView(params.get('view') || 'dashboard'));
  const [contentTab, setContentTab] = useState('videos');
  const [watchTab, setWatchTab] = useState('accounts');
  const [createOpen, setCreateOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('ytstudio-sidebar') === 'collapsed');
  const setView = next => {
    if (['script','board','activity'].includes(next)) setMoreTab(next);
    if (next === 'create') setContentTab('creating');
    if (next === 'review') setContentTab('drafts');
    if (['schedule','calendar','publish'].includes(next)) setContentTab('scheduled');
    setCreateOpen(false);
    setAccountOpen(false);
    setRawView(normalizeView(next));
  };
  const [channelLoad, setChannelLoad] = useState(null); // last backend /api/channels/load result
  const [moreTab, setMoreTab] = useState(() => ['script','board','activity'].includes(params.get('view')) ? params.get('view') : 'script');
  const [data, setData] = useState(null);
  const [health, setHealth] = useState(null);
  const [sessionState, setSessionState] = useState('checking'); // checking | in | out | offline
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [error, setErrorState] = useState(params.get('youtube_error') || '');
  const [errorId, setErrorId] = useState(1);
  const [toast, setToastState] = useState(params.get('youtube') === 'connected' ? 'YouTube channel connected.' : '');
  const [toastId, setToastId] = useState(1);
  const [authBusy, setAuthBusy] = useState(false);
  const setError = useCallback(message => { setErrorState(message); if (message) setErrorId(id => id + 1); }, []);
  const setToast = useCallback(message => { setToastState(message); if (message) setToastId(id => id + 1); }, []);
  const [selectedPipelineId, setSelectedPipelineId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [bulkIds, setBulkIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const dataRef = useRef(null);
  const transientWarnedRef = useRef(false);
  const identityRef = useRef('');

  // Cookie-session API helper: credentials are included so the backend
  // HttpOnly cookie is sent, and every mutation carries the backend's
  // X-Requested-With header. A definitive backend 401 ends the session and
  // its message is shown on the login screen; network failures and 5xx
  // responses are transient and never bounce the user to login.
  const api = useCallback(async (path, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    let response;
    try {
      response = await fetch(path, {
        ...options,
        credentials: 'include',
        headers: {
          ...(options.body && typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
          'X-Requested-With': 'ytstudio',
          ...(options.headers || {})
        }
      });
    } catch {
      throw transientError(`Could not reach the backend (${method} ${path}). You are still signed in — check your connection and retrying automatically.`);
    }
    const body = await response.json().catch(() => ({}));
    if (response.ok) return body;
    const pathname = path.split('?')[0];
    const isPublicAuth = PUBLIC_AUTH_PATHS.includes(pathname);
    // Definitive session 401 only: backend-flagged authRequired, or the
    // session/dashboard checks themselves. Other 401s (e.g. a wrong current
    // password) are shown in place with the backend message.
    if (response.status === 401 && !isPublicAuth
      && (body.authRequired || pathname === '/api/auth/me' || pathname === '/api/dashboard')) {
      throw authExpiredError(body.error);
    }
    if (response.status >= 500) {
      throw transientError(body.error
        ? `${body.error} You are still signed in — retrying automatically.`
        : `Backend error (${response.status}) on ${method} ${path}. You are still signed in — retrying automatically.`);
    }
    throw new Error(body.error || `Request failed (${response.status}) on ${method} ${path}.`);
  }, []);

  const endSession = useCallback(message => {
    const email = dataRef.current?.system?.user?.email || '';
    dataRef.current = null;
    identityRef.current = '';
    setData(null);
    setSelectedPipelineId(''); setSelectedVideoId(''); setBulkIds([]);
    setSessionState('out');
    setAuthMode('login');
    setAuthForm(form => ({ name: form.name, email: email || form.email, password: '' }));
    if (message) setError(message);
  }, [setError]);

  const load = useCallback(async () => {
    // Health is informational only: it never blocks the dashboard and a
    // failed/non-JSON health response never touches auth.
    fetch('/api/health', { credentials: 'include', headers: { 'X-Requested-With': 'ytstudio' } })
      .then(async r => { if (r.ok) { const h = await r.json().catch(() => null); if (h?.system) setHealth(h); } })
      .catch(() => { /* keep last known health */ });
    try {
      // Session check is backend-owned: 401 means signed out, anything
      // transient keeps the current screen and retries on the next poll.
      await api('/api/auth/me');
      const dashboard = await api('/api/dashboard');
      if (!dashboard?.system?.user || !Array.isArray(dashboard.videos) || !Array.isArray(dashboard.pipeline)) {
        // Deploy/version skew: prompt a reload instead of erroring or logging out.
        throw transientError('The server sent an unexpected response — the app may have just been updated. Reload the page; you are still signed in.');
      }
      transientWarnedRef.current = false;
      const identity = dashboard.system.user.id || dashboard.system.user.email || '';
      const identityChanged = Boolean(identityRef.current && identityRef.current !== identity);
      identityRef.current = identity;
      dataRef.current = dashboard;
      setData(dashboard);
      setSessionState('in');
      // Drop selections that no longer exist (demo reset / workspace switch)
      // so stale IDs never reach API paths.
      setSelectedPipelineId(current => !identityChanged && dashboard.pipeline.some(item => item.id === current)
        ? current : dashboard.pipeline[0]?.id || '');
      setSelectedVideoId(current => !identityChanged && dashboard.videos.some(item => item.id === current)
        ? current : dashboard.videos[0]?.id || '');
      setBulkIds(current => identityChanged ? [] : current.filter(id => dashboard.videos.some(item => item.id === id)));
    } catch (err) {
      if (err.authExpired) {
        // Definitive backend 401: show the login screen with its message.
        endSession(dataRef.current ? err.message : (err.message === SESSION_ENDED_MESSAGE ? '' : err.message));
        return;
      }
      // Transient failure (network, 404, 5xx, shape skew): never log out.
      if (dataRef.current) {
        if (!transientWarnedRef.current) { transientWarnedRef.current = true; setError(err.message); }
      } else {
        setError(err.message);
        setSessionState('offline');
      }
    }
  }, [api, endSession, setError]);

  useEffect(() => { load(); }, [load]);
  // Gentle live refresh keeps setup, activity, and upload status current.
  useEffect(() => {
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape') { setCreateOpen(false); setAccountOpen(false); }
    };
    const onDown = event => {
      if (!event.target.closest?.('.menuWrap, .mobileCreateSheet, .bottomNav')) {
        setCreateOpen(false); setAccountOpen(false);
      }
    };
    addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, []);

  const busyRef = useRef(0);
  useEffect(() => {
    const onUnhandled = event => { if (event.reason?.__toasted) event.preventDefault(); };
    addEventListener('unhandledrejection', onUnhandled);
    return () => removeEventListener('unhandledrejection', onUnhandled);
  }, []);
  const act = async (path, options, success) => {
    if (busyRef.current > 0) {
      setToast('Please wait for the current action to finish.');
      throw Object.assign(new Error('Busy'), { __toasted: true });
    }
    busyRef.current += 1;
    setBusy(true); setError('');
    try {
      const result = await api(path, options);
      if (success) setToast(success);
      await load();
      return result;
    } catch (err) {
      err.__toasted = true;
      if (err.authExpired) endSession(err.message);
      else setError(err.message);
      throw err;
    } finally {
      busyRef.current -= 1;
      if (busyRef.current === 0) setBusy(false);
    }
  };
  const post = (path, body = {}, success) => act(path, { method: 'POST', body: JSON.stringify(body) }, success);
  const put = (path, body, success) => act(path, { method: 'PUT', body: JSON.stringify(body) }, success);

  // File bytes go straight to the backend, which validates and stores
  // them; the interface only shows progress and the backend result.
  const upload = async (path, file, { success, onProgress } = {}) => {
    if (busyRef.current > 0) {
      setToast('Please wait for the current action to finish.');
      throw Object.assign(new Error('Busy'), { __toasted: true });
    }
    busyRef.current += 1;
    setBusy(true); setError('');
    try {
      const result = await uploadFileBytes(path, file, onProgress);
      if (success) setToast(result.message || success);
      await load();
      return result;
    } catch (err) {
      err.__toasted = true;
      if (err.authExpired) endSession(err.message);
      else setError(err.message);
      throw err;
    } finally {
      busyRef.current -= 1;
      if (busyRef.current === 0) setBusy(false);
    }
  };

  // Login/signup screens are interface only: collect input, send it to the
  // backend (which validates it and sets the session cookie), and display
  // the backend result or error.
  const handleAuthSubmit = async event => {
    event.preventDefault();
    setAuthBusy(true); setError('');
    try {
      const path = authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const result = await api(path, {
        method: 'POST',
        body: JSON.stringify({
          ...(authMode === 'signup' ? { name: authForm.name } : {}),
          email: authForm.email, password: authForm.password
        })
      });
      setSessionState('checking');
      setToast(result.message || (authMode === 'signup'
        ? 'Account created. Start with Setup, then add a source.' : 'Welcome back.'));
      await load();
    } catch (err) { setError(err.message); }
    finally { setAuthBusy(false); }
  };

  if (!data) {
    if (sessionState === 'checking') {
      return <main className="loading"><h1>Shorts Factory</h1><p>Checking your session…</p></main>;
    }
    if (sessionState === 'offline') {
      return <main className="loading"><h1>Shorts Factory</h1>
        <p>{error || 'Could not reach the server. You have not been logged out.'}</p>
        <div className="buttonRow">
          <button className="primary" onClick={() => { setError(''); setSessionState('checking'); load(); }}>Try again</button>
          <button className="secondary" onClick={() => location.reload()}>Reload page</button>
          <button className="ghost" onClick={() => { setError(''); setSessionState('out'); }}>Sign in instead</button>
        </div></main>;
    }
    return (<>
      <main className="loginPage">
        <section className="loginCard" aria-label={authMode === 'signup' ? 'Create account' : 'Sign in'}>
          <div className="loginBrand">
            <span className="brandMark" aria-hidden="true">▶</span>
            <span><strong>Shorts Factory</strong><small>Creator Studio</small></span>
          </div>
          <h1>{authMode === 'signup' ? 'Create your account' : 'Sign in'}</h1>
          <p className="loginSub">{authMode === 'signup'
            ? 'Your videos, channel, and secrets stay private to you.'
            : 'Continue to your channel workspace.'}</p>
          {health?.system?.demoMode && (
            <div className="loginDemoNotice" role="note">
              <strong>Demo mode:</strong> {health.system.demoMessage || health.message
                || 'the backend database is not connected yet, so data can reset. Connect the database in Setup to save permanently.'}
            </div>
          )}
          {error && <div className="alert bad">{error}</div>}
          <form onSubmit={handleAuthSubmit}>
            {authMode === 'signup' && (
              <label>Your name<input value={authForm.name} autoComplete="name" autoFocus
                onChange={e => setAuthForm({ ...authForm, name: e.target.value })} /></label>
            )}
            <label>Email<input type="email" value={authForm.email} autoComplete="email"
              autoFocus={authMode === 'login'}
              onChange={e => setAuthForm({ ...authForm, email: e.target.value })} /></label>
            <label>Password<input type="password" value={authForm.password}
              autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
              onChange={e => setAuthForm({ ...authForm, password: e.target.value })} /></label>
            <button className="primary full" disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'signup' ? 'Create account' : 'Log in'}</button>
          </form>
          <button className="loginSwitch" onClick={() => setAuthMode(authMode === 'signup' ? 'login' : 'signup')}>
            {authMode === 'signup' ? 'Already have an account? Log in' : 'New here? Create an account'}
          </button>
          <div className="loginWorkflow" aria-label="Workflow">
            <span>Watch</span><i>→</i><span>Create</span><i>→</i><span>Check</span><i>→</i><span>Schedule</span>
          </div>
          <p className="loginFoot">No admin panel. Every user gets their own workspace, channel connection, and secrets.</p>
        </section>
      </main>
      <div className="toastStack" aria-live="polite">
        {toast && <ToastNotice message={toast} tone="good" duration={4000} noticeKey={toastId} onClose={() => setToastState('')} />}
      </div>
      <DialogHost />
    </>);
  }

  const shared = {
    data, api, act, post, put, upload, setView, setToast, setError, busy, load,
    selectedPipelineId, setSelectedPipelineId, selectedVideoId, setSelectedVideoId,
    bulkIds, setBulkIds, moreTab, setMoreTab, contentTab, setContentTab, watchTab, setWatchTab,
    channelLoad, setChannelLoad
  };

  const automationStatus = data.settings.automationPaused ? 'Paused' : setupState(data).some(step => !step.done) ? 'Blocked' : 'On';
  const createActions = [
    ['Upload video', 'Add a finished video to Content', () => { setContentTab('drafts'); setView('content'); }],
    ['Paste post link', 'Fetch one post topic and create an original AI video', () => { setWatchTab('paste'); setView('sources'); }],
    ['Watch account', 'Check a TikTok, YouTube, Instagram, or Facebook account', () => { setWatchTab('accounts'); setView('sources'); }],
    ['Bulk import', 'Import many videos and schedule them together', () => { setContentTab('scheduled'); setView('content'); }]
  ];
  return (
    <div className={`shell studioShell ${sidebarCollapsed ? 'sidebarCollapsed' : ''}`} aria-busy={busy}>
      {busy && <div className="busyBar" role="progressbar" aria-label="Working" />}
      <header className="topbar studioTopbar">
        <button className="iconButton sidebarToggle" aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!sidebarCollapsed} title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          onClick={() => setSidebarCollapsed(collapsed => {
            localStorage.setItem('ytstudio-sidebar', collapsed ? 'expanded' : 'collapsed');
            return !collapsed;
          })}>☰</button>
        <button className="brand" onClick={() => setView('dashboard')} aria-label="Shorts Factory dashboard">
          <span className="brandMark">▶</span>
          <span><strong>Shorts Factory</strong><small>Creator Studio</small></span>
        </button>
        <div className="topActions">
          <div className="menuWrap">
            <button className="primary createButton" aria-haspopup="menu" aria-expanded={createOpen}
              onClick={() => { setAccountOpen(false); setCreateOpen(open => !open); }}>＋ Create</button>
            {createOpen && <div className="studioMenu createMenu">
              {createActions.map(([label, detail, run]) => <button key={label} onClick={() => { run(); setCreateOpen(false); }}>
                <strong>{label}</strong><small>{detail}</small></button>)}
            </div>}
          </div>
          <button className={`automationChip ${automationStatus.toLowerCase()}`} onClick={() => setView('automation')}>
            Automation · {automationStatus}
          </button>
          <div className="menuWrap">
            <button className="avatarButton" aria-label="Account menu" aria-haspopup="menu" aria-expanded={accountOpen}
              onClick={() => { setCreateOpen(false); setAccountOpen(open => !open); }}>
              {data.youtubeConnection?.avatarUrl
                ? <img src={data.youtubeConnection.avatarUrl} alt="" />
                : <span>{(data.youtubeConnection?.channelTitle || data.system.user?.name || 'S').slice(0,1).toUpperCase()}</span>}
            </button>
            {accountOpen && <div className="studioMenu accountMenu">
              <div className="accountMenuHead"><strong>{data.youtubeConnection?.channelTitle || data.system.user?.name}</strong>
                <small>{data.youtubeConnection?.channelHandle || data.system.user?.email}</small></div>
              <button onClick={() => { setView('setup'); setAccountOpen(false); }}><strong>{data.youtubeConnection ? 'Channel setup' : 'Connect YouTube'}</strong><small>Channel, database, AI, and test</small></button>
              <button onClick={() => { setView('settings'); setAccountOpen(false); }}><strong>Settings</strong><small>Upload, AI, copyright, and account</small></button>
              <button onClick={async () => {
                try {
                  await api('/api/auth/logout', { method: 'POST', body: '{}' });
                } catch (err) { setError(err.message); return; }
                dataRef.current = null;
                identityRef.current = '';
                setAccountOpen(false); setCreateOpen(false);
                setAuthForm(form => ({ ...form, email: data.system.user?.email || form.email, password: '' }));
                setSelectedPipelineId(''); setSelectedVideoId(''); setBulkIds([]);
                setData(null); setSessionState('out'); setError('');
                setToast('Logged out. Your data is saved in the backend database.');
              }}><strong>Log out</strong><small>End this workspace session</small></button>
            </div>}
          </div>
        </div>
      </header>

      <aside className="studioSidebar" aria-label="Creator Studio">
        <section className="sidebarChannel">
          <div className="channelAvatar">
            {data.youtubeConnection?.avatarUrl ? <img src={data.youtubeConnection.avatarUrl} alt="" />
              : <span>{(data.youtubeConnection?.channelTitle || data.settings.channelName || 'S').slice(0,1).toUpperCase()}</span>}
          </div>
          <strong>{data.youtubeConnection?.channelTitle || 'Your channel'}</strong>
          <small>{data.youtubeConnection?.channelHandle || 'YouTube not connected'}</small>
          {data.youtubeConnection
            ? <small>{data.youtubeConnection.subscriberCount ?? 0} subscribers</small>
            : <button className="primary" onClick={() => setView('setup')}>Connect YouTube</button>}
        </section>
        <nav className="sidebarNav">
          {VIEWS.map(([id, label, icon]) => (
            <button key={id} className={view === id ? 'active' : ''} title={label} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>
              <span aria-hidden="true">{icon}</span><span className="navLabel">{label}</span>
              {id === 'copyright' && data.videos.some(v => ['high','blocked'].includes(v.copyrightReport?.level)) && <b>!</b>}
              {id === 'automation' && <small>{automationStatus}</small>}
            </button>
          ))}
        </nav>
      </aside>

      {(data.system.demoMode || data.system.warnings.length > 0) && (
        <div className="systemStrip" role="status">
          <div>
            <strong>{data.system.demoMode ? 'Demo mode: your data can reset.' : 'Setup needs attention.'}</strong>
            <span>{data.system.demoMode
              ? ' Finish the backend database step in Setup before adding important work.'
              : ` ${data.system.warnings.join(' ')}`}</span>
          </div>
          <button onClick={() => setView('setup')}>Open Setup</button>
        </div>
      )}
      <div className="toastStack" aria-live="polite">
        {error && <ToastNotice message={error} tone="bad" duration={7000} noticeKey={errorId} onClose={() => setErrorState('')} />}
        {toast && <ToastNotice message={toast} tone="good" duration={4000} noticeKey={toastId} onClose={() => setToastState('')} />}
      </div>

      <main className="page studioPage">
        {view === 'dashboard' && <Home {...shared} />}
        {view === 'content' && <ContentPage {...shared} />}
        {view === 'sources' && <Watcher {...shared} mode="sources" />}
        {view === 'copyright' && <CopyrightPage {...shared} />}
        {view === 'automation' && <Automation {...shared} />}
        {view === 'analytics' && <Insights {...shared} />}
        {view === 'setup' && <Setup {...shared} />}
        {view === 'settings' && <Control {...shared} />}
        {view === 'more' && <MoreTools {...shared} />}
      </main>

      <nav className="bottomNav" aria-label="Main">
        {MOBILE_VIEWS.map(([id, label]) => (
          <button key={id} className={(view === id || (id === 'more' && ['copyright','automation','analytics','setup','settings','more'].includes(view))) ? 'active' : ''}
            onClick={() => id === 'createMenu' ? (setAccountOpen(false), setCreateOpen(open => !open)) : setView(id)}>
            <span>{id === 'createMenu' ? '＋' : label === 'Dashboard' ? '▦' : label === 'Content' ? '▤' : label === 'Watch' ? '◎' : '•••'}</span>{label}
          </button>
        ))}
      </nav>
      {createOpen && <div className="mobileCreateSheet">
        {createActions.map(([label, detail, run]) => <button key={label} onClick={() => { run(); setCreateOpen(false); }}>
          <strong>{label}</strong><small>{detail}</small></button>)}
      </div>}
      <DialogHost />
    </div>
  );
}


function FlowSteps({ current = 0, compact = false }) {
  return (
    <ol className={`flowSteps ${compact ? 'compact' : ''}`} aria-label="Main workflow">
      {FLOW_STEPS.map(([number, title, detail], index) => (
        <li key={number} className={index < current ? 'done' : index === current ? 'current' : ''}>
          <span>{index < current ? '✓' : number}</span>
          <div><strong>{title}</strong>{!compact && <small>{detail}</small>}</div>
        </li>
      ))}
    </ol>
  );
}
function StatusPill({ status }) {
  const value = String(status || 'waiting').replaceAll('_', ' ');
  const tone = ['uploaded','scheduled','approved','ready','passed','low','done','rendered'].some(x => value.includes(x)) ? 'good'
    : ['failed','blocked','high','needs check','error'].some(x => value.includes(x)) ? 'bad' : 'warn';
  return <Pill tone={tone}>{value}</Pill>;
}
function EmptyState({ title, text, action, onAction }) {
  return <div className="emptyState"><h3>{title}</h3><p>{text}</p>
    {action && <button className="primary" onClick={onAction}>{action}</button>}</div>;
}
function JourneyBar({ current, setView }) {
  const pages = [['sources','Watch Accounts'],['content','Content'],['copyright','Copyright'],['automation','Automation']];
  return <nav className="journeyBar" aria-label="Video journey">
    {pages.map(([id,label], index) => <button key={id} className={current === id ? 'active' : ''}
      onClick={() => setView(id)}><span>{index + 1}</span>{label}</button>)}
  </nav>;
}
// Interface presentation only: setup/next-step text is derived for display
// from backend-provided dashboard state; no business rules are decided here.
function setupState(data) {
  const cron = Boolean(data.system.env?.CRON_SECRET);
  return [
    { key:'account', title:'Create your account', done:true, why:'This keeps your workspace, channel, and secrets private.',
      detail:`Signed in as ${data.system.user?.email || 'your account'}.`, action:'Done', view:'home' },
    { key:'database', title:'Save data permanently', done:Boolean(data.system.mongoConfigured && data.system.secretsPersistent),
      why:'Without a database, demo data and saved secrets can reset.',
      detail:data.system.mongoConfigured ? 'Database is connected.' : 'Add MongoDB and the bootstrap encryption key in Vercel, then redeploy.',
      action:'Set up database', view:'setup' },
    { key:'youtube', title:'Connect your YouTube channel', done:Boolean(data.youtubeConnection),
      why:'The system needs your permission to upload to your channel. This permission screen is called OAuth.',
      detail:data.youtubeConnection ? `${data.youtubeConnection.channelTitle} is connected.` : data.system.youtube.ready ? 'Google connection values are ready. Choose your channel.' : `Missing: ${data.system.youtube.missing.join(', ')}.`,
      action:data.youtubeConnection ? 'View channel' : 'Connect YouTube', view:'setup' },
    { key:'ai', title:'Add AI writing key', done:Boolean(data.system.watcher.ai),
      why:'An API key lets the system use your chosen AI provider. Without it, only a clearly labelled template draft is created.',
      detail:data.system.watcher.ai ? 'AI key is saved.' : 'Choose OpenAI, Gemini, or a custom provider and save its key.',
      action:'Add AI key', view:'setup' },
    { key:'render', title:'Add video maker', done:Boolean(data.system.watcher.renderWorker),
      why:'A render worker is a separate service that turns the script, visuals, voice, and captions into an MP4 file.',
      detail:data.system.watcher.renderWorker ? 'Video maker is connected.' : 'Connect a render worker, or attach finished MP4 links manually.',
      action:'Set up video maker', view:'setup' },
    { key:'storage', title:'Storage + automatic timer', done:Boolean((data.system.storage.configured ?? data.system.storage.blobConfigured) && cron),
      why:'Storage keeps finished videos safely. Cron is the automatic timer that checks sources and due uploads.',
      detail:`Storage: ${(data.system.storage.configured ?? data.system.storage.blobConfigured) ? 'ready' : 'not connected'}. Timer secret: ${cron ? 'ready' : 'missing'}.`,
      action:'Set up storage + timer', view:'setup' },
    { key:'test', title:'Run one private test', done:data.settings.testUploadStatus === 'passed',
      why:'A private test proves the correct channel and upload flow before automation starts.',
      detail:data.settings.testUploadStatus === 'passed' ? 'Private test passed.' : 'Approve one private video and run the test.',
      action:'Run private test', view:'setup' }
  ];
}
function nextJourney(data) {
  const setup = setupState(data);
  const firstSetup = setup.find(step => !step.done && ['database','youtube'].includes(step.key));
  if (firstSetup) return { title:firstSetup.title, detail:firstSetup.detail, cta:firstSetup.action, view:'setup', step:0 };
  if (!(data.sources?.length || data.sourcePosts?.length)) return { title:'Add your first source', detail:'Add an account to watch, or paste one post link to test the flow.', cta:'Watch another account', view:'sources', step:0 };
  if (!data.aiJobs?.length) return { title:'Create your first video', detail:'Choose a found post and let AI write an original script.', cta:'Go to Create', view:'create', step:1 };
  const blocked = data.aiJobs.find(job => ['failed','needs_check'].includes(job.stage) || ['high','blocked'].includes(job.copyrightReport?.level));
  if (blocked) return { title:'Fix one blocked video', detail:blocked.error || blocked.renderDetail || 'Open the job to see the exact fix.', cta:'Fix blocked video', view:'create', step:2 };
  const review = data.videos.find(v => v.status === 'draft');
  if (review) return { title:'Review your next video', detail:review.title, cta:'Review video', view:'review', step:3 };
  if (!data.bulk.scheduled) return { title:'Schedule ready videos', detail:'Choose posting days and times. Nothing uploads before approval and setup checks pass.', cta:'Open Schedule', view:'schedule', step:4 };
  return { title:'Your queue is working', detail:`${data.bulk.scheduled} video(s) are scheduled. Add more sources or bulk videos to keep it full.`, cta:'View schedule', view:'schedule', step:4 };
}
// Prominent channel entry: the pasted link is sent to the backend as-is;
// the backend identifies the platform/channel, loads its videos, and
// returns a short note, which is displayed verbatim.
function PasteChannelLink({ post, setToast, onLoaded, compact = false }) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');
  const [videoLinks, setVideoLinks] = useState('');
  const [limitedSource, setLimitedSource] = useState(null);
  const submit = async event => {
    event.preventDefault();
    if (!url.trim()) return setToast('Paste a channel, account, or post link first.');
    setLoading(true); setNote('');
    try {
      const result = await post('/api/channels/load', { url: url.trim() });
      const backendNote = result.note || result.warning || result.limitNote || result.message || '';
      setNote(backendNote);
      setLimitedSource(result.needsVideoLinks || result.limited ? (result.source || null) : null);
      setToast(result.needsVideoLinks
        ? 'Account saved.'
        : result.message || 'Channel loaded. See its videos in Watch Accounts.');
      setUrl('');
      onLoaded?.(result);
    } catch { /* backend error already shown verbatim */ }
    finally { setLoading(false); }
  };
  return (
    <section className={`card pasteChannelCard ${compact ? 'compact' : ''}`}>
      <div>
        <p className="eyebrow">PASTE CHANNEL LINK</p>
        <h2>Load a channel’s videos</h2>
        <p className="muted">Paste a YouTube, TikTok, Instagram, or Facebook channel, account, or post link. The backend loads its videos into Watch Accounts. Topic only — each video you pick becomes a new original AI video, never a copy.</p>
      </div>
      <form className="pasteChannelForm" onSubmit={submit}>
        <input value={url} onChange={e => setUrl(e.target.value)} disabled={loading}
          aria-label="Channel, account, or post link"
          placeholder="https://www.youtube.com/@channel · tiktok.com/@name · instagram.com/name · facebook.com/page" />
        <button className="primary big" disabled={loading}>{loading ? 'Loading channel…' : 'Load channel videos'}</button>
      </form>
      {note && <div className="loginDemoNotice" role="note">{note}</div>}
      {limitedSource && <div className="bulkVideoLinks">
        <label>Paste video links to load videos.
          <textarea rows="5" value={videoLinks} onChange={e => setVideoLinks(e.target.value)}
            placeholder={'https://www.tiktok.com/@name/video/…\nhttps://www.tiktok.com/@name/video/…'} /></label>
        <button className="primary" disabled={loading || !videoLinks.trim()} onClick={async () => {
          setLoading(true);
          try {
            const result = await post('/api/source-posts/import', {
              urls: videoLinks.trim(), sourceId: limitedSource.id, autoCreateDraft: false
            });
            setToast(result.imported
              ? `${result.imported} video(s) loaded into the grid${result.duplicates ? `, ${result.duplicates} duplicate(s) skipped` : ''}.`
              : 'Those videos were already loaded. No duplicates added.');
            if (result.errors?.length) setNote(`${result.errors.length} link(s) could not load: ${result.errors[0].error}`);
            setVideoLinks('');
            onLoaded?.({ source: limitedSource, note });
          } catch { /* backend error already shown verbatim */ }
          finally { setLoading(false); }
        }}>Load videos</button>
        <small className="muted">Each loaded video can become a new original AI video (topic only).</small>
      </div>}
    </section>
  );
}
function Home({ data, post, setToast, setView, setWatchTab, setContentTab, setChannelLoad }) {
  const next = nextJourney(data);
  const setup = setupState(data);
  const setupDone = setup.filter(step => step.done).length;
  const blockers = setup.filter(step => !step.done).slice(0, 3);
  const counts = [
    ['Watched accounts', data.sources?.length || 0, () => { setWatchTab('accounts'); setView('sources'); }],
    ['Found posts', data.sourcePosts?.length || 0, () => { setWatchTab('found'); setView('sources'); }],
    ['Videos being made', data.aiJobs?.length || 0, () => setView('create')],
    ['Waiting for review', data.videos.filter(v => v.status === 'draft').length, () => setView('review')],
    ['Scheduled', data.bulk.scheduled || 0, () => setView('schedule')]
  ];
  return <>
    <section className="homeHero">
      <div>
        <p className="eyebrow">HOME</p>
        <h1>Channel dashboard</h1>
        <p className="lede">Shorts Factory watches source accounts, uses each post only as a topic, creates an original video, checks copyright and facts, then schedules it to your YouTube channel.</p>
        <div className="nextActionCard">
          <small>YOUR NEXT STEP</small><h2>{next.title}</h2><p>{next.detail}</p>
          <div className="buttonRow">
            <button className="primary big" onClick={() => setView(next.view)}>{next.cta}</button>
          </div>
        </div>
      </div>
      <article className="card setupSummary">
        <Ring value={Math.round(setupDone / setup.length * 100)} label="setup complete" />
        <h2>{setupDone} of {setup.length} setup steps done</h2>
        {blockers.length ? blockers.map(step => <button key={step.key} className="missionRow" onClick={() => setView('setup')}>
          <span className="check">!</span><span><strong>{step.title}</strong><small>{step.detail}</small></span><span>→</span>
        </button>) : <p className="muted">Setup is complete. Automation can run after approval.</p>}
      </article>
    </section>
    <section className="watchHero">
      <div><p className="eyebrow">OTHER ACCOUNTS → YOUR ORIGINAL VIDEOS</p>
      <h2>Watch another account</h2>
      <p>Add TikTok, YouTube, Instagram, or Facebook accounts. When they post, the system uses the topic only and creates a new original AI video for your channel. It does not copy their content.</p></div>
      <div className="watchActions">
        <button className="primary big" onClick={() => { setWatchTab('accounts'); setView('sources'); }}>Watch another account</button>
        <button className="secondary big" onClick={() => { setWatchTab('paste'); setView('sources'); }}>Paste a post link</button>
      </div>
    </section>
    <PasteChannelLink post={post} setToast={setToast} onLoaded={result => {
      setChannelLoad(result); setWatchTab('found'); setView('sources');
    }} />
    <section className="card">
      <div className="cardHead"><div><p className="eyebrow">THE FULL FLOW</p><h2>From source post to uploaded Short</h2></div>
</div>
      <FlowSteps current={next.step} />
    </section>
    <section className="automationHero">
      <div><p className="eyebrow">AUTOMATION</p><h2>{data.settings.automationPaused ? 'Automation is paused' : setupDone < setup.length ? 'Automation is blocked by setup' : 'Automation is on'}</h2>
      <p>Last run: {data.settings.lastAutoCheckAt ? fmtDate(data.settings.lastAutoCheckAt) : 'not run yet'} · Next source check: {data.watcher.nextCheckAt ? fmtDate(data.watcher.nextCheckAt) : 'not scheduled'} · Next upload: {data.bulk.nextUploadAt ? fmtDate(data.bulk.nextUploadAt) : 'no slot booked'}.</p>
      <p>{data.settings.lastAutoCheckSummary || 'It will check watched accounts, create original videos, run safety checks, then schedule approved videos.'}</p></div>
      <button className="primary big" onClick={() => setView('automation')}>Open Automation</button>
    </section>
    <section className="studioDashboardGrid">
      <article className="card"><p className="eyebrow">CHANNEL ANALYTICS</p><h2>{data.youtubeConnection ? data.youtubeConnection.channelTitle : 'Connect your channel'}</h2>
        <div className="metricGrid">
          <div><strong>{data.youtubeConnection?.subscriberCount ?? '—'}</strong><span>Subscribers</span></div>
          <div><strong>{data.insights.recordedViews ?? '—'}</strong><span>Recorded views</span></div>
          <div><strong>{data.videos.filter(v=>v.status==='uploaded').length}</strong><span>Uploaded here</span></div>
          <div><strong>{data.bulk.scheduled || 0}</strong><span>Scheduled</span></div>
        </div>
        <p className="muted">Local workspace data only. YouTube audience analytics and revenue are not shown until real YouTube data is connected.</p>
        <button className="secondary" onClick={() => setView('analytics')}>Open Analytics</button></article>
      <article className="card"><p className="eyebrow">LATEST VIDEO</p>
        {data.videos[0] ? <><div className="latestThumb"><span>{data.videos[0].thumbnailText || 'SHORT'}</span><strong>{data.videos[0].title}</strong></div>
          <p>{data.videos[0].status.replaceAll('_',' ')} · {fmtDate(data.videos[0].publishAt)} · Views {data.videos[0].views ?? 'not available'}</p>
          <button className="secondary" onClick={() => { setContentTab('videos'); setView('content'); }}>Manage in Content</button></>
        : <p className="muted">No video yet. Watch an account or paste a post link to create the first one.</p>}</article>
      <article className="card"><p className="eyebrow">ALERTS</p><h2>Needs attention</h2>
        <button className="missionRow" onClick={() => setView('copyright')}><span className="check">!</span><span><strong>Copyright</strong><small>{data.videos.filter(v=>['high','blocked'].includes(v.copyrightReport?.level)).length} blocked/high-risk video(s)</small></span><span>→</span></button>
        <button className="missionRow" onClick={() => setView('sources')}><span className="check">◎</span><span><strong>Watch Accounts</strong><small>{data.sources?.filter(x=>x.lastError).length || 0} account check error(s)</small></span><span>→</span></button>
        <button className="missionRow" onClick={() => setView('automation')}><span className="check">↻</span><span><strong>Automation</strong><small>{data.settings.lastAutoCheckSummary || 'No automation run recorded yet.'}</small></span><span>→</span></button></article>
      <article className="card"><p className="eyebrow">LATEST ACTIVITY</p><h2>Comments & activity</h2>
        <p className="muted">YouTube comments are not connected yet. Latest workspace activity:</p>
        {(data.events || []).slice(0,3).map(event => <div className="activityRow" key={event.id}><Pill>{String(event.event || 'activity').replaceAll('_',' ')}</Pill><span>{event.detail}</span><small>{fmtDate(event.createdAt)}</small></div>)}
        {!data.events?.length && <p className="muted">No activity yet.</p>}
        <button className="ghost" onClick={() => setView('activity')}>View activity</button></article>
    </section>
    <section className="countGrid" aria-label="Workspace counts">
      {counts.map(([label,count,open]) => <button key={label} className="countCard" onClick={open}>
        <strong>{count}</strong><span>{label}</span><small>Open →</small></button>)}
    </section>
    <section className="grid2">
      <article className="card"><h2>Start in one of two ways</h2>
        <p><strong>Watch an account:</strong> best when you want new posts checked automatically.</p>
        <p><strong>Paste one post link:</strong> best for testing one topic now.</p>
        <button className="primary" onClick={() => setView('sources')}>Watch another account</button>
      </article>
      <article className="card"><h2>Safety rule</h2>
        <p>The system must not copy another creator’s video, script, images, music, or thumbnail. It uses the topic, creates a new angle, and checks similarity before approval.</p>
        <button className="secondary" onClick={() => setView('review')}>See review checks</button>
      </article>
    </section>
  </>;
}
function ActivityTimeline({ data }) {
  const [filter, setFilter] = useState('all');
  const groups = useMemo(() => {
    const map = new Map();
    (data.events || []).forEach(event => {
      const key = event.videoId || 'workspace';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(event);
    });
    return [...map.entries()];
  }, [data.events]);
  const matches = event => filter === 'all' || `${event.event || ''} ${event.detail || ''}`.toLowerCase().includes(filter);
  return <section className="card">
    <PageHead eyebrow="ACTIVITY" title="What happened?" text="A plain-English history grouped by video or workspace. Use it to confirm saves, checks, approvals, and upload results." />
    <div className="toolbar">
      {[['all','All'],['copyright','Copyright'],['upload','Uploads'],['setting','Settings'],['secret','Secrets'],['source','Sources'],['auto','Automation']].map(([id,label]) =>
        <button key={id} className={filter === id ? 'primary' : 'ghost'} onClick={() => setFilter(id)}>{label}</button>)}
    </div>
    {!groups.length && <EmptyState title="No activity yet" text="Actions you take will appear here with the time and result." />}
    {groups.length > 0 && !groups.some(([, events]) => events.some(matches)) &&
      <EmptyState title="Nothing in this filter" text="Try another activity filter." />}
    {groups.map(([key, events]) => {
      const shown = events.filter(matches);
      if (!shown.length) return null;
      const video = data.videos.find(v => v.id === key);
      return <CustomAccordion key={key} defaultOpen className="activityGroup"
        title={`${video?.title || 'Workspace activity'} (${shown.length})`}>
        {shown.slice(0, 40).map(event => <div key={event.id} className="activityRow">
          <StatusPill status={event.event || 'activity'} /><span>{event.detail}</span><small>{fmtDate(event.createdAt)}</small></div>)}
      </CustomAccordion>;
    })}
  </section>;
}
function MoreTools(props) {
  const tab = props.moreTab || 'script'; const setTab = props.setMoreTab;
  const tabs = [['script','Script editor'],['board','Production board'],['media','Media tools'],['insights','Local numbers'],['activity','Activity']];
  return <>
    <PageHead eyebrow="MORE TOOLS" title="Optional tools" text="You do not need these for the main source-to-upload flow. Use them when you want scripts, production tracking, numbers, or history." />
    <section className="moreGrid">
      <button onClick={() => props.setView('content')}><strong>Content</strong><span>Videos, drafts, schedule, calendar, and upload status.</span></button>
      <button onClick={() => props.setView('automation')}><strong>Automation</strong><span>Pause/resume, run now, auto-create, auto-approve, and upload rules.</span></button>
      <button onClick={() => props.setView('setup')}><strong>Setup</strong><span>Database, YouTube, AI, video maker, storage, and test.</span></button>
      <button onClick={() => props.setView('settings')}><strong>Settings</strong><span>Posting, AI, copyright safety, automation, and account.</span></button>
      <button onClick={() => props.setView('copyright')}><strong>Copyright</strong><span>Risk checks, licence records, claims, and fixes.</span></button>
      <button onClick={() => props.setView('analytics')}><strong>Analytics</strong><span>Local queue and production numbers. No fake YouTube stats.</span></button>
      <button onClick={() => props.setView('sources')}><strong>Watch Accounts</strong><span>Watched accounts, found posts, and paste-a-post.</span></button>
    </section>
    <nav className="tabs" aria-label="More tools">
      {tabs.map(([id,label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
    </nav>
    {tab === 'script' && <ScriptRoom {...props} />}
    {tab === 'board' && <Board {...props} />}
    {tab === 'media' && <MediaTools {...props} />}
    {tab === 'insights' && <Insights {...props} />}
    {tab === 'activity' && <ActivityTimeline data={props.data} />}
  </>;
}

// Interface only: every action runs on the backend ffmpeg tool.
function MediaTools({ data, api, setToast, setError }) {
  const [url, setUrl] = useState('');
  const [result, setResult] = useState(null);
  const [working, setWorking] = useState('');
  const tools = data.system.mediaTools;
  const run = async (label, path, body = {}) => {
    if (!url.trim()) { setError('Paste an HTTPS video file URL first.'); return; }
    setWorking(label); setResult(null);
    try {
      const out = await api(path, { method: 'POST', body: JSON.stringify({ url: url.trim(), ...body }) });
      setResult({ label, ...out });
      setToast(`${label} finished.`);
    } catch (err) { setError(err.message); }
    finally { setWorking(''); }
  };
  const probe = result?.probe;
  return <section className="card">
    <div className="cardHead"><h2>Media tools</h2>
      <span className="pill">{tools?.ffmpeg ? 'ffmpeg ready' : 'ffmpeg not available'}</span></div>
    <p className="muted">Download and process your own or rendered video files on the backend.
      Downloaded source media is never posted as-is; posting still needs AI transformation and copyright checks.</p>
    <label>Video file URL (HTTPS, direct MP4/MOV/WebM link)
      <input value={url} onChange={event => setUrl(event.target.value)} placeholder="https://example.com/video.mp4" /></label>
    <div className="buttonRow">
      <button className="primary" disabled={Boolean(working)} onClick={() => run('Download', '/api/media/download')}>Download</button>
      <button className="secondary" disabled={Boolean(working)} onClick={() => run('Probe', '/api/media/tools/probe')}>Probe</button>
      <button className="secondary" disabled={Boolean(working)} onClick={() => run('Thumbnail', '/api/media/tools/thumbnail', { atSeconds: 1 })}>Thumbnail</button>
      <button className="secondary" disabled={Boolean(working)} onClick={() => run('Extract audio', '/api/media/tools/extract-audio')}>Extract audio</button>
      <button className="secondary" disabled={Boolean(working)} onClick={() => run('Convert 9:16', '/api/media/tools/convert')}>Convert 9:16</button>
    </div>
    {working && <p className="muted">{working} running on the backend…</p>}
    {probe && <p>Duration: {probe.durationSeconds ? `${Math.round(probe.durationSeconds)}s` : 'unknown'}
      {probe.video ? ` · Video: ${probe.video.codec} ${probe.video.width}×${probe.video.height}` : ''}
      {probe.audio ? ` · Audio: ${probe.audio.codec}` : ''} · Size: {Math.round((probe.sizeBytes || 0) / 1024)} KB</p>}
    {result?.media && <p>Saved: <a href={result.media.fileUrl} target="_blank" rel="noreferrer">{result.media.fileName}</a>
      {' '}({Math.round(result.media.size / 1024)} KB)</p>}
    {result?.fileUrl && <p>Output: <a href={result.fileUrl} target="_blank" rel="noreferrer">{result.fileName || 'Open file'}</a>
      {' '}({Math.round((result.size || 0) / 1024)} KB)</p>}
    {(result?.dataUrl || result?.fileUrl) && result.label === 'Thumbnail' &&
      <img src={result.dataUrl || result.fileUrl} alt="Video thumbnail" style={{ maxWidth: 180, borderRadius: 12 }} />}
  </section>;
}

function Automation({ data, post, put, setView, setToast }) {
  const [form, setForm] = useState({ ...data.settings });
  const dirtyRef = useRef(false);
  useEffect(() => { if (!dirtyRef.current) setForm({ ...data.settings }); }, [data.settings]);
  const setup = setupState(data);
  const blockers = setup.filter(step => !step.done);
  const live = !data.settings.automationPaused && blockers.length === 0;
  const status = data.settings.automationPaused ? 'Paused' : blockers.length ? 'Blocked' : 'On';
  const chain = [
    ['Check watched accounts', data.sources?.length ? `${data.sources.filter(x=>x.enabled).length} active` : 'No accounts yet', data.watcher.nextCheckAt ? `Next ${fmtDate(data.watcher.nextCheckAt)}` : 'Add an account first', 'sources', 'Watch Accounts'],
    ['Fetch new posts', `${data.sourcePosts?.length || 0} posts found`, 'Duplicates are skipped automatically', 'sources', 'Found posts'],
    ['Create AI videos', form.watcherAutoCreateDraft ? 'Auto-create on' : 'Auto-create off', data.system.watcher.ai ? 'AI key ready' : 'Template only until AI key is added', 'create', 'Create'],
    ['Copyright + fact check', 'Runs before approval', 'High risk is blocked from auto-approve/upload', 'copyright', 'Copyright'],
    ['Approve', form.watcherAutoApprove ? 'Auto-approve on with safety limits' : 'Manual approval', 'Rendered file + facts + low copyright risk required', 'review', 'Review'],
    ['Schedule', `${form.postsPerDay || 1} post(s)/day at ${form.dailyTime}`, `${data.bulk.scheduled || 0} scheduled`, 'schedule', 'Schedule'],
    ['Upload', live ? 'Ready for due approved videos' : status, data.bulk.nextUploadAt ? `Next ${fmtDate(data.bulk.nextUploadAt)}` : 'No upload slot booked', 'schedule', 'Upload queue']
  ];
  const save = async patch => {
    const next = { ...form, ...patch }; setForm(next);
    dirtyRef.current = true;
    try {
      await put('/api/settings', next, 'Automation settings saved. See Activity for confirmation.');
      dirtyRef.current = false;
    } catch { /* error toast already shown; keep local edits */ }
  };
  const edit = patch => { dirtyRef.current = true; setForm({ ...form, ...patch }); };
  return <>
    <PageHead eyebrow="AUTOMATION" title="Automation" purpose="See and control the full automatic chain from watched accounts to upload."
      text="Automation is only live when setup, channel connection, storage/timer, and the private test are complete. If anything is missing, this page says exactly what blocks it." />
    <section className={`automationStatus ${status.toLowerCase()}`}>
      <div><small>STATUS</small><h2>{status}</h2>
      <p>Last run: {data.settings.lastAutoCheckAt ? fmtDate(data.settings.lastAutoCheckAt) : 'not run yet'} · Next source check: {data.watcher.nextCheckAt ? fmtDate(data.watcher.nextCheckAt) : 'not scheduled'} · Next upload: {data.bulk.nextUploadAt ? fmtDate(data.bulk.nextUploadAt) : 'none booked'}</p>
      <p>{data.settings.lastAutoCheckSummary || 'Next action: check watched accounts and due approved videos.'}</p></div>
      <div className="buttonRow">
        <button className="primary big" onClick={() => save({ automationPaused: !form.automationPaused })}>
          {form.automationPaused ? 'Resume automation' : 'Pause automation'}</button>
        <button className="secondary big" onClick={() => post('/api/auto-check', {}, 'Automation check finished. See Activity for the result.')}>Run check now</button>
      </div>
    </section>
    {blockers.length > 0 && <section className="card blockerCard"><h2>Why automation is not live yet</h2>
      {blockers.map(step => <div key={step.key} className="missionRow"><span className="check">!</span>
        <span><strong>{step.title}</strong><small>{step.detail}</small></span>
        <button className="secondary" onClick={() => setView('setup')}>Fix in Setup</button></div>)}
    </section>}
    <section className="card"><h2>Automatic chain</h2>
      <ol className="automationChain">{chain.map(([title,state,detail,view,label],index) => <li key={title}>
        <span>{index+1}</span><div><strong>{title}</strong><small>{state} · {detail}</small></div>
        <button className="ghost" onClick={() => setView(view)}>{label} →</button></li>)}</ol>
    </section>
    <section className="grid2">
      <article className="card"><h2>Simple controls</h2>
        <CustomCheckbox variant="toggle" checked={Boolean(form.watcherEnabled)} onChange={checked=>save({watcherEnabled:checked})} label="Check watched accounts automatically" />
        <CustomCheckbox variant="toggle" checked={Boolean(form.watcherAutoCreateDraft)} onChange={checked=>save({watcherAutoCreateDraft:checked})} label="Auto-create AI video jobs for new posts" />
        <CustomCheckbox variant="toggle" checked={Boolean(form.watcherAutoGenerate)} onChange={checked=>save({watcherAutoGenerate:checked})} label="Auto-write script/package after fetch" />
        <CustomCheckbox variant="toggle" checked={Boolean(form.watcherAutoApprove)} label="Auto-approve when all safety checks pass"
          onChange={async checked=>{ if(checked && !(await confirmDialog('Auto-approve only works after rendered file, fact-check, and low copyright risk. Turn it on?', { confirmLabel: 'Turn on' }))) return; save({watcherAutoApprove:checked}); }} />
        <CustomCheckbox variant="toggle" checked={Boolean(form.approvalRequired)} onChange={checked=>save({approvalRequired:checked})} label="Require my approval before upload" />
        <p className="muted">Safety limit: auto-approve maximum copyright risk is {form.copyrightAutoApproveMaxRisk ?? 'the backend default'}/100. High/blocked risk never auto-uploads.</p>
      </article>
      <article className="card"><h2>Posting rules</h2>
        <div className="formGrid">
          <label>Posting time<CustomTime ariaLabel="Posting time" value={form.dailyTime} onChange={value=>edit({dailyTime:value})} /></label>
          <label>Posts per day<CustomNumber ariaLabel="Posts per day" min={1} max={6} value={form.postsPerDay} onChange={value=>edit({postsPerDay:Number(value)})} /></label>
          <label>Maximum uploads per run<CustomNumber ariaLabel="Maximum uploads per run" min={1} max={20} value={form.maxUploadsPerRun} onChange={value=>edit({maxUploadsPerRun:Number(value)})} /></label>
          <label>Retry failed uploads<CustomSelect ariaLabel="Retry failed uploads" value={form.retryPolicy}
            onChange={value=>edit({retryPolicy:value})}
            options={[{value:'manual',label:'Ask me first'},{value:'safe_auto',label:'Retry only safe failures'}]} /></label>
        </div>
        <button className="primary" onClick={() => save({})}>Save posting rules</button>
        <p className="muted">Uncertain uploads become “needs check” and are never retried blindly, because retrying could create a duplicate.</p>
      </article>
    </section>
    <CustomAccordion className="card advancedDetails" title="Advanced automation details">
      <p><strong>Cron</strong> is the automatic timer. <strong>Render worker</strong> makes the MP4. <strong>Storage</strong> keeps the finished file until upload time.</p>
      <p>Timer secret: {data.system.env?.CRON_SECRET ? 'ready' : 'missing'} · Storage: {(data.system.storage.configured ?? data.system.storage.blobConfigured) ? 'ready' : 'not connected'} · Video maker: {data.system.watcher.renderWorker ? 'ready' : 'not connected'}.</p>
      <div className="buttonRow">
        <button className="secondary" onClick={() => post('/api/sources/check-all', {}, 'Watched accounts checked. See Found posts and Activity.')}>Check watched accounts now</button>
        <button className="secondary" onClick={() => post('/api/dry-run', {}, 'Safe dry-run finished. Nothing was uploaded.')}>Safe dry-run</button>
        <button className="primary" onClick={async () => { if(await confirmDialog('Process due approved videos now? Setup and safety gates still apply.', { confirmLabel: 'Process now' })) post('/api/auto-check', {processDue:true}, 'Due queue processed safely. See Activity.'); }}>Process due uploads now</button>
        <button className="ghost" onClick={() => setView('setup')}>Open Setup</button>
      </div>
    </CustomAccordion>
    <ActivityTimeline data={data} />
  </>;
}

function ScriptRoom({ data, put, post, selectedPipelineId, setSelectedPipelineId, setView }) {
  const item = data.pipeline.find(p => p.id === selectedPipelineId) || data.pipeline[0];
  const [form, setForm] = useState(null);
  useEffect(() => { if (item) setForm({ ...item, checklist: { ...item.checklist } }); }, [item?.id]);
  if (!item || !form) return <p className="muted">No production item yet. Topics come from Watch Accounts — create a video there first.</p>;
  const count = words(form.script); // word-count display only (interface)
  const [scriptCheck, setScriptCheck] = useState(null);
  const runScriptCheck = async () => {
    const result = await post('/api/tools/script-check', {
      hook: form.hook, script: form.script, source1: form.source1, source2: form.source2
    }, 'Script checked by the backend.');
    setScriptCheck(result);
  };
  const save = () => put(`/api/pipeline/${encodeURIComponent(item.id)}/production`, {
    hook: form.hook, script: form.script, visualNotes: form.visualNotes,
    thumbnailText: form.thumbnailText, targetSeconds: form.targetSeconds,
    source1: form.source1, source2: form.source2, checklist: form.checklist
  }, 'Script and production notes saved.');
  return (
    <>
      <PageHead eyebrow="MORE TOOLS · SCRIPT EDITOR" title="Edit a manual script" purpose="Write or fix a script and add two reliable fact sources." text="Target: 20–30 seconds, hook in the first second, 10–12 scenes, and word-by-word captions." />
      <section className="scriptLayout">
        <article className="card">
          <label>Production item
            <CustomSelect ariaLabel="Production item" value={item.id} onChange={setSelectedPipelineId}
              options={data.pipeline.map(p => ({ value: p.id, label: `${p.dayNumber}. ${p.title}` }))} />
          </label>
          <label>Hook<textarea value={form.hook} onChange={e => setForm({ ...form, hook: e.target.value })} /></label>
          <label>Script ({count} words)
            <textarea className="scriptBox" value={form.script} onChange={e => setForm({ ...form, script: e.target.value })}
              placeholder="50-80 words. Hook, mechanism, payoff. No unsupported superlatives." />
          </label>
          <div className="formGrid">
            <label>Source 1<input value={form.source1} onChange={e => setForm({ ...form, source1: e.target.value })} placeholder="NASA, Britannica, Smithsonian…" /></label>
            <label>Source 2<input value={form.source2} onChange={e => setForm({ ...form, source2: e.target.value })} placeholder="Second independent source" /></label>
            <label>Thumbnail / cover text<input value={form.thumbnailText} onChange={e => setForm({ ...form, thumbnailText: e.target.value })} maxLength="32" /></label>
            <div className="field">Target seconds
              <span className="rangeWithNumber">
                <CustomRange ariaLabel="Target seconds" min={20} max={30} unit="s" value={form.targetSeconds}
                  onChange={value => setForm({ ...form, targetSeconds: value })} />
                <CustomNumber ariaLabel="Target seconds value" min={20} max={30} value={form.targetSeconds}
                  onChange={value => setForm({ ...form, targetSeconds: Number(value) })} />
              </span>
            </div>
          </div>
          <label>Visual notes<textarea value={form.visualNotes} onChange={e => setForm({ ...form, visualNotes: e.target.value })} /></label>
          <div className="buttonRow">
            <button className="primary" onClick={save}>Save script</button>
            <button className="secondary" onClick={runScriptCheck}>Check script (backend)</button>
            <button className="secondary" onClick={async () => { try { await save(); setView('board'); } catch { /* toast shown */ } }}>Save and open production board</button>
            <button className="ghost" onClick={() => post(`/api/pipeline/${encodeURIComponent(item.id)}/to-draft`, {}, 'Draft created in Content → Drafts.')}>Create publish draft</button>
          </div>
        </article>
        <aside className="card sticky">
          <div className="metricGrid">
            <div><strong>{count}</strong><small>words (display)</small></div>
            <div><strong>{scriptCheck ? `${scriptCheck.durationSeconds}s` : '—'}</strong><small>backend duration</small></div>
            <div><strong>{scriptCheck?.sceneEstimate ?? '—'}</strong><small>backend scenes</small></div>
            <div><strong>{item.scores.overall}</strong><small>topic score</small></div>
          </div>
          {scriptCheck ? <>
            <p><strong>{scriptCheck.ready ? 'Ready (backend verdict)' : 'Not ready yet (backend verdict)'}</strong> · {scriptCheck.wordCount} words</p>
            {(scriptCheck.checks || []).map((check, index) => (
              <div key={check.id || index} className="missionRow">
                <span className={checkPassed(check) ? 'check done' : 'check'}>{checkPassed(check) ? '✓' : ''}</span>
                <span>{checkLabel(check)}{!checkPassed(check) && check.fix ? <small> Fix: {check.fix}</small> : null}</span>
              </div>
            ))}
          </> : <p className="muted">Run “Check script (backend)” for the duration, scene estimate, and spec verdicts. The frontend does not compute them.</p>}
          <p className="muted">Sources entered: <strong>{[form.source1, form.source2].filter(Boolean).length} of 2</strong> (the backend verifies fact-check status). Replace anything unverified instead of guessing.</p>
        </aside>
      </section>
    </>
  );
}

function Board({ data, put, post, setSelectedPipelineId, setView }) {
  const move = async (item, stage) => {
    if (!STAGES.includes(stage)) return;
    await put(`/api/pipeline/${encodeURIComponent(item.id)}`, { stage }, `Moved to ${stageLabel(stage)}.`);
  };
  return (
    <>
      <PageHead eyebrow="MORE TOOLS · PRODUCTION BOARD" title="Track manual production" purpose="See where each production item is stuck and what is missing." text="Drag a card or use the arrows. Checklist progress shows the blocker." />
      <section className="kanban">
        {STAGES.map(stage => (
          <div key={stage} className="kanbanCol"
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              const item = data.pipeline.find(p => p.id === e.dataTransfer.getData('text/plain'));
              if (item) move(item, stage);
            }}>
            <h3>{stageLabel(stage)} <span>{data.pipeline.filter(p => p.stage === stage).length}</span></h3>
            {data.pipeline.filter(p => p.stage === stage).map(item => {
              const index = STAGES.indexOf(stage);
              const blockers = Object.entries(item.checklist || {}).filter(([, done]) => !done).map(([key]) => key);
              return (
                <article key={item.id} className="boardCard" draggable
                  onDragStart={e => e.dataTransfer.setData('text/plain', item.id)}>
                  <div className="cardHead"><Pill>{item.category}</Pill><strong>{item.scores.overall}</strong></div>
                  <h4>{item.title}</h4>
                  <div className="barTrack"><i style={{ width: `${item.checklistProgress?.percent || 0}%` }} /></div>
                  <small>{item.checklistProgress?.done || 0}/{item.checklistProgress?.total || 0} ready · {String(item.factCheckStatus || 'not started').replaceAll('_', ' ')}</small>
                  {blockers.length > 0 && <small className="blockerText">Missing: {blockers.join(', ')}</small>}
                  <div className="checklist">
                    {Object.entries(item.checklist || {}).map(([key, done]) => (
                      <CustomCheckbox key={key} checked={Boolean(done)} label={key}
                        onChange={checked => put(`/api/pipeline/${encodeURIComponent(item.id)}/production`, {
                          checklist: { ...item.checklist, [key]: checked }
                        }, 'Checklist updated.')} />
                    ))}
                  </div>
                  <div className="buttonRow">
                    <button className="ghost" disabled={index === 0} onClick={() => move(item, STAGES[index - 1])}>←</button>
                    <button className="ghost" onClick={() => { setSelectedPipelineId(item.id); setView('script'); }}>Script</button>
                    <button className="ghost" disabled={index === STAGES.length - 1} onClick={() => move(item, STAGES[index + 1])}>→</button>
                  </div>
                  {!item.videoId && <button className="secondary full" onClick={() => post(`/api/pipeline/${encodeURIComponent(item.id)}/to-draft`, {}, 'Draft created.')}>Create draft</button>}
                </article>
              );
            })}
          </div>
        ))}
      </section>
    </>
  );
}

function PageHead({ eyebrow, title, text, purpose }) {
  return <section className="pageHead"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>
    {purpose && <p className="purpose"><strong>What is this page for?</strong> {purpose}</p>}<p>{text}</p></section>;
}


function CopyrightReportView({ report }) {
  if (!report) return <p className="muted">Run the test before approval, scheduling, or upload.</p>;
  const similarity = report.similarity && typeof report.similarity === 'object'
    ? Object.entries(report.similarity).filter(([, v]) => ['string','number','boolean'].includes(typeof v))
    : [];
  return <>
    <Bar label="Risk score" value={Number(riskOf(report)) || 0} max={100} tone={report.level === 'low' ? 'lime' : ''} />
    <small>Level: <strong>{report.level}</strong> · Checked {fmtDate(report.checkedAt)} · {report.checkerVersion || 'backend checker'} ·
      provider {report.providerConfigured ? 'configured' : 'not configured'}</small>
    {similarity.length > 0 && <p className="muted">Similarity (backend): {similarity.map(([k, v]) => `${k.replaceAll('_',' ')}: ${v}`).join(' · ')}</p>}
    <div className="findingList">
      {(report.findings || []).map((finding, index) => (
        <article className={`finding ${finding.severity || ''}`} key={`${finding.id || finding.code || index}`}>
          <strong>{finding.label || finding.title || finding.id || 'Finding'}{finding.severity ? <small> {finding.severity}</small> : null}</strong>
          <p>{finding.detail}</p>
          {finding.fix && <small><b>Fix:</b> {finding.fix}</small>}
        </article>
      ))}
      {!report.findings?.length && <p className="muted">No findings from the backend checker. This is not clearance.</p>}
    </div>
    <p className="muted">{report.disclaimer || 'This checker reduces risk. It is not clearance and cannot guarantee no claim, Content ID match, or strike.'}</p>
  </>;
}

function CopyrightPanel({ title, report, history, assets, providerConfigured, claim, onRun, onSaveAssets, onSaveClaim }) {
  const defaults = {
    visuals: '', music: '', voice: '', fonts: '', trademarkReview: '',
    personLikenessReview: '', originalAngleConfirmed: false,
    independentFactCheckConfirmed: false
  };
  const [form, setForm] = useState({ ...defaults, ...(assets || {}) });
  const [claimForm, setClaimForm] = useState({
    status: claim?.status || 'not_checked', detail: claim?.detail || ''
  });
  useEffect(() => setForm({ ...defaults, ...(assets || {}) }), [JSON.stringify(assets || {})]);
  useEffect(() => setClaimForm({ status: claim?.status || 'not_checked', detail: claim?.detail || '' }),
    [claim?.status, claim?.detail]);
  const set = (key, value) => setForm({ ...form, [key]: value });
  const tone = !report ? 'warn' : report.level === 'low' ? 'good'
    : report.level === 'medium' ? 'warn' : 'bad';
  return (
    <section className="copyrightPanel">
      <div className="cardHead">
        <div><p className="eyebrow">COPYRIGHT CHECK</p><h3>{title || 'Copyright risk'}</h3></div>
        {report ? <Pill tone={tone}>{report.level} · {riskOf(report)}/100</Pill> : <Pill tone="warn">not checked</Pill>}
      </div>
      <p className="muted">
        Risk check only — it cannot guarantee no claim, Content ID match, strike, or rights-holder action.
        {providerConfigured
          ? ' External fingerprint/Content ID-like provider is configured.'
          : ' External fingerprint/Content ID check not configured; backend checks still run.'}
      </p>
      <CopyrightReportView report={report} />

      <h4>Licence and transformation record</h4>
      <div className="formGrid">
        {['visuals', 'music', 'voice', 'fonts'].map(key => (
          <label key={key}>{key[0].toUpperCase() + key.slice(1)} source / licence
            <input value={form[key] || ''} onChange={e => set(key, e.target.value)}
              placeholder="Original, provider, licence, or permission" /></label>
        ))}
        <label>Trademark / logo review<input value={form.trademarkReview || ''}
          onChange={e => set('trademarkReview', e.target.value)}
          placeholder="No logos/brand marks, or permission recorded" /></label>
        <label>Person likeness review<input value={form.personLikenessReview || ''}
          onChange={e => set('personLikenessReview', e.target.value)}
          placeholder="No real face/voice/likeness imitated" /></label>
      </div>
      <CustomCheckbox checked={Boolean(form.originalAngleConfirmed)}
        onChange={checked => set('originalAngleConfirmed', checked)}
        label="New angle and presentation confirmed: topic/facts only; original script, visuals, voice, music, captions, thumbnail, and metadata." />
      <CustomCheckbox checked={Boolean(form.independentFactCheckConfirmed)}
        onChange={checked => set('independentFactCheckConfirmed', checked)}
        label="Facts checked from independent reliable sources, not only the source creator." />
      <div className="buttonRow">
        <button className="primary" onClick={onRun}>Run copyright test (backend)</button>
        <button className="secondary" onClick={() => onSaveAssets(form)}>Save licence record + rerun</button>
      </div>

      {claim && (
        <div className="claimBox">
          <h4>YouTube claim / Content ID status</h4>
          <p className="muted">After upload this starts as “not checked”. Do not treat it as cleared until YouTube Studio/API reports the status.</p>
          <div className="formGrid">
            <label>Status<CustomSelect ariaLabel="Claim status" value={claimForm.status}
              onChange={value => setClaimForm({ ...claimForm, status: value })}
              options={[
                { value: 'not_checked', label: 'Not checked' },
                { value: 'no_claim_reported', label: 'No claim reported by YouTube' },
                { value: 'claim_reported', label: 'Claim reported' },
                { value: 'blocked', label: 'Blocked' },
                { value: 'disputed', label: 'Disputed' },
                { value: 'released', label: 'Released' }
              ]} /></label>
            <label>Detail<input value={claimForm.detail}
              onChange={e => setClaimForm({ ...claimForm, detail: e.target.value })}
              placeholder="Studio/API detail, claimant, or dispute note" /></label>
          </div>
          <button className="secondary" onClick={() => onSaveClaim(claimForm)}>Save claim status</button>
          {claim.checkedAt && <small> Last updated {fmtDate(claim.checkedAt)}</small>}
        </div>
      )}

      {(history || []).length > 1 && (
        <CustomAccordion title={`Copyright history (${history.length})`}>
          {[...history].reverse().map((entry, index) => (
            <div className="activityRow" key={index}>
              <Pill tone={entry.level === 'low' ? 'good' : entry.level === 'medium' ? 'warn' : 'bad'}>
                {entry.level} {riskOf(entry)}/100</Pill>
              <span>{entry.provider?.status || 'local'} · {entry.findings?.length || 0} findings</span>
              <small>{fmtDate(entry.checkedAt)}</small>
            </div>
          ))}
        </CustomAccordion>
      )}
    </section>
  );
}


function ContentPage(props) {
  const tab = props.contentTab || 'videos';
  const tabs = [
    ['videos','Videos'], ['shorts','Shorts'], ['drafts','Drafts'], ['scheduled','Scheduled'],
    ['uploaded','Uploaded'], ['problem','Failed / Needs check'], ['creating','Creating']
  ];
  const filter = { videos:'all', shorts:'all', drafts:'draft', scheduled:'scheduled', uploaded:'uploaded', problem:'problem' }[tab] || 'all';
  return <>
    <PageHead eyebrow="CONTENT" title="Channel content"
      purpose="Manage every video like a creator studio: drafts, Shorts, scheduled, uploaded, failed, and AI videos still being created."
      text="Select videos for bulk actions, or open one video to edit details, copyright, fact-check, schedule, and activity." />
    <nav className="tabs studioTabs" aria-label="Content">
      {tabs.map(([id,label]) => <button key={id} className={tab === id ? 'active' : ''}
        onClick={() => props.setContentTab(id)}>{label}
        <small>{id === 'creating' ? props.data.aiJobs?.length || 0
          : id === 'videos' || id === 'shorts' ? props.data.videos.length
          : id === 'drafts' ? props.data.videos.filter(v=>v.status==='draft').length
          : id === 'scheduled' ? props.data.videos.filter(v=>v.status==='scheduled').length
          : id === 'uploaded' ? props.data.videos.filter(v=>v.status==='uploaded').length
          : props.data.videos.filter(v=>['failed','needs_check'].includes(v.status)).length}</small>
      </button>)}
    </nav>
    {tab === 'creating'
      ? <Watcher {...props} mode="creating" />
      : <Publish {...props} mode={['scheduled','uploaded','problem'].includes(tab) ? 'schedule' : 'review'} initialFilter={filter} />}
    {tab === 'scheduled' && <Calendar {...props} />}
  </>;
}

function CopyrightPage(props) {
  // Interface only for the backend Copyright Testing tool: this page sends
  // a video/job id or an ad-hoc draft to the backend and displays the
  // returned report, history, and override result. No risk is computed here.
  const { data, post, put, api, setView, setSelectedVideoId, setContentTab } = props;
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [history, setHistory] = useState(null);
  const [adhoc, setAdhoc] = useState({
    title: '', script: '', description: '', sourceTitle: '', sourceText: '',
    sourceUrl: '', thumbnailUrl: '', mediaUrl: '', attribution: '',
    licenceNotes: '', disclosure: '', originalAngleConfirmed: false,
    factCheckStatus: 'not_started'
  });
  const [adhocReport, setAdhocReport] = useState(null);
  const rows = [
    ...data.videos.map(video => ({
      key:`video:${video.id}`, kind:'video', item:video, title:video.title,
      report:video.copyrightReport, source:video.sourceUrl || video.sourcePlatform || 'Manual / bulk video',
      status:video.status, claim:video.youtubeClaimStatus
    })),
    ...(data.aiJobs || []).map(job => ({
      key:`job:${job.id}`, kind:'job', item:job,
      title:job.package?.title || data.sourcePosts?.find(p=>p.id===job.sourcePostId)?.title || 'AI video',
      report:job.copyrightReport, source:job.platform, status:job.stage, claim:null
    }))
  ].filter(row => {
    const level = row.report?.level || 'not_checked';
    const matches = filter === 'all' || level === filter
      || (filter === 'review' && ['medium','high'].includes(level))
      || (filter === 'claims' && row.claim && row.claim !== 'not_checked');
    return matches && `${row.title} ${row.source}`.toLowerCase().includes(query.toLowerCase());
  });
  const selected = rows.find(row => row.key === selectedKey) || rows[0];
  const counts = {
    low:data.videos.filter(v=>v.copyrightReport?.level==='low').length + (data.aiJobs||[]).filter(j=>j.copyrightReport?.level==='low').length,
    review:data.videos.filter(v=>['medium','high'].includes(v.copyrightReport?.level)).length + (data.aiJobs||[]).filter(j=>['medium','high'].includes(j.copyrightReport?.level)).length,
    blocked:data.videos.filter(v=>v.copyrightReport?.level==='blocked').length + (data.aiJobs||[]).filter(j=>j.copyrightReport?.level==='blocked').length,
    claims:data.videos.filter(v=>v.youtubeClaimStatus && v.youtubeClaimStatus !== 'not_checked').length
  };
  const targetOf = row => row.kind === 'video' ? { videoId: row.item.id } : { jobId: row.item.id };
  const loadHistory = async row => {
    if (!row) return setHistory(null);
    const param = row.kind === 'video' ? `videoId=${encodeURIComponent(row.item.id)}` : `jobId=${encodeURIComponent(row.item.id)}`;
    try {
      const result = await api(`/api/copyright/history?${param}`);
      setHistory(result.history || []);
    } catch { setHistory(row.item.copyrightHistory || []); }
  };
  useEffect(() => { loadHistory(selected); }, [selected?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const runTest = async row => {
    await post('/api/copyright/test', targetOf(row), 'Copyright test completed by the backend.');
    loadHistory(row);
  };
  const runAdhoc = async () => {
    const result = await post('/api/copyright/test', { adhoc }, 'Ad-hoc copyright test completed by the backend.');
    setAdhocReport(result.report || null);
  };
  const setAdhocField = (key, value) => setAdhoc(current => ({ ...current, [key]: value }));
  return <>
    <PageHead eyebrow="COPYRIGHT" title="Copyright testing"
      purpose="Test a video, an AI job, or any draft against the backend copyright checker and see the exact fixes."
      text="Watch Accounts use the topic only and create an original video. This checker reduces risk; it is not clearance and cannot guarantee no claim, Content ID match, or strike." />
    <section className="stageSummary">
      {[['low','Low risk',counts.low],['review','Needs review',counts.review],['blocked','Blocked',counts.blocked],['claims','Claims after upload',counts.claims]]
        .map(([id,label,count]) => <button key={id} className={filter===id?'active':''} onClick={() => setFilter(id)}>
          <strong>{count}</strong><span>{label}</span></button>)}
    </section>
    <section className="card">
      <div className="toolbar">
        <input placeholder="Search title or source…" value={query} onChange={e=>setQuery(e.target.value)} />
        <CustomSelect ariaLabel="Filter copyright checks" value={filter} onChange={setFilter}
          options={[
            { value: 'all', label: 'All checks' }, { value: 'low', label: 'Low risk' },
            { value: 'review', label: 'Needs review' }, { value: 'blocked', label: 'Blocked' },
            { value: 'not_checked', label: 'Not checked' }, { value: 'claims', label: 'Claims after upload' }
          ]} />
        <button className="secondary" onClick={() => setView('sources')}>Watch Accounts</button>
      </div>
      <div className="studioTable copyrightTable">
        <div className="studioTableHead"><span>Video</span><span>Risk</span><span>Source</span><span>Findings</span><span>Last checked</span><span>Action</span></div>
        {rows.map(row => <div key={row.key} className={`studioTableRow ${selected?.key===row.key?'selected':''}`}>
          <button className="tableTitle" onClick={() => setSelectedKey(row.key)}>
            <span className="tableThumb">{row.kind === 'job' ? 'AI' : '▶'}</span>
            <span><strong>{row.title}</strong><small>{row.kind === 'job' ? 'AI job' : 'Video'} · {String(row.status).replaceAll('_',' ')}</small></span>
          </button>
          <span>{row.report ? <Pill tone={row.report.level==='low'?'good':row.report.level==='medium'?'warn':'bad'}>{row.report.level} {riskOf(row.report)}/100</Pill> : <Pill tone="warn">not checked</Pill>}</span>
          <span>{row.source}</span>
          <span>{row.report?.findings?.length || 0}</span>
          <span>{row.report ? fmtDate(row.report.checkedAt) : 'Never'}</span>
          <span className="buttonRow">
            <button className="ghost" onClick={() => setSelectedKey(row.key)}>Details</button>
            <button className="ghost" onClick={() => runTest(row)}>Run test</button>
            {row.kind === 'video' && <button className="ghost" onClick={() => { setSelectedVideoId(row.item.id); setContentTab('videos'); setView('content'); }}>Open video</button>}
          </span>
        </div>)}
        {!rows.length && <EmptyState title="No copyright checks match" text="Create a video from Watch Accounts, clear the filter, or test a draft below."
          action="Watch another account" onAction={() => setView('sources')} />}
      </div>
    </section>
    {selected && <section className="card">
      <div className="cardHead"><div><p className="eyebrow">COPYRIGHT DETAIL</p><h2>{selected.title}</h2></div>
        <StatusPill status={selected.report?.level || 'not checked'} /></div>
      <CopyrightPanel title="Findings, fixes, licences, and claim status"
        report={selected.report}
        history={history ?? selected.item.copyrightHistory}
        assets={selected.item.copyrightAssets}
        providerConfigured={selected.report?.providerConfigured ?? data.system.watcher.copyrightProvider}
        claim={selected.kind === 'video' ? {
          status:selected.item.youtubeClaimStatus,
          detail:selected.item.youtubeClaimDetail,
          checkedAt:selected.item.youtubeClaimCheckedAt
        } : null}
        onRun={() => runTest(selected)}
        onSaveAssets={assets => put(selected.kind === 'video'
          ? `/api/videos/${encodeURIComponent(selected.item.id)}/copyright-assets`
          : `/api/ai-jobs/${encodeURIComponent(selected.item.id)}/copyright-assets`,
          { copyrightAssets:assets }, 'Licence record saved. Run the test again to refresh the report.')}
        onSaveClaim={claim => put(`/api/videos/${encodeURIComponent(selected.item.id)}/youtube-claim`, claim, 'YouTube claim status saved.')} />
      {(history || []).length > 0 && <CustomAccordion title={`Test history from backend (${history.length})`}>
        {[...history].reverse().map((entry, index) => (
          <div className="activityRow" key={index}>
            <Pill tone={entry.level === 'low' ? 'good' : entry.level === 'medium' ? 'warn' : 'bad'}>
              {entry.level} {riskOf(entry)}/100</Pill>
            <span>{entry.checkerVersion || 'backend checker'} · {entry.findings?.length || 0} findings</span>
            <small>{fmtDate(entry.checkedAt)}</small>
          </div>
        ))}
      </CustomAccordion>}
      {['high','blocked'].includes(selected.report?.level) && <div className="gateBox">
        <strong>Manual override</strong>
        <p>High/blocked risk cannot auto-approve or auto-upload. Override only after reviewing every finding; the acknowledgement is recorded by the backend.</p>
        <button className="danger" onClick={async () => {
          if (!(await confirmDialog(`Override copyright risk ${riskOf(selected.report)}/100 after reviewing every finding? The checker reduces risk; it is not clearance.`, { confirmLabel: 'Override', danger: true }))) return;
          await post('/api/copyright/override', { ...targetOf(selected), acknowledged: true }, 'Override acknowledgement recorded by the backend.');
          loadHistory(selected);
        }}>Override with acknowledgement</button>
      </div>}
    </section>}
    <section className="card">
      <div className="cardHead"><div><p className="eyebrow">AD-HOC TEST</p><h2>Test any draft</h2></div></div>
      <p className="muted">Paste your original draft and, if it was inspired by another post, that source text. Topic only, original video: new angle, script, visuals, voice, and music. The backend checker reduces risk; it is not clearance.</p>
      <div className="formGrid">
        <label>Your title<input value={adhoc.title} onChange={e => setAdhocField('title', e.target.value)} placeholder="Why Is the Sky Blue?" /></label>
        <label>Source title<input value={adhoc.sourceTitle} onChange={e => setAdhocField('sourceTitle', e.target.value)} placeholder="Original post title (topic only)" /></label>
        <label>Source URL<input value={adhoc.sourceUrl} onChange={e => setAdhocField('sourceUrl', e.target.value)} placeholder="https://…" /></label>
        <label>Thumbnail URL<input value={adhoc.thumbnailUrl} onChange={e => setAdhocField('thumbnailUrl', e.target.value)} placeholder="https://…" /></label>
        <label>Media URL<input value={adhoc.mediaUrl} onChange={e => setAdhocField('mediaUrl', e.target.value)} placeholder="https://…/video.mp4" /></label>
        <label>Attribution<input value={adhoc.attribution} onChange={e => setAdhocField('attribution', e.target.value)} placeholder="Credit line, if any" /></label>
        <label>Licence notes<input value={adhoc.licenceNotes} onChange={e => setAdhocField('licenceNotes', e.target.value)} placeholder="Original / licensed / permission" /></label>
        <label>Disclosure<input value={adhoc.disclosure} onChange={e => setAdhocField('disclosure', e.target.value)} placeholder="AI / synthetic content disclosure" /></label>
        <label>Fact-check status<CustomSelect ariaLabel="Fact-check status" value={adhoc.factCheckStatus}
          onChange={value => setAdhocField('factCheckStatus', value)}
          options={[
            { value: 'not_started', label: 'Not started' },
            { value: 'one_source', label: 'One source' },
            { value: 'two_sources', label: 'Two independent sources' }
          ]} /></label>
      </div>
      <label>Your script<textarea value={adhoc.script} onChange={e => setAdhocField('script', e.target.value)} placeholder="Your original script" /></label>
      <label>Your description<textarea value={adhoc.description} onChange={e => setAdhocField('description', e.target.value)} placeholder="Your original description" /></label>
      <label>Source text<textarea value={adhoc.sourceText} onChange={e => setAdhocField('sourceText', e.target.value)} placeholder="Source post text/caption, for similarity comparison only" /></label>
      <CustomCheckbox checked={adhoc.originalAngleConfirmed}
        onChange={checked => setAdhocField('originalAngleConfirmed', checked)}
        label="Original angle confirmed: topic only; my script, visuals, voice, music, captions, thumbnail, and metadata are original." />
      <div className="buttonRow">
        <button className="primary" onClick={runAdhoc}>{adhocReport ? 'Rerun test' : 'Run test'}</button>
      </div>
      {adhocReport && <>
        <div className="cardHead"><h3>Backend report</h3>
          <Pill tone={adhocReport.level === 'low' ? 'good' : adhocReport.level === 'medium' ? 'warn' : 'bad'}>
            {adhocReport.level} · {riskOf(adhocReport)}/100</Pill></div>
        <CopyrightReportView report={adhocReport} />
      </>}
    </section>
  </>;
}


function ManualVideoForm({ post, setSelectedVideoId, setToast }) {
  const [draft, setDraft] = useState({ title: '', description: '', fileUrl: '' });
  return (
    <CustomAccordion className="card advancedDetails" title="Add a video manually">
      <p className="muted">Create a private draft for a finished video. Attach the file or an HTTPS file URL in the video details after creating it.</p>
      <label>Title<input value={draft.title} maxLength="100"
        onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="Why Is the Sky Blue?" /></label>
      <label>Description<textarea value={draft.description}
        onChange={e => setDraft({ ...draft, description: e.target.value })} placeholder="Short description with hashtags" /></label>
      <label>Accessible file URL (HTTPS, optional)<input value={draft.fileUrl}
        onChange={e => setDraft({ ...draft, fileUrl: e.target.value })} placeholder="https://…/video.mp4" /></label>
      <button className="primary" onClick={async () => {
        const result = await post('/api/videos', {
          title: draft.title.trim(), description: draft.description,
          fileUrl: draft.fileUrl.trim(), privacy: 'private'
        }, 'Draft created. Attach the file, check copyright and facts, then approve.');
        if (result.video?.id) setSelectedVideoId(result.video.id);
        setDraft({ title: '', description: '', fileUrl: '' });
      }}>Create draft</button>
    </CustomAccordion>
  );
}

function Publish(props) {
  const { data, post, put, act, api, upload, selectedVideoId, setSelectedVideoId, bulkIds, setBulkIds, setToast, setError, mode = 'review', initialFilter = 'all', setView, setWatchTab } = props;
  const [queueFilter, setQueueFilter] = useState(initialFilter);
  const [contentSearch, setContentSearch] = useState('');
  const [contentSort, setContentSort] = useState('newest');
  const [detailTab, setDetailTab] = useState('details');
  useEffect(() => setQueueFilter(initialFilter), [initialFilter]);
  const video = data.videos.find(v => v.id === selectedVideoId) || data.videos[0];
  const [form, setForm] = useState(null);
  const [importText, setImportText] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [importFormat, setImportFormat] = useState('csv');
  const [importValidation, setImportValidation] = useState(null);
  const [importResults, setImportResults] = useState([]);
  const [metadataCheck, setMetadataCheck] = useState(null);
  const [variations, setVariations] = useState(null);
  const [fileRows, setFileRows] = useState([]);
  const [rules, setRules] = useState({
    startDate: data.settings.scheduleStartDate || '', dailyTime: data.settings.dailyTime,
    postsPerDay: data.settings.postsPerDay || 1, spacingHours: data.settings.spacingHours || 4,
    shuffle: Boolean(data.settings.shuffleOrder)
  });
  const [preview, setPreview] = useState([]);
  const updateRules = patch => { setRules(current => ({ ...current, ...patch })); setPreview([]); };
  const [approveConfirm, setApproveConfirm] = useState(false);
  const [localFile, setLocalFile] = useState(null); // { videoId, file } selected, not yet stored by backend
  const [uploading, setUploading] = useState(null); // { name, size, percent } interface progress only
  useEffect(() => { if (video) setForm({ ...video, tags: (video.tags || []).join(', ') }); }, [video?.id]);
  useEffect(() => {
    setBulkIds(current => current.filter(id => data.videos.some(v => v.id === id)));
  }, [data.videos]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!video || !form) return <>
    <PageHead eyebrow={mode === 'review' ? 'CONTENT · VIDEO DETAILS' : 'CONTENT · SCHEDULE'} title={mode === 'review' ? 'No videos yet' : 'Nothing scheduled yet'}
      purpose={mode === 'review' ? 'Check the preview, script, copyright, and facts before approval.' : 'Choose when approved videos post and see upload results.'}
      text="Start by watching an account or pasting a post link. AI will create the first video for review." />
    <EmptyState title="Your first video will appear here" text="Flow: Watch Accounts → Create → Review → Schedule."
      action="Watch another account" onAction={() => setView('sources')} />
    <ManualVideoForm post={post} setSelectedVideoId={setSelectedVideoId} setToast={setToast} />
  </>;

  const toggleBulk = id => setBulkIds(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);
  const bulkAction = async (action, label) => {
    if (!bulkIds.length) return setToast('Select at least one video first.');
    if (action === 'delete' && !(await confirmDialog(`Delete ${bulkIds.length} selected video(s)?`, { confirmLabel: 'Delete', danger: true }))) return;
    const result = await post('/api/videos/bulk', { ids: bulkIds, action });
    const failed = (result.results || []).filter(item => !item.ok);
    const done = (result.results || []).length - failed.length;
    if (failed.length) {
      setError(`${done} done, ${failed.length} not done: ${failed[0].error || 'check the video status.'}`);
    } else setToast(label);
    if (action === 'delete') setBulkIds([]);
  };
  // Bulk parsing/validation is backend work: raw text goes to
  // /api/tools/bulk-validate and only its rows/errors are displayed.
  const validateImport = async () => {
    if (!importText.trim()) return setToast('Paste CSV or JSON rows first.');
    const result = await post('/api/tools/bulk-validate', { text: importText, format: importFormat });
    setImportValidation(result);
    setToast(`Backend validation: ${result.count ?? result.rows?.length ?? 0} row(s), ${result.errors?.length || 0} error(s). Nothing was saved yet.`);
    return result;
  };
  // No client-side type/size verdict: bytes go to the backend media
  // endpoint, which validates, stores, and returns { fileUrl } or a clear
  // setup/validation error shown verbatim.
  const attachFile = async file => {
    if (!file) return;
    setLocalFile({ videoId: video.id, file });
    setUploading({ name: file.name, size: file.size, percent: 0 });
    try {
      const result = await upload(`/api/media/upload?filename=${encodeURIComponent(file.name)}`, file, {
        onProgress: percent => setUploading(current => current && { ...current, percent })
      });
      if (!result.fileUrl) {
        setError(result.message || 'The backend did not return a stored file URL. Check backend storage setup, then try again.');
        return;
      }
      await put(`/api/videos/${encodeURIComponent(video.id)}/file`, {
        fileName: file.name, fileSize: file.size, fileType: file.type, fileUrl: result.fileUrl
      }, result.message || 'File stored by the backend. Scheduled upload can use it after the tab closes.');
      setLocalFile(null);
    } catch { /* backend error already shown verbatim; file stays selected for retry */ }
    finally { setUploading(null); }
  };

  const editableVideo = extra => ({
    title: form.title, description: form.description,
    tags: String(form.tags || '').split(',').map(t => t.trim()).filter(Boolean),
    thumbnailText: form.thumbnailText || '', privacy: form.privacy || 'private',
    madeForKids: Boolean(form.madeForKids ?? data.settings.madeForKids),
    syntheticMedia: Boolean(form.syntheticMedia ?? data.settings.syntheticMedia),
    source1: form.source1 || '', source2: form.source2 || '',
    script: form.script || '', notes: form.notes || '',
    category: form.category, format: form.format, ...extra
  });
  const visibleVideos = data.videos
    .filter(item => queueFilter==='all' || (queueFilter==='problem' ? ['failed','needs_check'].includes(item.status) : item.status===queueFilter))
    .filter(item => `${item.title} ${item.description || ''}`.toLowerCase().includes(contentSearch.toLowerCase()))
    .sort((a,b) => contentSort === 'title' ? a.title.localeCompare(b.title)
      : contentSort === 'views' ? (b.views || 0) - (a.views || 0)
      : contentSort === 'risk' ? (Number(riskOf(b.copyrightReport)) || 0) - (Number(riskOf(a.copyrightReport)) || 0)
      : new Date(b.publishAt || b.createdAt || 0) - new Date(a.publishAt || a.createdAt || 0));
  return (
    <>
      {mode === 'review'
        ? <PageHead eyebrow="CONTENT" title="Channel content" purpose="Preview the video, edit title/script details, fix copyright or fact issues, then approve or reject."
            text="Approve only the exact video you checked. High copyright risk and missing facts stay blocked until fixed or manually reviewed." />
        : <PageHead eyebrow="CONTENT" title="Scheduled content" purpose="See ready, scheduled, uploaded, failed, and needs-check videos in one place."
            text="Flow: ready → scheduled → uploading → uploaded. Failed items show a safe retry. Uncertain uploads become “needs check” and are never retried blindly." />}
      <section className="publishLayout">
        <div>
          <article className="card">
            <div className="cardHead">
              <h2>{mode === 'review' ? 'Channel content' : 'Scheduled and uploaded content'} ({data.videos.length})</h2>
              <div className="buttonRow">
                <button className="ghost" onClick={() => setBulkIds(visibleVideos.map(v => v.id))}>Select shown</button>
                <button className="ghost" onClick={() => setBulkIds([])}>Select none</button>
              </div>
            </div>
            {mode === 'schedule' && <div className="stageSummary compactSummary">
              {[['Ready',data.videos.filter(v=>['draft','approved'].includes(v.status)).length],['Scheduled',data.bulk.scheduled],['Uploaded',data.videos.filter(v=>v.status==='uploaded').length],['Failed / needs check',(data.bulk.failed||0)+(data.bulk.needsCheck||0)]].map(([label,count]) =>
                <div key={label}><strong>{count}</strong><span>{label}</span></div>)}
            </div>}
            <div className="toolbar">
              <input placeholder="Search channel content…" value={contentSearch} onChange={e=>setContentSearch(e.target.value)} />
              <CustomSelect ariaLabel="Sort content" value={contentSort} onChange={setContentSort}
                options={[
                  { value: 'newest', label: 'Newest / scheduled first' }, { value: 'title', label: 'Title A–Z' },
                  { value: 'views', label: 'Views' }, { value: 'risk', label: 'Copyright risk' }
                ]} />
              <button className="secondary" onClick={() => { setWatchTab?.('paste'); setView('sources'); }}>＋ Create from post</button>
            </div>
            {<div className="bulkBar">
              <Pill>{bulkIds.length} selected</Pill>
              <button className="secondary" onClick={() => bulkAction('approve_schedule', 'Selected drafts approved and scheduled.')}>Approve and choose schedule</button>
              <button className="secondary" onClick={() => bulkAction('approve', 'Selected drafts approved.')}>Approve only</button>
              <button className="ghost" onClick={() => bulkAction('back_to_draft', 'Moved back to draft.')}>Move to draft</button>
              <button className="ghost" onClick={() => bulkAction('retry_failed', 'Safe failures re-queued. Uncertain uploads were not retried.')}>Retry safe failures</button>
              <button className="danger" onClick={() => bulkAction('delete', 'Selected videos deleted.')}>Delete</button>
              <button className="ghost" onClick={async () => {
                const result = await post('/api/videos/export', { ids: bulkIds.length ? bulkIds : undefined });
                downloadJson('ytstudio-metadata-pack.json', result.pack);
                setToast('Metadata pack downloaded.');
              }}>Export metadata JSON</button>
            </div>}
            <div className="studioTable">
            <div className="studioTableHead contentTableHead"><span></span><span>Video</span><span>Visibility / status</span><span>Date</span><span>Views</span><span>Copyright</span><span>Fact check</span><span>Actions</span></div>
            {visibleVideos.map(item => (
              <div key={item.id} className={`queueRow studioContentRow ${item.id === video.id ? 'selected' : ''}`}>
                <CustomCheckbox ariaLabel={`Select ${item.title}`} checked={bulkIds.includes(item.id)} onChange={() => toggleBulk(item.id)} />
                <button className="queueMain tableTitle" onClick={() => setSelectedVideoId(item.id)}>
                  <span className="tableThumb">{item.thumbnailText ? item.thumbnailText.slice(0,2).toUpperCase() : '▶'}</span>
                  <span><strong>{item.title}</strong><small>{(item.description || 'No description').slice(0,110)}</small>
                  <small>{item.fileUrl || item.blobUrl ? 'Video file ready' : 'Video file missing'}{item.error ? ` · Blocker: ${item.error}` : ''}</small></span>
                </button>
                <span><StatusPill status={item.status} /><small>{item.privacy || 'private'}</small></span>
                <span>{fmtDate(item.publishAt)}</span>
                <span>{item.views ?? '—'}</span>
                <span>{item.copyrightReport ? `${item.copyrightReport.level} ${riskOf(item.copyrightReport)}/100` : 'Not checked'}</span>
                <span>{String(item.factCheckStatus || 'not started').replaceAll('_',' ')}</span>
                <span className="rowActions">
                  <button className="ghost" onClick={() => setSelectedVideoId(item.id)}>Details</button>
                  <button className="ghost" onClick={() => post(`/api/videos/${encodeURIComponent(item.id)}/duplicate`, {}, 'Draft duplicated.')}>Duplicate</button>
                  <button className="danger" onClick={async () => { if (await confirmDialog('Delete this video?', { confirmLabel: 'Delete', danger: true })) act(`/api/videos/${encodeURIComponent(item.id)}`, { method:'DELETE' }, 'Video deleted.'); }}>Delete</button>
                </span>
              </div>
            ))}
            </div>
            {!visibleVideos.length && <EmptyState title="No content matches" text="Clear search/filter, upload a video, or create one from a watched account."
              action="Watch another account" onAction={() => setView('sources')} />}
          </article>

          <ManualVideoForm post={post} setSelectedVideoId={setSelectedVideoId} setToast={setToast} />
          {mode === 'schedule' && <CustomAccordion className="card advancedDetails" title="Bulk import videos">
            <h2>Bulk add videos</h2>
            <p className="muted">Flow: paste/upload → validate rows → preview errors → confirm import → preview schedule → confirm. Columns: title, description, tags, fileName, fileUrl, publishAt. Limit 200 rows.</p>
            <textarea className="importBox" value={importText} onChange={e => { setImportText(e.target.value); setImportValidation(null); }}
              placeholder={'title,description,tags,fileName,fileUrl\n"Why Is the Sky Blue?","Sunlight is white. #Shorts","science facts; shorts",sky-blue.mp4,https://example.com/sky-blue.mp4'} />
            <div className="buttonRow">
              <CustomSelect ariaLabel="Bulk import format" value={importFormat} onChange={setImportFormat}
                options={[{ value: 'csv', label: 'CSV' }, { value: 'json', label: 'JSON' }]} />
              <button className="secondary" onClick={async () => {
                try { await validateImport(); } catch (err) { if (!err.__toasted) setError(err.message); }
              }}>Validate rows (backend)</button>
              <button className="primary" onClick={async () => {
                try {
                  const validation = importValidation || await validateImport();
                  if (!validation) return;
                  const result = await post('/api/videos/import',
                    validation.rows?.length ? { rows: validation.rows } : { text: importText, format: importFormat });
                  setImportResults(result.results || []);
                  if (result.errors) setError(`${result.saved} draft(s) imported, ${result.errors} row(s) not imported. See row results below.`);
                  else setToast(`${result.saved} bulk video(s) imported as drafts.`);
                } catch (err) { if (!err.__toasted) setError(err.message); }
              }}>Import as drafts</button>
            </div>
            {importValidation && <>
              <p className="muted">Backend found {importValidation.count ?? importValidation.rows?.length ?? 0} row(s) and {importValidation.errors?.length || 0} error(s).</p>
              {(importValidation.rows || []).map((row, index) => (
                <div key={index} className="importOk">Row {index + 1}: {row.title || 'Untitled'}</div>
              ))}
              {(importValidation.errors || []).map((error, index) => (
                <div key={index} className="importBad">Row {error.row}: {error.message}</div>
              ))}
            </>}
            {importResults.map(result => (
              <div key={result.row} className={result.ok ? 'importOk' : 'importBad'}>
                Row {result.row}: {result.title || 'Untitled'} — {result.ok ? 'valid' : result.error}
              </div>
            ))}
            <hr />
            <div className="field">Or select many video files
              <CustomFile multiple buttonText="Choose video files" disabled={Boolean(uploading)}
                ariaLabel="Select many video files" resetKey={fileRows.length}
                onClear={() => setFileRows([])}
                onFiles={files => setFileRows(files.map(file => ({
                  file,
                  title: file.name.replace(/\.[^.]+$/, '').replaceAll('-', ' ').replaceAll('_', ' '),
                  fileName: file.name
                })))} />
            </div>
            {fileRows.length > 0 && (
              <>
                <p className="muted">{fileRows.length} file(s) selected: {fileRows.map(row => `${row.fileName} (${formatBytes(row.file.size)})`).join(', ')}. Names become draft titles. Each file is sent to the backend, which validates and stores it before the draft is created.</p>
                {uploading && <p className="muted" role="status">Uploading {uploading.name} ({formatBytes(uploading.size)}) to the backend… {uploading.percent}%</p>}
                <button className="primary" disabled={Boolean(uploading)} onClick={async () => {
                  const rows = [];
                  for (const row of fileRows) {
                    setUploading({ name: row.fileName, size: row.file.size, percent: 0 });
                    let stored;
                    try {
                      stored = await upload(`/api/media/upload?filename=${encodeURIComponent(row.fileName)}`, row.file, {
                        onProgress: percent => setUploading(current => current && { ...current, percent })
                      });
                    } catch { setUploading(null); return; } // backend error shown verbatim
                    if (!stored.fileUrl) {
                      setUploading(null);
                      return setError(stored.message || 'The backend did not return a stored file URL. Check backend storage setup, then try again.');
                    }
                    rows.push({ title: row.title, fileName: row.fileName, fileUrl: stored.fileUrl });
                  }
                  setUploading(null);
                  const result = await post('/api/videos/import', { rows });
                  setImportResults(result.results);
                  if (result.errors) setError(`${result.saved} file draft(s) created, ${result.errors} not created. See row results above.`);
                  else { setToast(`${result.saved} file draft(s) created.`); setFileRows([]); }
                }}>Create drafts from files</button>
              </>
            )}
          </CustomAccordion>}
          {mode === 'schedule' && <article className="card">
            <h2>Schedule selected videos</h2>
            <div className="formGrid">
              <label>Start date<CustomDate ariaLabel="Start date" value={rules.startDate} onChange={value => updateRules({ startDate: value })} /></label>
              <label>Daily time ({data.settings.timezone})<CustomTime ariaLabel="Daily time" value={rules.dailyTime} onChange={value => updateRules({ dailyTime: value })} /></label>
              <label>Posts per day<CustomNumber ariaLabel="Posts per day" min={1} max={6} value={rules.postsPerDay} onChange={value => updateRules({ postsPerDay: Number(value) })} /></label>
              <label>Spacing hours<CustomNumber ariaLabel="Spacing hours" min={1} max={12} value={rules.spacingHours} onChange={value => updateRules({ spacingHours: Number(value) })} /></label>
              <CustomCheckbox variant="toggle" checked={rules.shuffle} onChange={checked => updateRules({ shuffle: checked })} label="Shuffle order" />
              <CustomCheckbox checked={approveConfirm} onChange={setApproveConfirm} label="I approve these exact videos and metadata" />
            </div>
            <p className="muted">Occupied slots are skipped. Videos stay private until each publish time. Approval required: {data.settings.approvalRequired ? 'on' : 'off (your setting)'}.</p>
            <div className="buttonRow">
              <button className="secondary" onClick={async () => {
                if (!bulkIds.length) return setToast('Select videos first.');
                const result = await post('/api/videos/schedule-preview', { ids: bulkIds, rules: { ...rules, timezone: data.settings.timezone } });
                setPreview(result.preview);
              }}>Preview exact schedule</button>
              <button className="primary" onClick={async () => {
                if (!bulkIds.length) return setToast('Select videos first.');
                await post('/api/videos/auto-schedule', { ids: bulkIds, rules: { ...rules, timezone: data.settings.timezone }, approve: approveConfirm }, 'Bulk schedule saved. The automatic timer will post due items after setup and safety gates pass.');
                setPreview([]); setApproveConfirm(false);
              }}>Confirm auto-schedule</button>
            </div>
            {preview.map(item => <div key={item.id} className="importOk">{item.label} — {item.title}</div>)}
          </article>}
        </div>

        <aside>
          <div className="phone">
            <div className="phoneNotch" />
            <div className="phoneArt">
              <span>{form.thumbnailText || 'YOUR HOOK HERE'}</span>
              <strong>{form.title}</strong>
            </div>
            <div className="phoneMeta">
              <strong>{data.youtubeConnection?.channelTitle || data.settings.channelName}</strong>
              <small>{data.youtubeConnection?.channelHandle || data.settings.channelHandle}</small>
              <p>{form.description}</p>
              <small>{video.status.replaceAll('_',' ')} · {form.privacy} · {fmtDate(video.publishAt)}</small>
            </div>
          </div>
          <article className="card">
            <div className="cardHead"><h2>{'Video details'}</h2><Ring value={video.quality.score} label="quality" /></div>
            <nav className="videoDetailTabs" aria-label="Video editor">
              {[['details','Details'],['copyright','Copyright'],['facts','Fact check'],['schedule','Schedule'],['activity','Analytics / Activity']]
                .map(([id,label]) => <button key={id} className={detailTab===id?'active':''} onClick={() => setDetailTab(id)}>{label}</button>)}
            </nav>
            {detailTab === 'details' && <>
            {video.quality.checks.map(check => (
              <div key={check.label} className="missionRow"><span className={check.pass ? 'check done' : 'check'}>{check.pass ? '✓' : ''}</span>{check.label}</div>
            ))}
            <label>Title<input value={form.title} maxLength="100" onChange={e => setForm({ ...form, title: e.target.value })} /></label>
            <label>Description<textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
            <label>Tags (comma separated)<input value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} /></label>
            <label>Cover text<input value={form.thumbnailText || ''} onChange={e => setForm({ ...form, thumbnailText: e.target.value })} /></label>
            <div className="formGrid">
              <label>Audience<CustomSelect ariaLabel="Audience"
                value={form.madeForKids ?? data.settings.madeForKids ? 'kids' : 'not_kids'}
                onChange={value => setForm({ ...form, madeForKids: value === 'kids' })}
                options={[{ value: 'not_kids', label: 'No, not made for kids' }, { value: 'kids', label: 'Yes, made for kids' }]} /></label>
              <label>Visibility<CustomSelect ariaLabel="Visibility" value={form.privacy || 'private'}
                onChange={value => setForm({ ...form, privacy: value })}
                options={[{ value: 'private', label: 'Private' }, { value: 'unlisted', label: 'Unlisted' }, { value: 'public', label: 'Public' }]} /></label>
            </div>
            <CustomCheckbox variant="toggle"
              checked={Boolean(form.syntheticMedia ?? data.settings.syntheticMedia)}
              onChange={checked => setForm({ ...form, syntheticMedia: checked })}
              label="AI / synthetic content disclosure" />
            <label>Accessible file URL (HTTPS)<input value={form.fileUrl || ''} onChange={e => setForm({ ...form, fileUrl: e.target.value })} placeholder="https://…/video.mp4" /></label>
            <div className="buttonRow">
              <button className="primary" onClick={() => {
                if (!form.title?.trim()) return setToast('Title is required.');
                put(`/api/videos/${encodeURIComponent(video.id)}`, editableVideo(), 'Metadata saved.');
              }}>Save metadata</button>
              <button className="secondary" onClick={async () => {
                const result = await post('/api/tools/metadata-score', {
                  title: form.title, description: form.description,
                  tags: String(form.tags || '').split(',').map(t => t.trim()).filter(Boolean),
                  coverText: form.thumbnailText || '', fileUrl: form.fileUrl || form.blobUrl || ''
                }, 'Metadata scored by the backend.');
                setMetadataCheck(result);
              }}>Check metadata (backend)</button>
              <button className="ghost" onClick={async () => {
                const result = await post('/api/tools/variations', {
                  title: form.title, topic: video.category || form.title
                }, 'Title variations generated by the backend.');
                setVariations(result);
              }}>Title variations (backend)</button>
            </div>
            {metadataCheck && <div className="gateBox">
              <strong>Backend metadata score: {metadataCheck.score}/100 ({metadataCheck.level})</strong>
              {(metadataCheck.checks || []).map((check, index) => (
                <div key={check.id || index} className="missionRow">
                  <span className={checkPassed(check) ? 'check done' : 'check'}>{checkPassed(check) ? '✓' : ''}</span>
                  <span>{checkLabel(check)}{!checkPassed(check) && check.fix ? <small> Fix: {check.fix}</small> : null}</span>
                </div>
              ))}
            </div>}
            {variations && <div className="gateBox">
              <strong>{variations.label || 'Title variations'} (backend)</strong>
              {(variations.variations || []).map((variation, index) => (
                <div key={index} className="buttonRow">
                  <span>{typeof variation === 'string' ? variation : variation.title}</span>
                  <button className="ghost" onClick={() => setForm({ ...form, title: typeof variation === 'string' ? variation : variation.title })}>Use</button>
                </div>
              ))}
            </div>}
            <div className="buttonRow">
              <button className="secondary" onClick={() => {
                put(`/api/videos/${encodeURIComponent(video.id)}/file`, {
                  fileName: form.fileName, fileUrl: (form.fileUrl || '').trim()
                }, 'File URL saved and checked by the backend.');
              }}>Save file URL</button>
            </div>
            <div className="field">Attach video file (sent to the backend, which validates and stores it)
              <CustomFile buttonText="Choose video file" disabled={Boolean(uploading)}
                ariaLabel="Attach video file" onClear={() => setLocalFile(null)}
                onFiles={files => attachFile(files[0])} />
            </div>
            {uploading && <p className="muted" role="status">Uploading {uploading.name} ({formatBytes(uploading.size)}) to the backend… {uploading.percent}%</p>}
            {!uploading && localFile?.videoId === video.id && !video.fileUrl && !video.blobUrl &&
              <p className="muted">Selected: {localFile.file.name} ({formatBytes(localFile.file.size)}). It is not stored by the backend yet; Upload now sends it to the backend.</p>}
            {video.error && <div className="alert bad">{video.error}</div>}
            </>}
            {detailTab === 'facts' && <section className="detailSection">
              <h3>Fact check</h3>
              <p className="muted">Use two independent reliable sources. Replace anything unverified instead of guessing.</p>
              <label>Reliable source 1<input value={form.source1 || ''} onChange={e => setForm({ ...form, source1:e.target.value })} /></label>
              <label>Reliable source 2<input value={form.source2 || ''} onChange={e => setForm({ ...form, source2:e.target.value })} /></label>
              <p>Sources entered: <strong>{[form.source1, form.source2].filter(Boolean).length} of 2</strong> · saved status: <strong>{String(video.factCheckStatus || 'not started').replaceAll('_',' ')}</strong> (the backend derives it).</p>
              <button className="primary" onClick={() => put(`/api/videos/${encodeURIComponent(video.id)}`, editableVideo(), 'Fact-check sources saved.')}>Save fact check</button>
            </section>}
            {detailTab === 'schedule' && <section className="detailSection">
              <h3>Schedule and visibility</h3>
              <p>Current status: <StatusPill status={video.status} /></p>
              <p>Publish time: <strong>{fmtDate(video.publishAt)}</strong></p>
              <label>Visibility<CustomSelect ariaLabel="Visibility" value={form.privacy || 'private'}
                onChange={value => setForm({ ...form, privacy: value })}
                options={[{ value: 'private', label: 'Private' }, { value: 'unlisted', label: 'Unlisted' }, { value: 'public', label: 'Public' }]} /></label>
              <p className="muted">Scheduled videos start private and become public at the publish time after approval and setup gates pass.</p>
              <button className="primary" onClick={() => put(`/api/videos/${encodeURIComponent(video.id)}`, editableVideo(), 'Schedule settings saved.')}>Save schedule settings</button>
              {['approved','scheduled'].includes(video.status) &&
                <button className="secondary" onClick={() => post(`/api/videos/${encodeURIComponent(video.id)}/schedule`, {}, 'Moved to the next available daily slot, privately.')}>Schedule next slot</button>}
            </section>}
            {detailTab === 'activity' && <section className="detailSection">
              <h3>Analytics / Activity</h3>
              <div className="metricGrid">
                <div><strong>{video.views ?? '—'}</strong><span>Views</span></div>
                <div><strong>{video.quality.score}</strong><span>Metadata quality</span></div>
                <div><strong>{riskOf(video.copyrightReport)}</strong><span>Copyright risk</span></div>
                <div><strong>{video.status}</strong><span>Status</span></div>
              </div>
              <p className="muted">YouTube audience analytics are not connected yet; no fake views or revenue are shown.</p>
              {(data.events || []).filter(event => event.videoId === video.id).slice(0,8)
                .map(event => <div className="activityRow" key={event.id}><Pill>{String(event.event || 'activity').replaceAll('_',' ')}</Pill><span>{event.detail}</span><small>{fmtDate(event.createdAt)}</small></div>)}
              {!(data.events || []).some(event => event.videoId === video.id) &&
                <p className="muted">No recorded activity for this video yet.</p>}
              {video.youtubeUrl && <a className="buttonLink" href={video.youtubeUrl} target="_blank" rel="noreferrer">Open on YouTube</a>}
            </section>}
            <div className="gateBox">
              <strong>Before upload</strong>
              <p>Exact video approved + correct channel connected + private test passed + saved video file. If the upload result is uncertain, it becomes “needs check” instead of retrying and risking a duplicate.</p>
            </div>
            {detailTab === 'copyright' && <CopyrightPanel title="Copyright + licence check" report={video.copyrightReport}
              history={video.copyrightHistory} assets={video.copyrightAssets}
              providerConfigured={data.system.watcher.copyrightProvider}
              claim={{ status: video.youtubeClaimStatus, detail: video.youtubeClaimDetail, checkedAt: video.youtubeClaimCheckedAt }}
              onRun={() => post('/api/copyright/test', { videoId: video.id }, 'Copyright test completed by the backend.')}
              onSaveAssets={assets => put(`/api/videos/${encodeURIComponent(video.id)}/copyright-assets`, { copyrightAssets: assets }, 'Licence record saved and copyright check rerun.')}
              onSaveClaim={claim => put(`/api/videos/${encodeURIComponent(video.id)}/youtube-claim`, claim, 'YouTube claim status saved.')} />}
            <div className="buttonRow">
              <button className="secondary" onClick={async () => {
                let acknowledgement;
                if (['high', 'blocked'].includes(video.copyrightReport?.level)) {
                  acknowledgement = await confirmDialog(`Copyright risk is ${riskOf(video.copyrightReport)}/100 (${video.copyrightReport.level}). Override only if you reviewed every finding. Continue?`, { confirmLabel: 'Override and approve', danger: true });
                  if (!acknowledgement) return;
                }
                await post(`/api/videos/${encodeURIComponent(video.id)}/approve`,
                  { copyrightOverrideAcknowledgement: acknowledgement }, 'Approved and scheduled privately.');
              }}>Approve + schedule</button>
              <button className="danger" onClick={async () => { if (await confirmDialog('Reject this video and move it back to draft?', { confirmLabel: 'Reject', danger: true })) post(`/api/videos/${encodeURIComponent(video.id)}/back-to-draft`, {}, 'Rejected and moved back to draft.'); }}>Reject</button>
              <button className="ghost" onClick={() => post(`/api/videos/${encodeURIComponent(video.id)}/duplicate`, {}, 'Draft duplicated.')}>Duplicate</button>
              <button className="danger" onClick={async () => { if (await confirmDialog('Delete this video?', { confirmLabel: 'Delete', danger: true })) act(`/api/videos/${encodeURIComponent(video.id)}`, { method: 'DELETE' }, 'Video deleted.'); }}>Delete</button>
            </div>
            <button className="primary full" disabled={Boolean(uploading)} onClick={async () => {
              if (localFile?.videoId === video.id && !video.fileUrl && !video.blobUrl) {
                setUploading({ name: localFile.file.name, size: localFile.file.size, percent: 0 });
                try {
                  const result = await upload(`/api/videos/${encodeURIComponent(video.id)}/upload-file?filename=${encodeURIComponent(localFile.file.name)}`, localFile.file, {
                    success: 'Upload verified by YouTube.',
                    onProgress: percent => setUploading(current => current && { ...current, percent })
                  });
                  if (result.youtubeUrl) setToast(`Uploaded: ${result.youtubeUrl}`);
                  setLocalFile(null);
                } catch { /* backend error already shown verbatim */ }
                finally { setUploading(null); }
              } else {
                const result = await post(`/api/videos/${encodeURIComponent(video.id)}/upload`, { fileUrl: form.fileUrl }, 'Upload verified by YouTube.');
                if (result.youtubeUrl) setToast(`Uploaded: ${result.youtubeUrl}`);
              }
            }}>{uploading ? `Uploading… ${uploading.percent}%` : 'Upload now (only if all checks pass)'}</button>
          </article>
        </aside>
      </section>
    </>
  );
}


// Full Auto is backend-run: the toggle and queue counts are sent to /
// read from the backend only; no queue logic lives in the frontend.
function FullAuto({ source, api, put, setError }) {
  const [queue, setQueue] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const enabled = Boolean(source.fullAuto ?? source.fullAutoEnabled);
  const loadQueue = useCallback(async () => {
    try {
      const result = await api(`/api/sources/${encodeURIComponent(source.id)}/queue`);
      setQueue(result.queue || result);
      const backendNote = result.note || result.orderNote || result.queue?.note || '';
      if (backendNote) setNote(backendNote);
    } catch (err) { setError(err.message); }
  }, [api, source.id, setError]);
  useEffect(() => { loadQueue(); }, [loadQueue, enabled]);
  const counts = queue?.counts || queue || {};
  const countRows = [
    ['Loaded', counts.loaded], ['Queued', counts.queued], ['AI done', counts.ai_done],
    ['Copyright checked', counts.copyright_checked], ['Scheduled', counts.scheduled],
    ['Posted', counts.posted], ['Held', counts.held], ['Failed', counts.failed],
    ['Needs check', counts.needs_check]
  ];
  const next = queue?.next || queue?.nextVideo || null;
  const nextTitle = next?.title || queue?.nextTitle || '';
  const nextDate = next?.publishAt || next?.scheduledAt || next?.date || queue?.nextDate || queue?.nextPublishAt || '';
  const blockers = queue?.blockers || [];
  return (
    <div className="fullAutoBox">
      <CustomCheckbox variant="toggle" checked={enabled} label="Full Auto"
        onChange={async checked => {
          setBusy(true);
          try {
            const result = await put(`/api/sources/${encodeURIComponent(source.id)}/full-auto`,
              { enabled: checked },
              checked ? 'Full Auto on for this account.' : 'Full Auto off for this account.');
            const backendNote = result.note || result.warning || result.message || '';
            if (backendNote) setNote(backendNote);
            if (result.queue) setQueue(result.queue);
            else loadQueue();
          } catch { /* backend error/blocker already shown verbatim */ }
          finally { setBusy(false); }
        }} />
      <p className="muted">Full Auto: oldest video first. AI creates a new original video from the topic and posts it on your schedule without asking each time. Copyright and fact checks must pass; risky videos are held.</p>
      {note && <div className="loginDemoNotice" role="note">{note}</div>}
      {blockers.length > 0 && <div className="alert bad" role="alert">
        {blockers.map((blocker, index) => (
          <div key={index}>{typeof blocker === 'string' ? blocker
            : blocker.message || blocker.detail || blocker.label || String(blocker)}</div>
        ))}
      </div>}
      <div className="fullAutoCounts" aria-label="Full Auto queue progress">
        {countRows.map(([label, value]) => (
          <span key={label}><strong>{value ?? '—'}</strong>{label}</span>
        ))}
        <span><strong>{queue?.total ?? counts.total ?? '—'}</strong>Total</span>
      </div>
      <small>{nextTitle
        ? <>Next video: <strong>{nextTitle}</strong>{nextDate ? ` · ${fmtDate(nextDate)}` : ''} · oldest first</>
        : 'Next video: none queued yet · oldest first'}</small>
      <div className="buttonRow">
        <button type="button" className="ghost" disabled={busy} onClick={loadQueue}>Refresh queue</button>
      </div>
    </div>
  );
}
function Watcher(props) {
  const { data, post, put, act, api, setToast, setError, setView, mode = 'sources' } = props;
  const tab = props.watchTab || 'accounts'; const setTab = props.setWatchTab || (() => {});
  const emptySource = {
    platform: 'youtube', name: '', handle: '', accountId: '', profileUrl: '',
    checkIntervalMinutes: data.settings.watcherCheckIntervalMinutes || 360,
    enabled: true, autoCreateDraft: data.settings.watcherAutoCreateDraft !== false,
    autoApprove: Boolean(data.settings.watcherAutoApprove),
    maxPostsPerCheck: data.settings.watcherMaxPostsPerCheck || 10,
    includeKeywords: '', excludeKeywords: ''
  };
  const [form, setForm] = useState(emptySource);
  const [editingId, setEditingId] = useState('');
  const [urls, setUrls] = useState('');
  const [importSourceId, setImportSourceId] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');
  const [channelSearch, setChannelSearch] = useState('');
  const [channelSort, setChannelSort] = useState('all');
  const [channelSourceId, setChannelSourceId] = useState(
    () => props.channelLoad?.source?.id || props.channelLoad?.channel?.id || props.channelLoad?.sourceId || '');
  const [channelPosts, setChannelPosts] = useState(null); // null = not fetched yet
  const [channelTotal, setChannelTotal] = useState(null);
  const [channelHasMore, setChannelHasMore] = useState(false);
  const [channelNote, setChannelNote] = useState(
    () => props.channelLoad?.note || props.channelLoad?.warning || props.channelLoad?.limitNote || '');
  const [channelLoading, setChannelLoading] = useState(false);
  const [copyrightReports, setCopyrightReports] = useState({});
  const [fact, setFact] = useState({ source1: '', source2: '' });
  const [fileUrl, setFileUrl] = useState('');
  const sources = data.sources || [];
  const posts = data.sourcePosts || [];
  const jobs = data.aiJobs || [];
  const selectedJob = jobs.find(job => job.id === selectedJobId) || jobs[0] || null;
  const selectedPost = selectedJob ? posts.find(post => post.id === selectedJob.sourcePostId) : null;
  useEffect(() => {
    if (selectedJob) setFact({ source1: selectedJob.source1 || '', source2: selectedJob.source2 || '' });
  }, [selectedJob?.id]);
  // Loaded channel videos are filtered/ordered by the backend only:
  // search, sort, source, and pagination all go in the query string and
  // the returned order is displayed as-is.
  const fetchChannelPosts = useCallback(async (offset = 0, append = false) => {
    const query = new URLSearchParams({
      search: channelSearch, sort: channelSort, limit: '30', offset: String(offset)
    });
    if (channelSourceId) query.set('sourceId', channelSourceId);
    setChannelLoading(true);
    try {
      const result = await api(`/api/source-posts?${query.toString()}`);
      const items = result.posts || result.sourcePosts || result.videos || result.items || [];
      setChannelPosts(current => append && current ? [...current, ...items] : items);
      setChannelTotal(result.total ?? result.count ?? null);
      setChannelHasMore(result.hasMore != null ? Boolean(result.hasMore)
        : result.total != null && offset + items.length < result.total);
      const backendNote = result.note || result.warning || result.limitNote || '';
      if (backendNote) setChannelNote(backendNote);
      return items;
    } catch (err) { setError(err.message); return []; }
    finally { setChannelLoading(false); }
  }, [api, channelSearch, channelSort, channelSourceId, setError]);
  useEffect(() => {
    if (mode !== 'sources' || tab !== 'found') return undefined;
    const timer = setTimeout(() => { fetchChannelPosts(0, false); }, 350);
    return () => clearTimeout(timer);
  }, [mode, tab, fetchChannelPosts]);
  const onChannelLoaded = result => {
    props.setChannelLoad?.(result);
    const sourceId = result.source?.id || result.channel?.id || result.sourceId || '';
    if (sourceId) setChannelSourceId(sourceId);
    setChannelNote(result.note || result.warning || result.limitNote || result.message || '');
    setChannelPosts(null);
    setTab('found');
  };
  const set = (key, value) => setForm({ ...form, [key]: value });
  const saveSource = async event => {
    event.preventDefault();
    if (!form.handle.trim() && !form.accountId.trim() && !form.profileUrl.trim()) {
      return setToast('Add a handle, account/channel/page ID, or profile link first.');
    }
    if (form.profileUrl.trim() && !/^https:\/\//.test(form.profileUrl.trim())) {
      return setToast('Profile link must start with https://');
    }
    const body = {
      ...form,
      includeKeywords: form.includeKeywords,
      excludeKeywords: form.excludeKeywords
    };
    if (editingId) await put(`/api/sources/${encodeURIComponent(editingId)}`, body, 'Watched account updated.');
    else {
      const result = await post('/api/sources', body, 'Account added. Running its first check…');
      if (result.source?.id) {
        try {
          const checked = await post(`/api/sources/${encodeURIComponent(result.source.id)}/check`, {});
          setToast(checked.note || 'First check finished. Open Channel videos.');
          if (checked.needsVideoLinks) setTab('paste'); else setTab('found');
        }
        catch { setToast('Account saved, but the first check needs attention. Open Watched accounts to see the exact fix.'); }
      }
    }
    setForm(emptySource); setEditingId('');
  };
  const platformHelp = {
    youtube: 'Example: paste a channel link or channel ID starting with UC. Public channels can be checked automatically.',
    instagram: 'Example: @creatorname.',
    facebook: 'Example: a Page link.',
    tiktok: 'Example: @creatorname.'
  };
  const platformCards = [
    ['youtube','YouTube','Channel link or UC… ID','Public channels: automatic check'],
    ['tiktok','TikTok','@handle or profile link','Paste a profile link'],
    ['instagram','Instagram','@handle or profile link','Paste a profile link'],
    ['facebook','Facebook','Page link or Page ID','Paste a Page link']
  ];
  const simpleStage = job => ['failed','needs_check'].includes(job.stage) || ['high','blocked'].includes(job.copyrightReport?.level) ? 'Blocked'
    : ['rendered','approval','scheduled','uploaded'].includes(job.stage) ? 'Ready to review'
    : ['render_queued','rendering'].includes(job.stage) ? 'Making video'
    : job.package ? 'Writing script' : 'Waiting';
  const jobNext = job => simpleStage(job) === 'Blocked' ? 'Fix the blocker below'
    : simpleStage(job) === 'Ready to review' ? 'Open Review'
    : simpleStage(job) === 'Making video' ? 'Wait or check video maker'
    : job.package ? 'Send to video maker' : 'Write script';
  return (
    <>
      <JourneyBar current={mode === 'creating' ? 'content' : 'sources'} setView={setView} />
      {mode === 'sources' ? <>
        <PageHead eyebrow="WATCH ACCOUNTS" title="Watch another account"
          purpose="Add TikTok, YouTube, Instagram, or Facebook accounts. New posts become original AI videos."
          text="We use the topic only and create a new original video. We do not copy the other creator’s video, script, images, music, or thumbnail." />
        <PasteChannelLink post={post} setToast={setToast} onLoaded={onChannelLoaded} />
        <section className="watchFirstActions">
          <button className="primary big" onClick={() => setTab('accounts')}>Add account</button>
          <button className="secondary big" onClick={() => setTab('paste')}>Paste a post link</button>
          <button className="ghost big" onClick={() => setTab('found')}>Channel videos ({posts.length})</button>
          <button className="ghost big" onClick={() => setView('content')}>AI videos ({jobs.length})</button>
        </section>
        <nav className="tabs" aria-label="Watch Accounts">
          {[['accounts','Watched accounts'],['found','Channel videos'],['paste','Paste post link'],['videos','AI videos']].map(([id,label]) =>
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => id === 'videos' ? (props.setContentTab('creating'), setView('content')) : setTab(id)}>{label}</button>)}
        </nav>
        {!sources.length && !posts.length && <section className="card exampleFlow">
          <h2>Example</h2><p><strong>Topic only, original video:</strong> the watched post is inspiration for the topic; your script, visuals, voice, music, and thumbnail are created new and original.</p><p>Watch a history account → it posts “Why is the sky blue?” → AI writes a new script with new visuals and voice → copyright/fact check → you review → schedule.</p>
          <div className="platformGrid">{platformCards.map(([id,label,example,limit]) =>
            <button key={id} onClick={() => { set('platform', id); setTab('accounts'); }}><strong>{label}</strong><span>{example}</span><small>{limit}</small></button>)}</div>
        </section>}
      </> : <>
        <PageHead eyebrow="CONTENT · CREATING" title="AI is making your videos"
          purpose="See each video’s stage, script, safety status, blocker, and one next action."
          text="Flow: waiting → analyzing topic → writing script → scenes/visuals → voice/captions → making MP4 → ready to review or blocked with a fix." />
        <section className="stageSummary">
          {['Waiting','Writing script','Making video','Ready to review','Blocked'].map(stage =>
            <div key={stage}><strong>{jobs.filter(job => simpleStage(job) === stage).length}</strong><span>{stage}</span></div>)}
        </section>
        {!jobs.length && <EmptyState title="No AI videos yet" text="Watch an account or paste one post link. The first AI job will appear here with its stage and next action."
          action="Watch another account" onAction={() => setView('sources')} />}
      </>}
      {mode === 'sources' && tab !== 'found' && <section className="grid2">
        {tab === 'accounts' && <article className="card">
          <h2>{editingId ? 'Edit watched account' : 'Add account to watch'}</h2>
          <p className="muted">Step 1: choose platform. Step 2: enter handle, profile link, or ID. Step 3: save and run the first check. Official access only; no scraping or bypass.</p>
          <div className="platformGrid compactPlatforms">{platformCards.map(([id,label,example,limit]) =>
            <button type="button" key={id} className={form.platform === id ? 'selected' : ''} onClick={() => set('platform', id)}>
              <strong>{label}</strong><span>{example}</span><small>{limit}</small></button>)}</div>
          <form onSubmit={saveSource}>
            <div className="formGrid">
              <label>Platform<CustomSelect ariaLabel="Platform" value={form.platform}
                onChange={value => set('platform', value)}
                options={[
                  { value: 'tiktok', label: 'TikTok' }, { value: 'youtube', label: 'YouTube' },
                  { value: 'instagram', label: 'Instagram' }, { value: 'facebook', label: 'Facebook' }
                ]} /></label>
              <label>Name<input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Reference account" /></label>
              <label>Handle<input value={form.handle} onChange={e => set('handle', e.target.value)} placeholder="@handle" /></label>
              <label>Account / channel / page ID<input value={form.accountId} onChange={e => set('accountId', e.target.value)} /></label>
              <label>Profile link<input value={form.profileUrl} onChange={e => set('profileUrl', e.target.value)} placeholder="https://…" /></label>
            </div>
            <CustomAccordion className="advancedDetails" title="Advanced options"><div className="formGrid">
              <label>Check every minutes<CustomNumber ariaLabel="Check every minutes" min={15} value={form.checkIntervalMinutes}
                onChange={value => set('checkIntervalMinutes', Number(value))} /></label>
              <label>Max posts / check<CustomNumber ariaLabel="Max posts per check" min={1} max={50} value={form.maxPostsPerCheck}
                onChange={value => set('maxPostsPerCheck', Number(value))} /></label>
              <label>Include keywords<input value={form.includeKeywords} onChange={e => set('includeKeywords', e.target.value)} placeholder="history, science" /></label>
              <label>Exclude keywords<input value={form.excludeKeywords} onChange={e => set('excludeKeywords', e.target.value)} placeholder="giveaway, sponsored" /></label>
            </div></CustomAccordion>
            <p className="muted">{platformHelp[form.platform]}</p>
            <CustomCheckbox variant="toggle" checked={form.enabled} onChange={checked => set('enabled', checked)} label="Enabled" />
            <CustomCheckbox variant="toggle" checked={form.autoCreateDraft} onChange={checked => set('autoCreateDraft', checked)} label="Automatically create an AI video job for new posts" />
            <CustomCheckbox variant="toggle" checked={form.autoApprove} onChange={checked => set('autoApprove', checked)} label="Auto-approve only after video, fact-check, and low copyright risk" />
            <div className="buttonRow">
              <button className="primary">{editingId ? 'Save account' : 'Save + run first check'}</button>
              {editingId && <button type="button" className="ghost" onClick={() => { setEditingId(''); setForm(emptySource); }}>Cancel edit</button>}
            </div>
          </form>
        </article>}
        {tab === 'paste' && <article className="card">
          <h2>Paste a post link</h2>
          <p className="muted">Paste TikTok, YouTube, Instagram, or Facebook post/video links — one or many, one per line. AI creates a new original video from the topic. Source media is not downloaded or reused.</p>
          <label>Watched account (optional)<CustomSelect ariaLabel="Watched account (optional)" value={importSourceId}
            onChange={setImportSourceId}
            options={[{ value: '', label: 'No watched account' },
              ...sources.map(source => ({ value: source.id, label: `${source.platform} · ${source.name || source.handle}` }))]} /></label>
          <label>Post URLs<textarea rows="7" value={urls} onChange={e => setUrls(e.target.value)}
            placeholder={'https://www.youtube.com/watch?v=…\nhttps://www.tiktok.com/@name/video/…\nhttps://www.instagram.com/reel/…\nhttps://www.facebook.com/…/posts/…'} /></label>
          <button className="primary" onClick={async () => {
            if (!urls.trim()) return setToast('Paste at least one post link first.');
            const result = await post('/api/source-posts/import',
              { urls: urls.trim(), sourceId: importSourceId || undefined, autoCreateDraft: true });
            if (result.errors?.length) {
              setError(`${result.imported} imported. ${result.errors.length} URL error(s): ${result.errors[0].error}`);
            } else if (!result.imported) {
              setToast('That post was already imported. No duplicate job was created.');
            } else if (result.warnings?.length) setToast(result.warnings[0]);
            else setToast('Post found. AI video job created.');
            setUrls('');
            if (result.imported) setView('create');
            else setTab('found');
          }}>Fetch post + create AI video</button>
        </article>}
      </section>}
      {mode === 'sources' && tab === 'accounts' && <section className="card">
        <div className="cardHead"><h2>Watched accounts</h2><Pill>{sources.length} total</Pill></div>
        {!sources.length && <p className="muted">No watched accounts yet. Add one above, or paste a post link.</p>}
        <div className="sourceGrid">
          {sources.map(source => (
            <article className="sourceCard" key={source.id}>
              <div className="cardHead"><strong>{source.name || source.handle || source.accountId}</strong>
                <Pill tone={source.enabled ? 'good' : 'warn'}>{source.platform} · {source.enabled ? 'enabled' : 'paused'}</Pill></div>
              <small>{source.handle ? `@${source.handle}` : ''} {source.accountId} · every {source.checkIntervalMinutes} min · max {source.maxPostsPerCheck}</small>
              <small>Last: {source.lastCheckedAt ? fmtDate(source.lastCheckedAt) : 'never'} · Next: {source.nextCheckAt ? fmtDate(source.nextCheckAt) : 'not scheduled'}</small>
              {source.lastError && <div className="alert bad">{source.lastError}</div>}
              <FullAuto source={source} api={api} put={put} setError={setError} />
              <div className="buttonRow">
                <button className="secondary" onClick={() => post(`/api/sources/${encodeURIComponent(source.id)}/check`, {}, 'Account checked. Open Channel videos.')}>Check now</button>
                <button className="ghost" onClick={() => {
                  setEditingId(source.id);
                  setForm({ ...source, includeKeywords: (source.includeKeywords || []).join(', '),
                    excludeKeywords: (source.excludeKeywords || []).join(', ') });
                  scrollTo({ top: 0, behavior: 'smooth' });
                }}>Edit</button>
                <button className="ghost" onClick={() => put(`/api/sources/${encodeURIComponent(source.id)}`,
                  { ...source, enabled: !source.enabled }, source.enabled ? 'Account paused.' : 'Account enabled.')}>
                  {source.enabled ? 'Pause' : 'Enable'}</button>
                <button className="danger" onClick={async () => {
                  if (await confirmDialog('Stop watching this account? Found posts and AI videos stay in your workspace.', { confirmLabel: 'Stop watching', danger: true })) {
                    await act(`/api/sources/${encodeURIComponent(source.id)}`, { method: 'DELETE', body: '{}' }, 'Account removed.');
                  }
                }}>Delete</button>
              </div>
            </article>
          ))}
        </div>
      </section>}
      <section className="grid2">
        {mode === 'sources' && tab === 'found' && <article className="card spanAll">
          <div className="cardHead"><h2>Loaded channel videos</h2>
            <Pill>Showing {(channelPosts ?? posts).length} of {channelTotal ?? (channelPosts ?? posts).length} videos</Pill></div>
          <p className="muted">All videos the backend loaded from watched channels/accounts. Topic only: creating from one makes a new original AI video; the copyright checker reduces risk, it is not clearance.</p>
          {channelNote && <div className="loginDemoNotice" role="note">{channelNote}</div>}
          <div className="toolbar channelToolbar">
            <input placeholder="Search loaded videos…" value={channelSearch} aria-label="Search loaded videos"
              onChange={e => setChannelSearch(e.target.value)} />
            <CustomSelect ariaLabel="Sort loaded videos" value={channelSort} onChange={setChannelSort}
              options={[
                { value: 'all', label: 'All videos' }, { value: 'newest', label: 'Newest' },
                { value: 'oldest', label: 'Oldest' }, { value: 'views', label: 'Most viewed' }
              ]} />
            <CustomSelect ariaLabel="Platform / source filter" value={channelSourceId} onChange={setChannelSourceId}
              options={[{ value: '', label: 'All platforms / sources' },
                ...sources.map(source => ({
                  value: source.id,
                  label: `${source.platform} · ${source.name || source.handle || source.accountId || 'source'}`
                }))]} />
            <button className="secondary" disabled={channelLoading} onClick={async () => {
              try {
                if (channelSourceId) {
                  const result = await post(`/api/sources/${encodeURIComponent(channelSourceId)}/check`, {}, 'Channel refreshed from the backend.');
                  if (result.note || result.warning) setChannelNote(result.note || result.warning);
                } else {
                  const result = await post('/api/sources/check-all', {}, 'Watched accounts checked.');
                  if (result.note || result.warning) setChannelNote(result.note || result.warning);
                }
              } catch { /* backend error already shown verbatim */ }
              fetchChannelPosts(0, false);
            }}>{channelLoading ? 'Refreshing…' : 'Refresh / check'}</button>
          </div>
          {channelLoading && !channelPosts && <p className="muted" role="status">Loading channel videos from the backend…</p>}
          {!(channelPosts ?? posts).length && !channelLoading &&
            <p className="muted">No loaded videos match. Paste a channel link above, check a watched account, or clear the search/filter.</p>}
          <div className="channelVideoGrid">
            {(channelPosts ?? posts).map(postItem => {
              const report = copyrightReports[postItem.id];
              const views = postItem.views ?? postItem.viewCount ?? postItem.metrics?.views;
              return (
              <article className="channelVideoCard" key={postItem.id}>
                {postItem.thumbnailUrl
                  ? <img src={postItem.thumbnailUrl} alt="" loading="lazy" />
                  : <span className="channelThumbFallback" aria-hidden="true">▶</span>}
                <div className="channelVideoBody">
                  <span className="channelVideoHead"><strong>{postItem.title || 'Untitled'}</strong>
                    <Pill tone={['posted','scheduled','copyright_checked','ai_done'].includes(postItem.state || postItem.queueState || postItem.fullAutoState) ? 'good'
                      : ['held','failed','needs_check'].includes(postItem.state || postItem.queueState || postItem.fullAutoState) ? 'bad' : 'warn'}>
                      {String(postItem.state || postItem.queueState || postItem.fullAutoState || postItem.status || 'loaded').replaceAll('_', ' ')}
                    </Pill></span>
                  <small>{postItem.platform || 'source'}{postItem.author ? ` · ${postItem.author}` : ''}
                    {' · '}{postItem.publishedAt ? fmtDate(postItem.publishedAt) : 'date unknown'}
                    {views != null ? ` · ${Number(views).toLocaleString('en-GB')} views` : ''}
                    {postItem.duration ? ` · ${postItem.duration}` : ''} · {postItem.status || 'found'}</small>
                  {(postItem.warning || postItem.raw?.warning) &&
                    <small className="warnText">{postItem.warning || postItem.raw.warning}</small>}
                  {report && <div className="gateBox">
                    <strong>Copyright test (topic only, original video): {report.level || 'done'} · {riskOf(report)}/100</strong>
                    {(report.findings || []).slice(0, 3).map((finding, index) => (
                      <small key={index}>{finding.title || finding.message || finding.detail || String(finding)}
                        {finding.fix ? ` Fix: ${finding.fix}` : ''}</small>
                    ))}
                    {report.disclaimer && <small>{report.disclaimer}</small>}
                  </div>}
                  <div className="buttonRow">
                    {postItem.url && <a className="buttonLink" href={postItem.url} target="_blank" rel="noreferrer">Open post</a>}
                    <button className="secondary" onClick={async () => {
                      const result = await post(`/api/source-posts/${encodeURIComponent(postItem.id)}/create-job`, { generate: true });
                      setSelectedJobId(result.job.id);
                      setToast(result.alreadyExists ? 'AI video job already exists for this post.' : 'Original AI video job created (topic only).');
                      setView('create');
                    }}>Create original AI video</button>
                    <button className="ghost" onClick={async () => {
                      try {
                        const result = await post('/api/copyright/test', {
                          sourcePostId: postItem.id, title: postItem.title,
                          sourceTitle: postItem.title, sourceUrl: postItem.url
                        });
                        setCopyrightReports(current => ({ ...current, [postItem.id]: result.report || result }));
                        setToast('Copyright test completed by the backend. Topic only, original video.');
                      } catch { /* backend error already shown verbatim */ }
                    }}>Copyright test</button>
                    <button className="danger" onClick={async () => {
                      if (await confirmDialog('Delete this loaded video record?', { confirmLabel: 'Delete', danger: true })) {
                        await act(`/api/source-posts/${encodeURIComponent(postItem.id)}`, { method: 'DELETE', body: '{}' }, 'Video record deleted.');
                        fetchChannelPosts(0, false);
                      }
                    }}>Delete</button>
                  </div>
                </div>
              </article>);
            })}
          </div>
          <div className="buttonRow channelMoreRow">
            <button className="primary" disabled={channelLoading || !channelSourceId} onClick={async () => {
              try {
                const result = await post(`/api/sources/${encodeURIComponent(channelSourceId)}/load-more`, {});
                const backendNote = result.note || result.warning || result.limitNote || result.message || '';
                if (backendNote) setChannelNote(backendNote);
                setToast(result.message || 'More channel videos loaded from the backend.');
              } catch { /* backend error already shown verbatim */ }
              fetchChannelPosts(0, false);
            }}>Load more from channel</button>
            {channelHasMore && <button className="secondary" disabled={channelLoading}
              onClick={() => fetchChannelPosts((channelPosts ?? posts).length, true)}>
              {channelLoading ? 'Loading…' : 'Show more loaded videos'}</button>}
            {!channelSourceId && <small className="muted">Choose a platform/source above to load more videos from that channel.</small>}
          </div>
        </article>}
        {mode === 'creating' && <article className="card spanAll">
          <div className="cardHead"><h2>AI videos</h2><Pill>{jobs.length}</Pill></div>
          {!jobs.length && <p className="muted">No AI videos yet. Start from Watch Accounts.</p>}
          <div className="jobList">
            {jobs.slice(0, 30).map(job => (
              <button key={job.id} className={`jobRow ${selectedJob?.id === job.id ? 'selected' : ''}`}
                onClick={() => setSelectedJobId(job.id)}>
                <span><strong>{job.package?.title || posts.find(p => p.id === job.sourcePostId)?.title || 'AI job'}</strong>
                  <small>Source: {job.platform} · Topic: {posts.find(p => p.id === job.sourcePostId)?.title || 'post'} · Copyright: {job.copyrightReport ? `${job.copyrightReport.level} ${riskOf(job.copyrightReport)}/100` : 'not checked'} · Facts: {String(job.factCheckStatus || 'not started').replaceAll('_',' ')}</small><small>{job.package?.script ? job.package.script.slice(0, 140) + '…' : 'Script not written yet.'}</small><small><strong>Next:</strong> {jobNext(job)}{job.error ? ` · Blocker: ${job.error}` : ''}</small></span>
<StatusPill status={simpleStage(job)} />
              </button>
            ))}
          </div>
        </article>}
      </section>
      {mode === 'creating' && selectedJob && (
        <section className="card jobDetail">
          <div className="cardHead">
            <div><p className="eyebrow">AI VIDEO · {String(selectedJob.platform || 'source').toUpperCase()}</p>
              <h2>{selectedJob.package?.title || selectedPost?.title || 'Write the script'}</h2></div>
            <Pill tone={selectedJob.stage === 'scheduled' ? 'good' : 'warn'}>{String(selectedJob.stage || 'waiting').replaceAll('_', ' ')}</Pill>
          </div>
          {selectedPost && <p className="muted">Source: <a href={selectedPost.url} target="_blank" rel="noreferrer">{selectedPost.url}</a></p>}
          {selectedJob.error && <div className="alert bad">{selectedJob.error}</div>}
          {selectedJob.renderDetail && <div className="alert">{selectedJob.renderDetail}</div>}
          {selectedJob.package ? (
            <>
              <div className="grid2">
                <div>
                  <h3>Hook</h3><p>{selectedJob.package.hook}</p>
                  <h3>Script ({selectedJob.package.scriptWords} words)</h3><p>{selectedJob.package.script}</p>
                  <h3>Metadata</h3>
                  <p><strong>{selectedJob.package.title}</strong></p>
                  <p className="preWrap">{selectedJob.package.description}</p>
                  <small>Tags: {(selectedJob.package.tags || []).join(', ')} · Thumbnail: {selectedJob.package.thumbnailText}</small>
                  <p className="muted">{selectedJob.package.sourceAttribution}</p>
                  {(selectedJob.package.warnings || []).map(warning => <div className="alert bad" key={warning}>{warning}</div>)}
                </div>
                <div>
                  <h3>Scenes</h3>
                  <ol className="sceneList">
                    {(selectedJob.package.scenes || []).map(scene => (
                      <li key={scene.number}><strong>{scene.number}. {scene.onScreenText || 'No overlay'}</strong>
                        <small>{scene.narration}</small><small>{scene.visualPrompt}</small></li>
                    ))}
                  </ol>
                </div>
              </div>
              <CustomAccordion title="Caption SRT"><pre className="envBox">{selectedJob.package.captionSrt}</pre></CustomAccordion>
            </>
          ) : <p className="muted">No script yet. Use your AI provider, or the clearly labelled template draft if no AI key is saved.</p>}

          <div className="grid2">
            <div>
              <h3>Fact-check gate</h3>
              <p className="muted">Queries: {(selectedJob.package?.factCheckQueries || []).join(' · ') || 'Generate package first.'}</p>
              <label>Reliable source 1<input value={fact.source1} onChange={e => setFact({ ...fact, source1: e.target.value })} placeholder="Official / primary source URL or name" /></label>
              <label>Reliable source 2<input value={fact.source2} onChange={e => setFact({ ...fact, source2: e.target.value })} placeholder="Independent reliable source URL or name" /></label>
              <button className="secondary" onClick={() => put(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/fact-check`, fact, 'Fact-check sources saved.')}>Save fact-check</button>
              <Pill tone={selectedJob.factCheckStatus === 'two_sources' ? 'good' : 'warn'}>{selectedJob.factCheckStatus}</Pill>
            </div>
            <div>
              <h3>Make the MP4 video</h3>
              <p className="muted">A render worker is the separate video-maker service. Without one, attach a finished MP4 link manually; the job will not pretend a video exists.</p>
              <label>Rendered MP4 URL<input value={fileUrl} onChange={e => setFileUrl(e.target.value)} placeholder="https://…/short.mp4" /></label>
              <div className="buttonRow">
                <button className="secondary" onClick={async () => {
                  await post(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/attach-file`, { fileUrl: fileUrl.trim() }, 'Rendered file attached and draft created.');
                  setFileUrl('');
                }}>Attach rendered file</button>
                <button className="ghost" onClick={() => post(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/poll-render`, {}, 'Render status checked.')}>Check video maker</button>
              </div>
              {selectedJob.renderedFileUrl && <p className="muted">Rendered: {selectedJob.renderedFileUrl}</p>}
            </div>
          </div>

          <CopyrightPanel title="AI job copyright gate" report={selectedJob.copyrightReport}
            history={selectedJob.copyrightHistory} assets={selectedJob.copyrightAssets}
            providerConfigured={data.system.watcher.copyrightProvider}
            onRun={() => post('/api/copyright/test', { jobId: selectedJob.id }, 'Copyright test completed by the backend.')}
            onSaveAssets={assets => put(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/copyright-assets`, { copyrightAssets: assets }, 'Licence record saved and copyright check rerun.')} />
          <div className="buttonRow">
            <button className="primary" onClick={() => post(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/generate`, {}, 'Script and video plan created.')}>
              {selectedJob.package ? 'Rewrite script' : 'Write script'}</button>
            <button className="secondary" onClick={() => post(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/render`, {}, 'Sent to the video maker.')}>Make video</button>
            <button className="secondary" onClick={async () => {
              try {
                const result = await api(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/package`);
                downloadJson(`ai-job-${encodeURIComponent(selectedJob.id)}-package.json`, result.package);
                setToast('Production package downloaded.');
              } catch (err) { setError(err.message); }
            }}>Download details</button>
            <button className="secondary" onClick={async () => {
              await post(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/create-draft`, {}, 'Draft created in Content → Drafts.');
              setView('review');
            }}>Send to Review</button>
            <button className="primary" onClick={async () => {
              let acknowledgement;
              if (['high', 'blocked'].includes(selectedJob.copyrightReport?.level)) {
                acknowledgement = await confirmDialog(`Copyright risk is ${riskOf(selectedJob.copyrightReport)}/100 (${selectedJob.copyrightReport.level}). Override only if you reviewed every finding. Continue?`, { confirmLabel: 'Override and approve', danger: true });
                if (!acknowledgement) return;
              }
              await post(`/api/ai-jobs/${encodeURIComponent(selectedJob.id)}/approve`,
                { schedule: true, copyrightOverrideAcknowledgement: acknowledgement }, 'Approved and scheduled.');
            }}>Approve + schedule</button>
            <button className="ghost" onClick={() => setView('review')}>Open Review</button>
          </div>
          <CustomAccordion title="Job history">
            {(selectedJob.history || []).map((entry, index) => (
              <div className="activityRow" key={index}><Pill>{String(entry.stage || 'update').replaceAll('_', ' ')}</Pill>
                <span>{entry.detail}</span><small>{fmtDate(entry.at)}</small></div>
            ))}
          </CustomAccordion>
        </section>
      )}
    </>
  );
}


function Calendar({ data, post, setSelectedVideoId, setView, setToast }) {
  const [draftId, setDraftId] = useState('');
  const [reschedule, setReschedule] = useState({});
  const drafts = data.videos.filter(v => v.status === 'draft');
  return (
    <>
      <PageHead eyebrow="4 SCHEDULE · CALENDAR" title="Next 14 days" purpose="See empty posting days and move scheduled videos safely." text={`${data.bulk.daysCovered} days covered · ${data.bulk.emptyDaysNext14} empty days · next upload ${fmtDate(data.bulk.nextUploadAt)}.`} />
      <section className="card">
        <div className="toolbar">
          <CustomSelect ariaLabel="Draft to schedule" value={draftId} onChange={setDraftId}
            options={[{ value: '', label: 'First available draft' },
              ...drafts.map(v => ({ value: v.id, label: v.title }))]} />
          <button className="primary" disabled={!drafts.length}
            onClick={() => post('/api/calendar/fill', { videoId: draftId || undefined }, 'Next empty slot filled by approving the draft privately.')}>
            {drafts.length ? 'Fill next empty slot' : 'No draft to schedule'}
          </button>
          <Ring value={data.insights.coverage.percent} label="coverage" />
        </div>
        <div className="calendarGrid">
          {data.calendar.map(day => (
            <article key={day.date} className={`dayCard ${day.state}`}>
              <small>{day.label}</small><strong>{day.time}</strong>
              <p>{day.title || (day.state === 'past_empty' ? 'Missed empty slot' : 'Empty slot')}</p>
              <Pill>{day.state.replaceAll('_', ' ')}</Pill>
              {day.videoId && (
                <>
                  <button className="ghost" onClick={() => { setSelectedVideoId(day.videoId); setView('schedule'); }}>Open video</button>
                  <CustomDateTime ariaLabel={`New publish date and time (${data.settings.timezone})`} value={reschedule[day.videoId] || ''}
                    onChange={value => setReschedule({ ...reschedule, [day.videoId]: value })} />
                  <small>Time zone: {data.settings.timezone}</small>
                  <button className="secondary" onClick={() => {
                    if (!reschedule[day.videoId]) return setToast('Pick a new date and time first.');
                    // Backend converts the local time + timezone and validates it.
                    post(`/api/videos/${encodeURIComponent(day.videoId)}/reschedule`, {
                      publishAtLocal: reschedule[day.videoId], timezone: data.settings.timezone
                    }, 'Video rescheduled privately.');
                  }}>Reschedule</button>
                </>
              )}
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

function Insights({ data }) {
  const maxStage = Math.max(1, ...Object.values(data.insights.byStage));
  const maxStatus = Math.max(1, ...Object.values(data.insights.byStatus));
  return (
    <>
      <PageHead eyebrow="ANALYTICS" title="Channel analytics" purpose="See local queue and production counts. These are not YouTube audience analytics." text={data.insights.note} />
      <section className="bento">
        <article className="card center"><Ring value={data.insights.coverage.percent} label="schedule coverage" />
          <p>{data.insights.coverage.covered}/{data.insights.coverage.total} upcoming slots filled</p></article>
        <article className="card center"><Ring value={data.insights.averageMetadataQuality} label="metadata quality" />
          <p>Average across {data.videos.length} queued video(s)</p></article>
        <article className="card center"><Ring value={data.insights.averageIdeaScore} label="topic score" />
          <p>Average across {data.pipeline.length} production item(s)</p></article>
        <article className="card">
          <h2>YouTube analytics</h2>
          <p className="muted">Not connected. No fake views, revenue, or audience claims are shown.</p>
          <p>Recorded views in local data: <strong>{data.insights.recordedViews ?? 'none yet'}</strong></p>
          <p>Channel: <strong>{data.youtubeConnection?.channelTitle || 'not connected'}</strong></p>
          {data.youtubeConnection && <p>{data.youtubeConnection.subscriberCount} subscribers · {data.youtubeConnection.videoCount} videos (from YouTube profile)</p>}
        </article>
        <article className="card span2">
          <h2>Production funnel</h2>
          {Object.entries(data.insights.byStage).map(([stage, count]) => (
            <Bar key={stage} label={stageLabel(stage)} value={count} max={maxStage} />
          ))}
        </article>
        <article className="card span2">
          <h2>Queue status mix</h2>
          {Object.entries(data.insights.byStatus).map(([status, count]) => (
            <Bar key={status} label={status.replaceAll('_', ' ')} value={count} max={maxStatus} tone="lime" />
          ))}
        </article>
      </section>
    </>
  );
}

function SecretRow({ secret, post, put, act, setToast }) {
  const [value, setValue] = useState('');
  const labels = {
    GOOGLE_CLIENT_ID: 'Google Client ID', GOOGLE_CLIENT_SECRET: 'Google Client Secret',
    MONGODB_URI: 'MongoDB URI', TOKEN_ENCRYPTION_KEY: 'Token Encryption Key',
    CLOUDINARY_CLOUD_NAME: 'Cloudinary Cloud Name', CLOUDINARY_API_KEY: 'Cloudinary API Key',
    CLOUDINARY_API_SECRET: 'Cloudinary API Secret',
    BLOB_READ_WRITE_TOKEN: 'Storage Token (Vercel Blob, optional)', CRON_SECRET: 'Cron Secret',
    YOUTUBE_API_KEY: 'YouTube API Key (source checks)', META_APP_ID: 'Meta App ID (optional)',
    META_APP_SECRET: 'Meta App Secret (optional)', META_ACCESS_TOKEN: 'Meta Access Token (optional, own account only)',
    TIKTOK_CLIENT_KEY: 'TikTok Client Key (optional)', TIKTOK_CLIENT_SECRET: 'TikTok Client Secret (optional)',
    TIKTOK_ACCESS_TOKEN: 'TikTok Access Token (optional, own account only)', AI_API_KEY: 'AI API Key',
    RENDER_WORKER_URL: 'Render Worker URL', RENDER_WORKER_SECRET: 'Render Worker Secret',
    COPYRIGHT_PROVIDER_URL: 'Copyright Provider URL', COPYRIGHT_PROVIDER_API_KEY: 'Copyright Provider API Key'
  };
  const help = {
    GOOGLE_CLIENT_ID:'Identifies this app to Google.', GOOGLE_CLIENT_SECRET:'Private Google app password. Never share it.',
    MONGODB_URI:'Database connection. Needed so data does not reset.', TOKEN_ENCRYPTION_KEY:'Locks saved secrets and YouTube permission.',
    CLOUDINARY_CLOUD_NAME:'From your Cloudinary dashboard. Videos are stored there.',
    CLOUDINARY_API_KEY:'From your Cloudinary dashboard.', CLOUDINARY_API_SECRET:'Private Cloudinary password. Never share it.',
    BLOB_READ_WRITE_TOKEN:'Optional backup storage.', CRON_SECRET:'Protects the automatic timer endpoint.',
    YOUTUBE_API_KEY:'Helps check YouTube channels by handle and fetch details.', META_APP_ID:'Meta app ID for Facebook/Instagram access.',
    META_APP_SECRET:'Private Meta app password.', META_ACCESS_TOKEN:'Optional.',
    TIKTOK_CLIENT_KEY:'TikTok app ID.', TIKTOK_CLIENT_SECRET:'Private TikTok app password.', TIKTOK_ACCESS_TOKEN:'Optional.',
    AI_API_KEY:'Private key for your chosen AI provider.', RENDER_WORKER_URL:'Address of the separate video-maker service.',
    RENDER_WORKER_SECRET:'Password shared with the video-maker service.', COPYRIGHT_PROVIDER_URL:'Optional external fingerprint-check service.',
    COPYRIGHT_PROVIDER_API_KEY:'Private key for the optional copyright provider.'
  };
  return (
    <div className="secretRow">
      <div>
        <strong>{labels[secret.key] || secret.key}</strong>
        <small>{help[secret.key] || 'Private connection value.'}</small>
        <small>{secret.configured ? `${secret.masked} · ${secret.source}` : 'Missing'}
          {secret.updatedAt ? ` · updated ${fmtDate(secret.updatedAt)}` : ''}</small>
      </div>
      <input type="password" placeholder="Paste value — it will be hidden after saving" value={value}
        onChange={e => setValue(e.target.value)} autoComplete="off" />
      <div className="buttonRow">
        <button className="secondary" onClick={async () => {
          if (!value.trim()) return setToast('Paste a value first. Saved values are never shown again.');
          if (!(await confirmDialog(`Replace ${encodeURIComponent(secret.key)}? The old value cannot be shown again.`, { confirmLabel: 'Replace', danger: true }))) return;
          await put(`/api/secrets/${encodeURIComponent(secret.key)}`, { value, confirm: true }, `${labels[secret.key] || secret.key} saved and masked. Use Test to confirm it.`);
          setValue('');
        }}>Save</button>
        <button className="ghost" onClick={async () => {
          const result = await post(`/api/secrets/${encodeURIComponent(secret.key)}/test`, value ? { value } : {});
          setToast(result.result);
        }}>Test</button>
        <button className="danger" disabled={!secret.updatedAt}
          title={secret.updatedAt ? 'Delete the saved value' : 'No saved value to delete. Environment values are removed in Vercel.'}
          onClick={async () => {
          if (!(await confirmDialog(`Delete saved ${encodeURIComponent(secret.key)}?`, { confirmLabel: 'Delete', danger: true }))) return;
          await act(`/api/secrets/${encodeURIComponent(secret.key)}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) }, `${labels[secret.key] || secret.key} deleted.`);
        }}>Delete</button>
      </div>
    </div>
  );
}

function Setup(props) {
  const { data, post, put, act, api, upload, load, setToast, setError, setView } = props;
  const [secrets, setSecrets] = useState([]);
  const [secretsError, setSecretsError] = useState('');
  const [generated, setGenerated] = useState({ key: '', cron: '' });
  const [testVideoId, setTestVideoId] = useState('');
  const [testFile, setTestFile] = useState(null);
  const [testConfirm, setTestConfirm] = useState(false);
  const [testUploading, setTestUploading] = useState(null); // { name, size, percent }
  const [wizardIndex, setWizardIndex] = useState(null);
  const redirectUri = data.system.youtube.redirectUri || `${location.origin}/api/youtube/callback`;
  const loadSecrets = useCallback(async () => {
    try {
      const result = await api('/api/secrets');
      setSecrets(result.secrets || []);
      setSecretsError('');
    } catch (err) { setSecretsError(err.message); }
  }, [api]);
  useEffect(() => { loadSecrets(); }, [loadSecrets, data]);
  const connectYouTube = async () => {
    try {
      const result = await api('/api/youtube/connect');
      if (result?.url) location.href = result.url;
      else setError('YouTube connection could not start. Check the Google Client ID and Secret below.');
    } catch (err) { setError(err.message); }
  };
  const cronReady = secrets.some(secret => secret.key === 'CRON_SECRET' && secret.configured) || data.system.env?.CRON_SECRET;
  const steps = setupState(data).map(step => step.key === 'storage'
    ? { ...step, done: Boolean((data.system.storage.configured ?? data.system.storage.blobConfigured) && cronReady),
        detail: `Storage: ${(data.system.storage.configured ?? data.system.storage.blobConfigured) ? 'ready' : 'not connected'}. Automatic timer secret: ${cronReady ? 'ready' : 'missing'}.` }
    : step);
  const progress = Math.round(steps.filter(step => step.done).length / steps.length * 100);
  const nextStep = steps.find(step => !step.done);
  const activeIndex = wizardIndex === null ? Math.max(0, steps.findIndex(step => !step.done)) : wizardIndex;
  const activeStep = steps[activeIndex] || steps[steps.length - 1];
  const envTemplate = [
    'MONGODB_URI=mongodb+srv://USER:PASSWORD@CLUSTER/ytstudio',
    `TOKEN_ENCRYPTION_KEY=${generated.key || 'GENERATE_BELOW'}`,
    'GOOGLE_CLIENT_ID=YOUR_ID.apps.googleusercontent.com',
    'GOOGLE_CLIENT_SECRET=YOUR_SECRET',
    `APP_URL=${location.origin}`,
    'CLOUDINARY_CLOUD_NAME=YOUR_CLOUD_NAME',
    'CLOUDINARY_API_KEY=YOUR_API_KEY',
    'CLOUDINARY_API_SECRET=YOUR_API_SECRET',
    'BLOB_READ_WRITE_TOKEN=YOUR_BLOB_TOKEN',
    `CRON_SECRET=${generated.cron || 'GENERATE_BELOW'}`,
    'YOUTUBE_API_KEY=',
    'META_ACCESS_TOKEN=',
    'TIKTOK_ACCESS_TOKEN=',
    'AI_API_KEY=',
    'RENDER_WORKER_URL=',
    'RENDER_WORKER_SECRET=',
    'COPYRIGHT_PROVIDER_URL=',
    'COPYRIGHT_PROVIDER_API_KEY='
  ].join('\n');
  const approvedPrivate = data.videos.filter(v => ['approved', 'scheduled'].includes(v.status) && v.privacy === 'private');

  return (
    <>
      <PageHead eyebrow="SETUP" title="Set up step by step" purpose="Connect the database, YouTube, AI, video maker, storage/timer, and private test in the right order."
        text="Do one step, check the green tick, then continue. Secret keys are hidden after saving and are never shown again." />
      <section className="card setupHero">
        <Ring value={progress} label="setup complete" />
        <div>
          <h2>{nextStep ? `Next: ${nextStep.title}` : 'Setup complete'}</h2>
          <p>{nextStep ? nextStep.detail : 'Your factory can post due approved videos automatically.'}</p>
          <div className="buttonRow">
            <button className="primary" onClick={async () => { await load(); await loadSecrets(); setToast('Setup checked again.'); }}>Check setup again</button>
            <button className="secondary" onClick={connectYouTube}>
              {data.youtubeConnection ? 'Reconnect YouTube Channel' : 'Connect YouTube Channel'}</button>
          </div>
        </div>
      </section>
      <section className="setupSteps">
        {steps.map((step, index) => (
          <button key={step.key} className={`card stepCard ${activeIndex === index ? 'next' : ''}`} onClick={() => setWizardIndex(index)}>
            <span className={step.done ? 'check done' : 'check'}>{step.done ? '✓' : index + 1}</span>
            <span><strong>{step.title}</strong><small>{step.done ? 'Done' : 'Needs action'} · {step.detail}</small></span>
          </button>
        ))}
      </section>
      <section className="card wizardCard">
        <p className="eyebrow">STEP {activeIndex + 1} OF {steps.length}</p>
        <h2>{activeStep.title} {activeStep.done ? '✓' : ''}</h2>
        <p><strong>Why:</strong> {activeStep.why}</p>
        <p><strong>Status:</strong> {activeStep.detail}</p>
        <p><strong>What happens next:</strong> {activeStep.done ? 'Continue to the next unfinished step.' : 'Complete the action below, press “Check setup again”, and look for the green tick.'}</p>
        <div className="buttonRow">
          <button className="ghost" disabled={activeIndex === 0} onClick={() => setWizardIndex(activeIndex - 1)}>← Back</button>
          {activeStep.key === 'youtube' && <button className="primary" onClick={connectYouTube}>Connect YouTube</button>}
          {activeStep.key === 'database' && <a className="buttonLink" href="https://cloud.mongodb.com" target="_blank" rel="noreferrer">Open MongoDB Atlas</a>}
          {['ai','render','storage'].includes(activeStep.key) && <button className="primary" onClick={() => document.getElementById('setup-secrets')?.scrollIntoView({behavior:'smooth'})}>Go to secret keys</button>}
          {activeStep.key === 'test' && <button className="primary" onClick={() => document.getElementById('private-test')?.scrollIntoView({behavior:'smooth'})}>Go to private test</button>}
          <button className="secondary" onClick={async () => { await load(); await loadSecrets(); setToast('Setup checked again.'); }}>Check setup again</button>
          <button className="primary" disabled={activeIndex >= steps.length - 1} onClick={() => setWizardIndex(activeIndex + 1)}>Continue →</button>
        </div>
      </section>
      <section className="grid2">
        <article className="card">
          <h2>YouTube connection help</h2>
          <ol className="stepsList">
            <li>Open <a href="https://console.cloud.google.com" target="_blank" rel="noreferrer">Google Cloud Console</a> and create or pick a project.</li>
            <li>Enable <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">YouTube Data API v3</a>.</li>
            <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Credentials</a> → Create OAuth client ID → Web application.</li>
            <li>Add this exact redirect URI:</li>
          </ol>
          <div className="copyBox"><code>{redirectUri}</code>
            <button className="secondary" onClick={() => copyText(redirectUri, setToast, 'Redirect URI copied')}>Copy</button></div>
          <ol className="stepsList" start="5">
            <li>Copy the Client ID and Client Secret into “YouTube connection” secret keys below.</li>
            <li>If Google shows “app not verified”, add your Google account as a test user in OAuth consent screen.</li>
          </ol>
          <div className="buttonRow">
            <a className="buttonLink" href="https://cloud.mongodb.com" target="_blank" rel="noreferrer">MongoDB Atlas</a>
            <a className="buttonLink" href="https://vercel.com/dashboard" target="_blank" rel="noreferrer">Vercel settings</a>
          </div>
        </article>

        <article className="card">
          <h2>Database first-time values</h2>
          <p className="muted">Only two values must start in Vercel so data/secrets can persist: <code>MONGODB_URI</code> and <code>TOKEN_ENCRYPTION_KEY</code>. After redeploy, manage everything else here. Generated values are never saved automatically.</p>
          <div className="buttonRow">
            <button className="secondary" onClick={() => setGenerated({ ...generated, key: randomBase64(32) })}>Generate encryption key</button>
            <button className="secondary" onClick={() => setGenerated({ ...generated, cron: randomPassword() })}>Generate timer secret</button>
          </div>
          <pre className="envBox">{envTemplate}</pre>
          <button className="primary" onClick={() => copyText(envTemplate, setToast, 'Vercel env template copied')}>Copy Vercel values</button>
        </article>
      </section>

      <section className="card" id="setup-secrets">
        <div className="cardHead"><h2>Secret keys by purpose</h2>
          <Pill tone={data.system.secretsPersistent ? 'good' : 'warn'}>
            {data.system.secretsPersistent ? 'Encrypted + persistent' : 'Temporary demo storage'}
          </Pill></div>
        <p className="muted">Environment values win over saved values. Source is shown for each secret. Audit log records name and time only, never values.</p>
        <p><Pill tone={data.system.storage.configured ? 'good' : 'warn'}>
          {data.system.storage.configured ? `Video storage: ${data.system.storage.provider}` : 'Storage not connected'}
        </Pill></p>
        {secretsError && <div className="alert bad">Secret status could not load: {secretsError}
          <button className="secondary" onClick={loadSecrets}>Try again</button></div>}
        {!secretsError && !secrets.length && <p className="muted">Loading secret status…</p>}
        {[
          ['Database + safety', ['MONGODB_URI','TOKEN_ENCRYPTION_KEY']],
          ['YouTube connection', ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','YOUTUBE_API_KEY']],
          ['Watch Accounts (optional — own/authorized account only)', ['META_APP_ID','META_APP_SECRET','META_ACCESS_TOKEN','TIKTOK_CLIENT_KEY','TIKTOK_CLIENT_SECRET','TIKTOK_ACCESS_TOKEN']],
          ['AI creation', ['AI_API_KEY']],
          ['Video maker', ['RENDER_WORKER_URL','RENDER_WORKER_SECRET']],
          ['Video storage (Cloudinary) + automatic timer', ['CLOUDINARY_CLOUD_NAME','CLOUDINARY_API_KEY','CLOUDINARY_API_SECRET','BLOB_READ_WRITE_TOKEN','CRON_SECRET']],
          ['Optional copyright provider', ['COPYRIGHT_PROVIDER_URL','COPYRIGHT_PROVIDER_API_KEY']]
        ].map(([group, keys]) => <CustomAccordion key={group} className="secretGroup"
          defaultOpen={['Database + safety','YouTube connection','AI creation'].includes(group)}
          title={`${group} · ${secrets.filter(secret => keys.includes(secret.key) && secret.configured).length}/${keys.length} ready`}>
          {secrets.filter(secret => keys.includes(secret.key)).map(secret => <SecretRow key={secret.key} secret={secret} {...props} />)}
        </CustomAccordion>)}
      </section>

      <section className="grid2">
        <article className="card">
          <h2>Your YouTube channel</h2>
          {data.youtubeConnection ? (
            <>
              <div className="channelCard">
                {data.youtubeConnection.avatarUrl && <img src={data.youtubeConnection.avatarUrl} alt="" />}
                <div><strong>{data.youtubeConnection.channelTitle}</strong>
                  <small>{data.youtubeConnection.channelHandle} · {data.youtubeConnection.subscriberCount} subscribers · {data.youtubeConnection.videoCount} videos</small></div>
              </div>
              <div className="buttonRow">
                <button className="secondary" onClick={() => post('/api/youtube/refresh', {}, 'Channel profile refreshed.')}>Refresh channel</button>
                <button className="danger" onClick={async () => {
                  if (await confirmDialog('Disconnect this YouTube channel?', { confirmLabel: 'Disconnect', danger: true })) post('/api/youtube/disconnect', {}, 'Channel disconnected.');
                }}>Disconnect</button>
              </div>
            </>
          ) : <p className="muted">No channel connected for your account yet. Demo channel text is replaceable and is not treated as connected.</p>}
        </article>

        <article className="card" id="private-test">
          <h2>Private test upload</h2>
          <p className="muted">Select an approved private video, attach the exact file, confirm, then upload. Passed is marked only after YouTube returns a video ID.</p>
          <label>Approved private video
            <CustomSelect ariaLabel="Approved private video" value={testVideoId} onChange={setTestVideoId}
              placeholder="Choose video"
              options={[{ value: '', label: 'Choose video' },
                ...approvedPrivate.map(v => ({ value: v.id, label: v.title }))]} />
          </label>
          {!approvedPrivate.length && <button className="secondary" onClick={() => setView('review')}>Approve a draft in Review</button>}
          <div className="field">Video file (sent to the backend, which validates it)
            <CustomFile buttonText="Choose video file" disabled={Boolean(testUploading)}
              ariaLabel="Test video file" onClear={() => setTestFile(null)}
              onFiles={files => setTestFile(files[0] || null)} />
          </div>
          {testFile && !testUploading && <p className="muted">Selected: {testFile.name} ({formatBytes(testFile.size)})</p>}
          {testUploading && <p className="muted" role="status">Uploading {testUploading.name} ({formatBytes(testUploading.size)}) to the backend… {testUploading.percent}%</p>}
          <CustomCheckbox checked={testConfirm} onChange={setTestConfirm}
            label="I confirm this exact private test upload" />
          <button className="primary" disabled={Boolean(testUploading)} onClick={async () => {
            if (!testVideoId || !testFile || !testConfirm) return setToast('Choose a video, attach the file, and confirm first.');
            setTestUploading({ name: testFile.name, size: testFile.size, percent: 0 });
            try {
              const result = await upload(`/api/videos/${encodeURIComponent(testVideoId)}/upload-file?test=true&filename=${encodeURIComponent(testFile.name)}`, testFile, {
                success: 'Private test upload verified by YouTube.',
                onProgress: percent => setTestUploading(current => current && { ...current, percent })
              });
              if (result.youtubeUrl) setToast(`Test passed: ${result.youtubeUrl}`);
            } catch { /* backend error already shown verbatim */ }
            finally { setTestUploading(null); }
          }}>{testUploading ? `Uploading… ${testUploading.percent}%` : 'Run private test upload'}</button>
          <Pill tone={data.settings.testUploadStatus === 'passed' ? 'good' : 'warn'}>Test: {data.settings.testUploadStatus}</Pill>
        </article>
      </section>

      <section className="card">
        <h2>Watch Accounts</h2>
        <div className="grid2">
          <div><h3>YouTube</h3><p className="muted">Channel ID uses RSS fallback. Handle lookup, duration, and statistics need YOUTUBE_API_KEY.</p></div>
          <div><h3>Instagram + Facebook</h3><p className="muted">Paste a profile link, or paste post links to load posts.</p></div>
          <div><h3>TikTok</h3><p className="muted">Paste a profile link, or paste video links to load videos.</p></div>
          <div><h3>AI + render</h3><p className="muted">Choose OpenAI, Gemini, or custom provider in Control and save AI_API_KEY here. Render worker receives the production package and returns an MP4 URL.</p></div>
          <div><h3>Third-party transformation rule</h3><p className="muted">Other creators’ posts are topic inspiration only. Create a new angle and original script/visuals/voice/music/captions/metadata. Never reuse or closely recreate their footage, images, music, script, thumbnail, or presentation.</p></div>
          <div><h3>Copyright provider</h3><p className="muted">Optional COPYRIGHT_PROVIDER_URL (set on the backend) receives the candidate/source/assets/report and returns score/findings. Without it, backend checks run and the UI says external fingerprint/Content ID check is not configured. The checker reduces risk; it is not clearance.</p></div>
        </div>
        <button className="secondary" onClick={() => setView('sources')}>Watch another account</button>
      </section>

      <section className="card">
        <h2>Automation test</h2>
        <p className="muted">Last check: {fmtDate(data.settings.lastAutoCheckAt)} · {data.settings.lastAutoCheckSummary || 'Not run yet.'}</p>
        <div className="buttonRow">
          <button className="secondary" onClick={() => post('/api/dry-run', {}, 'Dry-run passed. Nothing was uploaded.')}>Run dry-run</button>
          <button className="secondary" onClick={() => post('/api/auto-check', {}, 'Auto-check completed.')}>Run automation check</button>
          <button className="primary" onClick={async () => {
            if (await confirmDialog('Process due approved videos now? Setup and safety gates still apply.', { confirmLabel: 'Process now' })) {
              post('/api/auto-check', { processDue: true }, 'Due queue processed safely.');
            }
          }}>Process due uploads now</button>
        </div>
      </section>
    </>
  );
}

function Control(props) {
  const { data, put, post, act, api, setToast, setError, load } = props;
  const [defaults, setDefaults] = useState(null);
  useEffect(() => { // defaults live in the backend, not hardcoded here
    let live = true;
    api('/api/settings/defaults').then(result => { if (live) setDefaults(result.defaults || null); }).catch(() => {});
    return () => { live = false; };
  }, [api]);
  const [form, setForm] = useState(null);
  const [importText, setImportText] = useState('');
  const [profile, setProfile] = useState({ name: data.system.user?.name || '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const dirtyRef = useRef(false);
  useEffect(() => {
    if (dirtyRef.current) return; // Never wipe unsaved edits on the 30-second refresh.
    setForm({ ...data.settings, defaultTags: (data.settings.defaultTags || []).join(', '),
      contentCategories: (data.settings.contentCategories || []).join(', '),
      contentFormats: (data.settings.contentFormats || []).join(', ') });
  }, [data.settings]);
  if (!form) return null;
  const set = (key, value) => { dirtyRef.current = true; setForm({ ...form, [key]: value }); };
  const save = async () => {
    try {
      await put('/api/settings', form, 'Settings saved and applied.');
      dirtyRef.current = false;
    } catch { /* error toast already shown; edits kept */ }
  };
  const toggle = (key, label, warning) => (
    <CustomCheckbox key={key} variant="toggle" checked={Boolean(form[key])} label={label}
      onChange={checked => { set(key, checked); if (warning && checked) setToast(warning); }} />
  );
  return (
    <>
      <PageHead eyebrow="SETTINGS" title="Choose how the system works" purpose="Change posting, AI creation, copyright safety, automation, and account options. Nothing here is hardcoded for you." text="Change a setting, save, and check the confirmation and Activity log. Secret keys stay in Setup and are never exported." />
      <section className="grid2">
        <article className="card">
          <h2>Posting schedule</h2>
          <div className="formGrid">
            <label>Daily time<CustomTime ariaLabel="Daily time" value={form.dailyTime} onChange={value => set('dailyTime', value)} /></label>
            <label>Timezone<input value={form.timezone} onChange={e => set('timezone', e.target.value)} /></label>
            <label>Start date<CustomDate ariaLabel="Start date" value={form.scheduleStartDate || ''} onChange={value => set('scheduleStartDate', value)} /></label>
            <label>Posts per day<CustomNumber ariaLabel="Posts per day" min={1} max={6} value={form.postsPerDay} onChange={value => set('postsPerDay', Number(value))} /></label>
            <label>Spacing hours<CustomNumber ariaLabel="Spacing hours" min={1} max={12} value={form.spacingHours} onChange={value => set('spacingHours', Number(value))} /></label>
            <label>Max uploads / run<CustomNumber ariaLabel="Max uploads / run" min={1} max={20} value={form.maxUploadsPerRun} onChange={value => set('maxUploadsPerRun', Number(value))} /></label>
            <label>Max uploads / day<CustomNumber ariaLabel="Max uploads / day" min={1} max={50} value={form.maxUploadsPerDay} onChange={value => set('maxUploadsPerDay', Number(value))} /></label>
            <label>Retry policy<CustomSelect ariaLabel="Retry policy" value={form.retryPolicy}
              onChange={value => set('retryPolicy', value)}
              options={[{ value: 'manual', label: 'Manual only' }, { value: 'safe_auto', label: 'Safe auto-retry' }]} /></label>
          </div>
          <div className="weekdays">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => (
              <CustomCheckbox key={day} checked={(form.skipWeekdays || []).includes(index)} label={`Skip ${day}`}
                onChange={checked => set('skipWeekdays', checked
                  ? [...(form.skipWeekdays || []), index]
                  : (form.skipWeekdays || []).filter(d => d !== index))} />
            ))}
          </div>
          {toggle('shuffleOrder', 'Shuffle queue order')}
          {toggle('autoScheduleEnabled', 'Auto-scheduler enabled')}
          {toggle('automationPaused', 'Pause automation')}
          {toggle('approvalRequired', 'Approval required before upload', 'Approval stays on until you save.')}
        </article>

        <article className="card">
          <h2>Posting defaults</h2>
          <div className="formGrid">
            <label>Category<CustomSelect ariaLabel="Category" value={form.category}
              onChange={value => set('category', value)}
              options={['Education', 'Science', 'Entertainment', 'People', 'Howto', 'News', 'Sports', 'Music', 'Gaming', 'Comedy']} /></label>
            <label>Language<input value={form.language} onChange={e => set('language', e.target.value)} /></label>
            <label>Default privacy<CustomSelect ariaLabel="Default privacy" value={form.defaultPrivacy}
              onChange={value => set('defaultPrivacy', value)} options={['private', 'unlisted', 'public']} /></label>
          </div>
          {toggle('madeForKids', 'Made for kids')}
          {toggle('syntheticMedia', 'AI / synthetic media disclosure')}
          {toggle('paidPlacement', 'Paid product placement')}
          <p className="muted">Warning: disclosure and privacy must match YouTube rules and the actual video. Scheduled videos still start private until publish time.</p>
          <label>Description template<textarea value={form.descriptionTemplate} onChange={e => set('descriptionTemplate', e.target.value)} /></label>
          <label>Default tags<input value={form.defaultTags} onChange={e => set('defaultTags', e.target.value)} /></label>
          <label>Title template<input value={form.titleTemplate} onChange={e => set('titleTemplate', e.target.value)} /></label>
          <label>Pinned comment template<input value={form.pinnedCommentTemplate} onChange={e => set('pinnedCommentTemplate', e.target.value)} /></label>
        </article>

        <article className="card">
          <h2>Advanced production numbers</h2>
          <label>Categories (comma separated)<input value={form.contentCategories} onChange={e => set('contentCategories', e.target.value)} /></label>
          <label>Formats (comma separated)<input value={form.contentFormats} onChange={e => set('contentFormats', e.target.value)} /></label>
          <div className="formGrid">
            <label>Target seconds<CustomNumber ariaLabel="Target seconds" value={form.targetDurationSeconds} onChange={value => set('targetDurationSeconds', Number(value))} /></label>
            <label>Words per minute<CustomNumber ariaLabel="Words per minute" value={form.wordsPerMinute} onChange={value => set('wordsPerMinute', Number(value))} /></label>
            <label>Min scenes<CustomNumber ariaLabel="Min scenes" value={form.minScenes} onChange={value => set('minScenes', Number(value))} /></label>
            <label>Max scenes<CustomNumber ariaLabel="Max scenes" value={form.maxScenes} onChange={value => set('maxScenes', Number(value))} /></label>
            <label>Max scene seconds<CustomNumber ariaLabel="Max scene seconds" value={form.maxSceneSeconds} onChange={value => set('maxSceneSeconds', Number(value))} /></label>
            <label>Sources required<CustomNumber ariaLabel="Sources required" value={form.factCheckSourcesRequired} onChange={value => set('factCheckSourcesRequired', Number(value))} /></label>
            <div className="field">Quality threshold
              <span className="rangeWithNumber">
                <CustomRange ariaLabel="Quality threshold" min={0} max={100} value={form.qualityThreshold}
                  onChange={value => set('qualityThreshold', value)} />
                <CustomNumber ariaLabel="Quality threshold value" min={0} max={100} value={form.qualityThreshold}
                  onChange={value => set('qualityThreshold', Number(value))} />
              </span>
            </div>
            <label>Auto-check minutes<CustomNumber ariaLabel="Auto-check minutes" value={form.autoCheckIntervalMinutes} onChange={value => set('autoCheckIntervalMinutes', Number(value))} /></label>
          </div>
          {toggle('notifyOnFailure', 'Alert on failure')}
          {toggle('notifyOnUpload', 'Alert on upload')}
        </article>

        <article className="card">
          <h2>AI creation + Watch Accounts</h2>
          {toggle('watcherEnabled', 'Check watched accounts automatically')}
          {toggle('watcherAutoCreateDraft', 'Automatically create an AI video job for new posts for new posts')}
          {toggle('watcherAutoGenerate', 'Auto-write script after fetching a post')}
          {toggle('watcherAutoApprove', 'Auto-approve only after video, fact-check, and low copyright risk', 'Auto-approve still needs rendered file and fact-check sources.')}
          {toggle('watcherRequireFactCheck', 'Require two fact sources before approval')}
          <div className="formGrid">
            <label>Check interval minutes<CustomNumber ariaLabel="Check interval minutes" min={15} value={form.watcherCheckIntervalMinutes}
              onChange={value => set('watcherCheckIntervalMinutes', Number(value))} /></label>
            <label>Max posts / check<CustomNumber ariaLabel="Max posts per check" min={1} max={50} value={form.watcherMaxPostsPerCheck}
              onChange={value => set('watcherMaxPostsPerCheck', Number(value))} /></label>
            <label>AI provider<CustomSelect ariaLabel="AI provider" value={form.aiProvider}
              onChange={value => set('aiProvider', value)}
              options={[
                { value: 'template', label: 'Local template (not AI)' },
                { value: 'openai', label: 'OpenAI' },
                { value: 'gemini', label: 'Gemini' },
                { value: 'custom', label: 'Custom OpenAI-compatible' }
              ]} /></label>
            <label>AI model<input value={form.aiModel || ''} onChange={e => set('aiModel', e.target.value)} placeholder="Model name" /></label>
            <label>AI base URL<input value={form.aiBaseUrl || ''} onChange={e => set('aiBaseUrl', e.target.value)} placeholder="Optional HTTPS endpoint" /></label>
            <div className="field">Temperature
              <span className="rangeWithNumber">
                <CustomRange ariaLabel="Temperature" min={0} max={2} step={0.1} value={form.aiTemperature}
                  onChange={value => set('aiTemperature', value)} />
                <CustomNumber ariaLabel="Temperature value" step={0.1} min={0} max={2} value={form.aiTemperature}
                  onChange={value => set('aiTemperature', Number(value))} />
              </span>
            </div>
            <label>Max tokens<CustomNumber ariaLabel="Max tokens" min={256} max={8000} step={128} value={form.aiMaxTokens}
              onChange={value => set('aiMaxTokens', Number(value))} /></label>
            <label>Render provider<input value={form.renderProvider || ''} onChange={e => set('renderProvider', e.target.value)} placeholder="manual or worker name" /></label>
            <label>Image provider<input value={form.imageProvider || ''} onChange={e => set('imageProvider', e.target.value)} /></label>
            <label>TTS provider<input value={form.ttsProvider || ''} onChange={e => set('ttsProvider', e.target.value)} /></label>
            <label>Voice name<input value={form.voiceName || ''} onChange={e => set('voiceName', e.target.value)} /></label>
          </div>
          <label>Visual style<textarea value={form.watcherVisualStyle || ''} onChange={e => set('watcherVisualStyle', e.target.value)} /></label>
          <p className="muted">AI key and video-maker keys are managed in Setup. An API key is a private service password; a render worker makes the MP4. No provider or model is hardcoded as the only option.</p>
        </article>

        <article className="card">
          <h2>Copyright safety</h2>
          <p className="muted">The checker reduces risk but cannot guarantee no claim, Content ID match, strike, or rights-holder action. High/blocked risk never auto-approves or auto-uploads.</p>
          <div className="formGrid">
            <div className="field">Maximum allowed risk
              <span className="rangeWithNumber">
                <CustomRange ariaLabel="Maximum allowed risk" min={0} max={100} value={form.copyrightMaxAllowedRisk ?? defaults?.copyrightMaxAllowedRisk ?? 0}
                  onChange={value => set('copyrightMaxAllowedRisk', value)} />
                <CustomNumber ariaLabel="Maximum allowed risk value" min={0} max={100} value={form.copyrightMaxAllowedRisk ?? defaults?.copyrightMaxAllowedRisk ?? 0}
                  onChange={value => set('copyrightMaxAllowedRisk', Number(value))} />
              </span>
            </div>
            <div className="field">Auto-approve maximum risk
              <span className="rangeWithNumber">
                <CustomRange ariaLabel="Auto-approve maximum risk" min={0} max={100} value={form.copyrightAutoApproveMaxRisk ?? defaults?.copyrightAutoApproveMaxRisk ?? 0}
                  onChange={value => set('copyrightAutoApproveMaxRisk', value)} />
                <CustomNumber ariaLabel="Auto-approve maximum risk value" min={0} max={100} value={form.copyrightAutoApproveMaxRisk ?? defaults?.copyrightAutoApproveMaxRisk ?? 0}
                  onChange={value => set('copyrightAutoApproveMaxRisk', Number(value))} />
              </span>
            </div>
          </div>
          {toggle('copyrightRequireManualReview', 'Require manual review for medium/high risk')}
          {toggle('copyrightRequireLicenceNotes', 'Require licence notes for external assets')}
          {toggle('copyrightRequireAttribution', 'Require source attribution where appropriate')}
          {toggle('copyrightRequireDisclosure', 'Require AI/synthetic disclosure')}
          <p className="muted">Manual override above the allowed limit needs explicit acknowledgement and is recorded in the activity log. Optional provider keys are managed in Setup.</p>
        </article>

        <article className="card">
          <h2>Account</h2>
          <p className="muted">{data.system.user?.email}</p>
          <label>Name<input value={profile.name} onChange={e => setProfile({ name: e.target.value })} /></label>
          <button className="secondary" onClick={() => {
            if (!profile.name.trim()) return setToast('Enter your name first.');
            put('/api/auth/profile', { name: profile.name.trim() }, 'Profile saved.');
          }}>Save profile</button>
          <label>Current password<input type="password" value={passwords.currentPassword}
            onChange={e => setPasswords({ ...passwords, currentPassword: e.target.value })} /></label>
          <label>New password<input type="password" value={passwords.newPassword}
            onChange={e => setPasswords({ ...passwords, newPassword: e.target.value })} /></label>
          <button className="secondary" onClick={async () => {
            if (!passwords.currentPassword) return setToast('Enter your current password.');
            if (passwords.newPassword.length < 8) return setToast('New password must be at least 8 characters.');
            await post('/api/auth/change-password', passwords, 'Password changed. Other sessions signed out.');
            setPasswords({ currentPassword: '', newPassword: '' });
          }}>Change password</button>
          <hr />
          <button className="ghost" onClick={async () => {
            try {
              const result = await props.api('/api/auth/export');
              downloadJson('ytstudio-my-data.json', result);
              setToast('Your data exported without secrets.');
            } catch (err) { setError(err.message); }
          }}>Export my data</button>
          <button className="danger" onClick={async () => {
            const password = await promptDialog('Enter your password to delete your account and all workspace data.',
              { password: true, confirmLabel: 'Continue', danger: true });
            if (!password || !(await confirmDialog('Delete account permanently?', { confirmLabel: 'Delete account', danger: true }))) return;
            await act('/api/auth/account', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE', password }) }, 'Account deleted.');
            location.reload();
          }}>Delete account</button>
        </article>
        <article className="card">
          <h2>Backup</h2>
          <p className="muted">Your data is saved in the backend database. Download a backup file from the backend, or restore one through the backend; the backend validates the file and excludes passwords, secrets, and tokens.</p>
          <div className="buttonRow">
            <button className="secondary" disabled={backupBusy} onClick={async () => {
              setBackupBusy(true);
              try {
                const exported = await props.api('/api/workspace/export');
                downloadJson('ytstudio-workspace-backup.json', exported);
                setToast(exported.message || 'Backup downloaded from the backend.');
              } catch (err) { setError(err.message); }
              finally { setBackupBusy(false); }
            }}>Download backup</button>
          </div>
          <div className="field">Restore from file
            <CustomFile buttonText="Choose backup file" ariaLabel="Choose backup file" disabled={backupBusy}
              onFiles={async files => {
                const file = files[0];
                if (!file) return;
                setBackupBusy(true);
                try {
                  const text = await file.text();
                  if (!(await confirmDialog(`Restore ${file.name} (${formatBytes(file.size)})? The backend will validate it and replace the current workspace.`, { confirmLabel: 'Restore backup', danger: true }))) return;
                  const result = await props.api('/api/workspace/import', { method: 'POST', body: text });
                  await load();
                  setToast(result.message || 'Workspace restored from backup file.');
                } catch (err) { setError(err.message || 'That backup file could not be restored.'); }
                finally { setBackupBusy(false); }
              }} />
          </div>
          {backupBusy && <p className="muted" role="status">Talking to the backend…</p>}
        </article>
      </section>

      <section className="card">
        <div className="buttonRow">
          <button className="primary big" onClick={save}>Save all settings</button>
          <button className="secondary" onClick={async () => {
            try {
              const result = await props.api('/api/settings/export');
              downloadJson('ytstudio-settings.json', result.settings);
              setToast('Settings exported. Secret keys are never included.');
            } catch (err) { setError(err.message); }
          }}>Export settings JSON</button>
          <button className="ghost" onClick={async () => {
            const summary = defaults ? ` Backend defaults include daily time ${defaults.dailyTime || '—'}, ${defaults.postsPerDay ?? '—'} post(s)/day, timezone ${defaults.timezone || '—'}.` : '';
            if (!(await confirmDialog(`Reset all settings to defaults? Channel connection and videos are kept.${summary}`, { confirmLabel: 'Reset defaults', danger: true }))) return;
            dirtyRef.current = false;
            await post('/api/settings/reset', {}, 'Settings reset to defaults. Channel connection kept.');
          }}>Reset defaults</button>
        </div>
        <label>Import settings JSON<textarea value={importText} onChange={e => setImportText(e.target.value)}
          placeholder='{"dailyTime":"20:00","postsPerDay":2}' /></label>
        <button className="secondary" onClick={async () => {
          let parsed;
          try { parsed = JSON.parse(importText); }
          catch { return setError('Settings import is not valid JSON. Check the text and try again.'); }
          dirtyRef.current = false;
          await post('/api/settings/import', { settings: parsed }, 'Settings imported.');
          setImportText('');
        }}>Import settings</button>
      </section>

      <section className="card">
        <h2>Activity history</h2>
        {data.events.slice(0, 30).map(event => (
          <div key={event.id} className="activityRow">
            <Pill>{String(event.event || 'activity').replaceAll('_', ' ')}</Pill>
            <span>{event.detail}</span><small>{fmtDate(event.createdAt)}</small>
          </div>
        ))}
      </section>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
