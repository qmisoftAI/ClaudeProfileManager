/* Rule sync view. Rule texts are shown here and kept in memory only, never stored. Uses helpers from renderer.js. */
{
  const kindTitles = { instructions: 'CLAUDE.md', rules: 'Rules folder', permissions: 'Permission rules' };
  const listTitles = { allow: 'Allowed without asking', ask: 'Must ask first', deny: 'Never allowed' };
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  let preview = null, working = false, undoAt = null;
  const status = message => { $('rules-status').textContent = message; };
  const ticked = () => Array.from($('rules-items').querySelectorAll('input:checked'), input => input.value);
  function update() {
    const ready = accounts.length > 0 && $('rules-source').value !== $('rules-target').value;
    $('rules-preview').disabled = working || !ready || !document.querySelector('.rules-kinds input:checked');
    $('rules-apply').disabled = working || !ticked().length; $('rules-apply').hidden = !preview?.items.length;
    $('rules-undo').hidden = !undoAt; $('rules-undo').disabled = working; if (undoAt) $('rules-undo').title = `Last sync into this account: ${formattedTime(undoAt)}`;
    for (const control of document.querySelectorAll('#rules-source,#rules-target,.rules-kinds input,#rules-items input')) control.disabled = working;
  }
  function clearPreview() { preview = null; $('rules-result').hidden = true; $('rules-items').replaceChildren(); $('rules-notices').replaceChildren(); }
  async function run(message, work) {
    if (working) return null;
    working = true; status(message); update();
    try {
      const result = await work();
      if (!result.ok) { status(result.message); return null; }
      return result;
    } catch { status('Something went wrong. Press Preview to see the current state.'); return null; }
    finally { working = false; update(); }
  }
  async function readUndo() {
    const target = $('rules-target').value; undoAt = null; update(); if (!target) return;
    try { const result = await window.rulesSync.last(target); if (result.ok && target === $('rules-target').value) undoAt = result.value; } catch { /* The button stays hidden. */ }
    update();
  }
  function fill(select, rows, wanted) {
    select.replaceChildren(...rows.map(account => { const option = node('option', '', account.name); option.value = account.id; return option; }));
    if (rows.some(account => account.id === wanted)) select.value = wanted;
  }
  function openView() {
    const source = $('rules-source').value, target = $('rules-target').value;
    fill($('rules-source'), allAccounts(), source || state.existingLogin.id);
    // The existing login is never a target.
    fill($('rules-target'), accounts, target || activeId);
    if ($('rules-source').value !== source || $('rules-target').value !== target) clearPreview();
    status(accounts.length ? 'Nothing is written until you confirm the preview.' : 'Add an account first. Your existing login can only be used as the source.');
    void readUndo();
  }
  function show() {
    const groups = Object.keys(kindTitles).map(kind => {
      const items = preview.items.filter(item => item.kind === kind); if (!items.length) return null;
      const group = node('section', 'rules-group'); group.append(node('h3', '', kindTitles[kind]));
      for (const item of items) {
        const row = node('div', 'rules-item'); const label = node('label'); const input = node('input'); input.type = 'checkbox'; input.value = item.id; input.checked = item.selected;
        if (kind === 'permissions') label.append(input, node('span', 'badge neutral', listTitles[item.file]), node('span', '', item.text));
        else label.append(input, node('span', '', item.file), node('span', 'badge neutral', item.action === 'new' ? 'New file' : 'Added to the existing file'));
        row.append(label); if (item.note) row.append(node('p', 'rules-note', item.note));
        if (kind !== 'permissions') row.append(node('pre', '', item.text));
        group.append(row);
      }
      return group;
    }).filter(Boolean);
    $('rules-items').replaceChildren(...groups);
    $('rules-notices').replaceChildren(...preview.notices.map(notice => node('li', '', `${notice.file}: ${notice.message}`)));
    const running = observed.filter(row => row.instance && row.accountId === $('rules-target').value).length;
    $('rules-summary').textContent = !preview.items.length ? 'There is nothing to add.' : `Only the text below is added. If a new rule contradicts one that is already there, both stay, and Claude may follow either.${running ? ' Claude is running under the target account: permission rules can apply there right away, other rules in new windows.' : ''}`;
    $('rules-result').hidden = false; update(); $('rules-result-title').focus();
  }
  $('nav-rules').addEventListener('click', openView);
  for (const id of ['rules-source', 'rules-target']) $(id).addEventListener('change', () => { clearPreview(); status($('rules-source').value === $('rules-target').value ? 'Choose two different accounts.' : 'Nothing is written until you confirm the preview.'); void readUndo(); });
  document.querySelector('.rules-kinds').addEventListener('change', () => { clearPreview(); update(); });
  $('rules-items').addEventListener('change', update);
  $('rules-preview').addEventListener('click', async () => {
    clearPreview();
    const result = await run('Reading the rules of both accounts…', () => window.rulesSync.preview($('rules-source').value, $('rules-target').value, Array.from(document.querySelectorAll('.rules-kinds input:checked'), input => input.value)));
    if (!result) return;
    preview = result.value; status(`Preview ready: ${plural(preview.items.length, 'addition')}, ${preview.unchanged} already there. Nothing has been written yet.`); show();
  });
  $('rules-apply').addEventListener('click', async () => {
    const id = preview.id, items = ticked();
    const result = await run('Adding the ticked rules…', () => window.rulesSync.apply(id, items));
    clearPreview(); await readUndo(); if (!result) return;
    const parts = [result.value.files && plural(result.value.files, 'file'), result.value.permissions && plural(result.value.permissions, 'permission rule')].filter(Boolean).join(' and ');
    status(`Done: added to ${accountName($('rules-target').value)} (${parts}). New Claude windows of this account use the rules.`);
  });
  $('rules-undo').addEventListener('click', async () => {
    const result = await run('Undoing the last sync…', () => window.rulesSync.undo($('rules-target').value));
    clearPreview(); await readUndo(); if (!result) return;
    status(result.value.kept ? `Not everything was undone: ${plural(result.value.kept, 'file')} left as is, because of later changes or because writing failed.` : 'The last sync was undone.');
  });
  // Based on Anthropic's documentation of Claude Desktop; see docs/RulesSharing.md.
  const reach = node('p', '', 'A sync reaches Claude Code windows started from this app, not Claude Desktop. Code sessions in Desktop use your normal .claude folder under every account, so its rules already apply there. Cowork does not get its skills, plugins and connectors from these folders.');
  reach.id = 'rules-reach'; $('rules-status').after(reach);
  update();
}
