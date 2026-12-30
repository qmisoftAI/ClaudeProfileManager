/* Preparation metadata only. Selection never authorizes process operations. */
const $ = id => document.getElementById(id);
const state = window.SessionState;
const storageKey = 'cpm.session-drafts.v1';
const aliasStorageKey = 'cpm.process-aliases.v1';
const securityStorageKey = 'cpm.security-preferences.v1';
let securityPreferences = null, wizardStep = 0, readingSettings = false;
let readinessState = null, checkingReadiness = false;
let aliases = {}, collapsed = new Set(), lastSnapshot = null;
let drafts = [], observed = [], selectedId = null, filter = 'all';
let observationAvailable = false, observedAt = null, busy = false;
let timer, toastTimer, returnFocus, draftToRemove = null;
let lastListSignature = '', lastDetailsSignature = '';
try { drafts = state.draftsFromStorage(localStorage.getItem(storageKey)); } catch { /* Save failures are shown explicitly. */ }
try { aliases = state.aliasesFromStorage(localStorage.getItem(aliasStorageKey)); } catch { /* Aliases are optional. */ }
try { securityPreferences = state.securityPreferencesFromStorage(localStorage.getItem(securityStorageKey)); } catch { /* Start with minimal defaults. */ }
const accessLabel = value => value === 'isolated-debug' ? 'Isolated debug / Playwright (environment unverified)' : value === 'workspace-write' ? 'Project-folder writes (preference only)' : 'Read only (preference only)';
function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function announce(message) { $('announcement').textContent = message; }
function toast(message) {
  clearTimeout(toastTimer); $('toast').textContent = message; $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
}
function allRows() { return [...observed, ...drafts]; }
function forcedExpansion() { return Boolean($('search').value.trim()) || (filter !== 'draft' && $('process-type').value !== 'all'); }
function formattedTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
function selectRow(id, focus = false) {
  selectedId = id; draftToRemove = null; render();
  if (focus) Array.from($('session-list').children).find(row => row.dataset.id === id)?.focus();
  const row = allRows().find(row => row.id === id);
  if (row) announce(`${row.name} selected. Other processes remain unchanged.`);
}
function render() {
  const rows = allRows();
  const treeFilter = filter === 'draft' || $('process-type').value === 'all' ? filter : $('process-type').value;
  const visible = state.visibleRows(rows, treeFilter, $('search').value, [...collapsed]);
  const selected = rows.find(row => row.id === selectedId);
  $('collapse-tree').disabled = forcedExpansion();
  $('collapse-tree').title = forcedExpansion() ? 'Clear search and process-type filters to collapse branches.' : 'Collapse every branch';
  $('draft-count').textContent = String(drafts.length);
  $('running-count').textContent = observationAvailable ? String(observed.filter(row => row.role === 'claude').length) : '—';
  $('running-caption').textContent = observationAvailable ? `${observed.filter(row => row.role === 'subprocess').length} subprocesses · Read only` : 'Process visibility unavailable';
  $('nav-count').textContent = String(rows.length);
  $('selected-summary').textContent = selected ? selected.name : 'None';
  const signature = JSON.stringify([visible, selectedId, observationAvailable]);
  if (signature !== lastListSignature) {
    const focusedId = document.activeElement?.dataset.id;
    const fragment = document.createDocumentFragment();
    visible.forEach((row, index) => {
      const active = row.id === selectedId;
      const button = node('button', 'session-row');
      button.type = 'button'; button.dataset.id = row.id; button.setAttribute('role', 'treeitem'); button.setAttribute('aria-selected', String(active));
      button.setAttribute('aria-level', String((row.depth || 0) + 1));
      button.dataset.child = String(Boolean(row.depth));
      const siblings = visible.filter(peer => (peer.parentId || null) === (row.parentId || null));
      button.setAttribute('aria-posinset', String(siblings.findIndex(peer => peer.id === row.id) + 1)); button.setAttribute('aria-setsize', String(siblings.length));
      button.style.setProperty('--depth', String(Math.min(row.depth || 0, 7)));
      button.classList.toggle('tree-context', row.contextOnly || row.role === 'context');
      const branch = node('span', 'tree-toggle', row.children?.length ? (row.expanded ? '▾' : '▸') : '·');
      branch.setAttribute('aria-hidden', 'true');
      if (row.children?.length) { if (!forcedExpansion()) branch.dataset.toggle = row.id; else branch.title = 'Expanded to show matching descendants'; button.setAttribute('aria-expanded', String(row.expanded)); }
      button.tabIndex = active || (!visible.some(r => r.id === selectedId) && index === 0) ? 0 : -1;
      const icon = node('span', `row-icon ${row.color}`, row.kind === 'draft' ? '◇' : '⌘'); icon.setAttribute('aria-hidden', 'true');
      const main = node('span', 'row-main'); main.append(node('span', 'row-name', row.name));
      button.title = row.kind === 'draft' ? row.name : `${row.name} · ${row.executable} · PID ${row.pid} · Reported parent ${row.parentPid}`;
      main.append(node('span', 'row-subtitle', row.kind === 'draft' ? (row.directory || 'No working directory · Local draft') : `${row.executable} · PID ${row.pid} · Parent ${row.parentPid}`));
      const status = node('span', 'row-status');
      if (active) status.append(node('span', 'badge active', '● Active'));
      if (row.role === 'context') status.append(node('span', 'badge neutral', 'Parent context'));
      else if (row.role === 'subprocess') status.append(node('span', 'badge neutral', 'Subprocess'));
      status.append(node('span', `badge ${row.kind === 'draft' ? 'draft' : observationAvailable ? 'running' : 'unknown'}`, row.kind === 'draft' ? 'Draft' : observationAvailable ? '● Running' : 'Status unknown'));
      button.append(branch, icon, main, status); fragment.append(button);
    });
    $('session-list').replaceChildren(fragment); lastListSignature = signature;
    if (focusedId) Array.from($('session-list').children).find(row => row.dataset.id === focusedId)?.focus();
  }
  $('empty-state').hidden = visible.length !== 0;
  const searching = $('search').value.trim().length > 0;
  $('empty-title').textContent = searching ? 'No matching sessions' : filter === 'observed' ? (observationAvailable ? 'No Claude processes detected' : 'Process visibility is unavailable') : 'A little space for your next idea';
  $('empty-copy').textContent = searching ? 'Try another name, folder or process ID.' : filter === 'observed' ? (observationAvailable ? 'Only visible Claude processes appear here. Sessions are not started by this manager.' : 'Permissions or script policy may prevent observation. No processes were changed.') : 'Prepare your first session in a few seconds. No login or process will be started.';
  $('empty-new').hidden = searching || filter === 'observed';
  renderDetails(selected);
}
function detailValue(list, label, value, monospace = false) {
  const group = node('div'); group.append(node('dt', '', label), node('dd', monospace ? 'monospace' : '', value)); list.append(group);
}
function renderDetails(row) {
  const signature = JSON.stringify([row || null, observationAvailable, draftToRemove]);
  if (signature === lastDetailsSignature) return;
  lastDetailsSignature = signature;
  const panel = $('details'); panel.replaceChildren(node('span', 'eyebrow', 'SESSION DETAILS'));
  if (!row) {
    const title = node('h2', '', 'Make yourself at home'); title.id = 'details-title'; panel.append(title, node('p', '', 'Select a process or a prepared session to see its details here.'), node('div', 'detail-placeholder', '↖'), node('p', 'quiet', 'Selecting a row never stops, signs out or changes another session.')); return;
  }
  const titleRow = node('div', 'detail-title-row'); titleRow.append(node('span', `detail-icon ${row.color}`, row.kind === 'draft' ? '◇' : '⌘'), node('span', 'badge active', '● Active selection'));
  const title = node('h2', '', row.name); title.id = 'details-title'; panel.append(titleRow, title);
  const list = node('dl', 'details-list');
  if (row.kind === 'draft') {
    detailValue(list, 'Status', 'Draft · No process started'); detailValue(list, 'Working directory note', row.directory || 'Not set', true);
    detailValue(list, 'Created', formattedTime(row.createdAt)); detailValue(list, 'Account identity', 'Not connected');
    detailValue(list, 'Preferred access', accessLabel(row.toolAccess)); detailValue(list, 'Network preference', row.network === 'ask' ? 'Ask before access' : 'Off'); detailValue(list, 'Enforcement', 'Not applied · Draft only');
  } else {
    detailValue(list, 'Status', observationAvailable ? 'Running · Observed only' : 'Unknown · Last observation retained');
    detailValue(list, 'Executable', row.executable, true);
    detailValue(list, 'Process ID / reported parent', `${row.pid} / ${row.parentPid}`, true); detailValue(list, 'Process start', formattedTime(row.started));
    detailValue(list, 'Tree role', row.role === 'claude' ? 'Claude process' : row.role === 'subprocess' ? 'Descendant of Claude' : 'Parent context');
    detailValue(list, 'Account identity', 'Unknown · No credential inspection'); detailValue(list, 'Ownership', 'External process · Read only');
  }
  panel.append(list);
  if (row.kind === 'draft') {
    const actions = node('div', 'detail-actions');
    const start = node('button', 'secondary', 'Launch not enabled'); start.disabled = true; start.title = 'Isolated launching requires a separately approved and validated prototype.';
    const remove = node('button', 'danger-button', draftToRemove === row.id ? 'Confirm remove draft' : 'Remove draft'); remove.type = 'button';
    remove.addEventListener('click', () => {
      if (draftToRemove !== row.id) { draftToRemove = row.id; renderDetails(row); $('details').querySelector('.danger-button').focus(); return; }
      const next = drafts.filter(d => d.id !== row.id); if (!saveDrafts(next)) return;
      drafts = next; selectedId = null; draftToRemove = null; render(); $('new-session').focus(); toast('Draft removed. No process or folder was affected.');
    });
    actions.append(start, remove); panel.append(actions, node('p', 'quiet', 'This draft has no account, login or process attached.'));
  } else {
    const aliasForm = node('form', 'alias-form');
    const label = node('label', 'field-label', 'Local process alias'); label.htmlFor = 'process-alias';
    const input = node('input', 'text-input'); input.id = 'process-alias'; input.maxLength = 60; input.value = aliases[row.id] || ''; input.placeholder = 'e.g. Client project'; input.autocomplete = 'off';
    const save = node('button', 'secondary', 'Save alias'); save.type = 'submit';
    const reset = node('button', 'alias-reset', 'Reset alias'); reset.type = 'button';
    aliasForm.append(label, input, node('p', 'field-hint', row.started === 'unknown' ? 'Start time unavailable. Alias lasts until the next successful observation.' : 'Local label only. Tied to this PID and start time; not an account name.'), save, reset);
    const applyAlias = name => {
      name = name.trim(); if (name.length > 60) return;
      const next = { ...aliases }; if (name) next[row.id] = name; else delete next[row.id];
      try {
        localStorage.setItem(aliasStorageKey, JSON.stringify({ version: 1, aliases: Object.entries(next).filter(([id]) => !id.endsWith(':unknown')).map(([id, name]) => ({ id, name })) }));
      } catch { toast('Alias could not be saved. Local storage may be unavailable.'); return; }
      aliases = next; if (lastSnapshot) observed = state.observedRows(lastSnapshot, aliases); render(); toast(name ? 'Local alias saved.' : 'Alias reset.');
    };
    aliasForm.addEventListener('submit', event => { event.preventDefault(); applyAlias(input.value); }); reset.addEventListener('click', () => applyAlias(''));
    panel.append(aliasForm, node('p', 'quiet', 'The tree reflects reported parent IDs from one observation. Missing or exited parents may be absent. Selection never controls a process.'));
  }
  const inspect = node('button', 'secondary', 'Inspect project settings'); inspect.type = 'button'; inspect.addEventListener('click', chooseSettings); panel.append(inspect);
}
function saveDrafts(next) {
  try { localStorage.setItem(storageKey, JSON.stringify({ version: 1, drafts: next })); return true; }
  catch { toast('Draft could not be saved. Local storage may be full or unavailable.'); return false; }
}
function openDialog() {
  if (readinessBlocked('prepare-draft')) { showReadiness(); return; }
  if ($('session-dialog').open) return;
  returnFocus = document.activeElement; $('session-form').reset(); $('form-error').hidden = true;
  $('session-tool-access').value = securityPreferences?.toolAccess || 'read-only'; $('session-network').checked = securityPreferences?.network === 'ask';
  $('saved-security-summary').hidden = !securityPreferences;
  if (securityPreferences) $('saved-security-text').textContent = `${accessLabel(securityPreferences.toolAccess)} · Network: ${securityPreferences.network === 'ask' ? 'ask first' : 'off'} · Approvals: always ask. These are saved choices; enforcement is not verified for a new environment.`;
  showWizardStep(0); $('session-dialog').showModal(); $('session-name').focus();
}
function showWizardStep(step) {
  wizardStep = step;
  document.querySelectorAll('[data-page]').forEach(page => { page.hidden = Number(page.dataset.page) !== step; });
  document.querySelectorAll('[data-step]').forEach(item => { if (Number(item.dataset.step) === step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current'); });
  $('wizard-back').hidden = step === 0; $('wizard-next').hidden = step === 2; $('wizard-create').hidden = step !== 2;
  $('dialog-title').textContent = ['Name your workspace', 'Minimum access for the task', 'Review your draft'][step];
  if (step === 2) {
    const review = $('wizard-review'); review.replaceChildren();
    detailValue(review, 'Name', $('session-name').value.trim()); detailValue(review, 'Default folder note', $('session-directory').value.trim() || 'Choose later');
    detailValue(review, 'Preferred access', accessLabel($('session-tool-access').value)); detailValue(review, 'Network preference', $('session-network').checked ? 'Ask before access' : 'Off');
    detailValue(review, 'Enforcement', 'Not applied · No environment or process created'); detailValue(review, 'Account verification', 'Unavailable · No connected account');
    detailValue(review, 'Hooks / MCP', 'Explicit review required; no sharing enabled');
  }
  if ($('session-dialog').open) (step === 0 ? $('session-name') : step === 1 ? $('session-directory') : $('dialog-title')).focus();
}
function advanceWizard() {
  if (!$('session-name').value.trim() || !$('session-name').checkValidity()) { showWizardStep(0); $('session-name').reportValidity(); return; }
  showWizardStep(Math.min(2, wizardStep + 1));
}
async function chooseSettings() {
  if (readinessBlocked('inspect-settings')) { showReadiness(); return; }
  if (readingSettings) return;
  readingSettings = true; setView('diagnostics'); $('choose-settings').disabled = true; $('settings-status').textContent = 'Choose a project folder. Configuration will not be changed.';
  try {
    const result = await window.settings.choose();
    if (!result) { $('settings-status').textContent = 'Folder selection cancelled. Previous preview retained.'; return; }
    const fragment = document.createDocumentFragment();
    for (const file of result.files) {
      const section = node('section', 'settings-file'); section.append(node('h3', '', file.file), node('span', `badge ${file.state === 'read' ? 'neutral' : 'unknown'}`, file.state));
      const fields = node('dl', 'details-list');
      for (const field of file.fields) detailValue(fields, field.name, field.value);
      section.append(fields);
      if (file.state === 'read') section.append(node('p', 'quiet', `${file.omittedTopLevelFields} other top-level fields omitted. Unknown/custom values and rule contents are hidden.`));
      fragment.append(section);
    }
    $('settings-preview').replaceChildren(fragment); $('settings-status').textContent = 'Restricted preview of selected project files. These are declared settings, not verified effective settings.';
  } catch { $('settings-status').textContent = 'Could not preview project settings. No configuration was changed.'; }
  finally { readingSettings = false; $('choose-settings').disabled = false; }
}
function setView(view) {
  $('sessions-view').hidden = view !== 'sessions'; $('diagnostics-view').hidden = view !== 'diagnostics';
  for (const name of ['sessions', 'diagnostics']) {
    const button = $(`nav-${name}`); button.classList.toggle('current', view === name);
    if (name === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  }
  $('breadcrumb').textContent = `Workspace / ${view === 'sessions' ? 'Sessions' : 'Diagnostics'}`;
  if (view === 'sessions') scheduleRefresh(); else clearTimeout(timer);
}
function readinessBlocked(action) {
  return !readinessState || (!readinessState.overrideActive && readinessState.checks.some(check => check.status === 'error' && check.blocks.includes(action)));
}
function withStorageCheck(result) {
  try { const key = 'cpm.storage-probe.v1'; localStorage.setItem(key, 'probe'); localStorage.removeItem(key); }
  catch { result.checks.push({ id: 'local-storage', label: 'Manager-local storage', status: 'error', detail: 'Local metadata cannot currently be saved. Overrides cannot make unavailable storage writable.', blocks: ['prepare-draft'] }); }
  return result;
}
function renderReadiness() {
  const checks = readinessState?.checks || [];
  const errors = checks.filter(check => check.status === 'error').length;
  const warnings = checks.filter(check => check.status === 'warning').length;
  $('health-title').textContent = checkingReadiness ? 'Checking your environment…' : readinessState?.overrideActive ? 'Manual readiness override active' : errors ? 'Readiness needs review' : 'Startup checks complete';
  $('health-copy').textContent = checkingReadiness ? 'The app will stay open if a check fails. Diagnostics remain available.' : `${errors} errors · ${warnings} warnings. ${readinessState?.overrideActive ? 'Unresolved issues remain listed. Protection and unsupported-feature limits still apply.' : errors ? 'Affected actions require review or an explicit manual override.' : 'Local checks are not a security certification or compatibility guarantee.'}`;
  $('health-banner').classList.toggle('has-errors', Boolean(errors));
  $('readiness-results').replaceChildren(...checks.map(check => {
    const item = node('li', `readiness-item ${check.status}`); item.append(node('span', `badge ${check.status === 'pass' ? 'running' : check.status === 'error' ? 'unknown' : 'neutral'}`, check.status), node('strong', '', check.label), node('p', '', check.detail)); return item;
  }));
  $('rerun-checks').disabled = checkingReadiness;
  $('override-checks').disabled = checkingReadiness || !errors || Boolean(readinessState?.overrideActive) || !$('override-ack').checked;
  $('new-session').setAttribute('aria-disabled', String(readinessBlocked('prepare-draft')));
  $('new-session').title = readinessBlocked('prepare-draft') ? 'Review startup checks before preparing a draft.' : 'Prepare a local draft';
  $('choose-settings').setAttribute('aria-disabled', String(readinessBlocked('inspect-settings')));
}
function showReadiness() { if (!$('startup-dialog').open) $('startup-dialog').showModal(); }
async function runStartupChecks() {
  if (checkingReadiness) return;
  checkingReadiness = true; $('override-ack').checked = false; renderReadiness();
  try { readinessState = withStorageCheck(await window.systemChecks.check()); }
  catch { readinessState = { checkedAt: new Date().toISOString(), overrideActive: false, checks: [{ id: 'checks-unavailable', label: 'Startup checks', status: 'error', detail: 'Checks could not complete. The app remains open for diagnostics.', blocks: ['prepare-draft', 'inspect-settings'] }] }; }
  finally {
    checkingReadiness = false; renderReadiness();
    try { if (localStorage.getItem('cpm.startup-checks.seen.v1') !== '1') { showReadiness(); localStorage.setItem('cpm.startup-checks.seen.v1', '1'); } } catch { /* Banner remains visible if storage is unavailable. */ }
  }
}
function scheduleRefresh() {
  clearTimeout(timer); if (!document.hidden && !$('sessions-view').hidden) timer = setTimeout(refresh, 8000);
}
async function refresh() {
  if (busy) return;
  busy = true; clearTimeout(timer); $('refresh').disabled = true; $('refresh-status').textContent = 'Checking process metadata…';
  try {
    const snapshot = await window.sessions.observe(); observationAvailable = snapshot.available;
    if (snapshot.available) {
      for (const id of Object.keys(aliases)) if (id.endsWith(':unknown')) delete aliases[id];
      lastSnapshot = snapshot; observed = state.observedRows(snapshot, aliases); observedAt = snapshot.observedAt;
      const prior = selectedId; selectedId = state.retainSelection(selectedId, allRows(), true);
      if (prior && !selectedId) announce('Selection cleared: the process ended or its identity could not be verified.');
    }
    $('observation-notice').hidden = snapshot.available; $('observation-notice').classList.toggle('unavailable', !snapshot.available);
    $('observation-notice').textContent = 'Live observation unavailable. Check diagnostics for permission or script-policy limits. Existing processes remain untouched.';
  } catch {
    observationAvailable = false; $('observation-notice').hidden = false; $('observation-notice').classList.add('unavailable');
    $('observation-notice').textContent = 'Could not refresh. Previous observations are retained with unknown status.';
  } finally {
    busy = false; $('refresh').disabled = false;
    $('refresh-status').replaceChildren(node('span', `dot ${observationAvailable ? 'mint' : ''}`), document.createTextNode(observationAvailable ? `Updated ${new Date(observedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · Every 8s` : observedAt ? `Unavailable · Last seen ${formattedTime(observedAt)}` : 'Observation unavailable'));
    render(); scheduleRefresh();
  }
}
$('session-list').addEventListener('click', event => {
  const toggle = event.target.closest('[data-toggle]');
  if (toggle) { const id = toggle.dataset.toggle; collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id); render(); return; }
  const row = event.target.closest('[data-id]'); if (row) selectRow(row.dataset.id);
});
$('session-list').addEventListener('keydown', event => {
  const rows = Array.from($('session-list').children); if (!rows.length) return;
  let index = rows.findIndex(row => row === document.activeElement);
  const focused = allRows().find(row => row.id === rows[index]?.dataset.id);
  if (event.key === 'ArrowRight' && focused?.children?.length) {
    event.preventDefault();
    if (collapsed.has(focused.id) && !forcedExpansion()) { collapsed.delete(focused.id); render(); }
    else { const child = rows.slice(index + 1).find(element => allRows().find(row => row.id === element.dataset.id)?.parentId === focused.id); if (child) selectRow(child.dataset.id, true); }
    return;
  }
  if (event.key === 'ArrowLeft' && focused) {
    event.preventDefault(); if (focused.children?.length && !collapsed.has(focused.id) && !forcedExpansion()) { collapsed.add(focused.id); render(); } else if (focused.parentId) selectRow(focused.parentId, true); return;
  }
  if (event.key === 'ArrowDown') index = Math.min(rows.length - 1, index + 1);
  else if (event.key === 'ArrowUp') index = Math.max(0, index - 1);
  else if (event.key === 'Home') index = 0;
  else if (event.key === 'End') index = rows.length - 1; else return;
  event.preventDefault(); selectRow(rows[index].dataset.id, true);
});
for (const button of document.querySelectorAll('[data-filter]')) button.addEventListener('click', () => {
  filter = button.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(item => { item.classList.toggle('selected', item === button); item.setAttribute('aria-pressed', String(item === button)); }); render();
});
$('search').addEventListener('input', render);
for (const id of ['new-session', 'empty-new']) $(id).addEventListener('click', openDialog);
for (const id of ['close-dialog', 'cancel-dialog']) $(id).addEventListener('click', () => $('session-dialog').close());
$('session-dialog').addEventListener('close', () => { if (returnFocus?.isConnected && !returnFocus.hidden) returnFocus.focus(); });
document.querySelectorAll('[data-name]').forEach(button => button.addEventListener('click', () => { $('session-name').value = button.dataset.name; $('session-name').focus(); }));
$('session-form').addEventListener('submit', event => {
  event.preventDefault(); $('form-error').hidden = true;
  if (wizardStep < 2) { advanceWizard(); return; }
  try {
    const draft = state.createDraft($('session-name').value, $('session-directory').value, new FormData($('session-form')).get('color'), crypto.randomUUID(), new Date().toISOString(), { toolAccess: $('session-tool-access').value, network: $('session-network').checked ? 'ask' : 'off' });
    const next = [...drafts, draft];
    if (!saveDrafts(next)) { $('form-error').textContent = 'Could not save your draft. Please check local storage availability.'; $('form-error').hidden = false; return; }
    drafts = next; selectedId = draft.id; filter = 'all'; $('search').value = ''; $('process-type').value = 'all';
    securityPreferences = { toolAccess: draft.toolAccess, network: draft.network, approval: 'always-ask' };
    try { localStorage.setItem(securityStorageKey, JSON.stringify({ version: 1, ...securityPreferences })); } catch { toast('Draft saved; security choices could not be remembered for next time.'); }
    document.querySelectorAll('[data-filter]').forEach(button => { button.classList.toggle('selected', button.dataset.filter === 'all'); button.setAttribute('aria-pressed', String(button.dataset.filter === 'all')); });
    $('session-dialog').close(); setView('sessions'); render();
    returnFocus = Array.from($('session-list').children).find(row => row.dataset.id === draft.id) || $('new-session'); returnFocus.focus();
    toast('Session draft created. Nothing has been launched.'); announce(`${draft.name} draft created and selected.`);
  } catch { $('form-error').textContent = 'Enter a session name containing 1–60 characters.'; $('form-error').hidden = false; $('session-name').focus(); }
});
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') { event.preventDefault(); openDialog(); }
  if (event.key === 'Escape' && !$('session-dialog').open && $('search') === document.activeElement) { $('search').value = ''; render(); }
});
for (const view of ['sessions', 'diagnostics']) $(`nav-${view}`).addEventListener('click', () => setView(view));
$('refresh').addEventListener('click', refresh);
document.addEventListener('visibilitychange', () => { clearTimeout(timer); if (!document.hidden && !$('sessions-view').hidden) void refresh(); });
window.addEventListener('beforeunload', () => { clearTimeout(timer); clearTimeout(toastTimer); });
$('scan').addEventListener('click', async () => {
  $('scan').disabled = true; $('json').disabled = true; $('txt').disabled = true; $('diagnostic-status').textContent = 'Reading metadata…';
  try {
    const report = await window.diagnostics.collect();
    $('risks').replaceChildren(...report.risks.map(r => node('li', '', `${r.code}: ${r.message}`)));
    $('report').textContent = JSON.stringify(report, null, 2);
    $('diagnostic-status').textContent = `Report collected · ${report.limitations.length} collection limitations. Authentication remains unknown.`;
    $('json').disabled = false; $('txt').disabled = false;
  } catch { $('diagnostic-status').textContent = 'Diagnostics failed. Existing configurations remain unchanged.'; }
  finally { $('scan').disabled = false; }
});
for (const format of ['json', 'txt']) $(format).addEventListener('click', async () => {
  try { $('diagnostic-status').textContent = `Saved: ${await window.diagnostics.export(format)}`; }
  catch { $('diagnostic-status').textContent = 'Export failed. Check the local reports directory.'; }
});
// Keep tree controls local; they accept no executable or filesystem arguments.
$('session-list').setAttribute('role', 'tree');
const treeTools = node('div', 'tree-toolbar');
const typeLabel = node('label', '', 'Process type'); typeLabel.htmlFor = 'process-type';
const typeSelect = node('select'); typeSelect.id = 'process-type';
for (const [value, text] of [['all', 'All process types'], ['claude', 'Claude only'], ['subprocess', 'Subprocesses']]) { const option = node('option', '', text); option.value = value; typeSelect.append(option); }
typeSelect.addEventListener('change', render);
const expand = node('button', 'tree-action', 'Expand all'); expand.type = 'button'; expand.addEventListener('click', () => { collapsed.clear(); render(); });
const collapse = node('button', 'tree-action', 'Collapse all'); collapse.id = 'collapse-tree'; collapse.type = 'button'; collapse.addEventListener('click', () => { collapsed = new Set(observed.filter(row => row.children.length).map(row => row.id)); render(); });
treeTools.append(typeLabel, typeSelect, expand, collapse); $('session-list').before(treeTools);
// Wizard preferences describe future access; no preference is applied to an observed process.
const debugOption = node('option', '', 'Isolated debug / Playwright (requires verified environment)'); debugOption.value = 'isolated-debug'; $('session-tool-access').append(debugOption);
const networkLabel = node('label', 'network-choice'); const networkInput = node('input'); networkInput.type = 'checkbox'; networkInput.id = 'session-network'; networkLabel.append(networkInput, document.createTextNode('Request network access only when needed')); $('session-tool-access').after(networkLabel);
const saved = node('div', 'security-fixed'); saved.id = 'saved-security-summary'; saved.hidden = true;
const savedText = node('p'); savedText.id = 'saved-security-text'; const change = node('button', 'secondary', 'Review / change security'); change.type = 'button'; change.addEventListener('click', () => showWizardStep(1)); saved.append(node('strong', '', 'Your saved security summary'), savedText, change); document.querySelector('[data-page="0"]').prepend(saved);
$('wizard-next').addEventListener('click', advanceWizard); $('wizard-back').addEventListener('click', () => showWizardStep(Math.max(0, wizardStep - 1)));
const verifyNote = node('p', 'quiet', 'No account is linked. Verification needs an officially supported status mechanism.'); verifyNote.id = 'account-verification-note';
const verify = node('button', 'secondary', 'Verify account — unavailable'); verify.type = 'button'; verify.disabled = true; verify.setAttribute('aria-describedby', verifyNote.id); document.querySelector('.limits-panel').append(verify, verifyNote);
const settingsPanel = node('section', 'diagnostic-panel'); const settingsHeading = node('div', 'panel-heading');
const choose = node('button', 'secondary', 'Choose project folder'); choose.id = 'choose-settings'; choose.type = 'button'; choose.addEventListener('click', chooseSettings); settingsHeading.append(node('h2', '', 'Project settings · Read-only preview'), choose);
const settingsStatus = node('p', '', 'Choose a folder explicitly. Only .claude/settings.json and .claude/settings.local.json are checked. No credentials, environment values or hook commands are shown.'); settingsStatus.id = 'settings-status'; settingsStatus.setAttribute('role', 'status');
const settingsPreview = node('div'); settingsPreview.id = 'settings-preview'; settingsPanel.append(settingsHeading, settingsStatus, settingsPreview); $('diagnostics-view').append(settingsPanel);
const health = node('section', 'health-banner'); health.id = 'health-banner';
const healthText = node('div'); const healthTitle = node('strong', '', 'Checking your environment…'); healthTitle.id = 'health-title'; const healthCopy = node('p', '', 'Diagnostics remain available.'); healthCopy.id = 'health-copy'; healthText.append(healthTitle, healthCopy);
const reviewChecks = node('button', 'secondary', 'Review startup checks'); reviewChecks.type = 'button'; reviewChecks.addEventListener('click', showReadiness); health.append(healthText, reviewChecks); document.querySelector('main').prepend(health);
const startupDialog = node('dialog'); startupDialog.id = 'startup-dialog'; startupDialog.setAttribute('aria-labelledby', 'startup-title');
const startupHeading = node('h2', '', 'Environment readiness'); startupHeading.id = 'startup-title';
const results = node('ul', 'readiness-results'); results.id = 'readiness-results';
const acknowledgement = node('label', 'override-ack'); const ack = node('input'); ack.id = 'override-ack'; ack.type = 'checkbox'; ack.addEventListener('change', renderReadiness);
acknowledgement.append(ack, document.createTextNode('I understand these checks remain unresolved. Override readiness blocks for this app run only.'));
const controls = node('div', 'dialog-actions'); const rerun = node('button', 'secondary', 'Run checks again'); rerun.id = 'rerun-checks'; rerun.type = 'button'; rerun.addEventListener('click', runStartupChecks);
const override = node('button', 'secondary', 'Override readiness blocks'); override.id = 'override-checks'; override.type = 'button'; override.disabled = true;
override.addEventListener('click', async () => {
  if (!ack.checked || checkingReadiness) return;
  try { readinessState = withStorageCheck(await window.systemChecks.override()); renderReadiness(); startupDialog.close(); toast('Readiness override active for this app run. Unresolved issues remain visible.'); }
  catch { toast('Override could not be applied. Diagnostics remain available.'); }
});
const closeChecks = node('button', 'primary', 'Keep using app'); closeChecks.type = 'button'; closeChecks.addEventListener('click', () => startupDialog.close()); controls.append(rerun, override, closeChecks);
startupDialog.append(startupHeading, node('p', '', 'Read-only installation and runtime checks. Failure never intentionally aborts startup. Re-running checks clears the manual override. Launching and account verification remain unavailable until their separate requirements are met.'), results, acknowledgement, controls); document.body.append(startupDialog);
render(); void runStartupChecks(); void refresh();
