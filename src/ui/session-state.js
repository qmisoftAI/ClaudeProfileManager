/* Shared UI state. No process control or account inference belongs here. */
(function (scope) {
  const palettes = ['blue', 'violet', 'mint', 'amber'];
  const accessModes = ['read-only', 'workspace-write', 'isolated-debug'];
  function securityPreferencesFromStorage(text) {
    try { const data = JSON.parse(text); return data.version === 1 && accessModes.includes(data.toolAccess) && ['off', 'ask'].includes(data.network) ? { toolAccess: data.toolAccess, network: data.network, approval: 'always-ask' } : null; }
    catch { return null; }
  }
  // The login already on this computer. Listed so it can be the active account; never stored, edited or removed.
  const existingLogin = Object.freeze({ id: 'account:existing', kind: 'account', builtIn: true, name: 'Existing login', directory: '', color: 'mint' });
  function accountsFromStorage(text) {
    try {
      const data = JSON.parse(text);
      if (data.version !== 1 || !Array.isArray(data.accounts)) return [];
      const ids = new Set();
      return data.accounts.filter(d => d && typeof d.id === 'string' && /^account:[a-f0-9-]{36}$/.test(d.id) &&
        typeof d.name === 'string' && d.name.trim().length > 0 && d.name.length <= 60 &&
        typeof d.directory === 'string' && d.directory.length <= 240 && palettes.includes(d.color) &&
        typeof d.createdAt === 'string' && Number.isFinite(Date.parse(d.createdAt)) && !ids.has(d.id) && ids.add(d.id)
      ).map(d => ({ id: d.id, name: d.name.trim(), directory: d.directory, color: d.color, createdAt: d.createdAt, kind: 'account', toolAccess: accessModes.includes(d.toolAccess) ? d.toolAccess : 'read-only', network: d.network === 'ask' ? 'ask' : 'off', approval: 'always-ask' }));
    } catch { return []; }
  }
  // Earlier versions stored accounts as "session drafts". Convert them; the old entry is left in place.
  function accountsFromLegacyDrafts(text) {
    try {
      const data = JSON.parse(text);
      if (data.version !== 1 || !Array.isArray(data.drafts)) return [];
      return accountsFromStorage(JSON.stringify({ version: 1, accounts: data.drafts.filter(d => d && typeof d.id === 'string' && d.id.startsWith('draft:')).map(d => ({ ...d, id: d.id.replace(/^draft:/, 'account:') })) }));
    } catch { return []; }
  }
  // Projects the user added. Rules and model are read from the project's own files each time; only the account is remembered here.
  function projectsFromStorage(text) {
    try {
      const data = JSON.parse(text), seen = new Set();
      if (data.version !== 1 || !Array.isArray(data.projects)) return [];
      return data.projects.filter(p => p && typeof p.folder === 'string' && p.folder.trim() && p.folder.length <= 240 && (p.accountId === existingLogin.id || /^account:[a-f0-9-]{36}$/.test(p.accountId)) && !seen.has(p.folder) && seen.add(p.folder)).map(p => ({ folder: p.folder, accountId: p.accountId }));
    } catch { return []; }
  }
  // The active account is a choice for future starts, not evidence that it is signed in.
  function activeAccountFromStorage(text, accounts) {
    try {
      const data = JSON.parse(text);
      return data.version === 1 && accounts.some(a => a.id === data.id) ? data.id : existingLogin.id;
    } catch { return existingLogin.id; }
  }
  function createAccount(name, directory, color, uuid, now, preferences = {}) {
    name = name.trim(); directory = directory.trim();
    if (!name || name.length > 60 || directory.length > 240 || !palettes.includes(color) || !/^[a-f0-9-]{36}$/.test(uuid)) throw new Error('Invalid account details');
    const toolAccess = preferences.toolAccess || 'read-only';
    if (!accessModes.includes(toolAccess) || (preferences.network && !['off', 'ask'].includes(preferences.network))) throw new Error('Invalid security preference');
    return { id: `account:${uuid}`, name, directory, color, createdAt: now, kind: 'account', toolAccess, network: preferences.network || 'off', approval: 'always-ask' };
  }
  function aliasesFromStorage(text) {
    try {
      const saved = JSON.parse(text); if (saved.version !== 1 || !Array.isArray(saved.aliases)) return {};
      const aliases = {};
      for (const item of saved.aliases) {
        if (item && typeof item.id === 'string' && /^process:\d+:/.test(item.id) && Number.isFinite(Date.parse(item.id.replace(/^process:\d+:/, ''))) && typeof item.name === 'string' && item.name.trim() && item.name.length <= 60) aliases[item.id] = item.name.trim();
      }
      return aliases;
    } catch { return {}; }
  }
  // A Desktop window is matched by its data folder in the main process. For Claude Code, only instances this app started are known: PID plus start time.
  function startedFromStorage(text) {
    try {
      const data = JSON.parse(text);
      if (data.version !== 1 || !Array.isArray(data.instances)) return [];
      return data.instances.filter(i => i && /^account:[a-f0-9-]{36}$/.test(i.accountId) && Number.isSafeInteger(i.pid) && i.pid > 0 && Number.isFinite(Date.parse(i.started))).map(i => ({ accountId: i.accountId, pid: i.pid, started: i.started }));
    } catch { return []; }
  }
  // Times seen by this app. Claude Code does not report when a login happened.
  function activityFromStorage(text) {
    try {
      const data = JSON.parse(text); const result = {};
      if (data.version !== 1 || !Array.isArray(data.accounts)) return {};
      const time = value => Number.isFinite(Date.parse(value)) ? value : null;
      for (const item of data.accounts) if (item && /^account:[a-f0-9-]{36}$/.test(item.id)) result[item.id] = { signedIn: time(item.signedIn), started: time(item.started) };
      return result;
    } catch { return {}; }
  }
  const sameProcess = (a, b) => a.pid === b.pid && Math.abs(Date.parse(a.started) - Date.parse(b.started)) < 2000;
  // Forget ended instances, but keep very recent ones that the snapshot may have missed.
  function stillRunning(started, snapshot) {
    return started.filter(i => Date.parse(snapshot.observedAt) - Date.parse(i.started) < 60000 || snapshot.processes.some(p => sameProcess(p, i)));
  }
  function observedRows(snapshot, aliases = {}, started = []) {
    if (!snapshot.available) return [];
    const seen = new Set();
    const rows = snapshot.processes.filter(p => Number.isSafeInteger(p.pid) && p.pid > 0 && !seen.has(p.pid) && seen.add(p.pid))
      .map(p => {
        const id = `process:${p.pid}:${p.started}`;
        const role = ['claude', 'subprocess', 'context'].includes(p.role) ? p.role : 'claude';
        return { id, kind: 'observed', name: aliases[id] || p.name, executable: p.name, role, pid: p.pid, parentPid: p.parentPid, started: p.started, color: role === 'claude' ? 'mint' : role === 'context' ? 'blue' : 'violet', parentId: null, depth: 0, children: [], instance: false, accountId: p.accountId || started.find(i => sameProcess(i, p))?.accountId || null, accountSource: p.accountId ? 'folder' : 'started' };
      }).sort((a, b) => a.pid - b.pid);
    const byPid = new Map(rows.map(row => [row.pid, row]));
    for (const row of rows) {
      const parent = byPid.get(row.parentPid);
      // PPIDs are hints. Reject impossible chronology caused by a reused parent PID.
      if (parent && parent !== row && !(Number.isFinite(Date.parse(parent.started)) && Number.isFinite(Date.parse(row.started)) && Date.parse(parent.started) > Date.parse(row.started))) row.parentId = parent.id;
    }
    const byId = new Map(rows.map(row => [row.id, row]));
    for (const row of rows) {
      const visited = new Set([row.id]); let parentId = row.parentId;
      while (parentId) {
        if (visited.has(parentId)) { row.parentId = null; break; }
        visited.add(parentId); parentId = byId.get(parentId)?.parentId;
      }
    }
    for (const row of rows) if (row.parentId) byId.get(row.parentId).children.push(row.id);
    // One instance can run as several processes: only the topmost Claude process of a branch counts.
    for (const row of rows) {
      if (row.role !== 'claude') continue;
      let parent = byId.get(row.parentId);
      while (parent && parent.role !== 'claude') parent = byId.get(parent.parentId);
      row.instance = !parent;
    }
    const ordered = [], stack = rows.filter(row => !row.parentId).reverse().map(row => ({ row, depth: 0 }));
    while (stack.length) {
      const { row, depth } = stack.pop(); row.depth = depth; const parent = byId.get(row.parentId); if (!row.accountId && parent?.accountId) { row.accountId = parent.accountId; row.accountSource = parent.accountSource; } if (!row.accountId) row.accountSource = null; ordered.push(row);
      for (const id of [...row.children].reverse()) stack.push({ row: byId.get(id), depth: depth + 1 });
    }
    return ordered;
  }
  function retainSelection(id, rows, freshObservation) {
    const row = rows.find(row => row.id === id);
    // Unknown start times cannot establish continuity across observations (PID reuse).
    return row && !(freshObservation && row.kind === 'observed' && row.started === 'unknown') ? id : null;
  }
  // Branches start closed, so that the list shows one row per instance. A parent that only started Claude stays open, or Claude would be hidden.
  function newBranches(rows, seen) {
    return rows.filter(row => row.children.length && row.role !== 'context' && !seen.has(row.id)).map(row => row.id);
  }
  function visibleRows(rows, filter, query, collapsed = []) {
    const text = query.trim().toLowerCase();
    const byId = new Map(rows.map(row => [row.id, row]));
    const matches = rows.filter(row => (filter === 'all' || row.kind === filter || row.role === filter) &&
      `${row.name} ${row.executable || ''} ${row.directory || ''} ${row.pid || ''}`.toLowerCase().includes(text));
    const included = new Set(matches.map(row => row.id));
    for (const row of matches) {
      let parentId = row.parentId;
      while (parentId && !included.has(parentId)) { included.add(parentId); parentId = byId.get(parentId)?.parentId; }
    }
    const expandedForSearch = Boolean(text) || filter === 'claude' || filter === 'subprocess';
    const closed = new Set(expandedForSearch ? [] : collapsed);
    return rows.filter(row => {
      if (!included.has(row.id)) return false;
      let parentId = row.parentId;
      while (parentId) { if (closed.has(parentId)) return false; parentId = byId.get(parentId)?.parentId; }
      return true;
    }).map(row => ({ ...row, contextOnly: !matches.includes(row), expanded: expandedForSearch || !closed.has(row.id) }));
  }
  const api = { existingLogin, projectsFromStorage, accountsFromStorage, accountsFromLegacyDrafts, activeAccountFromStorage, aliasesFromStorage, securityPreferencesFromStorage, startedFromStorage, activityFromStorage, stillRunning, createAccount, observedRows, retainSelection, newBranches, visibleRows };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.SessionState = api;
})(globalThis);
