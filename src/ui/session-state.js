/* Shared UI state. No process control or account inference belongs here. */
(function (scope) {
  const palettes = ['blue', 'violet', 'mint', 'amber'];
  const accessModes = ['read-only', 'workspace-write', 'isolated-debug'];
  function securityPreferencesFromStorage(text) {
    try { const data = JSON.parse(text); return data.version === 1 && accessModes.includes(data.toolAccess) && ['off', 'ask'].includes(data.network) ? { toolAccess: data.toolAccess, network: data.network, approval: 'always-ask' } : null; }
    catch { return null; }
  }
  function draftsFromStorage(text) {
    try {
      const data = JSON.parse(text);
      if (data.version !== 1 || !Array.isArray(data.drafts)) return [];
      const ids = new Set();
      return data.drafts.filter(d => d && typeof d.id === 'string' && /^draft:[a-f0-9-]{36}$/.test(d.id) &&
        typeof d.name === 'string' && d.name.trim().length > 0 && d.name.length <= 60 &&
        typeof d.directory === 'string' && d.directory.length <= 240 && palettes.includes(d.color) &&
        typeof d.createdAt === 'string' && Number.isFinite(Date.parse(d.createdAt)) && !ids.has(d.id) && ids.add(d.id)
      ).map(d => ({ id: d.id, name: d.name.trim(), directory: d.directory, color: d.color, createdAt: d.createdAt, kind: 'draft', toolAccess: accessModes.includes(d.toolAccess) ? d.toolAccess : 'read-only', network: d.network === 'ask' ? 'ask' : 'off', approval: 'always-ask' }));
    } catch { return []; }
  }
  function createDraft(name, directory, color, uuid, now, preferences = {}) {
    name = name.trim(); directory = directory.trim();
    if (!name || name.length > 60 || directory.length > 240 || !palettes.includes(color) || !/^[a-f0-9-]{36}$/.test(uuid)) throw new Error('Invalid session details');
    const toolAccess = preferences.toolAccess || 'read-only';
    if (!accessModes.includes(toolAccess) || (preferences.network && !['off', 'ask'].includes(preferences.network))) throw new Error('Invalid security preference');
    return { id: `draft:${uuid}`, name, directory, color, createdAt: now, kind: 'draft', toolAccess, network: preferences.network || 'off', approval: 'always-ask' };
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
  function observedRows(snapshot, aliases = {}) {
    if (!snapshot.available) return [];
    const seen = new Set();
    const rows = snapshot.processes.filter(p => Number.isSafeInteger(p.pid) && p.pid > 0 && !seen.has(p.pid) && seen.add(p.pid))
      .map(p => {
        const id = `process:${p.pid}:${p.started}`;
        const role = ['claude', 'subprocess', 'context'].includes(p.role) ? p.role : 'claude';
        return { id, kind: 'observed', name: aliases[id] || p.name, executable: p.name, role, pid: p.pid, parentPid: p.parentPid, started: p.started, color: role === 'claude' ? 'mint' : role === 'context' ? 'blue' : 'violet', parentId: null, depth: 0, children: [] };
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
    const ordered = [], stack = rows.filter(row => !row.parentId).reverse().map(row => ({ row, depth: 0 }));
    while (stack.length) {
      const { row, depth } = stack.pop(); row.depth = depth; ordered.push(row);
      for (const id of [...row.children].reverse()) stack.push({ row: byId.get(id), depth: depth + 1 });
    }
    return ordered;
  }
  function retainSelection(id, rows, freshObservation) {
    const row = rows.find(row => row.id === id);
    // Unknown start times cannot establish continuity across observations (PID reuse).
    return row && !(freshObservation && row.kind === 'observed' && row.started === 'unknown') ? id : null;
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
  const api = { draftsFromStorage, aliasesFromStorage, securityPreferencesFromStorage, createDraft, observedRows, retainSelection, visibleRows };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.SessionState = api;
})(globalThis);
