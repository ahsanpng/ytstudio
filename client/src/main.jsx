import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const tabs = ['Dashboard', 'Queue', 'Pipeline', 'Calendar', 'Setup', 'Activity'];

// Small API helper keeps error handling consistent.
async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

function App() {
  const [tab, setTab] = useState('Dashboard');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [videoForm, setVideoForm] = useState({ title: '', description: '', tags: 'history facts, science facts, shorts', fileName: '' });
  const [pipelineForm, setPipelineForm] = useState({ title: '', hook: '', notes: '' });

  const load = async () => {
    try {
      setData(await api('/api/dashboard'));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const act = async (path, options, success) => {
    try {
      const result = await api(path, options);
      setMessage(result.summary || success);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const videos = useMemo(() => {
    if (!data) return [];
    return data.videos.filter(video => video.title.toLowerCase().includes(search.toLowerCase()));
  }, [data, search]);

  if (!data) {
    return <main className="shell"><h1>YT Studio</h1><p>{error || 'Loading system…'}</p></main>;
  }

  const { settings, pipeline, events, readiness, dryRun } = data;
  const passed = readiness.filter(item => item.state === 'pass').length;

  return (
    <div className="layout">
      <aside>
        <h1>YT Studio</h1>
        <p>English-only YouTube automation</p>
        <nav>
          {tabs.map(name => (
            <button key={name} className={tab === name ? 'active' : ''} onClick={() => setTab(name)}>{name}</button>
          ))}
        </nav>
        <div className="channel">
          <strong>{settings.channelName}</strong>
          <span>{settings.channelHandle}</span>
          <small>Status: {settings.connectionStatus.replace('_', ' ')}</small>
        </div>
      </aside>

      <main>
        <header>
          <div>
            <h2>{tab}</h2>
            <p>Daily slot {settings.dailyTime} {settings.timezone} · Readiness {passed}/{readiness.length}</p>
          </div>
          <button onClick={() => act('/api/auto-check', { method: 'POST' }, 'Auto-check completed.')}>Run auto-check</button>
        </header>

        {error && <div className="alert error">{error}</div>}
        {message && <div className="alert success">{message}</div>}

        {tab === 'Dashboard' && (
          <>
            <section className="grid">
              <Card title="Queue" value={data.videos.length} detail="Videos tracked" />
              <Card title="Drafts" value={data.videos.filter(v => v.status === 'draft').length} detail="Waiting for approval" />
              <Card title="Pipeline" value={pipeline.length} detail="Content items" />
              <Card title="Test upload" value={settings.testUploadStatus.replace('_', ' ')} detail="Private test required" />
            </section>
            <Panel title="Health and maintenance">
              <div className="checks">
                {readiness.map(item => (
                  <article key={item.key}>
                    <strong>{item.state === 'pass' ? '✓' : '○'} {item.label}</strong>
                    <p>{item.detail}</p>
                    <small>{item.nextAction}</small>
                  </article>
                ))}
              </div>
            </Panel>
            <Panel title="Safe dry-run">
              <p>{dryRun.summary}</p>
              {dryRun.steps.map(step => <p key={step.label}><strong>{step.label}:</strong> {step.detail}</p>)}
            </Panel>
          </>
        )}

        {tab === 'Queue' && (
          <>
            <Panel title="Add draft">
              <form onSubmit={event => {
                event.preventDefault();
                act('/api/videos', {
                  method: 'POST',
                  body: JSON.stringify({ ...videoForm, tags: videoForm.tags.split(',').map(tag => tag.trim()).filter(Boolean) })
                }, 'Draft added.');
              }}>
                <input required placeholder="English title" value={videoForm.title} onChange={e => setVideoForm({ ...videoForm, title: e.target.value })} />
                <input placeholder="File name" value={videoForm.fileName} onChange={e => setVideoForm({ ...videoForm, fileName: e.target.value })} />
                <textarea placeholder="English description" value={videoForm.description} onChange={e => setVideoForm({ ...videoForm, description: e.target.value })} />
                <input placeholder="Tags, comma separated" value={videoForm.tags} onChange={e => setVideoForm({ ...videoForm, tags: e.target.value })} />
                <button>Add draft</button>
              </form>
            </Panel>
            <input className="search" placeholder="Search queue" value={search} onChange={e => setSearch(e.target.value)} />
            {videos.length === 0 && <Panel title="No videos found"><p>Add a draft or clear the search.</p></Panel>}
            {videos.map(video => (
              <Panel key={video.id} title={video.title}>
                <p>Status: <strong>{video.status}</strong> · Privacy: {video.privacy}</p>
                <p>{video.description}</p>
                {video.publishAt && <p>Scheduled: {new Date(video.publishAt).toLocaleString()}</p>}
                {video.error && <p className="danger">{video.error}</p>}
                <div className="actions">
                  <button onClick={() => act(`/api/videos/${video.id}/approve`, { method: 'POST', body: '{}' }, 'Video approved and scheduled.')}>Approve + schedule</button>
                  <button onClick={() => act(`/api/videos/${video.id}/approve`, { method: 'POST', body: JSON.stringify({ schedule: false }) }, 'Video approved only.')}>Approve only</button>
                  <button onClick={() => act(`/api/videos/${video.id}/back-to-draft`, { method: 'POST' }, 'Moved back to draft.')}>Back to draft</button>
                  <button onClick={() => act(`/api/videos/${video.id}/duplicate`, { method: 'POST' }, 'Draft duplicated.')}>Duplicate</button>
                  <button onClick={() => act(`/api/videos/${video.id}/upload`, { method: 'POST' }, 'Upload started.')}>Upload now</button>
                  <button className="dangerButton" onClick={() => act(`/api/videos/${video.id}`, { method: 'DELETE' }, 'Video deleted.')}>Delete</button>
                </div>
              </Panel>
            ))}
          </>
        )}

        {tab === 'Pipeline' && (
          <>
            <Panel title="Add pipeline item">
              <form onSubmit={event => {
                event.preventDefault();
                act('/api/pipeline', { method: 'POST', body: JSON.stringify(pipelineForm) }, 'Pipeline item added.');
              }}>
                <input required placeholder="English title" value={pipelineForm.title} onChange={e => setPipelineForm({ ...pipelineForm, title: e.target.value })} />
                <input placeholder="Hook" value={pipelineForm.hook} onChange={e => setPipelineForm({ ...pipelineForm, hook: e.target.value })} />
                <textarea placeholder="Production notes" value={pipelineForm.notes} onChange={e => setPipelineForm({ ...pipelineForm, notes: e.target.value })} />
                <button>Add item</button>
              </form>
            </Panel>
            {pipeline.map(item => (
              <Panel key={item.id} title={`Day ${item.dayNumber}: ${item.title || 'Untitled idea'}`}>
                <p>{item.hook}</p>
                <p>Stage: <strong>{item.stage.replace('_', ' ')}</strong></p>
                <div className="actions">
                  <select value={item.stage} onChange={e => act(`/api/pipeline/${item.id}`, { method: 'PUT', body: JSON.stringify({ stage: e.target.value }) }, 'Stage updated.')}>
                    {['idea', 'script', 'fact_check', 'visuals_voice', 'render', 'self_check', 'approval', 'scheduled', 'uploaded'].map(stage => (
                      <option key={stage} value={stage}>{stage.replace('_', ' ')}</option>
                    ))}
                  </select>
                  <button onClick={() => act(`/api/pipeline/${item.id}/to-draft`, { method: 'POST' }, 'Draft created from pipeline item.')}>Create draft</button>
                  <button className="dangerButton" onClick={() => act(`/api/pipeline/${item.id}`, { method: 'DELETE' }, 'Pipeline item deleted.')}>Delete</button>
                </div>
              </Panel>
            ))}
          </>
        )}

        {tab === 'Calendar' && (
          <Panel title="Next 14 days">
            <div className="calendar">
              {Array.from({ length: 14 }, (_, index) => {
                const date = new Date(Date.now() + index * 86400000);
                const scheduled = data.videos.filter(video => video.publishAt && new Date(video.publishAt).toDateString() === date.toDateString());
                return (
                  <article key={date.toISOString()}>
                    <strong>{date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</strong>
                    <p>{scheduled.length ? scheduled.map(video => video.title).join(', ') : 'Empty slot'}</p>
                    <small>{settings.dailyTime} {settings.timezone}</small>
                  </article>
                );
              })}
            </div>
          </Panel>
        )}

        {tab === 'Setup' && (
          <>
            <Panel title="Guided setup">
              <ol>
                <li>Log in on official YouTube Studio. Password only on Google’s official page.</li>
                <li>Confirm the correct channel: {settings.channelName} {settings.channelHandle}.</li>
                <li>Approve Day 1 only, keep it private, then run the private test upload.</li>
                <li>Mark verified only after the test upload passes.</li>
              </ol>
              <p>Current status: <strong>{settings.connectionStatus.replace('_', ' ')}</strong>. Test: <strong>{settings.testUploadStatus.replace('_', ' ')}</strong>.</p>
            </Panel>
            <Panel title="Settings">
              <SettingsForm settings={settings} act={act} />
            </Panel>
          </>
        )}

        {tab === 'Activity' && (
          <Panel title="Activity and maintenance">
            <p>Last auto-check: {settings.lastAutoCheckAt ? new Date(settings.lastAutoCheckAt).toLocaleString() : 'Not recorded yet'}</p>
            <p>{settings.lastAutoCheckSummary || 'Run auto-check to record a result.'}</p>
            {events.length === 0 && <p>No activity yet.</p>}
            {events.map(event => (
              <article className="event" key={event.id}>
                <strong>{event.event.replaceAll('_', ' ')}</strong>
                <p>{event.detail}</p>
                <small>{new Date(event.createdAt).toLocaleString()}</small>
              </article>
            ))}
          </Panel>
        )}
      </main>
    </div>
  );
}

function Card({ title, value, detail }) {
  return <article className="card"><span>{title}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function Panel({ title, children }) {
  return <section className="panel"><h3>{title}</h3>{children}</section>;
}

function SettingsForm({ settings, act }) {
  const [form, setForm] = useState(settings);
  useEffect(() => setForm(settings), [settings]);
  return (
    <form onSubmit={event => {
      event.preventDefault();
      act('/api/settings', { method: 'PUT', body: JSON.stringify(form) }, 'Settings saved.');
    }}>
      <label>Daily time<input value={form.dailyTime} onChange={e => setForm({ ...form, dailyTime: e.target.value })} /></label>
      <label>Timezone<input value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })} /></label>
      <label>Channel name<input value={form.channelName} onChange={e => setForm({ ...form, channelName: e.target.value })} /></label>
      <label>Channel handle<input value={form.channelHandle} onChange={e => setForm({ ...form, channelHandle: e.target.value })} /></label>
      <label className="check"><input type="checkbox" checked={form.automationPaused} onChange={e => setForm({ ...form, automationPaused: e.target.checked })} /> Pause automation</label>
      <button>Save settings</button>
    </form>
  );
}

createRoot(document.getElementById('root')).render(<App />);
