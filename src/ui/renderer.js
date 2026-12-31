/* Accounts are added here; instances are observed. Selecting either changes nothing. Ending a process is in processes.js and needs a confirmation. */
const $ = id => document.getElementById(id);
const state = window.SessionState;
const accountsStorageKey = 'cpm.accounts.v1';
const activeStorageKey = 'cpm.active-account.v1';
const startedStorageKey = 'cpm.instances.v1';
const activityStorageKey = 'cpm.account-activity.v1';
const legacyDraftsKey = 'cpm.session-drafts.v1';
const aliasStorageKey = 'cpm.process-aliases.v1';
const securityStorageKey = 'cpm.security-preferences.v1';
let securityPreferences = null, wizardStep = 0, readingSettings = false;
let readinessState = null, checkingReadiness = false;
let aliases = {}, collapsed = new Set(), seenBranches = new Set(), lastSnapshot = null;
// selectedId is the inspected process only. The active account is separate and always set.
let accounts = [], activeId = state.existingLogin.id, observed = [], started = [], selectedId = null;
// Account details stay in memory: they are shown, never stored.
let accountBusy = false, activity = {}; const signIn = new Map(), signingIn = new Set();
let observationAvailable = false, observedAt = null, busy = false;
let timer, toastTimer, returnFocus, accountToRemove = null;
let lastAccountsSignature = '', lastListSignature = '', lastDetailsSignature = '';
try {
  const stored = localStorage.getItem(accountsStorageKey);
  accounts = stored === null ? state.accountsFromLegacyDrafts(localStorage.getItem(legacyDraftsKey)) : state.accountsFromStorage(stored);
  if (stored === null && accounts.length) localStorage.setItem(accountsStorageKey, JSON.stringify({ version: 1, accounts }));
} catch { /* Save failures are shown explicitly. */ }
try { started = state.startedFromStorage(localStorage.getItem(startedStorageKey)); } catch { /* Accounts of earlier instances stay unknown. */ }
try { activity = state.activityFromStorage(localStorage.getItem(activityStorageKey)); } catch { /* Earlier times stay unknown. */ }
try { activeId = state.activeAccountFromStorage(localStorage.getItem(activeStorageKey), accounts); } catch { /* Fall back to the existing login. */ }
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
function allAccounts() { return [state.existingLogin, ...accounts]; }
function forcedExpansion() { return Boolean($('search').value.trim()) || $('process-type').value !== 'all'; }
function formattedTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
const accountRows = () => Array.from($('account-list').querySelectorAll('.account-row'));
let codeOpen = false, desktopRuns = new Set();
// An earlier version could exchange the normal Desktop's folder. Then the original folder is still set aside and can be put back.
const originalAway = () => desktop.supported && desktop.active !== state.existingLogin.id;
let desktop = { supported: false, active: state.existingLogin.id, prepared: [state.existingLogin.id] }, desktopSwitching = false;
const isSignedIn = id => signIn.get(id)?.signedIn === true;
const signInLabel = id => signingIn.has(id) ? 'Signing in…' : !signIn.has(id) ? 'Sign-in not checked' : isSignedIn(id) ? 'Signed in' : 'Not signed in';
const methodLabel = method => ({ 'claude.ai': 'Claude subscription (claude.ai)', api_key: 'API key', api_key_helper: 'API key from a helper script', oauth_token: 'Long-lived token', third_party: 'Cloud provider' })[method] || 'Not reported';
function noteActivity(id, field) {
  const known = Object.fromEntries(Object.entries(activity).filter(([key]) => accounts.some(account => account.id === key)));
  activity = { ...known, [id]: { signedIn: null, started: null, ...known[id], [field]: new Date().toISOString() } };
  try { localStorage.setItem(activityStorageKey, JSON.stringify({ version: 1, accounts: Object.entries(activity).map(([id, times]) => ({ id, ...times })) })); } catch { /* Only these times are lost. */ }
}
// The address registered for the account, or its name. Neither says who is signed in.
const accountLabel = id => id && (accountEmails[id] || accountName(id));
const accountName = id => id && (allAccounts().find(account => account.id === id)?.name || 'Removed account');
function saveStarted(next) {
  started = next;
  try { localStorage.setItem(startedStorageKey, JSON.stringify({ version: 1, instances: next })); } catch { /* Only the account label of an instance is lost. */ }
}
async function accountAction(work) {
  if (accountBusy) return;
  accountBusy = true; render();
  try {
    const result = await work();
    if (!result.ok) { toast(result.message); announce(result.message); }
    return result.ok ? result.value : null;
  } catch { toast('Something went wrong. Your existing login was not changed.'); return null; }
  finally { accountBusy = false; render(); }
}
async function startAccount(account) {
  if (readinessBlocked('start-claude')) { showReadiness(); return; }
  const instance = await accountAction(() => window.accountActions.start(account.id, account.directory));
  if (!instance) return;
  noteActivity(account.id, 'started'); saveStarted([...started, instance]);
  toast(`Claude Code opened as ${account.name}.`); void refresh();
}
async function signInAccount(account) {
  if (readinessBlocked('start-claude')) { showReadiness(); return; }
  if (signingIn.has(account.id)) return;
  signingIn.add(account.id); render(); toast('Finish signing in in the window that opens. Check that the browser shows the right account.');
  try {
    const result = await window.accountActions.login(account.id);
    if (!result.ok) { toast(result.message); announce(result.message); return; }
    signIn.set(account.id, result.value);
    if (result.value.signedIn) noteActivity(account.id, 'signedIn');
    toast(result.value.signedIn ? `${account.name} is signed in. You can start Claude Code now.` : `${account.name} is still not signed in. The sign-in window was closed before it finished.`);
  } catch { toast('Something went wrong. Your existing login was not changed.'); }
  finally { signingIn.delete(account.id); render(); }
}
// Accounts added here are looked up once at startup, so that a signed-in account can be started right away.
async function checkAllAccounts() {
  for (const account of [...accounts]) {
    if (signIn.has(account.id) || signingIn.has(account.id)) continue;
    try { const result = await window.accountActions.check(account.id); if (result.ok) { signIn.set(account.id, result.value); render(); } } catch { /* Stays "not checked". */ }
  }
}
async function checkAccount(account) {
  signIn.delete(account.id);
  const result = await accountAction(() => window.accountActions.check(account.id));
  if (!result) return;
  signIn.set(account.id, result); render();
  toast(result.signedIn ? `${account.name}: signed in.` : `${account.name}: not signed in${account.builtIn ? '' : ' yet. Press Sign in'}.`);
}
function selectRow(id, focus = false) {
  selectedId = id; accountToRemove = null; render();
  if (focus) Array.from($('session-list').children).find(row => row.dataset.id === id)?.focus();
  const row = observed.find(row => row.id === id);
  if (row) announce(`${row.name} selected. The active account is unchanged.`);
}
function activateAccount(id) {
  const account = allAccounts().find(account => account.id === id); if (!account) return;
  const changed = activeId !== id;
  activeId = id; selectedId = null; accountToRemove = null;
  try { localStorage.setItem(activeStorageKey, JSON.stringify({ version: 1, id })); } catch { toast('The active account could not be saved for next time.'); }
  render();
  if (changed) announce(`${account.name} selected. Nothing was opened.`);
}
function renderAccounts() {
  const rows = allAccounts();
  const running = rows.filter(account => desktopRuns.has(account.id)).map(account => account.name).join(', ');
  $('account-count').textContent = String(rows.length); $('nav-count').textContent = String(rows.length);
  $('active-account').textContent = desktop.supported ? String(desktopRuns.size) : '—'; $('active-caption').textContent = !desktop.supported ? 'Only available on Windows' : running || 'Not running'; $('active-caption').title = running;
  const signature = JSON.stringify([rows, activeId, [...signIn], [...signingIn], desktop, accountEmails, [...desktopRuns], accountBusy, desktopSwitching]);
  if (signature === lastAccountsSignature) return;
  lastAccountsSignature = signature;
  const focused = $('account-list').contains(document.activeElement) ? document.activeElement : null, focusedId = focused?.dataset.id, focusedOpen = focused?.dataset.open;
  $('account-list').replaceChildren(...rows.map(account => {
    const isActive = account.id === activeId;
    const button = node('button', 'account-row list-row'); button.type = 'button'; button.dataset.id = account.id; button.title = account.name;
    button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(isActive)); button.tabIndex = isActive ? 0 : -1;
    const icon = node('span', `row-icon ${account.color}`, '◇'); icon.setAttribute('aria-hidden', 'true');
    const main = node('span', 'row-main'); main.append(node('span', 'row-name', account.name), node('span', 'row-subtitle', emailOf(account) || (account.builtIn ? 'The Claude login already on this computer' : 'E-mail address missing')));
    const status = node('span', 'row-status');
    if (desktopRuns.has(account.id)) status.append(node('span', 'badge running', '● Running'));
    button.append(icon, main, status);
    // The button stands next to the row, not inside it, so that both work with keyboard and screen reader.
    const item = node('div', 'account-item'); item.setAttribute('role', 'presentation');
    const open = node('button', 'primary open-desktop', 'Open Claude Desktop'); open.type = 'button'; open.hidden = !desktop.supported; open.disabled = accountBusy || desktopSwitching;
    open.dataset.open = account.id; open.setAttribute('aria-label', `Open Claude Desktop as ${account.name}`);
    open.addEventListener('click', () => { void openAccountDesktop(account); });
    const withFolder = node('button', 'secondary open-folder', 'With folder…'); withFolder.type = 'button'; withFolder.hidden = open.hidden; withFolder.disabled = open.disabled;
    withFolder.title = 'Choose a working folder. Claude Desktop then starts a new Code session in it.'; withFolder.setAttribute('aria-label', `Open Claude Desktop as ${account.name} with a working folder`);
    withFolder.addEventListener('click', () => { void openAccountFolder(account); });
    item.append(button, open, withFolder); return item;
  }));
  if (focusedId) accountRows().find(row => row.dataset.id === focusedId)?.focus();
  if (focusedOpen) Array.from($('account-list').querySelectorAll('.open-desktop')).find(open => open.dataset.open === focusedOpen)?.focus();
}
function render() {
  const rows = observed;
  const treeFilter = $('process-type').value;
  const visible = state.visibleRows(rows, treeFilter, $('search').value, [...collapsed]);
  const selected = rows.find(row => row.id === selectedId);
  $('collapse-tree').disabled = forcedExpansion();
  $('collapse-tree').title = forcedExpansion() ? 'Clear search and process-type filters to collapse branches.' : 'Collapse every branch';
  renderAccounts();
  const processCount = observed.filter(row => row.role === 'claude').length;
  $('running-count').textContent = observationAvailable ? String(observed.filter(row => row.instance).length) : '—';
  $('running-caption').textContent = observationAvailable ? `Estimated from ${processCount} Claude ${processCount === 1 ? 'process' : 'processes'}` : 'Process visibility unavailable';
  renderProcessPanel(selected);
  const signature = JSON.stringify([visible, selectedId, observationAvailable, accounts, accountEmails]);
  if (signature !== lastListSignature) {
    const focusedId = $('session-list').contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const fragment = document.createDocumentFragment();
    visible.forEach((row, index) => {
      const active = row.id === selectedId;
      const button = node('button', 'session-row list-row');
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
      const icon = node('span', `row-icon ${row.color}`, '⌘'); icon.setAttribute('aria-hidden', 'true');
      const main = node('span', 'row-main'); main.append(node('span', 'row-name', row.name));
      button.title = `${row.name} · ${row.executable} · PID ${row.pid} · Reported parent ${row.parentPid}`;
      main.append(node('span', 'row-subtitle', `${row.executable} · PID ${row.pid} · Parent ${row.parentPid}`));
      const status = node('span', 'row-status');
      if (row.instance) status.append(node('span', 'badge neutral', accountLabel(row.accountId) || 'Account unknown'));
      else if (row.role === 'context') status.append(node('span', 'badge neutral', 'Parent context'));
      else if (row.role === 'subprocess') status.append(node('span', 'badge neutral', 'Subprocess'));
      status.append(node('span', `badge ${observationAvailable ? 'running' : 'unknown'}`, observationAvailable ? '● Running' : 'Status unknown'));
      button.append(branch, icon, main, status); fragment.append(button);
    });
    $('session-list').replaceChildren(fragment); lastListSignature = signature;
    if (focusedId) Array.from($('session-list').children).find(row => row.dataset.id === focusedId)?.focus();
  }
  $('empty-state').hidden = visible.length !== 0;
  const searching = $('search').value.trim().length > 0;
  $('empty-title').textContent = searching ? 'No matching processes' : observationAvailable ? 'No Claude processes detected' : 'Process visibility is unavailable';
  $('empty-copy').textContent = searching ? 'Try another name or process ID.' : observationAvailable ? 'Claude appears here while it is running.' : 'Permissions or script policy may prevent observation. No processes were changed.';
  renderDetails(selected || allAccounts().find(account => account.id === activeId));
}
function detailValue(list, label, value, monospace = false) {
  const group = node('div'); group.append(node('dt', '', label), node('dd', monospace ? 'monospace' : '', value)); list.append(group);
}
function originalFolderNote() {
  const section = node('div', 'original-folder'); section.id = 'original-folder'; section.hidden = !originalAway();
  const found = desktop.prepared.includes(state.existingLogin.id);
  const back = node('button', 'secondary wrap', 'Put my original folder back…'); back.type = 'button'; back.hidden = !found; back.disabled = accountBusy || desktopSwitching;
  back.addEventListener('click', () => { void openDesktopRestore(); });
  section.append(node('strong', '', found ? 'Your original Desktop folder is set aside' : 'Your original Desktop folder was not found'),
    node('p', 'quiet', found ? 'An earlier account switch put another folder in its place. You can keep it this way: your chats are in your Claude account. Your earlier Desktop settings and local Cowork data are in the folder that is set aside.' : 'An earlier account switch set it aside, but it is not at the expected place. SWITCH-BACK.txt in this app\'s data folder names it.'), back);
  return section;
}
// The e-mail registers an account and selects its Desktop folder. The main process keeps it, outside the project.
let accountEmails = {}, emailDraft = null;
const emailOf = account => accountEmails[account.id] || '';
async function loadEmails() {
  const result = await window.emailStore.all().catch(() => null);
  if (result?.ok) accountEmails = result.value; else toast(result?.message || 'The saved e-mail addresses could not be read.');
  // An earlier version kept them in the window's own storage.
  try {
    const old = JSON.parse(localStorage.getItem('cpm.desktop-email.v1') || '{}');
    if (result?.ok) { for (const account of accounts) if (typeof old[account.id] === 'string' && !emailOf(account)) { const moved = await window.emailStore.set(account.id, old[account.id]); if (moved.ok) accountEmails = moved.value; } localStorage.removeItem('cpm.desktop-email.v1'); }
  } catch { /* It can be entered again. */ }
  // Addresses whose account no longer exists would block that address for a new account.
  if (result?.ok) for (const id of Object.keys(accountEmails)) if (!allAccounts().some(account => account.id === id)) { const cleared = await window.emailStore.set(id, '').catch(() => null); if (cleared?.ok) accountEmails = cleared.value; }
  render(); void loadRunning();
}
async function saveEmail(account, email) {
  if (email && email.toLowerCase() === emailOf(account)) return true;
  const saved = await accountAction(() => window.emailStore.set(account.id, email));
  if (saved) { accountEmails = saved; render(); } return Boolean(saved);
}
async function loadRunning() {
  const known = accounts.filter(account => emailOf(account));
  try {
    const result = await window.desktopAccount.running(known.map(emailOf)); if (!result.ok || !result.value) return;
    desktopRuns = new Set([...(result.value.normal ? [state.existingLogin.id] : []), ...known.filter((_, index) => result.value.accounts[index]).map(account => account.id)]); renderAccounts();
  } catch { /* The last known state stays. */ }
}
// Opens the account's own Desktop window. If it is already running, Desktop brings that window to the front.
async function openAccountDesktop(account) {
  if (account.builtIn) { if (await accountAction(() => window.desktopAccount.open())) toast('Your normal Claude Desktop is opening.'); void loadRunning(); return; }
  const email = emailOf(account);
  if (!email) { activateAccount(account.id); $('open-as-email').focus(); toast(`Enter the e-mail address of ${account.name} once.`); return; }
  toast(`Opening Claude Desktop for ${account.name}…`);
  const result = await accountAction(() => window.desktopAccount.openAs(email));
  if (result) { if (result.first) activateAccount(account.id); toast(result.first ? 'A separate window opened. Sign in there once, with e-mail and code.' : `Claude Desktop is open for ${account.name}.`); }
  void loadRunning();
}
// The last working folder of each account, only as a starting point for the folder dialog.
const workFoldersKey = 'cpm.desktop-work-folders.v1';
let workFolders = {};
try { const stored = JSON.parse(localStorage.getItem(workFoldersKey)); if (stored && typeof stored === 'object') workFolders = Object.fromEntries(Object.entries(stored).filter(([, value]) => typeof value === 'string' && value.length <= 240)); } catch { /* The dialog starts at its usual place. */ }
async function openAccountFolder(account) {
  if (!account.builtIn && !emailOf(account)) { void openAccountDesktop(account); return; }
  const result = await accountAction(() => window.desktopAccount.openFolder(account.builtIn ? '' : emailOf(account), workFolders[account.id] || account.directory || ''));
  if (!result) return;
  workFolders = { ...Object.fromEntries(Object.entries(workFolders).filter(([id]) => allAccounts().some(item => item.id === id))), [account.id]: result.folder };
  try { localStorage.setItem(workFoldersKey, JSON.stringify(workFolders)); } catch { /* Asked again next time. */ }
  activateAccount(account.id); render();
  toast(result.first ? 'A separate window opened. Sign in there first, then choose the folder again.' : 'Claude Desktop is opening. It may ask whether you trust the folder.'); void loadRunning();
}
function workFolderNote(account) {
  const folder = workFolders[account.id], section = node('div', 'original-folder'); section.id = 'work-folder'; section.hidden = !folder || !desktop.supported;
  if (!folder) return section;
  const copy = node('button', 'secondary', 'Copy path'); copy.type = 'button';
  copy.addEventListener('click', async () => { if (await accountAction(() => window.desktopAccount.copyFolder(folder))) toast('Path copied.'); });
  section.append(node('strong', '', 'Last working folder'), node('p', 'monospace folder-path', folder), copy, node('p', 'quiet', 'If Claude Desktop did not take the folder, choose it there: Code, then the folder menu, then "Open a folder".')); return section;
}
function openAsForm(account) {
  const form = node('form', 'open-as'); form.id = 'open-as';
  const label = node('label', 'field-label', 'Account e-mail'); label.htmlFor = 'open-as-email';
  const input = node('input', 'text-input'); input.id = 'open-as-email'; input.type = 'email'; input.required = true; input.maxLength = 200; input.autocomplete = 'off'; input.placeholder = 'name@example.com';
  input.value = emailDraft?.id === account.id ? emailDraft.value : emailOf(account) || signIn.get(account.id)?.email || '';
  input.addEventListener('input', () => { emailDraft = { id: account.id, value: input.value }; });
  const open = node('button', 'secondary', 'Save e-mail'); open.type = 'submit'; open.disabled = accountBusy || desktopSwitching;
  const place = node('div'); place.id = 'open-as-folder';
  const showFolder = async action => {
    const email = input.value.trim(); if (!input.checkValidity() || !email.includes('.')) { place.replaceChildren(); return; }
    const result = action === 'show' ? await window.desktopAccount.folder(email, action).catch(() => null) : await accountAction(() => window.desktopAccount.folder(email, action)).then(value => value && { ok: true, value });
    if (action !== 'show') { if (result) toast('Folder changed. The old folder was left as it is.'); return; }
    if (!result?.ok) return;
    const change = node('button', 'secondary', 'Change folder…'); change.type = 'button'; change.addEventListener('click', () => { void showFolder('choose'); });
    const back = node('button', 'secondary', 'Use the default folder'); back.type = 'button'; back.hidden = result.value.isDefault; back.addEventListener('click', () => { void showFolder('default'); });
    place.replaceChildren(node('p', 'quiet', 'Login and data folder'), node('p', 'monospace folder-path', result.value.path), ...result.value.notes.map(text => node('p', 'quiet', `Note: ${text}`)), change, back);
  };
  if (!account.builtIn) input.addEventListener('change', () => { void showFolder('show'); });
  if (desktop.supported && !account.builtIn) void showFolder('show');
  const forget = node('button', 'secondary', 'Forget e-mail'); forget.type = 'button'; forget.hidden = !emailOf(account); forget.disabled = accountBusy;
  forget.addEventListener('click', async () => { if (await saveEmail(account, '')) { emailDraft = { id: account.id, value: '' }; toast(`E-mail address of ${account.name} removed from this app. Its folder and login stay.`); void loadRunning(); } });
  form.append(label, input, open, forget, place, node('p', 'quiet', account.builtIn ? 'The account you use in your normal Claude Desktop. The open-claude command then opens that window for this e-mail.' : 'First time only: sign in in the new window with e-mail and code. In the browser choose "Sign in with a code", not Google and not "Open Claude", because those go to your normal window.'));
  form.addEventListener('submit', async event => {
    event.preventDefault(); const email = input.value.trim(); if (!await saveEmail(account, email)) return;
    emailDraft = null; toast(`E-mail address saved for ${account.name}.`); void loadRunning();
  });
  return form;
}
function renderDetails(row) {
  const signature = JSON.stringify([row, observationAvailable, accountToRemove, accountBusy, desktopSwitching, signInLabel(row.id), signIn.get(row.id), activity[row.id], desktop, accountEmails, workFolders[row.id], observed.filter(p => p.instance && p.accountId === row.id).length, accountName(row.accountId)]);
  if (signature === lastDetailsSignature) return;
  lastDetailsSignature = signature;
  const isAccount = row.kind === 'account';
  const panel = $('details'); panel.replaceChildren(node('span', 'eyebrow', isAccount ? 'ACCOUNT DETAILS' : row.instance ? 'INSTANCE DETAILS' : 'PROCESS DETAILS'));
  const titleRow = node('div', 'detail-title-row'); titleRow.append(node('span', `detail-icon ${row.color}`, isAccount ? '◇' : '⌘'), node('span', 'badge neutral', 'Selected'));
  const title = node('h2', '', row.name); title.id = 'details-title'; panel.append(titleRow, title);
  const list = node('dl', 'details-list'), codeList = node('dl', 'details-list');
  if (isAccount) {
    if (desktop.supported) detailValue(list, 'Claude Desktop', row.builtIn ? 'Your normal Desktop, as opened from the Start menu' : 'Opens in its own window, next to your normal Desktop');
    if (desktop.supported) detailValue(list, 'Who is signed in there', 'Not visible to this app. Desktop shows it when you click your initials at the bottom left.');
    detailValue(codeList, 'Claude Code sign-in', signInLabel(row.id));
    const known = signIn.get(row.id);
    if (known?.signedIn) {
      detailValue(codeList, 'Email', known.email || 'Not reported'); detailValue(codeList, 'Organization', known.organization || 'Not reported');
      detailValue(codeList, 'Plan', known.plan ? known.plan[0].toUpperCase() + known.plan.slice(1) : 'Not reported'); detailValue(codeList, 'Sign-in method', methodLabel(known.method));
      detailValue(codeList, 'Login ends', known.loginEnds ? formattedTime(known.loginEnds) : 'Not reported');
    }
    const times = activity[row.id];
    detailValue(codeList, 'Last login', row.builtIn ? 'Not known · Not signed in through this app' : times?.signedIn ? formattedTime(times.signedIn) : isSignedIn(row.id) ? 'Not known' : 'Never in this app');
    if (!row.builtIn) {
      detailValue(codeList, 'Last started', times?.started ? formattedTime(times.started) : 'Never');
      detailValue(codeList, 'Running instances', observationAvailable ? String(observed.filter(p => p.instance && p.accountSource === 'started' && p.accountId === row.id).length) : 'Unknown');
    }
    if (known) detailValue(codeList, 'Login folder', known.folder, true);
  }
  if (row.builtIn) {
    detailValue(list, 'What it is', 'The Claude login already on this computer'); detailValue(list, 'Protection', 'Never signed out or deleted by this app');
  } else if (isAccount) {
    detailValue(list, 'Default folder', row.directory || 'Not set', true); detailValue(list, 'Added', formattedTime(row.createdAt));
    detailValue(list, 'Preferred access', accessLabel(row.toolAccess)); detailValue(list, 'Network preference', row.network === 'ask' ? 'Ask before access' : 'Off'); detailValue(list, 'Enforcement', 'Not applied yet');
  } else {
    detailValue(list, 'Status', observationAvailable ? 'Running · Observed only' : 'Unknown · Last observation retained');
    detailValue(list, 'Executable', row.executable, true);
    detailValue(list, 'Process ID / reported parent', `${row.pid} / ${row.parentPid}`, true); detailValue(list, 'Process start', formattedTime(row.started));
    detailValue(list, 'Tree role', row.instance ? 'Claude instance (topmost Claude process)' : row.role === 'claude' ? 'Claude process · part of an instance' : row.role === 'subprocess' ? 'Descendant of Claude' : 'Parent context');
    detailValue(list, 'Account', accountName(row.accountId) || 'Unknown · No registered account matches'); if (row.accountId) detailValue(list, 'Registered e-mail', accountEmails[row.accountId] || 'None saved for this account'); if (row.accountId) detailValue(list, 'How this is known', row.accountSource === 'folder' ? 'The window uses this account\'s Desktop folder. Who is signed in there is not visible to this app.' : 'Started from this app under this account. Who is signed in there may have changed.'); detailValue(list, 'Sessions', 'Conversations are not visible to this app'); detailValue(list, 'Control', endBlocked(row) || 'Runs until you end it here and confirm');
  }
  panel.append(list);
  const codeSection = (buttons, text) => {
    const section = node('details', 'code-section'); section.open = codeOpen; section.addEventListener('toggle', () => { codeOpen = section.open; });
    const row = node('div', 'detail-actions'); row.append(...buttons);
    section.append(node('summary', '', 'Claude Code in a terminal (optional)'), row, codeList, node('p', 'quiet', text)); return section;
  };
  if (row.builtIn) {
    const actions = node('div', 'detail-actions');
    const check = node('button', 'secondary', 'Check sign-in'); check.type = 'button'; check.disabled = accountBusy; check.addEventListener('click', () => { void checkAccount(row); });
    actions.append(workFolderNote(row), openAsForm(row), originalFolderNote()); list.before(actions); panel.append(codeSection([check], 'Your usual Claude Code login. This app only looks at it when you press the button.'));
  } else if (isAccount) {
    const actions = node('div', 'detail-actions');
    const ready = isSignedIn(row.id), waiting = signingIn.has(row.id);
    const login = node('button', 'primary', waiting ? 'Waiting for sign-in…' : 'Sign in'); login.type = 'button'; login.disabled = accountBusy || waiting; login.hidden = ready; login.addEventListener('click', () => { void signInAccount(row); });
    const start = node('button', ready ? 'primary' : 'secondary', 'Start Claude Code'); start.type = 'button'; start.disabled = accountBusy || !ready; start.title = ready ? 'Open a new Claude Code window' : 'Sign in first'; start.addEventListener('click', () => { void startAccount(row); });
    const check = node('button', 'secondary', 'Check sign-in'); check.type = 'button'; check.disabled = accountBusy || waiting; check.addEventListener('click', () => { void checkAccount(row); });
    const remove = node('button', 'danger-button remove-account', accountToRemove === row.id ? 'Confirm remove account' : 'Remove account'); remove.type = 'button';
    remove.disabled = accountBusy;
    remove.addEventListener('click', async () => {
      if (desktop.active === row.id) { toast('Your normal Claude Desktop still uses this account\'s folder. Choose Existing login and put your original folder back first.'); return; }
      if (accountToRemove !== row.id) { accountToRemove = row.id; renderDetails(row); $('details').querySelector('.remove-account').focus(); return; }
      // The address goes first: left behind, it could not be used for a new account.
      if (emailOf(row) && !await saveEmail(row, '')) return;
      const next = accounts.filter(account => account.id !== row.id); if (!saveAccounts(next)) return;
      accounts = next; activateAccount(state.existingLogin.id); $('add-account').focus(); toast('Removed from this list. Its login folder stays on this computer. Your existing login is active again.');
    });
    actions.append(workFolderNote(row), openAsForm(row), remove); list.before(actions);
    if (accountToRemove === row.id) panel.append(node('p', 'quiet', 'Removing keeps this account\'s login folder on this computer. To end the login too, type /logout in its Claude window first.'));
    panel.append(codeSection([login, start, check], isSignedIn(row.id) ? 'This sign-in is for Claude Code in a terminal only, not for Claude Desktop. Claude Code may still ask you to sign in again if it has ended.' : 'Only needed for Claude Code in a terminal. This sign-in does not count for Claude Desktop.'));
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
      aliases = next; if (lastSnapshot) observed = state.observedRows(lastSnapshot, aliases, started); render(); toast(name ? 'Local alias saved.' : 'Alias reset.');
    };
    aliasForm.addEventListener('submit', event => { event.preventDefault(); applyAlias(input.value); }); reset.addEventListener('click', () => applyAlias(''));
    panel.append(aliasForm, node('p', 'quiet', 'The tree reflects reported parent IDs from one observation. Missing or exited parents may be absent. Selecting a process changes nothing.'));
  }
  const inspect = node('button', 'secondary', 'Inspect project settings'); inspect.type = 'button'; inspect.addEventListener('click', chooseSettings); panel.append(inspect);
}
function saveAccounts(next) {
  try { localStorage.setItem(accountsStorageKey, JSON.stringify({ version: 1, accounts: next })); return true; }
  catch { toast('Accounts could not be saved. Local storage may be full or unavailable.'); return false; }
}
function openDialog() {
  if (readinessBlocked('prepare-draft')) { showReadiness(); return; }
  if ($('account-dialog').open) return;
  returnFocus = document.activeElement; $('account-form').reset(); $('form-error').hidden = true;
  $('account-tool-access').value = securityPreferences?.toolAccess || 'read-only'; $('account-network').checked = securityPreferences?.network === 'ask';
  $('saved-security-summary').hidden = !securityPreferences;
  if (securityPreferences) $('saved-security-text').textContent = `${accessLabel(securityPreferences.toolAccess)} · Network: ${securityPreferences.network === 'ask' ? 'ask first' : 'off'} · Approvals: always ask. These are saved choices; enforcement is not verified for a new environment.`;
  showWizardStep(0); $('account-dialog').showModal(); $('account-email').focus();
}
function showWizardStep(step) {
  wizardStep = step;
  document.querySelectorAll('[data-page]').forEach(page => { page.hidden = Number(page.dataset.page) !== step; });
  document.querySelectorAll('[data-step]').forEach(item => { if (Number(item.dataset.step) === step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current'); });
  $('wizard-back').hidden = step === 0; $('wizard-next').hidden = step === 2; $('wizard-create').hidden = step !== 2;
  $('dialog-title').textContent = ['Name this account', 'Minimum access for the task', 'Review the account'][step];
  if (step === 2) {
    const review = $('wizard-review'); review.replaceChildren();
    detailValue(review, 'E-mail', $('account-email').value.trim()); detailValue(review, 'Name', $('account-name').value.trim()); detailValue(review, 'Default folder', $('account-directory').value.trim() || 'Choose later');
    detailValue(review, 'Preferred access', accessLabel($('account-tool-access').value)); detailValue(review, 'Network preference', $('account-network').checked ? 'Ask before access' : 'Off');
    detailValue(review, 'Enforcement', 'Not applied yet · Nothing is started'); detailValue(review, 'Sign-in', 'Not checked');
    detailValue(review, 'Hooks / MCP', 'Explicit review required; no sharing enabled');
  }
  if ($('account-dialog').open) (step === 0 ? $('account-email') : step === 1 ? $('account-directory') : $('dialog-title')).focus();
}
function advanceWizard() {
  const email = $('account-email').value.trim();
  $('account-email').setCustomValidity(!/^\S+@\S+\.\S+$/.test(email) ? 'Enter a complete e-mail address, for example name@example.com.' : Object.entries(accountEmails).some(([id, used]) => used === email.toLowerCase() && allAccounts().some(account => account.id === id)) ? 'This e-mail address is already in your list.' : '');
  if (!$('account-email').checkValidity()) { showWizardStep(0); $('account-email').reportValidity(); return; }
  if (!$('account-name').value.trim() || !$('account-name').checkValidity()) { showWizardStep(0); $('account-name').reportValidity(); return; }
  showWizardStep(Math.min(2, wizardStep + 1));
}
function showSettings(result) {
  const fragment = document.createDocumentFragment();
  for (const file of result.files) {
    const section = node('section', 'settings-file'); section.append(node('h3', '', file.file), node('span', `badge ${file.state === 'read' ? 'neutral' : 'unknown'}`, file.state));
    const fields = node('dl', 'details-list');
    for (const field of file.fields) detailValue(fields, field.name, field.value);
    section.append(fields);
    if (file.state === 'read') section.append(node('p', 'quiet', `${file.omittedTopLevelFields} other top-level fields omitted. Unknown/custom values and rule contents are hidden.`));
    fragment.append(section);
  }
  $('settings-preview').replaceChildren(fragment); $('settings-create').hidden = !result.files.some(file => file.state === 'missing');
}
async function chooseSettings() {
  if (readinessBlocked('inspect-settings')) { showReadiness(); return; }
  if (readingSettings) return;
  readingSettings = true; setView('diagnostics'); $('choose-settings').disabled = true; $('settings-status').textContent = 'Choose a project folder. Choosing it changes nothing.';
  try {
    const result = await window.settings.choose();
    if (!result) { $('settings-status').textContent = 'Folder selection cancelled. Previous preview retained.'; return; }
    showSettings(result); $('settings-status').textContent = 'Restricted preview of selected project files. These are declared settings, not verified effective settings.';
  } catch { $('settings-status').textContent = 'Could not preview project settings. No configuration was changed.'; }
  finally { readingSettings = false; $('choose-settings').disabled = false; }
}
function setView(view) {
  $('accounts-view').hidden = view !== 'accounts'; $('projects-view').hidden = view !== 'projects'; $('rules-view').hidden = view !== 'rules'; $('diagnostics-view').hidden = view !== 'diagnostics';
  for (const name of ['accounts', 'projects', 'rules', 'diagnostics']) {
    const button = $(`nav-${name}`); button.classList.toggle('current', view === name);
    if (name === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  }
  $('breadcrumb').textContent = `Workspace / ${{ accounts: 'Accounts', projects: 'Projects', rules: 'Rules', diagnostics: 'Diagnostics' }[view]}`;
  if (view === 'accounts') scheduleRefresh(); else clearTimeout(timer);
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
  $('add-account').setAttribute('aria-disabled', String(readinessBlocked('prepare-draft')));
  $('add-account').title = readinessBlocked('prepare-draft') ? 'Review startup checks before adding an account.' : 'Add an account to your list';
  $('choose-settings').setAttribute('aria-disabled', String(readinessBlocked('inspect-settings')));
}
function showReadiness() { if (!$('startup-dialog').open) $('startup-dialog').showModal(); }
async function runStartupChecks() {
  if (checkingReadiness) return;
  checkingReadiness = true; $('override-ack').checked = false; renderReadiness();
  try { readinessState = withStorageCheck(await window.systemChecks.check()); }
  catch { readinessState = { checkedAt: new Date().toISOString(), overrideActive: false, checks: [{ id: 'checks-unavailable', label: 'Startup checks', status: 'error', detail: 'Checks could not complete. The app remains open for diagnostics.', blocks: ['prepare-draft', 'inspect-settings', 'start-claude'] }] }; }
  finally {
    checkingReadiness = false; renderReadiness();
    try { if (localStorage.getItem('cpm.startup-checks.seen.v1') !== '1') { showReadiness(); localStorage.setItem('cpm.startup-checks.seen.v1', '1'); } } catch { /* Banner remains visible if storage is unavailable. */ }
  }
}
function scheduleRefresh() {
  clearTimeout(timer); if (!document.hidden && !$('accounts-view').hidden) timer = setTimeout(refresh, 8000);
}
async function refresh() {
  if (busy) return;
  busy = true; clearTimeout(timer); $('refresh').disabled = true; $('refresh-status').textContent = 'Checking process metadata…';
  try {
    void loadRunning(); const snapshot = await window.sessions.observe(); observationAvailable = snapshot.available;
    if (snapshot.available) {
      for (const id of Object.keys(aliases)) if (id.endsWith(':unknown')) delete aliases[id];
      lastSnapshot = snapshot; saveStarted(state.stillRunning(started, snapshot)); observed = state.observedRows(snapshot, aliases, started); observedAt = snapshot.observedAt;
      for (const id of state.newBranches(observed, seenBranches)) { seenBranches.add(id); collapsed.add(id); }
      const prior = selectedId; selectedId = state.retainSelection(selectedId, observed, true);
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
  const focused = observed.find(row => row.id === rows[index]?.dataset.id);
  if (event.key === 'ArrowRight' && focused?.children?.length) {
    event.preventDefault();
    if (collapsed.has(focused.id) && !forcedExpansion()) { collapsed.delete(focused.id); render(); }
    else { const child = rows.slice(index + 1).find(element => observed.find(row => row.id === element.dataset.id)?.parentId === focused.id); if (child) selectRow(child.dataset.id, true); }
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
$('account-list').addEventListener('click', event => { const row = event.target.closest('[data-id]'); if (row) activateAccount(row.dataset.id); });
// Arrow keys only move focus here; Enter or Space changes the active account.
$('account-list').addEventListener('keydown', event => {
  const rows = accountRows(); const index = rows.indexOf(document.activeElement);
  const next = { ArrowDown: Math.min(rows.length - 1, index + 1), ArrowUp: Math.max(0, index - 1), Home: 0, End: rows.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault(); rows[next].focus();
});
$('search').addEventListener('input', render);
$('add-account').addEventListener('click', openDialog);
for (const id of ['close-dialog', 'cancel-dialog']) $(id).addEventListener('click', () => $('account-dialog').close());
$('account-dialog').addEventListener('close', () => { if (returnFocus?.isConnected && !returnFocus.hidden) returnFocus.focus(); });
document.querySelectorAll('[data-name]').forEach(button => button.addEventListener('click', () => { $('account-name').value = button.dataset.name; $('account-name').focus(); }));
$('account-email').addEventListener('input', () => $('account-email').setCustomValidity(''));
$('account-form').addEventListener('submit', async event => {
  event.preventDefault(); $('form-error').hidden = true;
  if (wizardStep < 2) { advanceWizard(); return; }
  try {
    const account = state.createAccount($('account-name').value, $('account-directory').value, new FormData($('account-form')).get('color'), crypto.randomUUID(), new Date().toISOString(), { toolAccess: $('account-tool-access').value, network: $('account-network').checked ? 'ask' : 'off' });
    const next = [...accounts, account];
    // The address is saved first: without it the account could not be opened.
    const registered = accountBusy ? { ok: false, message: 'Please wait a moment and try again.' } : await window.emailStore.set(account.id, $('account-email').value.trim());
    if (!registered.ok) { $('form-error').textContent = registered.message; $('form-error').hidden = false; return; }
    accountEmails = registered.value;
    if (!saveAccounts(next)) { void window.emailStore.set(account.id, ''); $('form-error').textContent = 'Could not save the account. Please check local storage availability.'; $('form-error').hidden = false; return; }
    accounts = next;
    securityPreferences = { toolAccess: account.toolAccess, network: account.network, approval: 'always-ask' };
    try { localStorage.setItem(securityStorageKey, JSON.stringify({ version: 1, ...securityPreferences })); } catch { toast('Account added; security choices could not be remembered for next time.'); }
    $('account-dialog').close(); setView('accounts'); activateAccount(account.id);
    returnFocus = accountRows().find(row => row.dataset.id === account.id) || $('add-account'); returnFocus.focus();
    toast(desktop.supported ? 'Account added. Next: press Open Claude Desktop next to it and sign in once.' : 'Account added.');
  } catch { $('form-error').textContent = 'Enter an account name containing 1–60 characters.'; $('form-error').hidden = false; $('account-name').focus(); }
});
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') { event.preventDefault(); openDialog(); }
  if (event.key === 'Escape' && !$('account-dialog').open && $('search') === document.activeElement) { $('search').value = ''; render(); }
});
for (const view of ['accounts', 'projects', 'rules', 'diagnostics']) $(`nav-${view}`).addEventListener('click', () => setView(view));
$('refresh').addEventListener('click', refresh);
document.addEventListener('visibilitychange', () => { clearTimeout(timer); if (!document.hidden && !$('accounts-view').hidden) void refresh(); });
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
const endButton = node('button', 'danger-button end-process', 'End process…'); endButton.id = 'end-process'; endButton.type = 'button'; endButton.disabled = true;
treeTools.append(typeLabel, typeSelect, expand, collapse, endButton); $('session-list').before(treeTools);
// Wizard preferences describe future access; no preference is applied to an observed process.
const debugOption = node('option', '', 'Isolated debug / Playwright (requires verified environment)'); debugOption.value = 'isolated-debug'; $('account-tool-access').append(debugOption);
const networkLabel = node('label', 'network-choice'); const networkInput = node('input'); networkInput.type = 'checkbox'; networkInput.id = 'account-network'; networkLabel.append(networkInput, document.createTextNode('Request network access only when needed')); $('account-tool-access').after(networkLabel);
const saved = node('div', 'security-fixed'); saved.id = 'saved-security-summary'; saved.hidden = true;
const savedText = node('p'); savedText.id = 'saved-security-text'; const change = node('button', 'secondary', 'Review / change security'); change.type = 'button'; change.addEventListener('click', () => showWizardStep(1)); saved.append(node('strong', '', 'Your saved security summary'), savedText, change); document.querySelector('[data-page="0"]').prepend(saved);
$('wizard-next').addEventListener('click', advanceWizard); $('wizard-back').addEventListener('click', () => showWizardStep(Math.max(0, wizardStep - 1)));
const settingsPanel = node('section', 'diagnostic-panel'); const settingsHeading = node('div', 'panel-heading');
const choose = node('button', 'secondary', 'Choose project folder'); choose.id = 'choose-settings'; choose.type = 'button'; choose.addEventListener('click', chooseSettings); settingsHeading.append(node('h2', '', 'Project settings'), choose);
const settingsStatus = node('p', '', 'Choose a folder explicitly. Only .claude/settings.json and .claude/settings.local.json are checked. No credentials, environment values or hook commands are shown.'); settingsStatus.id = 'settings-status'; settingsStatus.setAttribute('role', 'status');
const settingsPreview = node('div'); settingsPreview.id = 'settings-preview'; const createSettings = node('button', 'primary', 'Create missing files…'); createSettings.id = 'settings-create'; createSettings.type = 'button'; createSettings.hidden = true; settingsPanel.append(settingsHeading, settingsStatus, settingsPreview, createSettings); $('diagnostics-view').append(settingsPanel);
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
startupDialog.append(startupHeading, node('p', '', 'Read-only installation and runtime checks. Failure never intentionally aborts startup. Re-running checks clears the manual override.'), results, acknowledgement, controls); document.body.append(startupDialog);
// The first drawing waits until the other scripts are loaded, processes.js above all.
window.addEventListener('DOMContentLoaded', () => { render(); void runStartupChecks(); void refresh(); void checkAllAccounts(); });
