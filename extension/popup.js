// Shorts Factory extension popup.
// Lists generation jobs from the backend, shows the reference video and
// script package for Muse, and uploads the generated video back.
const $ = id => document.getElementById(id);
let config = { backendUrl: '', token: '' };

const cleanUrl = value => String(value || '').trim().replace(/\/+$/, '');
const message = text => { $('message').textContent = text; };

async function api(path, options = {}) {
  const response = await fetch(`${cleanUrl(config.backendUrl)}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${config.token}`,
      ...(options.body && typeof options.body === 'string'
        ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

function jobCard(job) {
  const card = document.createElement('article');
  card.className = 'job';
  const title = job.generatedSeo?.title || job.reference?.title || 'Video job';
  card.innerHTML = `
    <div class="job-head">
      ${job.reference?.thumbnailUrl ? `<img alt="" referrerpolicy="no-referrer" src="${job.reference.thumbnailUrl}">` : ''}
      <div>
        <div class="job-title"></div>
        <div class="muted">${job.state}${job.plannedPublishAt ? ` · posts ${new Date(job.plannedPublishAt).toLocaleString()}` : ''}</div>
        ${job.reference?.url ? `<a target="_blank" rel="noreferrer" href="${job.reference.url}">Reference video</a>` : ''}
        ${job.reference?.downloadUrl ? ` · <a target="_blank" rel="noreferrer" href="${job.reference.downloadUrl}">Download reference</a>` : ''}
      </div>
    </div>
    <details>
      <summary>Script package for Muse</summary>
      <pre></pre>
    </details>
    <div class="row">
      <button data-action="claim">Claim</button>
      <button data-action="copy">Copy prompt</button>
    </div>
    <label>Generated video file
      <input type="file" accept="video/mp4,video/quicktime,video/webm" data-file>
    </label>
    <label>Or generated video URL
      <input placeholder="https://…/video.mp4" data-url>
    </label>
    <div class="row">
      <button class="primary" data-action="submit">Send generated video</button>
      <button data-action="fail">Mark failed</button>
    </div>`;
  card.querySelector('.job-title').textContent = title;
  const pack = job.package || {};
  const prompt = [
    `Make a NEW original vertical 9:16 Short. Do not copy the reference video.`,
    pack.hook ? `Hook: ${pack.hook}` : '',
    pack.script ? `Script: ${pack.script}` : '',
    Array.isArray(pack.scenes) && pack.scenes.length
      ? `Scenes:\n${pack.scenes.map((scene, index) =>
          `${index + 1}. ${scene.visual || scene.prompt || scene.description || ''}`).join('\n')}`
      : '',
    pack.title ? `Title: ${pack.title}` : '',
    job.generatedSeo?.description ? `Description: ${job.generatedSeo.description}` : ''
  ].filter(Boolean).join('\n\n');
  card.querySelector('pre').textContent = prompt;

  card.addEventListener('click', async event => {
    const action = event.target.dataset?.action;
    if (!action) return;
    event.target.disabled = true;
    try {
      if (action === 'claim') {
        await api(`/api/extension/jobs/${job.id}/claim`, {
          method: 'POST', body: JSON.stringify({ worker: 'muse-extension' })
        });
        message('Job claimed.');
        await loadJobs();
      } else if (action === 'copy') {
        await navigator.clipboard.writeText(prompt);
        message('Prompt copied. Give it to Muse.');
      } else if (action === 'fail') {
        await api(`/api/extension/jobs/${job.id}/fail`, {
          method: 'POST', body: JSON.stringify({ error: 'Marked failed in extension.' })
        });
        message('Job marked failed.');
        await loadJobs();
      } else if (action === 'submit') {
        const file = card.querySelector('[data-file]').files[0];
        const url = card.querySelector('[data-url]').value.trim();
        if (file) {
          await api(`/api/extension/jobs/${job.id}/upload?filename=${encodeURIComponent(file.name)}`, {
            method: 'POST', body: file,
            headers: { 'Content-Type': file.type || 'application/octet-stream' }
          });
        } else if (url) {
          await api(`/api/extension/jobs/${job.id}/submit`, {
            method: 'POST', body: JSON.stringify({ fileUrl: url })
          });
        } else {
          throw new Error('Choose the generated video file, or paste its URL.');
        }
        message('Video sent. Pipeline continues to schedule/post.');
        await loadJobs();
      }
    } catch (error) {
      message(error.message);
    } finally {
      event.target.disabled = false;
    }
  });
  return card;
}

async function loadJobs() {
  if (!config.backendUrl || !config.token) {
    $('status').textContent = 'Not connected';
    $('status').className = 'pill';
    return;
  }
  try {
    const data = await api('/api/extension/jobs');
    $('status').textContent = 'Connected';
    $('status').className = 'pill ok';
    $('count').textContent = `(${data.total})`;
    const list = $('jobs');
    list.innerHTML = '';
    if (!data.jobs.length) {
      list.innerHTML = '<p class="muted">No generation jobs waiting.</p>';
      return;
    }
    for (const job of data.jobs) list.appendChild(jobCard(job));
  } catch (error) {
    $('status').textContent = 'Not connected';
    $('status').className = 'pill';
    message(error.message);
  }
}

async function init() {
  const stored = await chrome.storage.local.get(['backendUrl', 'token']);
  config = {
    backendUrl: stored.backendUrl || 'https://ytstudiopng.vercel.app',
    token: stored.token || ''
  };
  $('backendUrl').value = config.backendUrl;
  $('token').value = config.token;
  await loadJobs();
}

$('save').addEventListener('click', async () => {
  config = { backendUrl: cleanUrl($('backendUrl').value), token: $('token').value.trim() };
  await chrome.storage.local.set(config);
  message('Saved.');
  await loadJobs();
});
$('refresh').addEventListener('click', loadJobs);
init();
