import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { upload as blobUpload } from '@vercel/blob/client';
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
const VIEW_ALIASES = { home:'dashboard', today:'dashboard', watcher:'sources', create:'content', review:'content', publish:'content', schedule:'content', calendar:'content', control:'settings', ideas:'more', script:'more', board:'more', insights:'analytics', activity:'more' };
const normalizeView = view => VIEW_ALIASES[view] || view;
const STAGES = ['idea', 'script', 'fact_check', 'visuals_voice', 'render', 'self_check', 'approval', 'scheduled', 'uploaded'];
const stageLabel = stage => stage.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const fmtDate = value => value ? new Date(value).toLocaleString('en-GB', {
  timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
}) : 'Not scheduled';
const words = text => String(text || '').trim().split(/\s+/).filter(Boolean).length;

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
// Device backup protects same-browser work while MongoDB is not connected.
// It never stores passwords, secrets, API keys, session data, or channel tokens.
const BACKUP_PREFIX = 'ytstudio-workspace-backup:';
const BACKUP_LAST_EMAIL = 'ytstudio-workspace-backup:last-email';
const backupKey = email => `${BACKUP_PREFIX}${String(email || '').trim().toLowerCase()}`;
function readDeviceBackup(email) {
  try {
    const parsed = JSON.parse(localStorage.getItem(backupKey(email)) || 'null');
    return parsed?.workspace && parsed?.email ? parsed : null;
  } catch { return null; }
}
function latestDeviceBackup() {
  try {
    const last = readDeviceBackup(localStorage.getItem(BACKUP_LAST_EMAIL) || '');
    if (last) return last;
    let newest = null;
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith(BACKUP_PREFIX) || key === BACKUP_LAST_EMAIL) continue;
      const backup = readDeviceBackup(key.slice(BACKUP_PREFIX.length));
      if (backup && (!newest || backup.savedAt > newest.savedAt)) newest = backup;
    }
    return newest;
  } catch { return null; }
}
function trimWorkspaceForStorage(workspace) {
  const copy = structuredClone(workspace);
  copy.events = (copy.events || []).slice(0, 100);
  for (const post of copy.sourcePosts || []) delete post.raw;
  for (const record of [...(copy.videos || []), ...(copy.aiJobs || [])]) {
    if (Array.isArray(record.copyrightHistory)) record.copyrightHistory = record.copyrightHistory.slice(-3);
  }
  return copy;
}
function writeDeviceBackup(email, name, workspace) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !workspace) throw new Error('No workspace to back up.');
  let snapshot = {
    version: 1, email: cleanEmail, name: name || '', savedAt: new Date().toISOString(),
    workspace
  };
  try {
    localStorage.setItem(backupKey(cleanEmail), JSON.stringify(snapshot));
  } catch {
    snapshot = { ...snapshot, workspace: trimWorkspaceForStorage(workspace) };
    localStorage.setItem(backupKey(cleanEmail), JSON.stringify(snapshot));
  }
  localStorage.setItem(BACKUP_LAST_EMAIL, cleanEmail);
  return snapshot;
}
function workspaceFromDashboard(data) {
  if (!data) return null;
  return {
    settings: data.settings, videos: data.videos, pipeline: data.pipeline,
    sources: data.sources || [], sourcePosts: data.sourcePosts || [],
    aiJobs: data.aiJobs || [], events: (data.events || []).slice(0, 100)
  };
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
    if (['ideas','script','board','activity'].includes(next)) setMoreTab(next);
    if (next === 'content') setContentTab('creating');
    if (next === 'content') setContentTab('drafts');
    if (['content','calendar'].includes(next)) setContentTab('scheduled');
    setRawView(normalizeView(next));
  };
  const [moreTab, setMoreTab] = useState('ideas');
  const [data, setData] = useState(null);
  const [health, setHealth] = useState(null);
  const [token, setToken] = useState(sessionStorage.getItem('ytstudio-token') || '');
  const [authMode, setAuthMode] = useState('login');
  const [savedBackup, setSavedBackup] = useState(() => latestDeviceBackup());
  const [lastBackupAt, setLastBackupAt] = useState(() => latestDeviceBackup()?.savedAt || '');
  const [authForm, setAuthForm] = useState(() => {
    const backup = latestDeviceBackup();
    return { name: backup?.name || '', email: backup?.email || '', password: '' };
  });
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
  const backupFailuresRef = useRef(0);
  const backupSuppressedRef = useRef(false);

  const api = useCallback(async (path, options = {}) => {
    const response = await fetch(path, {
      ...options,
      headers: {
        ...(options.body && typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        'X-Requested-With': 'ytstudio',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    }).catch(() => { throw new Error('API is offline. Check the deployment or local server, then try again.'); });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 && path !== '/api/auth/login') {
      sessionStorage.removeItem('ytstudio-token'); setToken('');
      throw new Error('Session expired. Log in again.');
    }
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status}).`);
    return body;
  }, [token]);

  const load = useCallback(async () => {
    try {
      const healthData = await fetch('/api/health').then(r => r.json());
      setHealth(healthData);
      const dashboard = await api('/api/dashboard').catch(err => {
        if (/Log in/.test(err.message)) return null;
        throw err;
      });
      if (!dashboard) { dataRef.current = null; setData(null); return; }
      dataRef.current = dashboard;
      setData(dashboard);
      setSelectedPipelineId(current => current || dashboard.pipeline[0]?.id || '');
      setSelectedVideoId(current => current || dashboard.videos[0]?.id || '');
    } catch (err) { setError(err.message); }
  }, [api, token]);

  const noteBackupFailure = useCallback(() => {
    backupFailuresRef.current += 1;
    if (backupFailuresRef.current === 3) {
      setError('Device backup keeps failing, likely because browser storage is full. Download a backup from Settings.');
    }
  }, [setError]);
  const saveDeviceBackupSync = useCallback(() => {
    const current = dataRef.current;
    const user = current?.system?.user;
    if (!user?.email || backupSuppressedRef.current) return false;
    try {
      const snapshot = writeDeviceBackup(user.email, user.name, workspaceFromDashboard(current));
      backupFailuresRef.current = 0;
      setLastBackupAt(snapshot.savedAt);
      setSavedBackup(snapshot);
      return true;
    } catch { noteBackupFailure(); return false; }
  }, [noteBackupFailure]);
  const saveDeviceBackupNow = useCallback(async () => {
    const user = dataRef.current?.system?.user;
    if (!user?.email || backupSuppressedRef.current) return false;
    try {
      const exported = await api('/api/workspace/export');
      const snapshot = writeDeviceBackup(user.email, user.name, exported.workspace);
      backupFailuresRef.current = 0;
      setLastBackupAt(snapshot.savedAt);
      setSavedBackup(snapshot);
      return true;
    } catch {
      // Fall back to the dashboard already on screen if export is unavailable.
      return saveDeviceBackupSync();
    }
  }, [api, saveDeviceBackupSync]);
  const clearDeviceBackup = useCallback(email => {
    const cleanEmail = String(email || dataRef.current?.system?.user?.email || '').trim().toLowerCase();
    if (!cleanEmail) return;
    localStorage.removeItem(backupKey(cleanEmail));
    if (localStorage.getItem(BACKUP_LAST_EMAIL) === cleanEmail) localStorage.removeItem(BACKUP_LAST_EMAIL);
    setLastBackupAt('');
    setSavedBackup(latestDeviceBackup());
  }, []);

  useEffect(() => { load(); }, [load]);
  // Debounced backup after every load/mutation, plus the 30-second refresh.
  useEffect(() => {
    if (!data?.system?.user?.email) return undefined;
    const timer = setTimeout(() => { saveDeviceBackupNow(); }, 1500);
    return () => clearTimeout(timer);
  }, [data, saveDeviceBackupNow]);
  useEffect(() => {
    const save = () => { saveDeviceBackupSync(); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') save(); };
    addEventListener('beforeunload', save);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      removeEventListener('beforeunload', save);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [saveDeviceBackupSync]);
  // Keep the login notice accurate if the email changes.
  useEffect(() => {
    if (!data && authForm.email) setSavedBackup(readDeviceBackup(authForm.email));
  }, [authForm.email, data]);
  // Gentle live refresh keeps setup, activity, and upload status current.
  useEffect(() => {
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape') { setCreateOpen(false); setAccountOpen(false); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const act = async (path, options, success) => {
    setBusy(true); setError('');
    try {
      const result = await api(path, options);
      if (success) setToast(success);
      await load();
      return result;
    } catch (err) { setError(err.message); throw err; }
    finally { setBusy(false); }
  };
  const post = (path, body = {}, success) => act(path, { method: 'POST', body: JSON.stringify(body) }, success);
  const put = (path, body, success) => act(path, { method: 'PUT', body: JSON.stringify(body) }, success);

  const importBackupWithToken = async (authToken, backup) => {
    const response = await fetch('/api/workspace/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'X-Requested-With': 'ytstudio',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({ version: 1, workspace: backup.workspace })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Workspace restore failed.');
    return body;
  };
  const finishAuth = async (result, backup, restoredMessage) => {
    let restored = false;
    if (backup) {
      try {
        await importBackupWithToken(result.token, backup);
        restored = true;
        backupSuppressedRef.current = false;
      } catch (err) {
        // Do not let a fresh seed workspace overwrite the saved snapshot.
        backupSuppressedRef.current = true;
        setError(`Account is open, but restore failed: ${err.message} Your device backup is still saved; restore it from Settings.`);
      }
    }
    sessionStorage.setItem('ytstudio-token', result.token);
    setToken(result.token);
    if (restored) { setError(''); setToast(restoredMessage); }
    return restored;
  };
  const handleAuthSubmit = async event => {
    event.preventDefault();
    setAuthBusy(true);
    const email = authForm.email.trim().toLowerCase();
    const backup = readDeviceBackup(email);
    try {
      if (authMode === 'signup') {
        const result = await api('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ ...authForm, email })
        });
        const restored = await finishAuth(result, backup, 'Workspace restored from this device.');
        if (!restored && !backup) setToast('Account created. Start with Setup, then add a source.');
        return;
      }
      try {
        const result = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password: authForm.password })
        });
        sessionStorage.setItem('ytstudio-token', result.token);
        setToken(result.token); setError('');
        setToast('Welcome back.');
      } catch (loginError) {
        // Only demo mode may recreate a reset account, and only with a device backup.
        const freshHealth = await fetch('/api/health').then(r => r.json()).catch(() => health);
        const accountMissing = /Account not found/.test(loginError.message);
        if (!freshHealth?.system?.demoMode || !accountMissing || !backup) throw loginError;
        const result = await api('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            name: backup.name || email.split('@')[0],
            email,
            password: authForm.password
          })
        });
        await finishAuth(result, backup, 'Workspace restored from this device.');
      }
    } catch (err) { setError(err.message); }
    finally { setAuthBusy(false); }
  };

  if (!data) {
    if (error && !/Log in/.test(error) && health) {
      return <main className="loading"><h1>Shorts Factory</h1><p>{error}</p>
        <button className="primary" onClick={() => { setError(''); load(); }}>Try again</button></main>;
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
          {savedBackup && authMode === 'login' && (
            <div className="loginDemoNotice" role="note">
              Saved workspace found on this device — sign in to restore it.
            </div>
          )}
          {health?.system?.demoMode && (
            <div className="loginDemoNotice" role="note">
              <strong>Demo mode:</strong> the database is not connected yet, so server accounts can reset.
              Your workspace is backed up on this device; connect MongoDB in Setup to save permanently.
            </div>
          )}
          {error && !/Log in to continue/.test(error) && <div className="alert bad">{error}</div>}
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
      <DialogHost />
    </>);
  }

  const shared = {
    data, api, act, post, put, setView, setToast, setError, busy, load, token,
    selectedPipelineId, setSelectedPipelineId, selectedVideoId, setSelectedVideoId,
    bulkIds, setBulkIds, moreTab, setMoreTab, contentTab, setContentTab, watchTab, setWatchTab,
    lastBackupAt, saveDeviceBackupNow, clearDeviceBackup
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
            <button className="primary createButton" onClick={() => setCreateOpen(open => !open)}>＋ Create</button>
            {createOpen && <div className="studioMenu createMenu">
              {createActions.map(([label, detail, run]) => <button key={label} onClick={() => { run(); setCreateOpen(false); }}>
                <strong>{label}</strong><small>{detail}</small></button>)}
            </div>}
          </div>
          <button className={`automationChip ${automationStatus.toLowerCase()}`} onClick={() => setView('automation')}>
            Automation · {automationStatus}
          </button>
          <div className="menuWrap">
            <button className="avatarButton" aria-label="Account menu" onClick={() => setAccountOpen(open => !open)}>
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
                await saveDeviceBackupNow();
                await api('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => null);
                sessionStorage.removeItem('ytstudio-token');
                dataRef.current = null;
                setToken(''); setData(null);
                setSavedBackup(latestDeviceBackup());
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
              ? ' Finish the database step in Setup before adding important work.'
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
            onClick={() => id === 'createMenu' ? setCreateOpen(open => !open) : setView(id)}>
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
    { key:'storage', title:'Storage + automatic timer', done:Boolean(data.system.storage.blobConfigured && cron),
      why:'Storage keeps finished videos safely. Cron is the automatic timer that checks sources and due uploads.',
      detail:`Storage: ${data.system.storage.blobConfigured ? 'ready' : 'not connected'}. Timer secret: ${cron ? 'ready' : 'missing'}.`,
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
  if (!data.aiJobs?.length) return { title:'Create your first video', detail:'Choose a found post and let AI write an original script.', cta:'Go to Create', view:'content', step:1 };
  const blocked = data.aiJobs.find(job => ['failed','needs_check'].includes(job.stage) || ['high','blocked'].includes(job.copyrightReport?.level));
  if (blocked) return { title:'Fix one blocked video', detail:blocked.error || blocked.renderDetail || 'Open the job to see the exact fix.', cta:'Fix blocked video', view:'content', step:2 };
  const review = data.videos.find(v => v.status === 'draft');
  if (review) return { title:'Review your next video', detail:review.title, cta:'Review video', view:'content', step:3 };
  if (!data.bulk.scheduled) return { title:'Schedule ready videos', detail:'Choose posting days and times. Nothing uploads before approval and setup checks pass.', cta:'Open Schedule', view:'content', step:4 };
  return { title:'Your queue is working', detail:`${data.bulk.scheduled} video(s) are scheduled. Add more sources or bulk videos to keep it full.`, cta:'View schedule', view:'content', step:4 };
}
function Home({ data, setView }) {
  const next = nextJourney(data);
  const setup = setupState(data);
  const setupDone = setup.filter(step => step.done).length;
  const blockers = setup.filter(step => !step.done).slice(0, 3);
  const counts = [
    ['Watched accounts', data.sources?.length || 0, 'sources'],
    ['Found posts', data.sourcePosts?.length || 0, 'sources'],
    ['Videos being made', data.aiJobs?.length || 0, 'content'],
    ['Waiting for review', data.videos.filter(v => v.status === 'draft').length, 'content'],
    ['Scheduled', data.bulk.scheduled || 0, 'content']
  ];
  return <>
    <section className="homeHero">
      <div>
        <p className="eyebrow">HOME</p>
        <h1>Channel dashboard</h1>
        <p className="lede">Shorts Factory watches source accounts, uses each post only as a topic idea, creates an original video, checks copyright and facts, then schedules it to your YouTube channel.</p>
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
        <button className="primary big" onClick={() => setView('sources')}>Watch another account</button>
        <button className="secondary big" onClick={() => setView('sources')}>Paste a post link</button>
      </div>
    </section>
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
          <button className="secondary" onClick={() => setView('content')}>Manage in Content</button></>
        : <p className="muted">No video yet. Watch an account or paste a post link to create the first one.</p>}</article>
      <article className="card"><p className="eyebrow">ALERTS</p><h2>Needs attention</h2>
        <button className="missionRow" onClick={() => setView('copyright')}><span className="check">!</span><span><strong>Copyright</strong><small>{data.videos.filter(v=>['high','blocked'].includes(v.copyrightReport?.level)).length} blocked/high-risk video(s)</small></span><span>→</span></button>
        <button className="missionRow" onClick={() => setView('sources')}><span className="check">◎</span><span><strong>Watch Accounts</strong><small>{data.sources?.filter(x=>x.lastError).length || 0} account check error(s)</small></span><span>→</span></button>
        <button className="missionRow" onClick={() => setView('automation')}><span className="check">↻</span><span><strong>Automation</strong><small>{data.settings.lastAutoCheckSummary || 'No automation run recorded yet.'}</small></span><span>→</span></button></article>
      <article className="card"><p className="eyebrow">LATEST ACTIVITY</p><h2>Comments & activity</h2>
        <p className="muted">YouTube comments are not connected yet. Latest workspace activity:</p>
        {(data.events || []).slice(0,3).map(event => <div className="activityRow" key={event.id}><Pill>{event.type}</Pill><span>{event.detail}</span><small>{fmtDate(event.at)}</small></div>)}
        <button className="ghost" onClick={() => setView('more')}>View activity</button></article>
    </section>
    <section className="countGrid" aria-label="Workspace counts">
      {counts.map(([label,count,view]) => <button key={label} className="countCard" onClick={() => setView(view)}>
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
        <button className="secondary" onClick={() => setView('content')}>See review checks</button>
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
  const matches = event => filter === 'all' || `${event.event} ${event.detail}`.toLowerCase().includes(filter);
  return <section className="card">
    <PageHead eyebrow="ACTIVITY" title="What happened?" text="A plain-English history grouped by video or workspace. Use it to confirm saves, checks, approvals, and upload results." />
    <div className="toolbar">
      {[['all','All'],['copyright','Copyright'],['upload','Uploads'],['setting','Settings'],['secret','Secrets'],['source','Sources'],['auto','Automation']].map(([id,label]) =>
        <button key={id} className={filter === id ? 'primary' : 'ghost'} onClick={() => setFilter(id)}>{label}</button>)}
    </div>
    {!groups.length && <EmptyState title="No activity yet" text="Actions you take will appear here with the time and result." />}
    {groups.map(([key, events]) => {
      const shown = events.filter(matches);
      if (!shown.length) return null;
      const video = data.videos.find(v => v.id === key);
      return <CustomAccordion key={key} defaultOpen className="activityGroup"
        title={`${video?.title || 'Workspace activity'} (${shown.length})`}>
        {shown.slice(0, 40).map(event => <div key={event.id} className="activityRow">
          <StatusPill status={event.event} /><span>{event.detail}</span><small>{fmtDate(event.createdAt)}</small></div>)}
      </CustomAccordion>;
    })}
  </section>;
}
function MoreTools(props) {
  const tab = props.moreTab || 'ideas'; const setTab = props.setMoreTab;
  const tabs = [['ideas','Idea finder'],['script','Script editor'],['board','Production board'],['insights','Local numbers'],['activity','Activity']];
  return <>
    <PageHead eyebrow="MORE TOOLS" title="Optional tools" text="You do not need these for the main source-to-upload flow. Use them when you want manual ideas, scripts, production tracking, numbers, or history." />
    <section className="moreGrid">
      <button onClick={() => props.setView('content')}><strong>Content</strong><span>Videos, drafts, schedule, calendar, and upload status.</span></button>
      <button onClick={() => props.setView('automation')}><strong>Automation</strong><span>Pause/resume, run now, auto-create, auto-approve, and upload rules.</span></button>
      <button onClick={() => props.setView('setup')}><strong>Setup</strong><span>Database, YouTube, AI, video maker, storage, and test.</span></button>
      <button onClick={() => props.setView('settings')}><strong>Settings</strong><span>Posting, AI, copyright safety, automation, and account.</span></button>
    </section>
    <nav className="tabs" aria-label="More tools">
      {tabs.map(([id,label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
    </nav>
    {tab === 'ideas' && <IdeaLab {...props} />}
    {tab === 'script' && <ScriptRoom {...props} />}
    {tab === 'board' && <Board {...props} />}
    {tab === 'insights' && <Insights {...props} />}
    {tab === 'activity' && <ActivityTimeline data={props.data} />}
  </>;
}

function Automation({ data, post, put, setView, setToast }) {
  const [form, setForm] = useState({ ...data.settings });
  useEffect(() => setForm({ ...data.settings }), [data.settings]);
  const setup = setupState(data);
  const blockers = setup.filter(step => !step.done);
  const live = !data.settings.automationPaused && blockers.length === 0;
  const status = data.settings.automationPaused ? 'Paused' : blockers.length ? 'Blocked' : 'On';
  const chain = [
    ['Check watched accounts', data.sources?.length ? `${data.sources.filter(x=>x.enabled).length} active` : 'No accounts yet', data.watcher.nextCheckAt ? `Next ${fmtDate(data.watcher.nextCheckAt)}` : 'Add an account first', 'sources', 'Watch Accounts'],
    ['Fetch new posts', `${data.sourcePosts?.length || 0} posts found`, 'Duplicates are skipped automatically', 'sources', 'Found posts'],
    ['Create AI videos', form.watcherAutoCreateDraft ? 'Auto-create on' : 'Auto-create off', data.system.watcher.ai ? 'AI key ready' : 'Template only until AI key is added', 'content', 'Create'],
    ['Copyright + fact check', 'Runs before approval', 'High risk is blocked from auto-approve/upload', 'content', 'Review'],
    ['Approve', form.watcherAutoApprove ? 'Auto-approve on with safety limits' : 'Manual approval', 'Rendered file + facts + low copyright risk required', 'content', 'Review'],
    ['Schedule', `${form.postsPerDay || 1} post(s)/day at ${form.dailyTime}`, `${data.bulk.scheduled || 0} scheduled`, 'content', 'Schedule'],
    ['Upload', live ? 'Ready for due approved videos' : status, data.bulk.nextUploadAt ? `Next ${fmtDate(data.bulk.nextUploadAt)}` : 'No upload slot booked', 'content', 'Upload queue']
  ];
  const save = async patch => {
    const next = { ...form, ...patch }; setForm(next);
    await put('/api/settings', next, 'Automation settings saved. See Activity for confirmation.');
  };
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
        <p className="muted">Safety limit: auto-approve maximum copyright risk is {form.copyrightAutoApproveMaxRisk ?? 29}/100. High/blocked risk never auto-uploads.</p>
      </article>
      <article className="card"><h2>Posting rules</h2>
        <div className="formGrid">
          <label>Posting time<CustomTime ariaLabel="Posting time" value={form.dailyTime} onChange={value=>setForm({...form,dailyTime:value})} /></label>
          <label>Posts per day<CustomNumber ariaLabel="Posts per day" min={1} max={6} value={form.postsPerDay} onChange={value=>setForm({...form,postsPerDay:Number(value)})} /></label>
          <label>Maximum uploads per run<CustomNumber ariaLabel="Maximum uploads per run" min={1} max={20} value={form.maxUploadsPerRun} onChange={value=>setForm({...form,maxUploadsPerRun:Number(value)})} /></label>
          <label>Retry failed uploads<CustomSelect ariaLabel="Retry failed uploads" value={form.retryPolicy}
            onChange={value=>setForm({...form,retryPolicy:value})}
            options={[{value:'manual',label:'Ask me first'},{value:'safe_auto',label:'Retry only safe failures'}]} /></label>
        </div>
        <button className="primary" onClick={() => save({})}>Save posting rules</button>
        <p className="muted">Uncertain uploads become “needs check” and are never retried blindly, because retrying could create a duplicate.</p>
      </article>
    </section>
    <CustomAccordion className="card advancedDetails" title="Advanced automation details">
      <p><strong>Cron</strong> is the automatic timer. <strong>Render worker</strong> makes the MP4. <strong>Storage</strong> keeps the finished file until upload time.</p>
      <p>Timer secret: {data.system.env?.CRON_SECRET ? 'ready' : 'missing'} · Storage: {data.system.storage.blobConfigured ? 'ready' : 'not connected'} · Video maker: {data.system.watcher.renderWorker ? 'ready' : 'not connected'}.</p>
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
function Review(props) {
  return <>
    <JourneyBar current="review" setView={props.setView} />
    <Publish {...props} mode="review" />
  </>;
}
function SchedulePage(props) {
  return <>
    <JourneyBar current="schedule" setView={props.setView} />
    <Publish {...props} mode="schedule" />
    <Calendar {...props} />
  </>;
}

function Today({ data, setView, post, setSelectedPipelineId }) {
  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNowTick(Date.now()), 60000); return () => clearInterval(t); }, []);
  const next = data.bulk.nextUploadAt ? new Date(data.bulk.nextUploadAt) : null;
  const countdown = next ? Math.max(0, next - nowTick) : null;
  const countdownText = countdown === null ? 'No slot booked'
    : `${Math.floor(countdown / 86400000)}d ${Math.floor(countdown / 3600000) % 24}h ${Math.floor(countdown / 60000) % 60}m`;
  const blockers = data.readiness.filter(item => item.state !== 'pass');
  const mission = [
    ['Connect and confirm the channel', Boolean(data.youtubeConnection), 'setup'],
    ['Pass the private test upload', data.settings.testUploadStatus === 'passed', 'setup'],
    ['Approve one exact draft', data.videos.some(v => ['approved', 'scheduled', 'uploaded'].includes(v.status)), 'publish'],
    ['Fill the next calendar slot', data.bulk.scheduled > 0, 'calendar'],
    ['Move one idea into Script Room', data.pipeline.some(p => p.stage !== 'idea'), 'ideas'],
    ['Run auto-check', Boolean(data.settings.lastAutoCheckAt), 'setup']
  ];
  const topIdeas = [...data.pipeline].sort((a, b) => b.scores.overall - a.scores.overall).slice(0, 4);
  return (
    <>
      <section className="hero">
        <div>
          <p className="eyebrow">TODAY · MISSION CONTROL</p>
          <h1>Make one great Short.<br />Then let the queue work.</h1>
          <p className="lede">Bulk videos in. Preview the schedule. Approve once. The system posts at each slot after channel, test, and storage setup.</p>
          <div className="buttonRow">
            <button className="primary big" onClick={() => setView(data.nextAction.view)}>{data.nextAction.cta}</button>
            <button className="secondary big" onClick={() => setView('content')}>Bulk add videos</button>
          </div>
        </div>
        <div className="heroCard">
          <small>NEXT BEST ACTION</small>
          <h2>{data.nextAction.title}</h2>
          <p>{data.nextAction.detail}</p>
          <div className="countdown"><span>Next upload</span><strong>{countdownText}</strong><small>{data.bulk.nextUploadTitle || 'Approve a draft to book a slot.'}</small></div>
        </div>
      </section>

      <section className="bento">
        <article className="card span2">
          <div className="cardHead"><h2>Today&apos;s mission</h2><Pill>{mission.filter(m => m[1]).length}/{mission.length} done</Pill></div>
          {mission.map(([label, done, target]) => (
            <button key={label} className="missionRow" onClick={() => setView(target)}>
              <span className={done ? 'check done' : 'check'}>{done ? '✓' : ''}</span>{label}<span>→</span>
            </button>
          ))}
        </article>
        <article className="card center">
          <Ring value={data.insights.coverage.percent} label="14-day coverage" />
          <p><strong>{data.bulk.daysCovered} days</strong> of content covered<br />{data.bulk.emptyDaysNext14} empty days ahead</p>
        </article>
        <article className="card">
          <h2>Queue health</h2>
          <Bar label="Queued" value={data.bulk.queued} max={Math.max(10, data.bulk.queued)} />
          <Bar label="Scheduled" value={data.bulk.scheduled} max={Math.max(10, data.bulk.scheduled)} tone="lime" />
          <Bar label="Drafts" value={data.bulk.drafts} max={Math.max(10, data.bulk.drafts)} tone="ink" />
          {(data.bulk.failed > 0 || data.bulk.needsCheck > 0) && (
            <div className="alert bad">{data.bulk.failed} failed · {data.bulk.needsCheck} needs check. Uncertain uploads are never blind-retried.</div>
          )}
          <Pill tone={data.settings.automationPaused ? 'warn' : 'good'}>
            Automation {data.settings.automationPaused ? 'paused' : 'on'}
          </Pill>
        </article>
        <article className="card span2">
          <div className="cardHead"><h2>Strongest ideas</h2><button className="ghost" onClick={() => setView('ideas')}>Open idea finder</button></div>
          {topIdeas.map(item => (
            <button key={item.id} className="ideaRow" onClick={() => { setSelectedPipelineId(item.id); setView('script'); }}>
              <span className="scoreBadge">{item.scores.overall}</span>
              <span><strong>{item.title}</strong><small>{item.category} · {item.format} · fact risk {item.scores.factRisk}</small></span>
              <span>→</span>
            </button>
          ))}
        </article>
        <article className="card">
          <h2>Source Watcher</h2>
          <Bar label="Sources" value={data.watcher.sources} max={Math.max(4, data.watcher.sources)} />
          <Bar label="Posts" value={data.watcher.posts} max={Math.max(10, data.watcher.posts)} tone="lime" />
          <Bar label="AI jobs" value={data.watcher.jobs} max={Math.max(10, data.watcher.jobs)} tone="ink" />
          <p className="muted">Next check: {data.watcher.nextCheckAt ? fmtDate(data.watcher.nextCheckAt) : 'not scheduled'} · {data.watcher.rendered} rendered · {data.watcher.queuedForRender} waiting for render · copyright low {data.watcher.copyright?.low || 0}, medium {data.watcher.copyright?.medium || 0}, high/blocked {(data.watcher.copyright?.high || 0) + (data.watcher.copyright?.blocked || 0)}</p>
          <button className="secondary" onClick={() => setView('watcher')}>Open Sources</button>
        </article>
        <article className="card">
          <h2>Blockers</h2>
          {blockers.length ? blockers.slice(0, 5).map(item => (
            <div key={item.key} className="blocker"><strong>{item.label}</strong><small>{item.nextAction}</small></div>
          )) : <p className="muted">No blockers. The factory is ready.</p>}
          <button className="secondary" onClick={() => post('/api/auto-check', {}, 'Auto-check completed.')}>Run auto-check</button>
        </article>
      </section>
    </>
  );
}

function IdeaLab({ data, post, put, act, setView, setSelectedPipelineId, setToast }) {
  const [showStarter, setShowStarter] = useState(true);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [format, setFormat] = useState('All');
  const [topic, setTopic] = useState('');
  const [variations, setVariations] = useState([]);
  const [form, setForm] = useState({ title: '', hook: '', category: 'Science', format: 'Why?' });
  const categories = data.settings.contentCategories?.length ? data.settings.contentCategories : ['History', 'Science', 'Space', 'Human Body', 'Earth', 'Inventions', 'Mysteries'];
  const formats = data.settings.contentFormats?.length ? data.settings.contentFormats : ['Why?', 'X vs Y', 'What happened?', 'Number shock', 'Myth check'];
  const originLabel = item => ({ starter:'Starter idea', user:'Your idea', watched_account:'From watched account', ai:'AI generated', template:'Template, not AI' }[item.origin] || (String(item.id).startsWith('pipeline-') ? 'Starter idea' : 'Your idea'));
  const ideas = data.pipeline.filter(item => !item.hidden && (showStarter || originLabel(item) !== 'Starter idea'))
    .filter(item => (category === 'All' || item.category === category) && (format === 'All' || item.format === format))
    .filter(item => `${item.title} ${item.hook}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.scores.overall - a.scores.overall);
  const addIdea = async idea => {
    const result = await post('/api/pipeline', { ...idea, origin: idea.origin || 'user' }, 'Idea added.');
    setSelectedPipelineId(result.item.id);
  };
  return (
    <>
      <PageHead eyebrow="MORE TOOLS · IDEA FINDER" title="Find a manual video idea" purpose="Use this only when you do not want to start from a source post." text="Scores estimate curiosity, clarity, visual potential, and fact risk. They do not predict views." />
      <section className="card originExplain"><h2>Where do these ideas come from?</h2>
        <p><strong>Starter ideas</strong> are pre-loaded History/Science topics. They are not live trends and were not fetched from any account. <strong>Your ideas</strong> are topics you add. Real account topics come from <strong>Watch Accounts</strong>. Scores are estimates, not view predictions.</p>
        <div className="buttonRow"><button className="primary" onClick={() => setView('sources')}>Watch another account</button>
        <button className="secondary" onClick={() => setShowStarter(!showStarter)}>{showStarter ? 'Hide starter ideas' : 'Show starter ideas'}</button></div>
      </section>
      <section className="grid2">
        <article className="card">
          <h2>Title/hook templates</h2>
          <p className="muted">Template, not AI. These are fixed wording patterns, not live trends. Fact-check every claim in two sources.</p>
          <label>Topic<input value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. sharks are older than trees" /></label>
          <div className="formGrid">
            <label>Category<CustomSelect ariaLabel="Category" value={form.category} options={categories}
              onChange={value => setForm({ ...form, category: value })} /></label>
            <label>Format<CustomSelect ariaLabel="Format" value={form.format} options={formats}
              onChange={value => setForm({ ...form, format: value })} /></label>
          </div>
          <button className="primary" onClick={async () => {
            const result = await post('/api/ideas/variations', { topic, category: form.category, format: form.format });
            setVariations(result.variations);
          }}>Make template variations</button>
          {variations.map(variation => (
            <div key={variation.id} className="variation">
              <span className="scoreBadge">{variation.scores.overall}</span>
              <div><strong>{variation.title}</strong><small>{variation.hook}</small><small>Template, not AI</small></div>
              <button className="secondary" onClick={() => addIdea({ ...variation, origin: 'template' })}>Add</button>
            </div>
          ))}
        </article>
        <article className="card">
          <h2>Add your own idea</h2>
          <label>Title<input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} maxLength="100" /></label>
          <label>Hook<textarea value={form.hook} onChange={e => setForm({ ...form, hook: e.target.value })} placeholder="One sentence that opens a curiosity gap." /></label>
          <button className="primary" onClick={async () => { await addIdea(form); setForm({ ...form, title: '', hook: '' }); }}>Add idea</button>
          <button className="ghost" onClick={async () => {
            const result = await post('/api/ideas/score', form);
            setToast(`Idea score ${result.scores.overall}/100 · fact risk ${result.scores.factRisk}/100`);
          }}>Score this idea</button>
        </article>
      </section>
      <section className="card">
        <div className="toolbar">
          <input placeholder="Search ideas…" value={query} onChange={e => setQuery(e.target.value)} />
          <CustomSelect ariaLabel="Filter by category" value={category} options={['All', ...categories]} onChange={setCategory} />
          <CustomSelect ariaLabel="Filter by format" value={format} options={['All', ...formats]} onChange={setFormat} />
          <Pill>{ideas.length} ideas</Pill>
        </div>
        <div className="ideaGrid">
          {ideas.map(item => (
            <article key={item.id} className="ideaCard">
              <div className="cardHead"><span><Pill>{originLabel(item)}</Pill> <Pill>{item.category}</Pill></span><span className="scoreBadge">{item.scores.overall}</span></div>
              <h3>{item.title}</h3><p>{item.hook}</p>
              <Bar label="Curiosity" value={item.scores.curiosity} />
              <Bar label="Clarity" value={item.scores.clarity} tone="lime" />
              <Bar label="Visuals" value={item.scores.visualPotential} tone="ink" />
              <Bar label="Fact risk" value={item.scores.factRisk} tone="warnBar" />
              <div className="buttonRow">
                <button className="primary" onClick={() => { setSelectedPipelineId(item.id); setView('script'); }}>Edit script</button>
                <button className="secondary" onClick={() => post(`/api/pipeline/${item.id}/to-draft`, {}, 'Draft created. Open Review to check it.')}>Create draft</button>
                <button className="ghost" onClick={() => put(`/api/pipeline/${item.id}`, { hidden: true }, 'Idea hidden.')}>Hide</button>
                {originLabel(item) === 'Starter idea' && <button className="danger" onClick={async () => { if (await confirmDialog('Delete this starter idea?', { confirmLabel: 'Delete', danger: true })) await act(`/api/pipeline/${item.id}`, { method:'DELETE', body:'{}' }, 'Starter idea deleted.'); }}>Delete starter</button>}
              </div>
            </article>
          ))}
        </div>
        {!ideas.length && <p className="muted">No ideas match. Clear the filters or add a new idea.</p>}
      </section>
    </>
  );
}

function ScriptRoom({ data, put, post, selectedPipelineId, setSelectedPipelineId, setView }) {
  const item = data.pipeline.find(p => p.id === selectedPipelineId) || data.pipeline[0];
  const [form, setForm] = useState(null);
  useEffect(() => { if (item) setForm({ ...item, checklist: { ...item.checklist } }); }, [item?.id]);
  if (!item || !form) return <p className="muted">Add an idea first.</p>;
  const wpm = data.settings.wordsPerMinute || 158;
  const count = words(form.script);
  const seconds = count ? Math.round(count / wpm * 60) : 0;
  const scenes = count ? Math.max(1, Math.round((count / 150 * 60) / 2.6)) : 0;
  const checks = [
    ['Hook is 4-14 words', words(form.hook) >= 4 && words(form.hook) <= 14],
    ['Hook opens a curiosity gap', /\?|why|how|but|really|never|first/i.test(form.hook)],
    ['Script is 50-80 words', count >= 50 && count <= 80],
    [`About ${data.settings.targetDurationSeconds || 26}s at ${wpm} wpm`, seconds >= 20 && seconds <= 30],
    [`${data.settings.minScenes || 10}-${data.settings.maxScenes || 12} scenes, each ≤${data.settings.maxSceneSeconds || 3}s`, scenes >= (data.settings.minScenes || 10) && scenes <= (data.settings.maxScenes || 12)],
    [`${data.settings.factCheckSourcesRequired || 2} reliable sources added`, Boolean(form.source1 && form.source2)]
  ];
  const save = () => put(`/api/pipeline/${item.id}/production`, form, 'Script and production notes saved.');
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
            <button className="secondary" onClick={async () => { await save(); setView('board'); }}>Save and open production board</button>
            <button className="ghost" onClick={() => post(`/api/pipeline/${item.id}/to-draft`, {}, 'Draft created. Open Review to check it.')}>Create publish draft</button>
          </div>
        </article>
        <aside className="card sticky">
          <Ring value={Math.round(checks.filter(c => c[1]).length / checks.length * 100)} label="script readiness" />
          <div className="metricGrid">
            <div><strong>{count}</strong><small>words</small></div>
            <div><strong>{seconds}s</strong><small>estimated</small></div>
            <div><strong>{scenes}</strong><small>scenes</small></div>
            <div><strong>{item.scores.overall}</strong><small>idea score</small></div>
          </div>
          {checks.map(([label, pass]) => (
            <div key={label} className="missionRow"><span className={pass ? 'check done' : 'check'}>{pass ? '✓' : ''}</span>{label}</div>
          ))}
          <p className="muted">Fact-check status: <strong>{form.source1 && form.source2 ? 'two sources' : form.source1 || form.source2 ? 'one source' : 'not started'}</strong>. Replace anything unverified instead of guessing.</p>
        </aside>
      </section>
    </>
  );
}

function Board({ data, put, post, setSelectedPipelineId, setView }) {
  const move = async (item, stage) => {
    if (!STAGES.includes(stage)) return;
    await put(`/api/pipeline/${item.id}`, { stage }, `Moved to ${stageLabel(stage)}.`);
  };
  return (
    <>
      <PageHead eyebrow="MORE TOOLS · PRODUCTION BOARD" title="Track manual production" purpose="See where each manual idea is stuck and what is missing." text="Drag a card or use the arrows. Checklist progress shows the blocker." />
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
                  <div className="barTrack"><i style={{ width: `${item.checklistProgress.percent}%` }} /></div>
                  <small>{item.checklistProgress.done}/{item.checklistProgress.total} ready · {item.factCheckStatus.replaceAll('_', ' ')}</small>
                  {blockers.length > 0 && <small className="blockerText">Missing: {blockers.join(', ')}</small>}
                  <div className="checklist">
                    {Object.entries(item.checklist || {}).map(([key, done]) => (
                      <CustomCheckbox key={key} checked={Boolean(done)} label={key}
                        onChange={checked => put(`/api/pipeline/${item.id}/production`, {
                          checklist: { ...item.checklist, [key]: checked }
                        }, 'Checklist updated.')} />
                    ))}
                  </div>
                  <div className="buttonRow">
                    <button className="ghost" disabled={index === 0} onClick={() => move(item, STAGES[index - 1])}>←</button>
                    <button className="ghost" onClick={() => { setSelectedPipelineId(item.id); setView('script'); }}>Script</button>
                    <button className="ghost" disabled={index === STAGES.length - 1} onClick={() => move(item, STAGES[index + 1])}>→</button>
                  </div>
                  {!item.videoId && <button className="secondary full" onClick={() => post(`/api/pipeline/${item.id}/to-draft`, {}, 'Draft created.')}>Create draft</button>}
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
        {report ? <Pill tone={tone}>{report.level} · {report.score}/100</Pill> : <Pill tone="warn">not checked</Pill>}
      </div>
      <p className="muted">
        Risk check only — it cannot guarantee no claim, Content ID match, strike, or rights-holder action.
        {providerConfigured
          ? ' External fingerprint/Content ID-like provider is configured.'
          : ' External fingerprint/Content ID check not configured; local checks still run.'}
      </p>
      {report ? (
        <>
          <Bar label="Risk score" value={report.score} max={100} tone={report.level === 'low' ? 'lime' : ''} />
          <small>Checked {fmtDate(report.checkedAt)} · {report.checkerVersion} · provider {report.provider?.status || 'not run'}</small>
          {report.similarity && (
            <p className="muted">Longest copied phrase: {report.similarity.longestCopiedWords} words ·
              text similarity {Math.round((report.similarity.jaccard3 || 0) * 100)}%</p>
          )}
          <div className="findingList">
            {(report.findings || []).map((finding, index) => (
              <article className={`finding ${finding.severity}`} key={`${finding.code}-${index}`}>
                <strong>{finding.title} <small>+{finding.points}</small></strong>
                <p>{finding.detail}</p>
                <small><b>Fix:</b> {finding.fix}</small>
              </article>
            ))}
            {!report.findings?.length && <p className="muted">No local findings. This is not clearance.</p>}
          </div>
        </>
      ) : <p className="muted">Run the check before approval, scheduling, or upload.</p>}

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
        <button className="primary" onClick={onRun}>Run copyright check</button>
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
                {entry.level} {entry.score}/100</Pill>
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
  const { data, post, put, setView, setSelectedVideoId } = props;
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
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
  return <>
    <PageHead eyebrow="COPYRIGHT" title="Copyright checks"
      purpose="See similarity risk, licence records, claims after upload, and exact fixes before a video can auto-approve or upload."
      text="This local checker reduces risk. It is not YouTube Content ID clearance and cannot guarantee no claim or strike." />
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
          <span>{row.report ? <Pill tone={row.report.level==='low'?'good':row.report.level==='medium'?'warn':'bad'}>{row.report.level} {row.report.score}/100</Pill> : <Pill tone="warn">not checked</Pill>}</span>
          <span>{row.source}</span>
          <span>{row.report?.findings?.length || 0}</span>
          <span>{row.report ? fmtDate(row.report.checkedAt) : 'Never'}</span>
          <span className="buttonRow">
            <button className="ghost" onClick={() => setSelectedKey(row.key)}>Details</button>
            {row.kind === 'video' && <button className="ghost" onClick={() => { setSelectedVideoId(row.item.id); setView('content'); }}>Open video</button>}
          </span>
        </div>)}
        {!rows.length && <EmptyState title="No copyright checks match" text="Create a video from Watch Accounts or clear the filter."
          action="Watch another account" onAction={() => setView('sources')} />}
      </div>
    </section>
    {selected && <section className="card">
      <div className="cardHead"><div><p className="eyebrow">COPYRIGHT DETAIL</p><h2>{selected.title}</h2></div>
        <StatusPill status={selected.report?.level || 'not checked'} /></div>
      <CopyrightPanel title="Findings, fixes, licences, and claim status"
        report={selected.report}
        history={selected.item.copyrightHistory}
        assets={selected.item.copyrightAssets}
        providerConfigured={data.system.watcher.copyrightProvider}
        claim={selected.kind === 'video' ? {
          status:selected.item.youtubeClaimStatus,
          detail:selected.item.youtubeClaimDetail,
          checkedAt:selected.item.youtubeClaimCheckedAt
        } : null}
        onRun={() => post(selected.kind === 'video'
          ? `/api/videos/${selected.item.id}/copyright-check`
          : `/api/ai-jobs/${selected.item.id}/copyright-check`, {}, 'Copyright check completed.')}
        onSaveAssets={assets => put(selected.kind === 'video'
          ? `/api/videos/${selected.item.id}/copyright-assets`
          : `/api/ai-jobs/${selected.item.id}/copyright-assets`,
          { copyrightAssets:assets }, 'Licence record saved and copyright check rerun.')}
        onSaveClaim={claim => put(`/api/videos/${selected.item.id}/youtube-claim`, claim, 'YouTube claim status saved.')} />
      {['high','blocked'].includes(selected.report?.level) && <div className="gateBox">
        <strong>Manual override</strong>
        <p>High/blocked risk cannot auto-approve or auto-upload. Override only after reviewing every finding; the acknowledgement is recorded in Activity.</p>
        <button className="danger" onClick={async () => {
          if (!(await confirmDialog(`Override copyright risk ${selected.report.score}/100 after reviewing every finding?`, { confirmLabel: 'Override', danger: true }))) return;
          if (selected.kind === 'video') post(`/api/videos/${selected.item.id}/approve`,
            { copyrightOverrideAcknowledgement:true }, 'Override recorded. Video approved and scheduled.');
          else post(`/api/ai-jobs/${selected.item.id}/approve`,
            { schedule:true, copyrightOverrideAcknowledgement:true }, 'Override recorded. AI video approved and scheduled.');
        }}>Override with acknowledgement</button>
      </div>}
    </section>}
  </>;
}


function Publish(props) {
  const { data, post, put, act, api, selectedVideoId, setSelectedVideoId, bulkIds, setBulkIds, setToast, token, mode = 'review', initialFilter = 'all', setView } = props;
  const [queueFilter, setQueueFilter] = useState(initialFilter);
  const [contentSearch, setContentSearch] = useState('');
  const [contentSort, setContentSort] = useState('newest');
  const [detailTab, setDetailTab] = useState('details');
  useEffect(() => setQueueFilter(initialFilter), [initialFilter]);
  const video = data.videos.find(v => v.id === selectedVideoId) || data.videos[0];
  const [form, setForm] = useState(null);
  const [importText, setImportText] = useState('');
  const [importResults, setImportResults] = useState([]);
  const [fileRows, setFileRows] = useState([]);
  const [rules, setRules] = useState({
    startDate: data.settings.scheduleStartDate || '', dailyTime: data.settings.dailyTime,
    postsPerDay: data.settings.postsPerDay || 1, spacingHours: data.settings.spacingHours || 4,
    shuffle: Boolean(data.settings.shuffleOrder)
  });
  const [preview, setPreview] = useState([]);
  const [approveConfirm, setApproveConfirm] = useState(false);
  const [localFile, setLocalFile] = useState(null);
  useEffect(() => { if (video) setForm({ ...video, tags: (video.tags || []).join(', ') }); }, [video?.id]);
  if (!video || !form) return <>
    <PageHead eyebrow={mode === 'review' ? 'CONTENT · VIDEO DETAILS' : 'CONTENT · SCHEDULE'} title={mode === 'review' ? 'No videos yet' : 'Nothing scheduled yet'}
      purpose={mode === 'review' ? 'Check the preview, script, copyright, and facts before approval.' : 'Choose when approved videos post and see upload results.'}
      text="Start by watching an account or pasting a post link. AI will create the first video for review." />
    <EmptyState title="Your first video will appear here" text="Flow: Watch Accounts → Create → Review → Schedule."
      action="Watch another account" onAction={() => setView('sources')} />
  </>;

  const toggleBulk = id => setBulkIds(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);
  const bulkAction = async (action, label) => {
    if (!bulkIds.length) return setToast('Select at least one video first.');
    if (action === 'delete' && !(await confirmDialog(`Delete ${bulkIds.length} selected video(s)?`, { confirmLabel: 'Delete', danger: true }))) return;
    await post('/api/videos/bulk', { ids: bulkIds, action }, label);
    if (action === 'delete') setBulkIds([]);
  };
  const parseImport = () => {
    const text = importText.trim();
    if (!text) throw new Error('Paste CSV or JSON rows first.');
    return text.startsWith('[') ? { json: text } : { csv: text };
  };
  const attachFile = async file => {
    if (!file) return;
    if (!/\.(mp4|mov|webm)$/i.test(file.name)) return setToast('Use an MP4, MOV, or WebM file.');
    if (file.size > 256 * 1024 * 1024) return setToast('File is too large (256 MB limit).');
    setLocalFile(file);
    if (data.system.storage.blobConfigured) {
      setToast('Uploading file to durable Vercel Blob storage…');
      const blob = await blobUpload(`videos/${Date.now()}-${file.name}`, file, {
        access: 'public', handleUploadUrl: '/api/blob/upload',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      await put(`/api/videos/${video.id}/file`, {
        fileName: file.name, fileSize: file.size, fileType: file.type, blobUrl: blob.url, fileUrl: blob.url
      }, 'File stored durably. Scheduled upload can use it after the tab closes.');
    } else {
      await put(`/api/videos/${video.id}/file`, {
        fileName: file.name, fileSize: file.size, fileType: file.type
      }, 'File selected for immediate upload only. Add Vercel Blob or a file URL for scheduled posting.');
    }
  };

  const visibleVideos = data.videos
    .filter(item => queueFilter==='all' || (queueFilter==='problem' ? ['failed','needs_check'].includes(item.status) : item.status===queueFilter))
    .filter(item => `${item.title} ${item.description || ''}`.toLowerCase().includes(contentSearch.toLowerCase()))
    .sort((a,b) => contentSort === 'title' ? a.title.localeCompare(b.title)
      : contentSort === 'views' ? (b.views || 0) - (a.views || 0)
      : contentSort === 'risk' ? (b.copyrightReport?.score || 0) - (a.copyrightReport?.score || 0)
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
                <button className="ghost" onClick={() => setBulkIds(data.videos.map(v => v.id))}>Select all</button>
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
              <button className="secondary" onClick={() => setView('sources')}>＋ Create from post</button>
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
                <span>{item.copyrightReport ? `${item.copyrightReport.level} ${item.copyrightReport.score}/100` : 'Not checked'}</span>
                <span>{String(item.factCheckStatus || 'not started').replaceAll('_',' ')}</span>
                <span className="rowActions">
                  <button className="ghost" onClick={() => setSelectedVideoId(item.id)}>Details</button>
                  <button className="ghost" onClick={() => post(`/api/videos/${item.id}/duplicate`, {}, 'Draft duplicated.')}>Duplicate</button>
                  <button className="danger" onClick={async () => { if (await confirmDialog('Delete this video?', { confirmLabel: 'Delete', danger: true })) act(`/api/videos/${item.id}`, { method:'DELETE' }, 'Video deleted.'); }}>Delete</button>
                </span>
              </div>
            ))}
            </div>
            {!visibleVideos.length && <EmptyState title="No content matches" text="Clear search/filter, upload a video, or create one from a watched account."
              action="Watch another account" onAction={() => setView('sources')} />}
          </article>

          {mode === 'schedule' && <CustomAccordion className="card advancedDetails" title="Bulk import videos">
            <h2>Bulk add videos</h2>
            <p className="muted">Flow: paste/upload → validate rows → preview errors → confirm import → preview schedule → confirm. Columns: title, description, tags, fileName, fileUrl, publishAt. Limit 200 rows.</p>
            <textarea className="importBox" value={importText} onChange={e => setImportText(e.target.value)}
              placeholder={'title,description,tags,fileName,fileUrl\n"Why Is the Sky Blue?","Sunlight is white. #Shorts","science facts; shorts",sky-blue.mp4,https://example.com/sky-blue.mp4'} />
            <div className="buttonRow">
              <button className="secondary" onClick={async () => {
                const result = await post('/api/videos/import', { ...parseImport(), dryRun: true });
                setImportResults(result.results);
                setToast(`Validation done: ${result.results.filter(r => r.ok).length} valid, ${result.errors} with errors.`);
              }}>Validate rows</button>
              <button className="primary" onClick={async () => {
                const result = await post('/api/videos/import', parseImport(), 'Bulk videos imported as drafts.');
                setImportResults(result.results);
              }}>Import as drafts</button>
            </div>
            {importResults.map(result => (
              <div key={result.row} className={result.ok ? 'importOk' : 'importBad'}>
                Row {result.row}: {result.title || 'Untitled'} — {result.ok ? 'valid' : result.error}
              </div>
            ))}
            <hr />
            <div className="field">Or select many video files
              <CustomFile multiple accept="video/mp4,video/quicktime,video/webm" buttonText="Choose video files"
                ariaLabel="Select many video files" resetKey={fileRows.length}
                onFiles={files => setFileRows(files.map(file => ({
                  title: file.name.replace(/\.[^.]+$/, '').replaceAll('-', ' ').replaceAll('_', ' '),
                  description: '#Shorts #HistoryFacts #ScienceFacts', tags: ['history facts', 'science facts', 'shorts'],
                  fileName: file.name
                })))} />
            </div>
            {fileRows.length > 0 && (
              <>
                <p className="muted">{fileRows.length} file(s) selected. Names become draft titles. Files themselves need Blob storage or file URLs for scheduled posting; browser selections do not survive tab close.</p>
                <button className="primary" onClick={async () => {
                  const result = await post('/api/videos/import', { rows: fileRows }, 'File drafts created.');
                  setImportResults(result.results); setFileRows([]);
                }}>Create drafts from files</button>
              </>
            )}
          </CustomAccordion>}
          {mode === 'schedule' && <article className="card">
            <h2>Schedule selected videos</h2>
            <div className="formGrid">
              <label>Start date<CustomDate ariaLabel="Start date" value={rules.startDate} onChange={value => setRules({ ...rules, startDate: value })} /></label>
              <label>Daily time ({data.settings.timezone})<CustomTime ariaLabel="Daily time" value={rules.dailyTime} onChange={value => setRules({ ...rules, dailyTime: value })} /></label>
              <label>Posts per day<CustomNumber ariaLabel="Posts per day" min={1} max={6} value={rules.postsPerDay} onChange={value => setRules({ ...rules, postsPerDay: Number(value) })} /></label>
              <label>Spacing hours<CustomNumber ariaLabel="Spacing hours" min={1} max={12} value={rules.spacingHours} onChange={value => setRules({ ...rules, spacingHours: Number(value) })} /></label>
              <CustomCheckbox variant="toggle" checked={rules.shuffle} onChange={checked => setRules({ ...rules, shuffle: checked })} label="Shuffle order" />
              <CustomCheckbox checked={approveConfirm} onChange={setApproveConfirm} label="I approve these exact videos and metadata" />
            </div>
            <p className="muted">Occupied slots are skipped. Videos stay private until each publish time. Approval required: {data.settings.approvalRequired ? 'on' : 'off (your setting)'}.</p>
            <div className="buttonRow">
              <button className="secondary" onClick={async () => {
                if (!bulkIds.length) return setToast('Select videos first.');
                const result = await post('/api/videos/schedule-preview', { ids: bulkIds, rules });
                setPreview(result.preview);
              }}>Preview exact schedule</button>
              <button className="primary" onClick={async () => {
                if (!bulkIds.length) return setToast('Select videos first.');
                await post('/api/videos/auto-schedule', { ids: bulkIds, rules, approve: approveConfirm }, 'Bulk schedule saved. The automatic timer will post due items after setup and safety gates pass.');
                setPreview([]);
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
              <small>{form.privacy} · {fmtDate(form.publishAt)}</small>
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
              <button className="primary" onClick={() => put(`/api/videos/${video.id}`, {
                ...form, tags: form.tags.split(',').map(t => t.trim()).filter(Boolean)
              }, 'Metadata saved.')}>Save metadata</button>
              <button className="secondary" onClick={() => put(`/api/videos/${video.id}/file`, {
                fileName: form.fileName, fileUrl: form.fileUrl
              }, 'File URL saved and checked.')}>Save file URL</button>
            </div>
            <div className="field">Attach video file{data.system.storage.blobConfigured ? ' (stored in Vercel Blob)' : ' (immediate upload only until Blob is configured)'}
              <CustomFile accept="video/mp4,video/quicktime,video/webm" buttonText="Choose video file"
                ariaLabel="Attach video file" onFiles={files => attachFile(files[0])} />
            </div>
            {video.error && <div className="alert bad">{video.error}</div>}
            </>}
            {detailTab === 'facts' && <section className="detailSection">
              <h3>Fact check</h3>
              <p className="muted">Use two independent reliable sources. Replace anything unverified instead of guessing.</p>
              <label>Reliable source 1<input value={form.source1 || ''} onChange={e => setForm({ ...form, source1:e.target.value })} /></label>
              <label>Reliable source 2<input value={form.source2 || ''} onChange={e => setForm({ ...form, source2:e.target.value })} /></label>
              <p>Status: <strong>{form.source1 && form.source2 ? 'two sources' : form.source1 || form.source2 ? 'one source' : 'not started'}</strong></p>
              <button className="primary" onClick={() => put(`/api/videos/${video.id}`, {
                ...form, tags: form.tags.split(',').map(t=>t.trim()).filter(Boolean),
                factCheckStatus: form.source1 && form.source2 ? 'two_sources' : form.source1 || form.source2 ? 'one_source' : 'not_started'
              }, 'Fact-check sources saved.')}>Save fact check</button>
            </section>}
            {detailTab === 'schedule' && <section className="detailSection">
              <h3>Schedule and visibility</h3>
              <p>Current status: <StatusPill status={video.status} /></p>
              <p>Publish time: <strong>{fmtDate(form.publishAt)}</strong></p>
              <label>Visibility<CustomSelect ariaLabel="Visibility" value={form.privacy || 'private'}
                onChange={value => setForm({ ...form, privacy: value })}
                options={[{ value: 'private', label: 'Private' }, { value: 'unlisted', label: 'Unlisted' }, { value: 'public', label: 'Public' }]} /></label>
              <p className="muted">Scheduled videos start private and become public at the publish time after approval and setup gates pass.</p>
              <button className="primary" onClick={() => put(`/api/videos/${video.id}`, {
                ...form, tags: form.tags.split(',').map(t=>t.trim()).filter(Boolean)
              }, 'Schedule settings saved.')}>Save schedule settings</button>
            </section>}
            {detailTab === 'activity' && <section className="detailSection">
              <h3>Analytics / Activity</h3>
              <div className="metricGrid">
                <div><strong>{video.views ?? '—'}</strong><span>Views</span></div>
                <div><strong>{video.quality.score}</strong><span>Metadata quality</span></div>
                <div><strong>{video.copyrightReport?.score ?? '—'}</strong><span>Copyright risk</span></div>
                <div><strong>{video.status}</strong><span>Status</span></div>
              </div>
              <p className="muted">YouTube audience analytics are not connected yet; no fake views or revenue are shown.</p>
              {(data.events || []).filter(event => `${event.detail} ${event.type}`.toLowerCase().includes(video.title.toLowerCase().slice(0,18))).slice(0,8)
                .map(event => <div className="activityRow" key={event.id}><Pill>{event.type}</Pill><span>{event.detail}</span><small>{fmtDate(event.at)}</small></div>)}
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
              onRun={() => post(`/api/videos/${video.id}/copyright-check`, {}, 'Copyright check completed.')}
              onSaveAssets={assets => put(`/api/videos/${video.id}/copyright-assets`, { copyrightAssets: assets }, 'Licence record saved and copyright check rerun.')}
              onSaveClaim={claim => put(`/api/videos/${video.id}/youtube-claim`, claim, 'YouTube claim status saved.')} />}
            <div className="buttonRow">
              <button className="secondary" onClick={async () => post(`/api/videos/${video.id}/approve`, {
                copyrightOverrideAcknowledgement: ['high', 'blocked'].includes(video.copyrightReport?.level)
                  ? await confirmDialog(`Copyright risk is ${video.copyrightReport.score}/100 (${video.copyrightReport.level}). Override only if you reviewed every finding. Continue?`, { confirmLabel: 'Override and approve', danger: true })
                  : undefined
              }, 'Approved and scheduled privately.')}>Approve + schedule</button>
              <button className="danger" onClick={async () => { if (await confirmDialog('Reject this video and move it back to draft?', { confirmLabel: 'Reject', danger: true })) post(`/api/videos/${video.id}/back-to-draft`, {}, 'Rejected and moved back to draft.'); }}>Reject</button>
              <button className="ghost" onClick={() => post(`/api/videos/${video.id}/duplicate`, {}, 'Draft duplicated.')}>Duplicate</button>
              <button className="danger" onClick={async () => { if (await confirmDialog('Delete this video?', { confirmLabel: 'Delete', danger: true })) act(`/api/videos/${video.id}`, { method: 'DELETE' }, 'Video deleted.'); }}>Delete</button>
            </div>
            <button className="primary full" onClick={async () => {
              if (localFile && !video.fileUrl && !video.blobUrl) {
                const result = await act(`/api/videos/${video.id}/upload-file`, {
                  method: 'POST', body: localFile, headers: { 'Content-Type': localFile.type || 'video/mp4' }
                }, 'Upload verified by YouTube.');
                if (result.youtubeUrl) setToast(`Uploaded: ${result.youtubeUrl}`);
              } else {
                const result = await post(`/api/videos/${video.id}/upload`, { fileUrl: form.fileUrl }, 'Upload verified by YouTube.');
                if (result.youtubeUrl) setToast(`Uploaded: ${result.youtubeUrl}`);
              }
            }}>Upload now (only if all checks pass)</button>
          </article>
        </aside>
      </section>
    </>
  );
}


function Watcher(props) {
  const { data, post, put, act, api, setToast, setView, mode = 'sources' } = props;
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
  const set = (key, value) => setForm({ ...form, [key]: value });
  const saveSource = async event => {
    event.preventDefault();
    const body = {
      ...form,
      includeKeywords: form.includeKeywords,
      excludeKeywords: form.excludeKeywords
    };
    if (editingId) await put(`/api/sources/${editingId}`, body, 'Watched account updated.');
    else {
      const result = await post('/api/sources', body, 'Account added. Running its first check…');
      if (result.source?.id) {
        try { await post(`/api/sources/${result.source.id}/check`, {}, 'First check finished. Open Found posts.'); setTab('found'); }
        catch { setToast('Account saved, but the first check needs attention. Open Watched accounts to see the exact fix.'); }
      }
    }
    setForm(emptySource); setEditingId('');
  };
  const platformHelp = {
    youtube: 'Example: paste a channel link or channel ID starting with UC. Public channels can be checked automatically.',
    instagram: 'Example: @creatorname. Continuous checking usually needs an authorized professional account; paste a post link as the fallback.',
    facebook: 'Example: a Page link. Continuous checking usually needs a Page you manage or authorization; paste a post link as the fallback.',
    tiktok: 'Example: @creatorname. Continuous checking needs authorized TikTok access; paste a post link as the fallback.'
  };
  const platformCards = [
    ['youtube','YouTube','Channel link or UC… ID','Public channels: automatic check'],
    ['tiktok','TikTok','@handle or profile link','Authorized access or paste post'],
    ['instagram','Instagram','@handle or profile link','Authorized account or paste post'],
    ['facebook','Facebook','Page link or Page ID','Managed Page or paste post']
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
        <section className="watchFirstActions">
          <button className="primary big" onClick={() => setTab('accounts')}>Add account</button>
          <button className="secondary big" onClick={() => setTab('paste')}>Paste a post link</button>
          <button className="ghost big" onClick={() => setTab('found')}>Found posts ({posts.length})</button>
          <button className="ghost big" onClick={() => setView('content')}>AI videos ({jobs.length})</button>
        </section>
        <nav className="tabs" aria-label="Watch Accounts">
          {[['accounts','Watched accounts'],['found','Found posts'],['paste','Paste post link'],['videos','AI videos']].map(([id,label]) =>
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => id === 'videos' ? (props.setContentTab('creating'), setView('content')) : setTab(id)}>{label}</button>)}
        </nav>
        {!sources.length && !posts.length && <section className="card exampleFlow">
          <h2>Example</h2><p>Watch a history account → it posts “Why is the sky blue?” → AI writes a new script with new visuals and voice → copyright/fact check → you review → schedule.</p>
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
          <p className="muted">Paste one TikTok, YouTube, Instagram, or Facebook post link. We fetch the topic/details, then AI creates a new original video. Source media is not downloaded or reused.</p>
          <label>Watched account (optional)<CustomSelect ariaLabel="Watched account (optional)" value={importSourceId}
            onChange={setImportSourceId}
            options={[{ value: '', label: 'No watched account' },
              ...sources.map(source => ({ value: source.id, label: `${source.platform} · ${source.name || source.handle}` }))]} /></label>
          <label>Post URLs<textarea rows="7" value={urls} onChange={e => setUrls(e.target.value)}
            placeholder={'https://www.youtube.com/watch?v=…\nhttps://www.tiktok.com/@name/video/…\nhttps://www.instagram.com/reel/…\nhttps://www.facebook.com/…/posts/…'} /></label>
          <button className="primary" onClick={async () => {
            const result = await post('/api/source-posts/import',
              { urls, sourceId: importSourceId || undefined, autoCreateDraft: true },
              'Post found. AI video job created.');
            if (result.warnings?.length) setToast(result.warnings[0]);
            if (result.errors?.length) setToast(`${result.imported} imported. ${result.errors.length} URL error(s): ${result.errors[0].error}`);
            setUrls('');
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
              <div className="buttonRow">
                <button className="secondary" onClick={() => post(`/api/sources/${source.id}/check`, {}, 'Account checked. Open Found posts.')}>Check now</button>
                <button className="ghost" onClick={() => {
                  setEditingId(source.id);
                  setForm({ ...source, includeKeywords: (source.includeKeywords || []).join(', '),
                    excludeKeywords: (source.excludeKeywords || []).join(', ') });
                  scrollTo({ top: 0, behavior: 'smooth' });
                }}>Edit</button>
                <button className="ghost" onClick={() => put(`/api/sources/${source.id}`,
                  { ...source, enabled: !source.enabled }, source.enabled ? 'Account paused.' : 'Account enabled.')}>
                  {source.enabled ? 'Pause' : 'Enable'}</button>
                <button className="danger" onClick={async () => {
                  if (await confirmDialog('Stop watching this account? Found posts and AI videos stay in your workspace.', { confirmLabel: 'Stop watching', danger: true })) {
                    await act(`/api/sources/${source.id}`, { method: 'DELETE', body: '{}' }, 'Account removed.');
                  }
                }}>Delete</button>
              </div>
            </article>
          ))}
        </div>
      </section>}
      <section className="grid2">
        {mode === 'sources' && tab === 'found' && <article className="card spanAll">
          <div className="cardHead"><h2>Found posts</h2><Pill>{posts.length}</Pill></div>
          {!posts.length && <p className="muted">No posts found yet. Check a watched account or paste a post link. Duplicate posts are skipped.</p>}
          <div className="postList">
            {posts.slice(0, 30).map(postItem => (
              <article className="postRow" key={postItem.id}>
                {postItem.thumbnailUrl && <img src={postItem.thumbnailUrl} alt="" />}
                <div>
                  <strong>{postItem.title}</strong>
                  <small>{postItem.platform} · {postItem.author || 'unknown author'} · {postItem.publishedAt ? fmtDate(postItem.publishedAt) : 'date unknown'} · {postItem.status}</small>
                  {postItem.raw?.warning && <small className="warnText">{postItem.raw.warning}</small>}
                  <div className="buttonRow">
                    <a className="buttonLink" href={postItem.url} target="_blank" rel="noreferrer">Open post</a>
                    <button className="secondary" onClick={async () => {
                      const result = await post(`/api/source-posts/${postItem.id}/create-job`, { generate: true }, 'AI video job created. Open Create to follow it.');
                      setSelectedJobId(result.job.id);
                    }}>Create original AI video</button>
                    <button className="danger" onClick={async () => {
                      if (await confirmDialog('Delete this found post record?', { confirmLabel: 'Delete', danger: true })) {
                        await act(`/api/source-posts/${postItem.id}`, { method: 'DELETE', body: '{}' }, 'Post deleted.');
                      }
                    }}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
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
                  <small>Source: {job.platform} · Topic: {posts.find(p => p.id === job.sourcePostId)?.title || 'post'} · Copyright: {job.copyrightReport ? `${job.copyrightReport.level} ${job.copyrightReport.score}/100` : 'not checked'} · Facts: {String(job.factCheckStatus || 'not started').replaceAll('_',' ')}</small><small>{job.package?.script ? job.package.script.slice(0, 140) + '…' : 'Script not written yet.'}</small><small><strong>Next:</strong> {jobNext(job)}{job.error ? ` · Blocker: ${job.error}` : ''}</small></span>
<StatusPill status={simpleStage(job)} />
              </button>
            ))}
          </div>
        </article>}
      </section>
      {mode === 'creating' && selectedJob && (
        <section className="card jobDetail">
          <div className="cardHead">
            <div><p className="eyebrow">AI VIDEO · {selectedJob.platform.toUpperCase()}</p>
              <h2>{selectedJob.package?.title || selectedPost?.title || 'Write the script'}</h2></div>
            <Pill tone={selectedJob.stage === 'scheduled' ? 'good' : 'warn'}>{selectedJob.stage.replaceAll('_', ' ')}</Pill>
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
                    {selectedJob.package.scenes.map(scene => (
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
              <button className="secondary" onClick={() => put(`/api/ai-jobs/${selectedJob.id}/fact-check`, fact, 'Fact-check sources saved.')}>Save fact-check</button>
              <Pill tone={selectedJob.factCheckStatus === 'two_sources' ? 'good' : 'warn'}>{selectedJob.factCheckStatus}</Pill>
            </div>
            <div>
              <h3>Make the MP4 video</h3>
              <p className="muted">A render worker is the separate video-maker service. Without one, attach a finished MP4 link manually; the job will not pretend a video exists.</p>
              <label>Rendered MP4 URL<input value={fileUrl} onChange={e => setFileUrl(e.target.value)} placeholder="https://…/short.mp4" /></label>
              <div className="buttonRow">
                <button className="secondary" onClick={async () => {
                  await post(`/api/ai-jobs/${selectedJob.id}/attach-file`, { fileUrl }, 'Rendered file attached and draft created.');
                  setFileUrl('');
                }}>Attach rendered file</button>
                <button className="ghost" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/poll-render`, {}, 'Render status checked.')}>Check video maker</button>
              </div>
              {selectedJob.renderedFileUrl && <p className="muted">Rendered: {selectedJob.renderedFileUrl}</p>}
            </div>
          </div>

          <CopyrightPanel title="AI job copyright gate" report={selectedJob.copyrightReport}
            history={selectedJob.copyrightHistory} assets={selectedJob.copyrightAssets}
            providerConfigured={data.system.watcher.copyrightProvider}
            onRun={() => post(`/api/ai-jobs/${selectedJob.id}/copyright-check`, {}, 'Copyright check completed.')}
            onSaveAssets={assets => put(`/api/ai-jobs/${selectedJob.id}/copyright-assets`, { copyrightAssets: assets }, 'Licence record saved and copyright check rerun.')} />
          <div className="buttonRow">
            <button className="primary" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/generate`, {}, 'Script and video plan created.')}>
              {selectedJob.package ? 'Rewrite script' : 'Write script'}</button>
            <button className="secondary" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/render`, {}, 'Sent to the video maker.')}>Make video</button>
            <button className="secondary" onClick={async () => {
              const result = await api(`/api/ai-jobs/${selectedJob.id}/package`);
              downloadJson(`ai-job-${selectedJob.id}-package.json`, result.package);
              setToast('Production package downloaded.');
            }}>Download details</button>
            <button className="secondary" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/create-draft`, {}, 'Draft created. Open Review to check it.')}>Send to Review</button>
            <button className="primary" onClick={async () => post(`/api/ai-jobs/${selectedJob.id}/approve`, {
              schedule: true,
              copyrightOverrideAcknowledgement: ['high', 'blocked'].includes(selectedJob.copyrightReport?.level)
                ? await confirmDialog(`Copyright risk is ${selectedJob.copyrightReport.score}/100 (${selectedJob.copyrightReport.level}). Override only if you reviewed every finding. Continue?`, { confirmLabel: 'Override and approve', danger: true })
                : undefined
            }, 'Approved and scheduled.')}>Approve + schedule</button>
            <button className="ghost" onClick={() => setView('content')}>Open Review</button>
          </div>
          <CustomAccordion title="Job history">
            {(selectedJob.history || []).map((entry, index) => (
              <div className="activityRow" key={index}><Pill>{entry.stage.replaceAll('_', ' ')}</Pill>
                <span>{entry.detail}</span><small>{fmtDate(entry.at)}</small></div>
            ))}
          </CustomAccordion>
        </section>
      )}
    </>
  );
}


function Calendar({ data, post, setSelectedVideoId, setView }) {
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
          <button className="primary" onClick={() => post('/api/calendar/fill', { videoId: draftId || undefined }, 'Next empty slot filled by approving the draft privately.')}>
            Fill next empty slot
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
                  <button className="ghost" onClick={() => { setSelectedVideoId(day.videoId); setView('content'); }}>Open video</button>
                  <CustomDateTime ariaLabel="New publish date and time" value={reschedule[day.videoId] || ''}
                    onChange={value => setReschedule({ ...reschedule, [day.videoId]: value })} />
                  <button className="secondary" onClick={() => post(`/api/videos/${day.videoId}/reschedule`, {
                    publishAt: reschedule[day.videoId] ? new Date(reschedule[day.videoId]).toISOString() : undefined
                  }, 'Video rescheduled privately.')}>Reschedule</button>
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
        <article className="card center"><Ring value={data.insights.averageIdeaScore} label="idea score" />
          <p>Average across {data.pipeline.length} ideas</p></article>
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
    BLOB_READ_WRITE_TOKEN: 'Storage Token (Vercel Blob)', CRON_SECRET: 'Cron Secret',
    YOUTUBE_API_KEY: 'YouTube API Key (source checks)', META_APP_ID: 'Meta App ID',
    META_APP_SECRET: 'Meta App Secret', META_ACCESS_TOKEN: 'Meta Access Token',
    TIKTOK_CLIENT_KEY: 'TikTok Client Key', TIKTOK_CLIENT_SECRET: 'TikTok Client Secret',
    TIKTOK_ACCESS_TOKEN: 'TikTok Access Token', AI_API_KEY: 'AI API Key',
    RENDER_WORKER_URL: 'Render Worker URL', RENDER_WORKER_SECRET: 'Render Worker Secret',
    COPYRIGHT_PROVIDER_URL: 'Copyright Provider URL', COPYRIGHT_PROVIDER_API_KEY: 'Copyright Provider API Key'
  };
  const help = {
    GOOGLE_CLIENT_ID:'Identifies this app to Google.', GOOGLE_CLIENT_SECRET:'Private Google app password. Never share it.',
    MONGODB_URI:'Database connection. Needed so data does not reset.', TOKEN_ENCRYPTION_KEY:'Locks saved secrets and YouTube permission.',
    BLOB_READ_WRITE_TOKEN:'Lets the system store finished video files.', CRON_SECRET:'Protects the automatic timer endpoint.',
    YOUTUBE_API_KEY:'Helps check YouTube channels by handle and fetch details.', META_APP_ID:'Meta app ID for Facebook/Instagram access.',
    META_APP_SECRET:'Private Meta app password.', META_ACCESS_TOKEN:'Permission token for managed Facebook/Instagram accounts.',
    TIKTOK_CLIENT_KEY:'TikTok app ID.', TIKTOK_CLIENT_SECRET:'Private TikTok app password.', TIKTOK_ACCESS_TOKEN:'Permission token for an authorized TikTok account.',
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
          if (!(await confirmDialog(`Replace ${secret.key}? The old value cannot be shown again.`, { confirmLabel: 'Replace', danger: true }))) return;
          await put(`/api/secrets/${secret.key}`, { value, confirm: true }, `${labels[secret.key] || secret.key} saved and masked. Use Test to confirm it.`);
          setValue('');
        }}>Save</button>
        <button className="ghost" onClick={async () => {
          const result = await post(`/api/secrets/${secret.key}/test`, value ? { value } : {});
          setToast(result.result);
        }}>Test</button>
        <button className="danger" onClick={async () => {
          if (!(await confirmDialog(`Delete saved ${secret.key}?`, { confirmLabel: 'Delete', danger: true }))) return;
          await act(`/api/secrets/${secret.key}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) }, `${labels[secret.key] || secret.key} deleted.`);
        }}>Delete</button>
      </div>
    </div>
  );
}

function Setup(props) {
  const { data, post, put, act, api, load, setToast, setView } = props;
  const [secrets, setSecrets] = useState([]);
  const [generated, setGenerated] = useState({ key: '', cron: '' });
  const [testVideoId, setTestVideoId] = useState('');
  const [testFile, setTestFile] = useState(null);
  const [testConfirm, setTestConfirm] = useState(false);
  const [wizardIndex, setWizardIndex] = useState(null);
  const redirectUri = data.system.youtube.redirectUri || `${location.origin}/api/youtube/callback`;
  const loadSecrets = useCallback(async () => {
    const result = await api('/api/secrets');
    setSecrets(result.secrets);
  }, [api]);
  useEffect(() => { loadSecrets().catch(() => null); }, [loadSecrets, data]);
  const cronReady = secrets.some(secret => secret.key === 'CRON_SECRET' && secret.configured) || data.system.env?.CRON_SECRET;
  const steps = setupState(data).map(step => step.key === 'storage'
    ? { ...step, done: Boolean(data.system.storage.blobConfigured && cronReady),
        detail: `Storage: ${data.system.storage.blobConfigured ? 'ready' : 'not connected'}. Automatic timer secret: ${cronReady ? 'ready' : 'missing'}.` }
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
            <button className="secondary" onClick={async () => {
              const result = await post('/api/youtube/connect', {}).catch(() => null);
              if (result?.url) location.href = result.url;
            }}>Connect YouTube Channel</button>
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
          {activeStep.key === 'youtube' && <button className="primary" onClick={async () => {
            const result = await post('/api/youtube/connect', {}).catch(() => null);
            if (result?.url) location.href = result.url;
          }}>Connect YouTube</button>}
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
        {[
          ['Database + safety', ['MONGODB_URI','TOKEN_ENCRYPTION_KEY']],
          ['YouTube connection', ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','YOUTUBE_API_KEY']],
          ['Watch Accounts', ['META_APP_ID','META_APP_SECRET','META_ACCESS_TOKEN','TIKTOK_CLIENT_KEY','TIKTOK_CLIENT_SECRET','TIKTOK_ACCESS_TOKEN']],
          ['AI creation', ['AI_API_KEY']],
          ['Video maker', ['RENDER_WORKER_URL','RENDER_WORKER_SECRET']],
          ['Storage + automatic timer', ['BLOB_READ_WRITE_TOKEN','CRON_SECRET']],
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
          {!approvedPrivate.length && <button className="secondary" onClick={() => setView('content')}>Approve a draft in Review</button>}
          <div className="field">Video file
            <CustomFile accept="video/mp4,video/quicktime,video/webm" buttonText="Choose video file"
              ariaLabel="Test video file" onFiles={files => setTestFile(files[0])} />
          </div>
          <CustomCheckbox checked={testConfirm} onChange={setTestConfirm}
            label="I confirm this exact private test upload" />
          <button className="primary" onClick={async () => {
            if (!testVideoId || !testFile || !testConfirm) return setToast('Choose a video, attach the file, and confirm first.');
            const result = await act(`/api/videos/${testVideoId}/upload-file?test=true`, {
              method: 'POST', body: testFile, headers: { 'Content-Type': testFile.type || 'video/mp4' }
            }, 'Private test upload verified by YouTube.');
            if (result.youtubeUrl) setToast(`Test passed: ${result.youtubeUrl}`);
          }}>Run private test upload</button>
          <Pill tone={data.settings.testUploadStatus === 'passed' ? 'good' : 'warn'}>Test: {data.settings.testUploadStatus}</Pill>
        </article>
      </section>

      <section className="card">
        <h2>Watch Accounts platform limits</h2>
        <div className="grid2">
          <div><h3>YouTube</h3><p className="muted">Channel ID uses RSS fallback. Handle lookup, duration, and statistics need YOUTUBE_API_KEY.</p></div>
          <div><h3>Instagram + Facebook</h3><p className="muted">Graph API checks Pages/IG professional accounts you manage with META_ACCESS_TOKEN. Public third-party accounts need authorization; manual URL import still works.</p></div>
          <div><h3>TikTok</h3><p className="muted">Display API checks an authorized account with TIKTOK_ACCESS_TOKEN. Third-party monitoring needs Research API approval; manual URL import still works.</p></div>
          <div><h3>AI + render</h3><p className="muted">Choose OpenAI, Gemini, or custom provider in Control and save AI_API_KEY here. Render worker receives the production package and returns an MP4 URL.</p></div>
          <div><h3>Third-party transformation rule</h3><p className="muted">Other creators’ posts are topic inspiration only. Create a new angle and original script/visuals/voice/music/captions/metadata. Never reuse or closely recreate their footage, images, music, script, thumbnail, or presentation.</p></div>
          <div><h3>Copyright provider</h3><p className="muted">Optional COPYRIGHT_PROVIDER_URL receives the candidate/source/assets/local report and returns score/findings. Without it, local checks run and the UI says external fingerprint/Content ID check is not configured.</p></div>
        </div>
        <button className="secondary" onClick={() => setView('watcher')}>Watch another account</button>
      </section>

      <section className="card">
        <h2>Automation test</h2>
        <p className="muted">Last check: {fmtDate(data.settings.lastAutoCheckAt)} · {data.settings.lastAutoCheckSummary || 'Not run yet.'}</p>
        <div className="buttonRow">
          <button className="secondary" onClick={() => post('/api/dry-run', {}, 'Dry-run passed. Nothing was uploaded.')}>Run dry-run</button>
          <button className="secondary" onClick={() => post('/api/auto-check', {}, 'Auto-check completed.')}>Run automation check</button>
          <button className="primary" onClick={() => post('/api/auto-check', { processDue: true }, 'Due queue processed safely.')}>Process due uploads now</button>
        </div>
      </section>
    </>
  );
}

function Control(props) {
  const { data, put, post, act, setToast, setError, load, lastBackupAt, saveDeviceBackupNow, clearDeviceBackup } = props;
  const [form, setForm] = useState(null);
  const [importText, setImportText] = useState('');
  const [profile, setProfile] = useState({ name: data.system.user?.name || '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  useEffect(() => { setForm({ ...data.settings, defaultTags: (data.settings.defaultTags || []).join(', '),
    contentCategories: (data.settings.contentCategories || []).join(', '),
    contentFormats: (data.settings.contentFormats || []).join(', ') }); }, [data.settings]);
  if (!form) return null;
  const set = (key, value) => setForm({ ...form, [key]: value });
  const save = () => put('/api/settings', form, 'Settings saved and applied.');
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
                <CustomRange ariaLabel="Maximum allowed risk" min={0} max={100} value={form.copyrightMaxAllowedRisk ?? 69}
                  onChange={value => set('copyrightMaxAllowedRisk', value)} />
                <CustomNumber ariaLabel="Maximum allowed risk value" min={0} max={100} value={form.copyrightMaxAllowedRisk ?? 69}
                  onChange={value => set('copyrightMaxAllowedRisk', Number(value))} />
              </span>
            </div>
            <div className="field">Auto-approve maximum risk
              <span className="rangeWithNumber">
                <CustomRange ariaLabel="Auto-approve maximum risk" min={0} max={100} value={form.copyrightAutoApproveMaxRisk ?? 29}
                  onChange={value => set('copyrightAutoApproveMaxRisk', value)} />
                <CustomNumber ariaLabel="Auto-approve maximum risk value" min={0} max={100} value={form.copyrightAutoApproveMaxRisk ?? 29}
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
          <button className="secondary" onClick={() => put('/api/auth/profile', profile, 'Profile saved.')}>Save profile</button>
          <label>Current password<input type="password" value={passwords.currentPassword}
            onChange={e => setPasswords({ ...passwords, currentPassword: e.target.value })} /></label>
          <label>New password<input type="password" value={passwords.newPassword}
            onChange={e => setPasswords({ ...passwords, newPassword: e.target.value })} /></label>
          <button className="secondary" onClick={async () => {
            const result = await post('/api/auth/change-password', passwords, 'Password changed. Other sessions signed out.');
            if (result.token) sessionStorage.setItem('ytstudio-token', result.token);
            setPasswords({ currentPassword: '', newPassword: '' });
          }}>Change password</button>
          <hr />
          <button className="ghost" onClick={async () => {
            const result = await props.api('/api/auth/export');
            downloadJson('ytstudio-my-data.json', result);
            setToast('Your data exported without secrets.');
          }}>Export my data</button>
          <button className="danger" onClick={async () => {
            const password = await promptDialog('Enter your password to delete your account and all workspace data.',
              { password: true, confirmLabel: 'Continue', danger: true });
            if (!password || !(await confirmDialog('Delete account permanently?', { confirmLabel: 'Delete account', danger: true }))) return;
            await act('/api/auth/account', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE', password }) }, 'Account deleted.');
            clearDeviceBackup(data.system.user?.email);
            sessionStorage.removeItem('ytstudio-token');
            location.reload();
          }}>Delete account</button>
        </article>
        <article className="card">
          <h2>Backup</h2>
          <p className="muted">Your workspace is backed up on this device automatically. It restores in this browser if the demo server resets. MongoDB is still needed for permanent, multi-device storage. Passwords, secrets, and YouTube tokens are never included.</p>
          <p className="muted">Last device backup: {lastBackupAt ? fmtDate(lastBackupAt) : 'not saved yet'}</p>
          <div className="buttonRow">
            <button className="secondary" onClick={async () => {
              try {
                const exported = await props.api('/api/workspace/export');
                writeDeviceBackup(data.system.user?.email, data.system.user?.name, exported.workspace);
                downloadJson('ytstudio-workspace-backup.json', exported);
                setToast('Backup downloaded. It contains no passwords, secrets, or tokens.');
              } catch (err) { setError(err.message); }
            }}>Download backup</button>
            <button className="ghost" onClick={async () => {
              if (!(await confirmDialog('Clear the saved workspace backup from this device?', { confirmLabel: 'Clear backup', danger: true }))) return;
              clearDeviceBackup(data.system.user?.email);
              setToast('Device backup cleared.');
            }}>Clear device backup</button>
          </div>
          <div className="field">Restore from file
            <CustomFile accept="application/json,.json" buttonText="Choose backup file" ariaLabel="Choose backup file"
              onFiles={async files => {
                const file = files[0];
                if (!file) return;
                try {
                  if (file.size > 4_000_000) throw new Error('Backup file is too large. The limit is 4 MB.');
                  const parsed = JSON.parse(await file.text());
                  if (!(await confirmDialog('Restore this backup? It replaces the current workspace.', { confirmLabel: 'Restore backup', danger: true }))) return;
                  await props.api('/api/workspace/import', {
                    method: 'POST',
                    body: JSON.stringify(parsed?.workspace ? parsed : { version: 1, workspace: parsed })
                  });
                  await load();
                  await saveDeviceBackupNow();
                  setToast('Workspace restored from backup file.');
                } catch (err) { setError(err.message || 'That backup file could not be restored.'); }
              }} />
          </div>
        </article>
      </section>

      <section className="card">
        <div className="buttonRow">
          <button className="primary big" onClick={save}>Save all settings</button>
          <button className="secondary" onClick={async () => {
            const result = await props.api('/api/settings/export');
            downloadJson('ytstudio-settings.json', result.settings);
          }}>Export settings JSON</button>
          <button className="ghost" onClick={() => post('/api/settings/reset', {}, 'Settings reset to defaults. Channel connection kept.')}>Reset defaults</button>
        </div>
        <label>Import settings JSON<textarea value={importText} onChange={e => setImportText(e.target.value)}
          placeholder='{"dailyTime":"20:00","postsPerDay":2}' /></label>
        <button className="secondary" onClick={async () => {
          await post('/api/settings/import', { settings: JSON.parse(importText) }, 'Settings imported.');
          setImportText('');
        }}>Import settings</button>
      </section>

      <section className="card">
        <h2>Activity history</h2>
        {data.events.slice(0, 30).map(event => (
          <div key={event.id} className="activityRow">
            <Pill>{event.event.replaceAll('_', ' ')}</Pill>
            <span>{event.detail}</span><small>{fmtDate(event.createdAt)}</small>
          </div>
        ))}
      </section>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
