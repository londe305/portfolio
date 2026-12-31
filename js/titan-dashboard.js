import { $, $$ } from './utils.js';

const API_BASE = '/api/titan';
const AGENT_NAMES = ['code', 'design', 'security', 'seo', 'cyberwatch', 'language'];

function setStatus(state, label) {
  const status = $('#titan-status');
  if (!status) return;
  status.className = `titan-status-bar ${state}`;
  const labelEl = status.querySelector('span:last-child');
  if (labelEl) labelEl.textContent = label;
}

function textValue(selector, value) {
  const el = $(selector);
  if (el) el.textContent = value == null ? '—' : String(value);
}

function safeJson(response) {
  return response.json().catch(() => null);
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await safeJson(response);
  if (!response.ok) {
    const error = new Error(data?.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function renderAgents(agents) {
  const container = $('#titan-agent-list');
  if (!container) return;
  container.innerHTML = '';
  if (!Array.isArray(agents) || !agents.length) {
    container.innerHTML = '<p class="titan-empty">Aucune donnée agent disponible.</p>';
    return;
  }
  for (const agent of agents) {
    const item = document.createElement('article');
    item.className = 'titan-agent';
    const name = document.createElement('div');
    name.className = 'titan-agent-name';
    name.textContent = agent.name || 'agent';
    const status = document.createElement('div');
    status.className = 'titan-agent-status';
    status.textContent = agent.status || 'unknown';
    const head = document.createElement('div');
    head.className = 'titan-agent-head';
    head.append(name, status);
    const meta = document.createElement('div');
    meta.className = 'titan-agent-meta';
    meta.textContent = `${agent.filesAnalyzed ?? '—'} fichiers · ${agent.issues ?? '—'} problèmes`;
    item.append(head, meta);
    container.append(item);
  }
}

function renderReport(report) {
  const container = $('#titan-report-detail');
  if (!container) return;
  container.innerHTML = '';
  if (!report) {
    container.innerHTML = '<p class="titan-empty">Aucun rapport disponible.</p>';
    return;
  }
  const item = document.createElement('article');
  item.className = 'titan-report-item';
  const title = document.createElement('strong');
  title.textContent = report.executionId || report.id || 'Rapport';
  const meta = document.createElement('div');
  meta.textContent = `${report.date || 'date inconnue'} · ${report.result || 'résultat inconnu'}`;
  item.append(title, meta);
  container.append(item);
}

function renderCorrections(corrections) {
  const container = $('#titan-corrections-list');
  if (!container) return;
  container.innerHTML = '';
  if (!Array.isArray(corrections) || !corrections.length) {
    container.innerHTML = '<p class="titan-empty">Aucune correction disponible.</p>';
    return;
  }
  corrections.forEach(correction => {
    const item = document.createElement('article');
    item.className = 'titan-report-item';
    const title = document.createElement('strong');
    title.textContent = correction.id || 'Correction';
    const meta = document.createElement('div');
    meta.textContent = `${correction.risk || 'risque inconnu'} · ${correction.status || 'statut inconnu'}`;
    item.append(title, meta);
    container.append(item);
  });
}

async function loadDashboard() {
  setStatus('loading', 'Chargement du backend…');
  try {
    const [status, agents, reports, corrections, prs] = await Promise.all([
      apiRequest('/status'),
      apiRequest('/agents'),
      apiRequest('/reports'),
      apiRequest('/corrections'),
      apiRequest('/pull-requests')
    ]);
    setStatus('available', status?.configured === false ? 'Backend non configuré' : 'Backend disponible');
    textValue('#titan-health', status?.healthScore ?? '—');
    textValue('#titan-issues', status?.issuesCount ?? '—');
    textValue('#titan-corrections', status?.correctionsCount ?? '—');
    textValue('#titan-prs', Array.isArray(prs) ? prs.length : '—');
    renderAgents(agents);
    renderReport(Array.isArray(reports) ? reports[0] : null);
    renderCorrections(corrections);
  } catch (error) {
    setStatus(error.status === 404 ? 'unavailable' : 'error',
      error.status === 404 ? 'Backend non configuré' : 'Erreur de connexion au backend');
  }
}

async function runCommand(action) {
  const endpoint = action === 'audit' ? '/audit' : action === 'dry-run' ? '/dry-run-fix' : null;
  if (action === 'diagnostic') {
    try {
      setStatus('loading', 'Diagnostic demandé…');
      await apiRequest('/status');
      setStatus('available', 'Backend disponible');
    } catch (error) {
      setStatus(error.status === 404 ? 'unavailable' : 'error',
        error.status === 404 ? 'Backend non configuré' : 'Diagnostic indisponible');
    }
    return;
  }
  if (!endpoint) {
    if (action === 'reports') await loadDashboard();
    return;
  }
  try {
    setStatus('loading', 'Commande TITAN en cours…');
    await apiRequest(endpoint, { method: 'POST' });
    await loadDashboard();
  } catch (error) {
    setStatus('error', error.message || 'Commande refusée');
  }
}

function handleClick(event) {
  const button = event.target.closest('[data-titan-action]');
  if (!button) return;
  runCommand(button.dataset.titanAction);
}

export function initTitanDashboard() {
  const root = $('#titan');
  if (!root) return;
  root.addEventListener('click', handleClick);
  loadDashboard();
}
