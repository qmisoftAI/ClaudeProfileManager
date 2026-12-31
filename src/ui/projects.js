/* Projects: remembers which account belongs to a folder. Rules and model are read from the project's own files. */
{
  const key = 'cpm.projects.v1', infos = new Map(), problems = new Map();
  let projects = [], drawn = '', opening = null, waiting = null;
  try { projects = state.projectsFromStorage(localStorage.getItem(key)); } catch { /* The list starts empty. */ }
  const status = text => { $('project-status').textContent = text; };
  const baseName = folder => folder.split(/[\\/]/).filter(Boolean).at(-1) || folder;
  const failed = { ok: false, message: 'Something went wrong. Nothing was opened or changed.' };
  function save(next) {
    try { localStorage.setItem(key, JSON.stringify({ version: 1, projects: next })); } catch { status('The project list could not be saved.'); return false; }
    projects = next; draw(); return true;
  }
  async function load(folder) {
    const result = await window.vscodeProject.view(folder, false).catch(() => failed);
    if (result.ok) { infos.set(folder, result.value); problems.delete(folder); } else { infos.delete(folder); problems.set(folder, result.message); }
    draw();
  }
  const modelText = connection => connection.kind === 'local' ? `${connection.model} · local, not Claude` : connection.kind === 'custom' ? 'Own settings in the project files. This may not be Claude.' : 'Claude';
  const rulesText = info => [...info.instructions, ...(info.ruleFiles ? [`${info.ruleFiles} rule ${info.ruleFiles === 1 ? 'file' : 'files'}`] : [])].join(', ') || 'None in this project';
  function button(label, className, name, work) { const item = node('button', className, label); item.type = 'button'; item.setAttribute('aria-label', `${label} ${name}`); item.addEventListener('click', work); return item; }
  function fact(title, ...content) { const box = node('div'); box.append(node('div', 'field-label', title), ...content); return box; }
  function draw() {
    const known = allAccounts(), signature = JSON.stringify([projects, [...infos], [...problems], known.map(account => [account.id, account.name]), accountEmails, opening]);
    if (signature === drawn) return; drawn = signature;
    $('project-empty').hidden = projects.length > 0;
    $('project-list').replaceChildren(...projects.map(project => {
      const card = node('section', 'project-card'), top = node('div', 'project-top'), heading = node('div'), facts = node('div', 'project-facts');
      const name = baseName(project.folder), info = infos.get(project.folder), account = known.find(item => item.id === project.accountId);
      heading.append(node('h2', '', name), node('p', 'project-path', info?.shown || project.folder));
      const open = button(opening === project.folder ? 'Opening…' : 'Open in VS Code', 'primary project-open', name, () => void openProject(project)); open.disabled = !info || !account || opening !== null;
      top.append(heading, open);
      const select = node('select', 'text-input'); select.setAttribute('aria-label', `Account for ${name}`);
      if (!account) { const none = node('option', '', 'Removed account: choose another'); none.value = ''; select.append(none); }
      for (const item of known) { const option = node('option', '', accountEmails[item.id] ? `${item.name} (${accountEmails[item.id]})` : item.name); option.value = item.id; select.append(option); }
      select.value = account ? account.id : '';
      select.addEventListener('change', () => { if (select.value) save(projects.map(item => item.folder === project.folder ? { ...item, accountId: select.value } : item)); });
      const setup = button('Set up…', 'secondary project-setup', name, () => void openSetup(project.folder)); setup.disabled = !info;
      facts.append(fact('Account', select),
        fact('Model', node('p', info && info.connection.kind !== 'claude' ? 'project-local' : '', info ? modelText(info.connection) : '—'), setup),
        fact('Rules', node('p', '', info ? rulesText(info) : '—'), button('Compare rules…', 'secondary', name, () => setView('rules'))));
      card.append(top); if (problems.has(project.folder)) card.append(node('p', 'form-error', problems.get(project.folder)));
      card.append(facts, button('Remove from list', 'secondary project-remove', name, () => { if (save(projects.filter(item => item.folder !== project.folder))) status(`${name} was removed from this list. Its folder and files are unchanged.`); }));
      return card;
    }));
  }
  async function openProject(project, accepted = false) {
    if (readinessBlocked('start-claude')) { showReadiness(); return; }
    if (opening !== null) return;
    opening = project.folder; draw(); status('Checking the account and opening VS Code…');
    const result = await window.vscodeProject.open(project.folder, project.accountId, accepted).catch(() => failed);
    opening = null; draw();
    if (!result.ok) { status(result.message); return; }
    if (result.value.opened) { status(`VS Code was asked to open ${baseName(project.folder)} as ${accountName(project.accountId)}. If the project was already open there, close that window and open it from here again.`); return; }
    status(''); waiting = project; $('mismatch-text').textContent = result.value.problem; $('mismatch-dialog').showModal(); $('mismatch-title').focus();
  }
  $('mismatch-cancel').addEventListener('click', () => $('mismatch-dialog').close());
  $('mismatch-open').addEventListener('click', () => { const project = waiting; $('mismatch-dialog').close(); if (project) void openProject(project, true); });
  $('mismatch-dialog').addEventListener('close', () => { waiting = null; });
  $('add-project').addEventListener('click', async () => {
    if (readinessBlocked('start-claude')) { showReadiness(); return; }
    $('add-project').disabled = true; const result = await window.vscodeProject.pick().catch(() => failed); $('add-project').disabled = false;
    if (!result.ok) { status(result.message); return; }
    if (!result.value) return;
    const { folder } = result.value; infos.set(folder, result.value); problems.delete(folder);
    if (projects.some(item => item.folder === folder)) { draw(); status('This project is already in the list.'); }
    else if (!save([...projects, { folder, accountId: activeId }])) return;
    else status('Project added. Check its account, then save the setup or cancel to leave its files as they are.');
    void openSetup(folder);
  });
  $('nav-projects').addEventListener('click', () => { draw(); for (const project of projects) void load(project.folder); });

  // Setup: every choice asks the main process for a new plan. Only the newest answer counts.
  let setupFolder = null, models = null, picked = null, plan = null, turn = 0, saving = false;
  const kind = () => document.querySelector('input[name="project-model"]:checked')?.value;
  const problem = text => { $('project-error').textContent = text; $('project-error').hidden = !text; };
  const size = bytes => bytes ? `${(bytes / 1e9).toFixed(1)} GB` : '';
  const ready = () => { $('project-confirm').disabled = saving || !plan || !$('project-items').querySelector('input:checked'); };
  async function replan() {
    const mine = ++turn; plan = null; problem(''); $('project-items').replaceChildren(); $('project-notices').replaceChildren(); $('project-warnings').replaceChildren(); ready();
    const local = kind() === 'local'; $('project-local').hidden = !local; $('project-context-row').hidden = !picked;
    if (local && !picked) { $('project-items').append(node('p', 'quiet', 'Choose a model first.')); return; }
    const result = await window.vscodeProject.plan(local ? picked.name : null, local ? Number($('project-context').value) : 0).catch(() => failed);
    if (mine !== turn) return;
    if (!result.ok) { problem(result.message); return; }
    plan = result.value;
    $('project-items').replaceChildren(...plan.items.map(item => {
      const row = node('div', 'rules-item'), label = node('label'), input = node('input'); input.type = 'checkbox'; input.value = item.file; input.checked = true; input.disabled = item.required;
      label.append(input, node('span', '', item.file), node('span', 'badge neutral', item.action === 'new' ? 'New file' : 'Change')); row.append(label, node('p', 'rules-note', item.note), node('pre', '', item.text)); return row;
    }));
    if (!plan.items.length) $('project-items').append(node('p', 'quiet', 'Nothing. The project is already set up like this.'));
    $('project-notices').replaceChildren(...plan.notices.map(text => node('li', '', text)));
    $('project-warnings').replaceChildren(...[...(local && picked.note ? [picked.note] : []), ...plan.warnings].map(text => node('li', '', text)));
    ready();
  }
  function drawModels() {
    $('project-model-list').replaceChildren(...(models?.models || []).map(model => {
      const label = node('label'), input = node('input'), text = node('span', '', model.name); input.type = 'radio'; input.name = 'project-local-model'; input.value = model.name; input.disabled = Boolean(model.problem); input.checked = picked?.name === model.name;
      text.append(node('small', '', [model.detail, size(model.bytes), model.loaded ? 'loaded now' : '', model.problem].filter(Boolean).join(' · '))); label.append(input, text); return label;
    }));
  }
  function pick(model) {
    picked = model;
    $('project-context').replaceChildren(...(model?.contexts || []).map(value => { const option = node('option', '', `${Math.round(value / 1024)}k (${value} tokens)`); option.value = String(value); return option; }));
    if (model) $('project-context').value = String(model.context);
  }
  async function listLocal(wanted) {
    pick(null); models = null; drawModels(); void replan(); const asked = turn;
    $('project-models').disabled = true; $('project-models-status').textContent = 'Asking Ollama. This loads no model…';
    const result = await window.vscodeProject.models($('project-address').value).catch(() => failed);
    $('project-models').disabled = false;
    if (asked !== turn || !$('project-dialog').open) return;
    if (!result.ok) { $('project-models-status').textContent = result.message; return; }
    models = result.value; $('project-address').value = models.address;
    $('project-models-status').textContent = models.models.length ? `${models.models.length} installed ${models.models.length === 1 ? 'model' : 'models'}.` : 'This Ollama has no models yet.';
    const current = models.models.find(model => model.name === wanted && !model.problem); if (current) pick(current);
    drawModels(); if (current) void replan();
  }
  async function openSetup(folder) {
    if (readinessBlocked('start-claude')) { showReadiness(); return; }
    const result = await window.vscodeProject.view(folder, true).catch(() => failed);
    if (!result.ok) { status(result.message); return; }
    const info = result.value, local = info.connection.kind === 'local';
    setupFolder = folder; models = null; pick(null); drawModels(); $('project-models-status').textContent = '';
    $('project-folder').textContent = info.shown; $('project-address').value = local ? info.connection.address : info.address;
    document.querySelector(`input[name="project-model"][value="${local ? 'local' : 'claude'}"]`).checked = true;
    $('project-dialog').showModal(); $('project-title').focus();
    if (local) void listLocal(info.connection.model); else void replan();
  }
  for (const input of document.querySelectorAll('input[name="project-model"]')) input.addEventListener('change', () => { if (kind() === 'local' && !models) void listLocal(); else void replan(); });
  $('project-models').addEventListener('click', () => void listLocal(picked?.name));
  $('project-address').addEventListener('input', () => { models = null; pick(null); drawModels(); $('project-models-status').textContent = 'Press List models for this address.'; void replan(); });
  $('project-model-list').addEventListener('change', event => { pick(models?.models.find(model => model.name === event.target.value) || null); void replan(); });
  $('project-context').addEventListener('change', () => void replan());
  $('project-items').addEventListener('change', ready);
  $('project-cancel').addEventListener('click', () => $('project-dialog').close());
  $('project-dialog').addEventListener('close', () => { turn++; plan = null; });
  $('project-confirm').addEventListener('click', async () => {
    if (saving || !plan) return;
    saving = true; const files = Array.from($('project-items').querySelectorAll('input:checked'), input => input.value), id = plan.id; ready();
    const result = await window.vscodeProject.apply(id, files).catch(() => failed);
    saving = false;
    if (!result.ok) { await replan(); problem(result.message); return; }
    const { written, failed: missed } = result.value; $('project-dialog').close();
    status([written.length ? `Saved: ${written.join(', ')}. If the project is open in VS Code, reload its window.` : 'No file was changed.', missed.length ? `Not saved: ${missed.join(', ')}. The file changed in the meantime, or the folder cannot be written to.` : ''].filter(Boolean).join(' '));
    void load(setupFolder);
  });
}
