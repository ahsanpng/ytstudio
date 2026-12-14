import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { upload as blobUpload } from '@vercel/blob/client';
import './styles.css';

const VIEWS = [
  ['today', 'Today'], ['ideas', 'Idea Lab'], ['script', 'Script Room'], ['board', 'Board'],
  ['publish', 'Publish'], ['watcher', 'Watcher'], ['calendar', 'Calendar'], ['insights', 'Insights'],
  ['setup', 'Setup'], ['control', 'Control']
];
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

function App() {
  const params = new URLSearchParams(location.search);
  const [view, setView] = useState(params.get('view') || 'today');
  const [data, setData] = useState(null);
  const [health, setHealth] = useState(null);
  const [token, setToken] = useState(sessionStorage.getItem('ytstudio-token') || '');
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
    const [error, setError] = useState(params.get('youtube_error') || '');
  const [toast, setToast] = useState(params.get('youtube') === 'connected' ? 'YouTube channel connected.' : '');
  const [palette, setPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [selectedPipelineId, setSelectedPipelineId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [bulkIds, setBulkIds] = useState([]);
  const [busy, setBusy] = useState(false);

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
      if (!dashboard) { setData(null); return; }
      setData(dashboard);
      setSelectedPipelineId(current => current || dashboard.pipeline[0]?.id || '');
      setSelectedVideoId(current => current || dashboard.videos[0]?.id || '');
    } catch (err) { setError(err.message); }
  }, [api, token]);

  useEffect(() => { load(); }, [load]);
  // Gentle live refresh keeps setup, activity, and upload status current.
  useEffect(() => {
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    const onKey = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setPalette(open => !open);
      }
      if (event.key === 'Escape') setPalette(false);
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

  if (!data) {
    if (error && !/Log in/.test(error) && health) {
      return <main className="loading"><h1>Shorts Factory</h1><p>{error}</p>
        <button className="primary" onClick={() => { setError(''); load(); }}>Try again</button></main>;
    }
    return (
      <main className="loginPage">
        <section className="loginCard">
          <p className="eyebrow">SHORTS FACTORY</p>
          <h1>Your channel.<br />Your controls.</h1>
          <p>{authMode === 'signup' ? 'Create your account. Your videos, channel, and secrets stay private to you.' : 'Log in to your creator workspace.'}</p>
          {error && !/Log in to continue/.test(error) && <div className="alert bad">{error}</div>}
          <form onSubmit={async event => {
            event.preventDefault();
            try {
              const result = await api(`/api/auth/${authMode}`, { method: 'POST', body: JSON.stringify(authForm) });
              sessionStorage.setItem('ytstudio-token', result.token);
              setToken(result.token); setError('');
              setToast(authMode === 'signup' ? 'Account created. Welcome to your factory.' : 'Welcome back.');
            } catch (err) { setError(err.message); }
          }}>
            {authMode === 'signup' && (
              <label>Your name<input value={authForm.name} onChange={e => setAuthForm({ ...authForm, name: e.target.value })} autoFocus /></label>
            )}
            <label>Email<input type="email" value={authForm.email} onChange={e => setAuthForm({ ...authForm, email: e.target.value })} /></label>
            <label>Password<input type="password" value={authForm.password} onChange={e => setAuthForm({ ...authForm, password: e.target.value })} /></label>
            <button className="primary big">{authMode === 'signup' ? 'Create account' : 'Log in'}</button>
          </form>
          <button className="ghost" onClick={() => setAuthMode(authMode === 'signup' ? 'login' : 'signup')}>
            {authMode === 'signup' ? 'Already have an account? Log in' : 'New here? Create an account'}
          </button>
          <p className="muted">No admin panel. Every user gets their own workspace, channel connection, and secrets.</p>
        </section>
      </main>
    );
  }

  const shared = {
    data, api, act, post, put, setView, setToast, setError, busy, load, token,
    selectedPipelineId, setSelectedPipelineId, selectedVideoId, setSelectedVideoId,
    bulkIds, setBulkIds
  };
  const paletteItems = [
    ...VIEWS.map(([id, label]) => ({ label, hint: 'Open view', run: () => setView(id) })),
    ...data.pipeline.slice(0, 30).map(item => ({
      label: item.title, hint: `Idea · ${stageLabel(item.stage)}`,
      run: () => { setSelectedPipelineId(item.id); setView('script'); }
    })),
    ...data.videos.map(video => ({
      label: video.title, hint: `Video · ${video.status}`,
      run: () => { setSelectedVideoId(video.id); setView('publish'); }
    }))
  ].filter(item => item.label.toLowerCase().includes(paletteQuery.toLowerCase())).slice(0, 12);

  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand" onClick={() => setView('today')}>
          <span className="brandMark">▶</span>
          <span><strong>Shorts Factory</strong><small>History + Science · English</small></span>
        </button>
        <nav className="topNav">
          {VIEWS.map(([id, label]) => (
            <button key={id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>{label}</button>
          ))}
        </nav>
        <div className="topActions">
          <button className="ghost" onClick={() => setPalette(true)}>Search <kbd>Ctrl K</kbd></button>
          <Pill tone={data.youtubeConnection ? 'good' : 'warn'}>
            {data.youtubeConnection ? data.youtubeConnection.channelTitle : 'Channel not connected'}
          </Pill>
          <span className="userChip">{data.system.user?.name}</span>
          <button className="ghost" onClick={async () => {
            await api('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => null);
            sessionStorage.removeItem('ytstudio-token'); setToken(''); setData(null);
          }}>Log out</button>
        </div>
      </header>

      {data.system.warnings.length > 0 && (
        <div className="systemStrip">
          <strong>Setup needs attention:</strong> {data.system.warnings.join(' ')}
          <button onClick={() => setView('setup')}>Fix in Setup</button>
        </div>
      )}
      {error && <div className="alert bad floating">{error}<button onClick={() => setError('')}>×</button></div>}
      {toast && <div className="alert good floating">{toast}<button onClick={() => setToast('')}>×</button></div>}

      <main className="page">
        {view === 'today' && <Today {...shared} />}
        {view === 'ideas' && <IdeaLab {...shared} />}
        {view === 'script' && <ScriptRoom {...shared} />}
        {view === 'board' && <Board {...shared} />}
        {view === 'publish' && <Publish {...shared} />}
        {view === 'watcher' && <Watcher {...shared} />}
        {view === 'calendar' && <Calendar {...shared} />}
        {view === 'insights' && <Insights {...shared} />}
        {view === 'setup' && <Setup {...shared} />}
        {view === 'control' && <Control {...shared} />}
      </main>

      <nav className="bottomNav">
        {VIEWS.map(([id, label]) => (
          <button key={id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>{label}</button>
        ))}
      </nav>

      {palette && (
        <div className="overlay" onClick={() => setPalette(false)}>
          <section className="palette" onClick={e => e.stopPropagation()}>
            <input autoFocus placeholder="Search views, ideas, videos…" value={paletteQuery}
              onChange={e => setPaletteQuery(e.target.value)} />
            {paletteItems.map((item, index) => (
              <button key={index} onClick={() => { item.run(); setPalette(false); setPaletteQuery(''); }}>
                <span>{item.label}</span><small>{item.hint}</small>
              </button>
            ))}
            {!paletteItems.length && <p className="muted">No matches.</p>}
          </section>
        </div>
      )}
    </div>
  );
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
            <button className="secondary big" onClick={() => setView('publish')}>Bulk add videos</button>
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
          <div className="cardHead"><h2>Strongest ideas</h2><button className="ghost" onClick={() => setView('ideas')}>Open Idea Lab</button></div>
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
          <button className="secondary" onClick={() => setView('watcher')}>Open Source Watcher</button>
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

function IdeaLab({ data, post, setView, setSelectedPipelineId, setToast }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [format, setFormat] = useState('All');
  const [topic, setTopic] = useState('');
  const [variations, setVariations] = useState([]);
  const [form, setForm] = useState({ title: '', hook: '', category: 'Science', format: 'Why?' });
  const categories = data.settings.contentCategories?.length ? data.settings.contentCategories : ['History', 'Science', 'Space', 'Human Body', 'Earth', 'Inventions', 'Mysteries'];
  const formats = data.settings.contentFormats?.length ? data.settings.contentFormats : ['Why?', 'X vs Y', 'What happened?', 'Number shock', 'Myth check'];
  const ideas = data.pipeline
    .filter(item => (category === 'All' || item.category === category) && (format === 'All' || item.format === format))
    .filter(item => `${item.title} ${item.hook}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.scores.overall - a.scores.overall);
  const addIdea = async idea => {
    const result = await post('/api/pipeline', idea, 'Idea added to the factory.');
    setSelectedPipelineId(result.item.id);
  };
  return (
    <>
      <PageHead eyebrow="IDEA LAB" title="Find the next scroll-stopper" text="Scores are transparent heuristics for curiosity, clarity, visuals, and fact risk — not audience predictions." />
      <section className="grid2">
        <article className="card">
          <h2>Topic variation generator</h2>
          <p className="muted">Deterministic templates, clearly labelled. Fact-check every claim in two sources before scripting.</p>
          <label>Topic<input value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. sharks are older than trees" /></label>
          <div className="formGrid">
            <label>Category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
            <label>Format<select value={form.format} onChange={e => setForm({ ...form, format: e.target.value })}>{formats.map(f => <option key={f}>{f}</option>)}</select></label>
          </div>
          <button className="primary" onClick={async () => {
            const result = await post('/api/ideas/variations', { topic, category: form.category, format: form.format });
            setVariations(result.variations);
          }}>Generate variations</button>
          {variations.map(variation => (
            <div key={variation.id} className="variation">
              <span className="scoreBadge">{variation.scores.overall}</span>
              <div><strong>{variation.title}</strong><small>{variation.hook}</small><small>{variation.source}</small></div>
              <button className="secondary" onClick={() => addIdea(variation)}>Add</button>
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
          <select value={category} onChange={e => setCategory(e.target.value)}><option>All</option>{categories.map(c => <option key={c}>{c}</option>)}</select>
          <select value={format} onChange={e => setFormat(e.target.value)}><option>All</option>{formats.map(f => <option key={f}>{f}</option>)}</select>
          <Pill>{ideas.length} ideas</Pill>
        </div>
        <div className="ideaGrid">
          {ideas.map(item => (
            <article key={item.id} className="ideaCard">
              <div className="cardHead"><Pill>{item.category}</Pill><span className="scoreBadge">{item.scores.overall}</span></div>
              <h3>{item.title}</h3><p>{item.hook}</p>
              <Bar label="Curiosity" value={item.scores.curiosity} />
              <Bar label="Clarity" value={item.scores.clarity} tone="lime" />
              <Bar label="Visuals" value={item.scores.visualPotential} tone="ink" />
              <Bar label="Fact risk" value={item.scores.factRisk} tone="warnBar" />
              <div className="buttonRow">
                <button className="primary" onClick={() => { setSelectedPipelineId(item.id); setView('script'); }}>Open in Script Room</button>
                <button className="secondary" onClick={() => post(`/api/pipeline/${item.id}/to-draft`, {}, 'Draft created in Publish Control.')}>Create draft</button>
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
      <PageHead eyebrow="SCRIPT ROOM" title="Write it tight. Prove it twice." text="1080×1920 · 30fps · 20-30 seconds · hook in the first second · word-by-word captions · about -14 LUFS." />
      <section className="scriptLayout">
        <article className="card">
          <label>Production item
            <select value={item.id} onChange={e => setSelectedPipelineId(e.target.value)}>
              {data.pipeline.map(p => <option key={p.id} value={p.id}>{p.dayNumber}. {p.title}</option>)}
            </select>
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
            <label>Target seconds<input type="number" min="20" max="30" value={form.targetSeconds} onChange={e => setForm({ ...form, targetSeconds: Number(e.target.value) })} /></label>
          </div>
          <label>Visual notes<textarea value={form.visualNotes} onChange={e => setForm({ ...form, visualNotes: e.target.value })} /></label>
          <div className="buttonRow">
            <button className="primary" onClick={save}>Save script</button>
            <button className="secondary" onClick={async () => { await save(); setView('board'); }}>Save and open Board</button>
            <button className="ghost" onClick={() => post(`/api/pipeline/${item.id}/to-draft`, {}, 'Draft created in Publish Control.')}>Create publish draft</button>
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
      <PageHead eyebrow="PRODUCTION BOARD" title="Every Short, stage by stage" text="Drag a card or use the arrows. Checklist progress shows what is blocking each item." />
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
                      <label key={key}>
                        <input type="checkbox" checked={Boolean(done)}
                          onChange={e => put(`/api/pipeline/${item.id}/production`, {
                            checklist: { ...item.checklist, [key]: e.target.checked }
                          }, 'Checklist updated.')} />
                        {key}
                      </label>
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

function PageHead({ eyebrow, title, text }) {
  return <section className="pageHead"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{text}</p></section>;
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
      <label className="inlineCheck"><input type="checkbox" checked={Boolean(form.originalAngleConfirmed)}
        onChange={e => set('originalAngleConfirmed', e.target.checked)} />
        New angle and presentation confirmed: topic/facts only; original script, visuals, voice, music, captions, thumbnail, and metadata.</label>
      <label className="inlineCheck"><input type="checkbox" checked={Boolean(form.independentFactCheckConfirmed)}
        onChange={e => set('independentFactCheckConfirmed', e.target.checked)} />
        Facts checked from independent reliable sources, not only the source creator.</label>
      <div className="buttonRow">
        <button className="primary" onClick={onRun}>Run copyright check</button>
        <button className="secondary" onClick={() => onSaveAssets(form)}>Save licence record + rerun</button>
      </div>

      {claim && (
        <div className="claimBox">
          <h4>YouTube claim / Content ID status</h4>
          <p className="muted">After upload this starts as “not checked”. Do not treat it as cleared until YouTube Studio/API reports the status.</p>
          <div className="formGrid">
            <label>Status<select value={claimForm.status}
              onChange={e => setClaimForm({ ...claimForm, status: e.target.value })}>
              <option value="not_checked">Not checked</option>
              <option value="no_claim_reported">No claim reported by YouTube</option>
              <option value="claim_reported">Claim reported</option>
              <option value="blocked">Blocked</option>
              <option value="disputed">Disputed</option>
              <option value="released">Released</option>
            </select></label>
            <label>Detail<input value={claimForm.detail}
              onChange={e => setClaimForm({ ...claimForm, detail: e.target.value })}
              placeholder="Studio/API detail, claimant, or dispute note" /></label>
          </div>
          <button className="secondary" onClick={() => onSaveClaim(claimForm)}>Save claim status</button>
          {claim.checkedAt && <small> Last updated {fmtDate(claim.checkedAt)}</small>}
        </div>
      )}

      {(history || []).length > 1 && (
        <details><summary>Copyright history ({history.length})</summary>
          {[...history].reverse().map((entry, index) => (
            <div className="activityRow" key={index}>
              <Pill tone={entry.level === 'low' ? 'good' : entry.level === 'medium' ? 'warn' : 'bad'}>
                {entry.level} {entry.score}/100</Pill>
              <span>{entry.provider?.status || 'local'} · {entry.findings?.length || 0} findings</span>
              <small>{fmtDate(entry.checkedAt)}</small>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}


function Publish(props) {
  const { data, post, put, act, api, selectedVideoId, setSelectedVideoId, bulkIds, setBulkIds, setToast, token } = props;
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
  if (!video || !form) return <p className="muted">No videos yet. Bulk import below or create a draft from Idea Lab.</p>;

  const toggleBulk = id => setBulkIds(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);
  const bulkAction = async (action, label) => {
    if (!bulkIds.length) return setToast('Select at least one video first.');
    if (action === 'delete' && !confirm(`Delete ${bulkIds.length} selected video(s)?`)) return;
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

  return (
    <>
      <PageHead eyebrow="PUBLISH CONTROL" title="Bulk queue. One approval. Automatic posting."
        text="Add bulk videos → preview the exact schedule → approve → the system posts automatically at each slot after channel, test, and storage setup." />
      <section className="publishLayout">
        <div>
          <article className="card">
            <div className="cardHead">
              <h2>Queue ({data.videos.length})</h2>
              <div className="buttonRow">
                <button className="ghost" onClick={() => setBulkIds(data.videos.map(v => v.id))}>Select all</button>
                <button className="ghost" onClick={() => setBulkIds([])}>Select none</button>
              </div>
            </div>
            <div className="bulkBar">
              <Pill>{bulkIds.length} selected</Pill>
              <button className="secondary" onClick={() => bulkAction('approve_schedule', 'Selected drafts approved and scheduled.')}>Approve + schedule</button>
              <button className="secondary" onClick={() => bulkAction('approve', 'Selected drafts approved.')}>Approve only</button>
              <button className="ghost" onClick={() => bulkAction('back_to_draft', 'Moved back to draft.')}>Move to draft</button>
              <button className="ghost" onClick={() => bulkAction('retry_failed', 'Safe failures re-queued. Uncertain uploads were not retried.')}>Retry safe failures</button>
              <button className="danger" onClick={() => bulkAction('delete', 'Selected videos deleted.')}>Delete</button>
              <button className="ghost" onClick={async () => {
                const result = await post('/api/videos/export', { ids: bulkIds.length ? bulkIds : undefined });
                downloadJson('ytstudio-metadata-pack.json', result.pack);
                setToast('Metadata pack downloaded.');
              }}>Export metadata JSON</button>
            </div>
            {data.videos.map(item => (
              <div key={item.id} className={`queueRow ${item.id === video.id ? 'selected' : ''}`}>
                <input type="checkbox" checked={bulkIds.includes(item.id)} onChange={() => toggleBulk(item.id)} />
                <button className="queueMain" onClick={() => setSelectedVideoId(item.id)}>
                  <strong>{item.title}</strong>
                  <small>{item.status} · {fmtDate(item.publishAt)} · quality {item.quality.score}/100{item.fileUrl || item.blobUrl ? ' · file stored' : item.fileName ? ' · file named, not stored' : ' · no file'}</small>
                </button>
                <Pill tone={item.status === 'needs_check' || item.status === 'failed' ? 'bad' : item.status === 'scheduled' ? 'good' : ''}>{item.status}</Pill>
              </div>
            ))}
          </article>

          <article className="card">
            <h2>Bulk add videos</h2>
            <p className="muted">Paste CSV or JSON. Columns: title, description, tags, fileName, fileUrl, publishAt. Limit 200 rows. Validate before saving.</p>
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
            <label>Or select many video files
              <input type="file" multiple accept="video/mp4,video/quicktime,video/webm"
                onChange={e => setFileRows([...e.target.files].map(file => ({
                  title: file.name.replace(/\.[^.]+$/, '').replaceAll('-', ' ').replaceAll('_', ' '),
                  description: '#Shorts #HistoryFacts #ScienceFacts', tags: ['history facts', 'science facts', 'shorts'],
                  fileName: file.name
                })))} />
            </label>
            {fileRows.length > 0 && (
              <>
                <p className="muted">{fileRows.length} file(s) selected. Names become draft titles. Files themselves need Blob storage or file URLs for scheduled posting; browser selections do not survive tab close.</p>
                <button className="primary" onClick={async () => {
                  const result = await post('/api/videos/import', { rows: fileRows }, 'File drafts created.');
                  setImportResults(result.results); setFileRows([]);
                }}>Create drafts from files</button>
              </>
            )}
          </article>

          <article className="card">
            <h2>Auto-schedule selected</h2>
            <div className="formGrid">
              <label>Start date<input type="date" value={rules.startDate} onChange={e => setRules({ ...rules, startDate: e.target.value })} /></label>
              <label>Daily time ({data.settings.timezone})<input type="time" value={rules.dailyTime} onChange={e => setRules({ ...rules, dailyTime: e.target.value })} /></label>
              <label>Posts per day<input type="number" min="1" max="6" value={rules.postsPerDay} onChange={e => setRules({ ...rules, postsPerDay: Number(e.target.value) })} /></label>
              <label>Spacing hours<input type="number" min="1" max="12" value={rules.spacingHours} onChange={e => setRules({ ...rules, spacingHours: Number(e.target.value) })} /></label>
              <label className="inlineCheck"><input type="checkbox" checked={rules.shuffle} onChange={e => setRules({ ...rules, shuffle: e.target.checked })} /> Shuffle order</label>
              <label className="inlineCheck"><input type="checkbox" checked={approveConfirm} onChange={e => setApproveConfirm(e.target.checked)} /> I approve these exact videos and metadata</label>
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
                await post('/api/videos/auto-schedule', { ids: bulkIds, rules, approve: approveConfirm }, 'Bulk schedule saved. Cron will post due items automatically.');
                setPreview([]);
              }}>Confirm auto-schedule</button>
            </div>
            {preview.map(item => <div key={item.id} className="importOk">{item.label} — {item.title}</div>)}
          </article>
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
            <div className="cardHead"><h2>Edit metadata</h2><Ring value={video.quality.score} label="quality" /></div>
            {video.quality.checks.map(check => (
              <div key={check.label} className="missionRow"><span className={check.pass ? 'check done' : 'check'}>{check.pass ? '✓' : ''}</span>{check.label}</div>
            ))}
            <label>Title<input value={form.title} maxLength="100" onChange={e => setForm({ ...form, title: e.target.value })} /></label>
            <label>Description<textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
            <label>Tags (comma separated)<input value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} /></label>
            <label>Cover text<input value={form.thumbnailText || ''} onChange={e => setForm({ ...form, thumbnailText: e.target.value })} /></label>
            <label>Accessible file URL (HTTPS)<input value={form.fileUrl || ''} onChange={e => setForm({ ...form, fileUrl: e.target.value })} placeholder="https://…/video.mp4" /></label>
            <div className="buttonRow">
              <button className="primary" onClick={() => put(`/api/videos/${video.id}`, {
                ...form, tags: form.tags.split(',').map(t => t.trim()).filter(Boolean)
              }, 'Metadata saved.')}>Save metadata</button>
              <button className="secondary" onClick={() => put(`/api/videos/${video.id}/file`, {
                fileName: form.fileName, fileUrl: form.fileUrl
              }, 'File URL saved and checked.')}>Save file URL</button>
            </div>
            <label>Attach video file{data.system.storage.blobConfigured ? ' (stored in Vercel Blob)' : ' (immediate upload only until Blob is configured)'}
              <input type="file" accept="video/mp4,video/quicktime,video/webm" onChange={e => attachFile(e.target.files[0])} />
            </label>
            {video.error && <div className="alert bad">{video.error}</div>}
            <div className="gateBox">
              <strong>Upload gate</strong>
              <p>Approved exact video + connected channel + private test passed + durable file. Uncertain result becomes needs_check; never blind-retry.</p>
            </div>
            <CopyrightPanel title="Publish copyright gate" report={video.copyrightReport}
              history={video.copyrightHistory} assets={video.copyrightAssets}
              providerConfigured={data.system.watcher.copyrightProvider}
              claim={{ status: video.youtubeClaimStatus, detail: video.youtubeClaimDetail, checkedAt: video.youtubeClaimCheckedAt }}
              onRun={() => post(`/api/videos/${video.id}/copyright-check`, {}, 'Copyright check completed.')}
              onSaveAssets={assets => put(`/api/videos/${video.id}/copyright-assets`, { copyrightAssets: assets }, 'Licence record saved and copyright check rerun.')}
              onSaveClaim={claim => put(`/api/videos/${video.id}/youtube-claim`, claim, 'YouTube claim status saved.')} />
            <div className="buttonRow">
              <button className="secondary" onClick={() => post(`/api/videos/${video.id}/approve`, {
                copyrightOverrideAcknowledgement: ['high', 'blocked'].includes(video.copyrightReport?.level)
                  ? confirm(`Copyright risk is ${video.copyrightReport.score}/100 (${video.copyrightReport.level}). Override only if you reviewed every finding. Continue?`)
                  : undefined
              }, 'Approved and scheduled privately.')}>Approve + schedule</button>
              <button className="ghost" onClick={() => post(`/api/videos/${video.id}/back-to-draft`, {}, 'Moved back to draft.')}>Back to draft</button>
              <button className="ghost" onClick={() => post(`/api/videos/${video.id}/duplicate`, {}, 'Draft duplicated.')}>Duplicate</button>
              <button className="danger" onClick={() => { if (confirm('Delete this video?')) act(`/api/videos/${video.id}`, { method: 'DELETE' }, 'Video deleted.'); }}>Delete</button>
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
            }}>Upload now (gated)</button>
          </article>
        </aside>
      </section>
    </>
  );
}


function Watcher(props) {
  const { data, post, put, act, api, setToast, setView } = props;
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
    if (editingId) await put(`/api/sources/${editingId}`, body, 'Source account updated.');
    else await post('/api/sources', body, 'Source account added.');
    setForm(emptySource); setEditingId('');
  };
  const platformHelp = {
    youtube: 'Channel ID (UC...) works with RSS. Handle lookup needs YOUTUBE_API_KEY.',
    instagram: 'Use the Instagram professional account ID connected to your Meta app. Public third-party handles cannot be monitored without authorization.',
    facebook: 'Use a Facebook Page ID you manage. Public third-party pages cannot be monitored without authorization.',
    tiktok: 'Authorized account videos need TikTok Login Kit/Display API token. Third-party monitoring needs Research API approval.'
  };
  return (
    <>
      <PageHead eyebrow="SOURCE WATCHER + AI VIDEO FACTORY" title="Posts in. Original Shorts out."
        text="Use third-party accounts for topic discovery and inspiration only. Extract topic/facts, then create a new angle with original script, visuals, voice, music, captions, thumbnail, and metadata. Never download, reuse, or closely recreate source footage, images, music, script, thumbnail, or distinctive presentation." />
      <section className="bento watcherStats">
        <article className="card center"><Ring value={Math.min(100, data.watcher.enabledSources * 25)} label="active sources" />
          <p><strong>{data.watcher.sources}</strong> sources · {data.watcher.posts} posts fetched</p></article>
        <article className="card"><h2>AI jobs</h2>
          {Object.entries(data.watcher.byStage).length
            ? Object.entries(data.watcher.byStage).map(([stage, count]) => (
              <Bar key={stage} label={stage.replaceAll('_', ' ')} value={count} max={Math.max(5, count)} tone="lime" />))
            : <p className="muted">No AI jobs yet. Import a post URL to test the factory.</p>}
        </article>
        <article className="card"><h2>Next check</h2>
          <p className="bigStat">{data.watcher.nextCheckAt ? fmtDate(data.watcher.nextCheckAt) : 'Not scheduled'}</p>
          <p className="muted">{data.watcher.rendered} rendered · {data.watcher.queuedForRender} waiting for render</p>
          <button className="secondary" onClick={() => post('/api/sources/check-all', {}, 'All enabled sources checked.')}>Check all sources now</button>
        </article>
        <article className="card"><h2>Blockers</h2>
          {data.watcher.blockers.length
            ? data.watcher.blockers.map((blocker, index) => <div className="blocker" key={index}><small>{blocker}</small></div>)
            : <p className="muted">No watcher blockers recorded.</p>}
          <button className="ghost" onClick={() => setView('setup')}>Open Setup readiness</button>
        </article>
      </section>

      <section className="grid2">
        <article className="card">
          <h2>{editingId ? 'Edit source account' : 'Add third-party source account'}</h2>
          <p className="muted">Official API/RSS/oEmbed or manual URL import only. No scraping or access-control bypass. Where platform rules require authorization, use manual import or an authorized account.</p>
          <form onSubmit={saveSource}>
            <div className="formGrid">
              <label>Platform<select value={form.platform} onChange={e => set('platform', e.target.value)}>
                <option value="tiktok">TikTok</option><option value="youtube">YouTube</option>
                <option value="instagram">Instagram</option><option value="facebook">Facebook</option>
              </select></label>
              <label>Name<input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Reference account" /></label>
              <label>Handle<input value={form.handle} onChange={e => set('handle', e.target.value)} placeholder="@handle" /></label>
              <label>Account / channel / page ID<input value={form.accountId} onChange={e => set('accountId', e.target.value)} /></label>
              <label>Profile URL<input value={form.profileUrl} onChange={e => set('profileUrl', e.target.value)} placeholder="https://…" /></label>
              <label>Check every minutes<input type="number" min="15" value={form.checkIntervalMinutes}
                onChange={e => set('checkIntervalMinutes', Number(e.target.value))} /></label>
              <label>Max posts / check<input type="number" min="1" max="50" value={form.maxPostsPerCheck}
                onChange={e => set('maxPostsPerCheck', Number(e.target.value))} /></label>
              <label>Include keywords<input value={form.includeKeywords} onChange={e => set('includeKeywords', e.target.value)} placeholder="history, science" /></label>
              <label>Exclude keywords<input value={form.excludeKeywords} onChange={e => set('excludeKeywords', e.target.value)} placeholder="giveaway, sponsored" /></label>
            </div>
            <p className="muted">{platformHelp[form.platform]}</p>
            <label className="inlineCheck"><input type="checkbox" checked={form.enabled} onChange={e => set('enabled', e.target.checked)} /> Enabled</label>
            <label className="inlineCheck"><input type="checkbox" checked={form.autoCreateDraft} onChange={e => set('autoCreateDraft', e.target.checked)} /> Auto-create AI job/draft</label>
            <label className="inlineCheck"><input type="checkbox" checked={form.autoApprove} onChange={e => set('autoApprove', e.target.checked)} /> Auto-approve after render + fact-check + low copyright-risk gates</label>
            <div className="buttonRow">
              <button className="primary">{editingId ? 'Save source' : 'Add source'}</button>
              {editingId && <button type="button" className="ghost" onClick={() => { setEditingId(''); setForm(emptySource); }}>Cancel edit</button>}
            </div>
          </form>
        </article>

        <article className="card">
          <h2>Manual post URL import</h2>
          <p className="muted">Works for TikTok, YouTube, Instagram, and Facebook links even when account monitoring needs authorization. Import metadata/topic only; do not download or reuse the source media. Paste one URL per line.</p>
          <label>Attach to source (optional)<select value={importSourceId} onChange={e => setImportSourceId(e.target.value)}>
            <option value="">No source account</option>
            {sources.map(source => <option key={source.id} value={source.id}>{source.platform} · {source.name || source.handle}</option>)}
          </select></label>
          <label>Post URLs<textarea rows="7" value={urls} onChange={e => setUrls(e.target.value)}
            placeholder={'https://www.youtube.com/watch?v=…\nhttps://www.tiktok.com/@name/video/…\nhttps://www.instagram.com/reel/…\nhttps://www.facebook.com/…/posts/…'} /></label>
          <button className="primary" onClick={async () => {
            const result = await post('/api/source-posts/import',
              { urls, sourceId: importSourceId || undefined, autoCreateDraft: true },
              'Post URLs imported into the AI factory.');
            if (result.warnings?.length) setToast(result.warnings[0]);
            if (result.errors?.length) setToast(`${result.imported} imported. ${result.errors.length} URL error(s): ${result.errors[0].error}`);
            setUrls('');
          }}>Import posts + create AI jobs</button>
        </article>
      </section>

      <section className="card">
        <div className="cardHead"><h2>Source accounts</h2><Pill>{sources.length} total</Pill></div>
        {!sources.length && <p className="muted">No sources yet. Add an account above or import post URLs manually.</p>}
        <div className="sourceGrid">
          {sources.map(source => (
            <article className="sourceCard" key={source.id}>
              <div className="cardHead"><strong>{source.name || source.handle || source.accountId}</strong>
                <Pill tone={source.enabled ? 'good' : 'warn'}>{source.platform} · {source.enabled ? 'enabled' : 'paused'}</Pill></div>
              <small>{source.handle ? `@${source.handle}` : ''} {source.accountId} · every {source.checkIntervalMinutes} min · max {source.maxPostsPerCheck}</small>
              <small>Last: {source.lastCheckedAt ? fmtDate(source.lastCheckedAt) : 'never'} · Next: {source.nextCheckAt ? fmtDate(source.nextCheckAt) : 'not scheduled'}</small>
              {source.lastError && <div className="alert bad">{source.lastError}</div>}
              <div className="buttonRow">
                <button className="secondary" onClick={() => post(`/api/sources/${source.id}/check`, {}, 'Source checked.')}>Check now</button>
                <button className="ghost" onClick={() => {
                  setEditingId(source.id);
                  setForm({ ...source, includeKeywords: (source.includeKeywords || []).join(', '),
                    excludeKeywords: (source.excludeKeywords || []).join(', ') });
                  scrollTo({ top: 0, behavior: 'smooth' });
                }}>Edit</button>
                <button className="ghost" onClick={() => put(`/api/sources/${source.id}`,
                  { ...source, enabled: !source.enabled }, source.enabled ? 'Source paused.' : 'Source enabled.')}>
                  {source.enabled ? 'Pause' : 'Enable'}</button>
                <button className="danger" onClick={async () => {
                  if (confirm('Delete this source account? Fetched posts and jobs stay in your workspace.')) {
                    await act(`/api/sources/${source.id}`, { method: 'DELETE', body: '{}' }, 'Source deleted.');
                  }
                }}>Delete</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="grid2">
        <article className="card">
          <div className="cardHead"><h2>Fetched posts</h2><Pill>{posts.length}</Pill></div>
          {!posts.length && <p className="muted">Fetched posts will appear here with duplicate protection.</p>}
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
                      const result = await post(`/api/source-posts/${postItem.id}/create-job`, { generate: true }, 'AI job created.');
                      setSelectedJobId(result.job.id);
                    }}>Create / open AI job</button>
                    <button className="danger" onClick={async () => {
                      if (confirm('Delete this fetched post record?')) {
                        await act(`/api/source-posts/${postItem.id}`, { method: 'DELETE', body: '{}' }, 'Post deleted.');
                      }
                    }}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </article>

        <article className="card">
          <div className="cardHead"><h2>AI jobs</h2><Pill>{jobs.length}</Pill></div>
          {!jobs.length && <p className="muted">AI jobs will show script, scenes, render status, and approval gates here.</p>}
          <div className="jobList">
            {jobs.slice(0, 30).map(job => (
              <button key={job.id} className={`jobRow ${selectedJob?.id === job.id ? 'selected' : ''}`}
                onClick={() => setSelectedJobId(job.id)}>
                <span><strong>{job.package?.title || posts.find(p => p.id === job.sourcePostId)?.title || 'AI job'}</strong>
                  <small>{job.platform} · {job.package?.generatedBy || 'not generated'} · copyright {job.copyrightReport ? `${job.copyrightReport.level} ${job.copyrightReport.score}/100` : 'not checked'} · {job.renderDetail || job.error || ''}</small></span>
                <Pill tone={['failed', 'needs_check'].includes(job.stage) ? 'bad' : job.stage === 'scheduled' ? 'good' : 'warn'}>
                  {job.stage.replaceAll('_', ' ')}</Pill>
              </button>
            ))}
          </div>
        </article>
      </section>

      {selectedJob && (
        <section className="card jobDetail">
          <div className="cardHead">
            <div><p className="eyebrow">AI JOB · {selectedJob.platform.toUpperCase()}</p>
              <h2>{selectedJob.package?.title || selectedPost?.title || 'Generate the package'}</h2></div>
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
              <details><summary>Caption SRT</summary><pre className="envBox">{selectedJob.package.captionSrt}</pre></details>
            </>
          ) : <p className="muted">No package yet. Generate with your configured AI provider, or use the clearly labelled local template draft.</p>}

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
              <h3>Render</h3>
              <p className="muted">External render worker creates the MP4. Without one, this job honestly stops at render queued; attach a rendered file URL manually.</p>
              <label>Rendered MP4 URL<input value={fileUrl} onChange={e => setFileUrl(e.target.value)} placeholder="https://…/short.mp4" /></label>
              <div className="buttonRow">
                <button className="secondary" onClick={async () => {
                  await post(`/api/ai-jobs/${selectedJob.id}/attach-file`, { fileUrl }, 'Rendered file attached and draft created.');
                  setFileUrl('');
                }}>Attach rendered file</button>
                <button className="ghost" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/poll-render`, {}, 'Render status checked.')}>Poll render worker</button>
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
            <button className="primary" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/generate`, {}, 'Package generated.')}>
              {selectedJob.package ? 'Regenerate package' : 'Generate package'}</button>
            <button className="secondary" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/render`, {}, 'Sent to render worker.')}>Send to render worker</button>
            <button className="secondary" onClick={async () => {
              const result = await api(`/api/ai-jobs/${selectedJob.id}/package`);
              downloadJson(`ai-job-${selectedJob.id}-package.json`, result.package);
              setToast('Production package downloaded.');
            }}>Download production package</button>
            <button className="secondary" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/create-draft`, {}, 'Draft created in Publish Control.')}>Create publish draft</button>
            <button className="primary" onClick={() => post(`/api/ai-jobs/${selectedJob.id}/approve`, {
              schedule: true,
              copyrightOverrideAcknowledgement: ['high', 'blocked'].includes(selectedJob.copyrightReport?.level)
                ? confirm(`Copyright risk is ${selectedJob.copyrightReport.score}/100 (${selectedJob.copyrightReport.level}). Override only if you reviewed every finding. Continue?`)
                : undefined
            }, 'Approved and scheduled.')}>Approve + schedule</button>
            <button className="ghost" onClick={() => setView('publish')}>Open Publish Control</button>
          </div>
          <details><summary>Job history</summary>
            {(selectedJob.history || []).map((entry, index) => (
              <div className="activityRow" key={index}><Pill>{entry.stage.replaceAll('_', ' ')}</Pill>
                <span>{entry.detail}</span><small>{fmtDate(entry.at)}</small></div>
            ))}
          </details>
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
      <PageHead eyebrow="CALENDAR" title="Fourteen days of runway" text={`${data.bulk.daysCovered} days covered · ${data.bulk.emptyDaysNext14} empty days · next upload ${fmtDate(data.bulk.nextUploadAt)}.`} />
      <section className="card">
        <div className="toolbar">
          <select value={draftId} onChange={e => setDraftId(e.target.value)}>
            <option value="">First available draft</option>
            {drafts.map(v => <option key={v.id} value={v.id}>{v.title}</option>)}
          </select>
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
                  <button className="ghost" onClick={() => { setSelectedVideoId(day.videoId); setView('publish'); }}>Open video</button>
                  <input type="datetime-local" value={reschedule[day.videoId] || ''}
                    onChange={e => setReschedule({ ...reschedule, [day.videoId]: e.target.value })} />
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
      <PageHead eyebrow="INSIGHTS" title="Honest local numbers" text={data.insights.note} />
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
  return (
    <div className="secretRow">
      <div>
        <strong>{labels[secret.key] || secret.key}</strong>
        <small>{secret.configured ? `${secret.masked} · ${secret.source}` : 'Missing'}
          {secret.updatedAt ? ` · updated ${fmtDate(secret.updatedAt)}` : ''}</small>
      </div>
      <input type="password" placeholder="Paste new value (write-only)" value={value}
        onChange={e => setValue(e.target.value)} autoComplete="off" />
      <div className="buttonRow">
        <button className="secondary" onClick={async () => {
          if (!confirm(`Replace ${secret.key}? The old value cannot be shown again.`)) return;
          await put(`/api/secrets/${secret.key}`, { value, confirm: true }, `${secret.key} saved. It will not be shown again.`);
          setValue('');
        }}>Save</button>
        <button className="ghost" onClick={async () => {
          const result = await post(`/api/secrets/${secret.key}/test`, value ? { value } : {});
          setToast(result.result);
        }}>Test</button>
        <button className="danger" onClick={async () => {
          if (!confirm(`Delete saved ${secret.key}?`)) return;
          await act(`/api/secrets/${secret.key}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) }, `${secret.key} deleted.`);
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
  const redirectUri = data.system.youtube.redirectUri || `${location.origin}/api/youtube/callback`;
  const loadSecrets = useCallback(async () => {
    const result = await api('/api/secrets');
    setSecrets(result.secrets);
  }, [api]);
  useEffect(() => { loadSecrets().catch(() => null); }, [loadSecrets, data]);
  const steps = [
    ['Account', true, `Signed in as ${data.system.user?.email || 'your account'}.`],
    ['Database + secrets', data.system.mongoConfigured && data.system.secretsPersistent,
      data.system.secretsPersistent ? 'MongoDB and encrypted secrets are persistent.' : 'Set MONGODB_URI + TOKEN_ENCRYPTION_KEY in Vercel once, redeploy, then manage secrets here.'],
    ['Google OAuth', data.system.youtube.ready,
      data.system.youtube.ready ? 'Google OAuth values are configured.' : `Missing: ${data.system.youtube.missing.join(', ')}.`],
    ['Connect channel', Boolean(data.youtubeConnection),
      data.youtubeConnection ? `${data.youtubeConnection.channelTitle} ${data.youtubeConnection.channelHandle}` : 'Click Connect YouTube and choose your channel.'],
    ['Storage', data.system.storage.blobConfigured,
      data.system.storage.blobConfigured ? 'Vercel Blob storage is configured.' : 'Add a Blob token below, or use accessible HTTPS file URLs.'],
    ['Private test upload', data.settings.testUploadStatus === 'passed',
      data.settings.testUploadStatus === 'passed' ? 'Test passed. Normal uploading is unlocked.' : 'Approve one private video, attach its file, and run the test.'],
    ['Source Watcher', data.system.watcher.youtubeApi || data.system.watcher.meta || data.system.watcher.tiktok,
      'Manual URL import works now. Account checks need YouTube API key, Meta token, or TikTok token for authorized accounts.'],
    ['AI provider', data.settings.aiProvider === 'template' || data.system.watcher.ai,
      data.settings.aiProvider === 'template' ? 'Local template draft mode is on. Add AI_API_KEY and choose a provider/model in Control for real AI.' : 'AI API key is configured.'],
    ['Render worker', data.system.watcher.renderWorker,
      data.system.watcher.renderWorker ? 'Render worker URL is configured.' : 'Add RENDER_WORKER_URL + secret, or attach rendered MP4 URLs manually. Vercel is not a long-running renderer.'],
    ['Copyright check', true,
      data.system.watcher.copyrightProvider
        ? 'Local checks plus external fingerprint provider are configured. This still cannot guarantee clearance.'
        : 'Local copyright checks run automatically. External fingerprint/Content ID check is not configured.'],
    ['Automation', !data.settings.automationPaused && data.settings.testUploadStatus === 'passed',
      data.settings.automationPaused ? 'Automation is paused in Control Center.' : 'Cron posts due approved videos with stored files.']
  ];
  const progress = Math.round(steps.filter(step => step[1]).length / steps.length * 100);
  const nextStep = steps.find(step => !step[1]);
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
      <PageHead eyebrow="SETUP WIZARD" title="Connect once. Post automatically."
        text="Follow the highlighted step. Secrets are write-only: saved values are encrypted and never shown again." />
      <section className="card setupHero">
        <Ring value={progress} label="setup complete" />
        <div>
          <h2>{nextStep ? `Next: ${nextStep[0]}` : 'Setup complete'}</h2>
          <p>{nextStep ? nextStep[2] : 'Your factory can post due approved videos automatically.'}</p>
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
        {steps.map(([label, done, detail], index) => (
          <article key={label} className={`card stepCard ${nextStep?.[0] === label ? 'next' : ''}`}>
            <span className={done ? 'check done' : 'check'}>{done ? '✓' : index + 1}</span>
            <div><h3>{label}</h3><p>{detail}</p></div>
          </article>
        ))}
      </section>

      <section className="grid2">
        <article className="card">
          <h2>1. Google Cloud (5 minutes)</h2>
          <ol className="stepsList">
            <li>Open <a href="https://console.cloud.google.com" target="_blank" rel="noreferrer">Google Cloud Console</a> and create or pick a project.</li>
            <li>Enable <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">YouTube Data API v3</a>.</li>
            <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Credentials</a> → Create OAuth client ID → Web application.</li>
            <li>Add this exact redirect URI:</li>
          </ol>
          <div className="copyBox"><code>{redirectUri}</code>
            <button className="secondary" onClick={() => copyText(redirectUri, setToast, 'Redirect URI copied')}>Copy</button></div>
          <ol className="stepsList" start="5">
            <li>Copy the Client ID and Client Secret into Secrets below.</li>
            <li>If Google shows “app not verified”, add your Google account as a test user in OAuth consent screen.</li>
          </ol>
          <div className="buttonRow">
            <a className="buttonLink" href="https://cloud.mongodb.com" target="_blank" rel="noreferrer">MongoDB Atlas</a>
            <a className="buttonLink" href="https://vercel.com/dashboard" target="_blank" rel="noreferrer">Vercel settings</a>
          </div>
        </article>

        <article className="card">
          <h2>2. Bootstrap values for Vercel</h2>
          <p className="muted">Only two values must start in Vercel env so secrets can persist: <code>MONGODB_URI</code> and <code>TOKEN_ENCRYPTION_KEY</code>. After redeploy, manage everything else here. Generated values are never saved automatically.</p>
          <div className="buttonRow">
            <button className="secondary" onClick={() => setGenerated({ ...generated, key: randomBase64(32) })}>Generate encryption key</button>
            <button className="secondary" onClick={() => setGenerated({ ...generated, cron: randomPassword() })}>Generate cron secret</button>
          </div>
          <pre className="envBox">{envTemplate}</pre>
          <button className="primary" onClick={() => copyText(envTemplate, setToast, 'Vercel env template copied')}>Copy env template</button>
        </article>
      </section>

      <section className="card">
        <div className="cardHead"><h2>Secrets / Connections</h2>
          <Pill tone={data.system.secretsPersistent ? 'good' : 'warn'}>
            {data.system.secretsPersistent ? 'Encrypted + persistent' : 'Temporary demo storage'}
          </Pill></div>
        <p className="muted">Environment values win over saved values. Source is shown for each secret. Audit log records name and time only, never values.</p>
        {secrets.map(secret => <SecretRow key={secret.key} secret={secret} {...props} />)}
      </section>

      <section className="grid2">
        <article className="card">
          <h2>Connected channel</h2>
          {data.youtubeConnection ? (
            <>
              <div className="channelCard">
                {data.youtubeConnection.avatarUrl && <img src={data.youtubeConnection.avatarUrl} alt="" />}
                <div><strong>{data.youtubeConnection.channelTitle}</strong>
                  <small>{data.youtubeConnection.channelHandle} · {data.youtubeConnection.subscriberCount} subscribers · {data.youtubeConnection.videoCount} videos</small></div>
              </div>
              <div className="buttonRow">
                <button className="secondary" onClick={() => post('/api/youtube/refresh', {}, 'Channel profile refreshed.')}>Refresh channel</button>
                <button className="danger" onClick={() => {
                  if (confirm('Disconnect this YouTube channel?')) post('/api/youtube/disconnect', {}, 'Channel disconnected.');
                }}>Disconnect</button>
              </div>
            </>
          ) : <p className="muted">No channel connected for your account yet. Demo channel text is replaceable and is not treated as connected.</p>}
        </article>

        <article className="card">
          <h2>Private test upload</h2>
          <p className="muted">Select an approved private video, attach the exact file, confirm, then upload. Passed is marked only after YouTube returns a video ID.</p>
          <label>Approved private video
            <select value={testVideoId} onChange={e => setTestVideoId(e.target.value)}>
              <option value="">Choose video</option>
              {approvedPrivate.map(v => <option key={v.id} value={v.id}>{v.title}</option>)}
            </select>
          </label>
          {!approvedPrivate.length && <button className="secondary" onClick={() => setView('publish')}>Approve a draft in Publish</button>}
          <label>Video file<input type="file" accept="video/mp4,video/quicktime,video/webm"
            onChange={e => setTestFile(e.target.files[0])} /></label>
          <label className="inlineCheck"><input type="checkbox" checked={testConfirm} onChange={e => setTestConfirm(e.target.checked)} />
            I confirm this exact private test upload</label>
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
        <h2>Source Watcher platform limits</h2>
        <div className="grid2">
          <div><h3>YouTube</h3><p className="muted">Channel ID uses RSS fallback. Handle lookup, duration, and statistics need YOUTUBE_API_KEY.</p></div>
          <div><h3>Instagram + Facebook</h3><p className="muted">Graph API checks Pages/IG professional accounts you manage with META_ACCESS_TOKEN. Public third-party accounts need authorization; manual URL import still works.</p></div>
          <div><h3>TikTok</h3><p className="muted">Display API checks an authorized account with TIKTOK_ACCESS_TOKEN. Third-party monitoring needs Research API approval; manual URL import still works.</p></div>
          <div><h3>AI + render</h3><p className="muted">Choose OpenAI, Gemini, or custom provider in Control and save AI_API_KEY here. Render worker receives the production package and returns an MP4 URL.</p></div>
          <div><h3>Third-party transformation rule</h3><p className="muted">Other creators’ posts are topic inspiration only. Create a new angle and original script/visuals/voice/music/captions/metadata. Never reuse or closely recreate their footage, images, music, script, thumbnail, or presentation.</p></div>
          <div><h3>Copyright provider</h3><p className="muted">Optional COPYRIGHT_PROVIDER_URL receives the candidate/source/assets/local report and returns score/findings. Without it, local checks run and the UI says external fingerprint/Content ID check is not configured.</p></div>
        </div>
        <button className="secondary" onClick={() => setView('watcher')}>Open Source Watcher</button>
      </section>

      <section className="card">
        <h2>Automation check</h2>
        <p className="muted">Last check: {fmtDate(data.settings.lastAutoCheckAt)} · {data.settings.lastAutoCheckSummary || 'Not run yet.'}</p>
        <div className="buttonRow">
          <button className="secondary" onClick={() => post('/api/dry-run', {}, 'Dry-run passed. Nothing was uploaded.')}>Run dry-run</button>
          <button className="secondary" onClick={() => post('/api/auto-check', {}, 'Auto-check completed.')}>Run auto-check</button>
          <button className="primary" onClick={() => post('/api/auto-check', { processDue: true }, 'Due queue processed safely.')}>Process due queue now</button>
        </div>
      </section>
    </>
  );
}

function Control(props) {
  const { data, put, post, act, setToast } = props;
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
    <label className="inlineCheck"><input type="checkbox" checked={Boolean(form[key])}
      onChange={e => { set(key, e.target.checked); if (warning && e.target.checked) setToast(warning); }} /> {label}</label>
  );
  return (
    <>
      <PageHead eyebrow="CONTROL CENTER" title="You manage the system" text="Every control saves to your account and changes behavior immediately. Secrets stay in Setup and are never exported." />
      <section className="grid2">
        <article className="card">
          <h2>Schedule</h2>
          <div className="formGrid">
            <label>Daily time<input type="time" value={form.dailyTime} onChange={e => set('dailyTime', e.target.value)} /></label>
            <label>Timezone<input value={form.timezone} onChange={e => set('timezone', e.target.value)} /></label>
            <label>Start date<input type="date" value={form.scheduleStartDate || ''} onChange={e => set('scheduleStartDate', e.target.value)} /></label>
            <label>Posts per day<input type="number" min="1" max="6" value={form.postsPerDay} onChange={e => set('postsPerDay', Number(e.target.value))} /></label>
            <label>Spacing hours<input type="number" min="1" max="12" value={form.spacingHours} onChange={e => set('spacingHours', Number(e.target.value))} /></label>
            <label>Max uploads / run<input type="number" min="1" max="20" value={form.maxUploadsPerRun} onChange={e => set('maxUploadsPerRun', Number(e.target.value))} /></label>
            <label>Max uploads / day<input type="number" min="1" max="50" value={form.maxUploadsPerDay} onChange={e => set('maxUploadsPerDay', Number(e.target.value))} /></label>
            <label>Retry policy<select value={form.retryPolicy} onChange={e => set('retryPolicy', e.target.value)}>
              <option value="manual">Manual only</option><option value="safe_auto">Safe auto-retry</option></select></label>
          </div>
          <div className="weekdays">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => (
              <label key={day}><input type="checkbox" checked={(form.skipWeekdays || []).includes(index)}
                onChange={e => set('skipWeekdays', e.target.checked
                  ? [...(form.skipWeekdays || []), index]
                  : (form.skipWeekdays || []).filter(d => d !== index))} /> Skip {day}</label>
            ))}
          </div>
          {toggle('shuffleOrder', 'Shuffle queue order')}
          {toggle('autoScheduleEnabled', 'Auto-scheduler enabled')}
          {toggle('automationPaused', 'Pause automation')}
          {toggle('approvalRequired', 'Approval required before upload', 'Approval stays on until you save.')}
        </article>

        <article className="card">
          <h2>Publishing defaults</h2>
          <div className="formGrid">
            <label>Category<select value={form.category} onChange={e => set('category', e.target.value)}>
              {['Education', 'Science', 'Entertainment', 'People', 'Howto', 'News', 'Sports', 'Music', 'Gaming', 'Comedy'].map(c => <option key={c}>{c}</option>)}
            </select></label>
            <label>Language<input value={form.language} onChange={e => set('language', e.target.value)} /></label>
            <label>Default privacy<select value={form.defaultPrivacy} onChange={e => set('defaultPrivacy', e.target.value)}>
              <option>private</option><option>unlisted</option><option>public</option></select></label>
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
          <h2>Production</h2>
          <label>Categories (comma separated)<input value={form.contentCategories} onChange={e => set('contentCategories', e.target.value)} /></label>
          <label>Formats (comma separated)<input value={form.contentFormats} onChange={e => set('contentFormats', e.target.value)} /></label>
          <div className="formGrid">
            <label>Target seconds<input type="number" value={form.targetDurationSeconds} onChange={e => set('targetDurationSeconds', Number(e.target.value))} /></label>
            <label>Words per minute<input type="number" value={form.wordsPerMinute} onChange={e => set('wordsPerMinute', Number(e.target.value))} /></label>
            <label>Min scenes<input type="number" value={form.minScenes} onChange={e => set('minScenes', Number(e.target.value))} /></label>
            <label>Max scenes<input type="number" value={form.maxScenes} onChange={e => set('maxScenes', Number(e.target.value))} /></label>
            <label>Max scene seconds<input type="number" value={form.maxSceneSeconds} onChange={e => set('maxSceneSeconds', Number(e.target.value))} /></label>
            <label>Sources required<input type="number" value={form.factCheckSourcesRequired} onChange={e => set('factCheckSourcesRequired', Number(e.target.value))} /></label>
            <label>Quality threshold<input type="number" value={form.qualityThreshold} onChange={e => set('qualityThreshold', Number(e.target.value))} /></label>
            <label>Auto-check minutes<input type="number" value={form.autoCheckIntervalMinutes} onChange={e => set('autoCheckIntervalMinutes', Number(e.target.value))} /></label>
          </div>
          {toggle('notifyOnFailure', 'Alert on failure')}
          {toggle('notifyOnUpload', 'Alert on upload')}
        </article>

        <article className="card">
          <h2>Source Watcher + AI + Render</h2>
          {toggle('watcherEnabled', 'Source watcher enabled')}
          {toggle('watcherAutoCreateDraft', 'Auto-create AI job/draft for new posts')}
          {toggle('watcherAutoGenerate', 'Auto-generate package after fetch')}
          {toggle('watcherAutoApprove', 'Auto-approve after render + fact-check + low copyright-risk gates', 'Auto-approve still needs rendered file and fact-check sources.')}
          {toggle('watcherRequireFactCheck', 'Require fact-check sources before approval')}
          <div className="formGrid">
            <label>Check interval minutes<input type="number" min="15" value={form.watcherCheckIntervalMinutes}
              onChange={e => set('watcherCheckIntervalMinutes', Number(e.target.value))} /></label>
            <label>Max posts / check<input type="number" min="1" max="50" value={form.watcherMaxPostsPerCheck}
              onChange={e => set('watcherMaxPostsPerCheck', Number(e.target.value))} /></label>
            <label>AI provider<select value={form.aiProvider} onChange={e => set('aiProvider', e.target.value)}>
              <option value="template">Local template (not AI)</option>
              <option value="openai">OpenAI</option>
              <option value="gemini">Gemini</option>
              <option value="custom">Custom OpenAI-compatible</option>
            </select></label>
            <label>AI model<input value={form.aiModel || ''} onChange={e => set('aiModel', e.target.value)} placeholder="Model name" /></label>
            <label>AI base URL<input value={form.aiBaseUrl || ''} onChange={e => set('aiBaseUrl', e.target.value)} placeholder="Optional HTTPS endpoint" /></label>
            <label>Temperature<input type="number" step="0.1" min="0" max="2" value={form.aiTemperature}
              onChange={e => set('aiTemperature', Number(e.target.value))} /></label>
            <label>Max tokens<input type="number" min="256" max="8000" value={form.aiMaxTokens}
              onChange={e => set('aiMaxTokens', Number(e.target.value))} /></label>
            <label>Render provider<input value={form.renderProvider || ''} onChange={e => set('renderProvider', e.target.value)} placeholder="manual or worker name" /></label>
            <label>Image provider<input value={form.imageProvider || ''} onChange={e => set('imageProvider', e.target.value)} /></label>
            <label>TTS provider<input value={form.ttsProvider || ''} onChange={e => set('ttsProvider', e.target.value)} /></label>
            <label>Voice name<input value={form.voiceName || ''} onChange={e => set('voiceName', e.target.value)} /></label>
          </div>
          <label>Visual style<textarea value={form.watcherVisualStyle || ''} onChange={e => set('watcherVisualStyle', e.target.value)} /></label>
          <p className="muted">AI API key and render worker URL/secret are managed in Setup Secrets. No provider or model is hardcoded as the only option.</p>
        </article>

        <article className="card">
          <h2>Copyright Check gates</h2>
          <p className="muted">The checker reduces risk but cannot guarantee no claim, Content ID match, strike, or rights-holder action. High/blocked risk never auto-approves or auto-uploads.</p>
          <div className="formGrid">
            <label>Maximum allowed risk<input type="number" min="0" max="100" value={form.copyrightMaxAllowedRisk ?? 69}
              onChange={e => set('copyrightMaxAllowedRisk', Number(e.target.value))} /></label>
            <label>Auto-approve maximum risk<input type="number" min="0" max="100" value={form.copyrightAutoApproveMaxRisk ?? 29}
              onChange={e => set('copyrightAutoApproveMaxRisk', Number(e.target.value))} /></label>
          </div>
          {toggle('copyrightRequireManualReview', 'Require manual review for medium/high risk')}
          {toggle('copyrightRequireLicenceNotes', 'Require licence notes for external assets')}
          {toggle('copyrightRequireAttribution', 'Require source attribution where appropriate')}
          {toggle('copyrightRequireDisclosure', 'Require AI/synthetic disclosure')}
          <p className="muted">Manual override above the allowed limit needs explicit acknowledgement and is recorded in the activity log. Provider URL/API key are managed in Setup Secrets.</p>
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
            const password = prompt('Enter your password to delete your account and all workspace data.');
            if (!password || !confirm('Delete account permanently?')) return;
            await act('/api/auth/account', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE', password }) }, 'Account deleted.');
            sessionStorage.removeItem('ytstudio-token');
            location.reload();
          }}>Delete account</button>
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
        <h2>Activity / audit log</h2>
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
