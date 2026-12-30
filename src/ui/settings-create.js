/* Creates missing project settings files. The main process holds the folder and the content; this page only names files. */
{
  const LOCAL = '.claude/settings.local.json', IGNORE = '.claude/.gitignore';
  let plan = null, working = false;
  const box = file => Array.from($('settings-create-items').querySelectorAll('input')).find(input => input.value === file);
  const ticked = () => Array.from($('settings-create-items').querySelectorAll('input:checked'), input => input.value);
  function update() {
    const local = box(LOCAL), ignore = box(IGNORE);
    if (ignore) { ignore.checked = Boolean(local?.checked); ignore.disabled = true; }
    $('settings-create-confirm').disabled = working || !plan || !ticked().length;
  }
  const problem = message => { $('settings-create-error').textContent = message; $('settings-create-error').hidden = !message; };
  $('settings-create').addEventListener('click', async () => {
    if (readinessBlocked('inspect-settings')) { showReadiness(); return; }
    plan = null; const result = await window.settings.plan().catch(() => null);
    if (!result?.ok) { $('settings-status').textContent = result?.message || 'The project settings could not be read.'; return; }
    plan = result.value; problem('');
    if (!plan.items.length) { $('settings-status').textContent = 'Nothing is missing any more. Choose the folder again to see its files.'; return; }
    $('settings-create-folder').textContent = plan.folder;
    $('settings-create-items').replaceChildren(...plan.items.map(item => {
      const row = node('div', 'rules-item'), label = node('label'), input = node('input'); input.type = 'checkbox'; input.value = item.file; input.checked = true;
      label.append(input, node('span', '', item.file), node('span', 'badge neutral', 'New file')); row.append(label, node('p', 'rules-note', item.note), node('pre', '', item.text)); return row;
    }));
    $('settings-create-notices').replaceChildren(...plan.notices.map(text => node('li', '', text)));
    update(); $('settings-create-dialog').showModal(); $('settings-create-title').focus();
  });
  $('settings-create-items').addEventListener('change', update);
  $('settings-create-cancel').addEventListener('click', () => $('settings-create-dialog').close());
  $('settings-create-confirm').addEventListener('click', async () => {
    if (working || !plan) return;
    working = true; const id = plan.id, files = ticked(); update();
    const result = await window.settings.create(id, files).catch(() => null);
    working = false;
    // A plan can be used once, so a failed attempt has to start from the current state again.
    if (!result?.ok) { plan = null; update(); problem(`${result?.message || 'The files could not be created.'} Close this window and try again.`); return; }
    $('settings-create-dialog').close();
    const { created, failed, preview } = result.value; showSettings(preview);
    $('settings-status').textContent = [created.length ? `Created: ${created.join(', ')}.` : 'No file was created.', failed.length ? `Not created: ${failed.join(', ')}. The file may exist by now, or the folder cannot be written to.` : ''].filter(Boolean).join(' ');
  });
}
