/* Compare and merge dialog. Rule texts are shown here and kept in memory only. Uses helpers from renderer.js. */
{
  const sideNames = { left: 'Normal .claude folder', right: 'Project' };
  const labels = { changed: { leave: 'Leave as is', left: 'Use left', right: 'Use right', both: 'Use both' }, left: { leave: 'Leave as is', left: 'Copy →', right: 'Remove' }, right: { leave: 'Leave as is', right: '← Copy', left: 'Remove' } };
  let project = null, compared = null, choices = {}, results = [], resultId = null, reviewedId = null, shown = 'right', position = -1, request = 0, working = false, closing = false;
  const button = (className, text, action) => { const element = node('button', className, text); element.type = 'button'; element.addEventListener('click', action); return element; };
  const chosen = () => Object.values(choices).some(choice => choice !== 'leave');

  // Entry on the Rules page.
  const panel = node('section', 'diagnostic-panel'); panel.setAttribute('aria-labelledby', 'compare-panel-title');
  const panelTitle = node('h2', '', 'Compare and merge with a project'); panelTitle.id = 'compare-panel-title';
  const start = button('primary', 'Compare with a project…', () => { void chooseProject(); }); start.id = 'compare-start';
  const undoButton = button('secondary', 'Undo last merge', () => { void undoLast(); }); undoButton.id = 'compare-undo'; undoButton.hidden = true;
  const panelActions = node('div', 'compare-actions'); panelActions.append(start, undoButton);
  const panelStatus = node('p', '', ''); panelStatus.id = 'compare-panel-status'; panelStatus.setAttribute('role', 'status');
  panel.append(panelTitle, node('p', '', 'See the rules in your normal .claude folder next to those of a project, and choose for each difference: left, right or both. Code sessions in Claude Desktop use both files. Nothing is written until you have confirmed the exact result.'), panelActions, panelStatus);
  $('rules-view').querySelector('.page-heading').after(panel);

  // The dialog.
  const dialog = node('dialog'); dialog.id = 'compare-dialog'; dialog.setAttribute('aria-labelledby', 'compare-title');
  const title = node('h2', '', 'Compare and merge rules'); title.id = 'compare-title'; title.tabIndex = -1;
  const close = button('icon-button', '×', () => requestClose()); close.setAttribute('aria-label', 'Close comparison');
  const heading = node('div', 'compare-row'); heading.append(title, close);
  const picker = side => {
    const box = node('div'); const label = node('label', 'field-label', sideNames[side]); label.htmlFor = `compare-${side}`; const folder = node('span'); label.append(folder);
    const select = node('select', 'text-input'); select.id = `compare-${side}`; select.addEventListener('change', () => { void compare(); }); box.append(label, select); return { box, select, folder };
  };
  const pickers = { left: picker('left'), right: picker('right') };
  const other = button('secondary', 'Other project…', () => { void chooseProject(); });
  const files = node('div', 'compare-files'); files.append(pickers.left.box, other, pickers.right.box);
  const status = node('p'); status.id = 'compare-status'; status.setAttribute('role', 'status');
  const tools = node('div', 'compare-row'), move = node('span'), options = node('span');
  move.append(button('secondary', '↑ Previous', () => step(-1)), button('secondary', '↓ Next difference', () => step(1)));
  const onlyLabel = node('label'), only = node('input'); only.type = 'checkbox'; only.id = 'compare-only'; only.addEventListener('change', renderList); onlyLabel.append(only, document.createTextNode('Only differences'));
  const allLabel = node('label', '', 'Set all to'), all = node('select', 'text-input'); all.id = 'compare-all'; allLabel.append(all);
  for (const [value, text] of [['', 'Choose…'], ['leave', 'Leave as is'], ['left', 'Left'], ['right', 'Right'], ['both', 'Both, nothing removed']]) { const option = node('option', '', text); option.value = value; all.append(option); }
  all.addEventListener('change', () => {
    // "Both" keeps every rule: a rule only one file has is copied to the other.
    for (const entry of compared.entries) if (entry.kind !== 'same') choices[entry.id] = all.value === 'both' && !entry.choices.includes('both') ? (entry.kind === 'changed' ? 'leave' : entry.kind) : all.value;
    all.value = ''; renderList(); void refresh();
  });
  options.append(onlyLabel, allLabel); tools.append(move, options);
  const list = node('div', 'compare-list'); list.id = 'compare-list'; list.tabIndex = 0; list.setAttribute('aria-label', 'Differences');
  const tabs = node('div', 'compare-tabs'); tabs.setAttribute('role', 'tablist');
  const tab = Object.fromEntries(['left', 'right'].map(side => { const element = button('secondary', '', () => { shown = side; renderResult(); }); element.setAttribute('role', 'tab'); element.id = `compare-tab-${side}`; return [side, element]; }));
  tabs.append(node('strong', 'field-hint', 'Result'), tab.left, tab.right);
  const warnings = node('ul', 'compare-warnings');
  const result = node('div', 'compare-result'); result.id = 'compare-result'; result.setAttribute('role', 'tabpanel'); result.tabIndex = 0;
  const footer = node('div', 'compare-row'), writes = node('span'); writes.append(node('span', 'field-hint', 'Write to:'));
  const write = Object.fromEntries(['left', 'right'].map(side => { const label = node('label'), input = node('input'); input.type = 'checkbox'; input.id = `compare-write-${side}`; input.addEventListener('change', update); label.append(input, node('span', '', sideNames[side])); writes.append(label); return [side, input]; }));
  const review = button('primary', 'Review and save…', openReview); review.id = 'compare-review'; footer.append(writes, review);
  const work = [files, tools, list, tabs, warnings, result, footer];
  // Second step: the full text of each file that will be written.
  const reviewPanel = node('div', 'compare-review'), reviewFooter = node('div', 'dialog-actions');
  const back = button('secondary', 'Back', () => showWork()); const save = button('primary', 'Write files', () => { void saveFiles(); }); save.id = 'compare-save'; reviewFooter.append(back, save);
  const reviewParts = [reviewPanel, reviewFooter];
  dialog.append(heading, status, ...work, ...reviewParts); document.body.append(dialog);

  const plainStatus = text => { status.textContent = text; closing = false; };
  function showWork() { title.textContent = 'Compare and merge rules'; for (const part of work) part.hidden = !compared && part !== files; for (const part of reviewParts) part.hidden = true; update(); }
  function requestClose() {
    if (working) return;
    if (chosen() && !closing) { status.textContent = 'Your choices are not saved. Close again to discard them.'; closing = true; return; }
    dialog.close();
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); requestClose(); });
  // The browser may report the close late, after the dialog was opened again; that must not clear the new comparison.
  dialog.addEventListener('close', () => { if (dialog.open) return; compared = null; choices = {}; results = []; resultId = reviewedId = null; list.replaceChildren(); result.replaceChildren(); reviewPanel.replaceChildren(); start.focus(); });
  async function call(work) {
    if (working) return null;
    working = true; update();
    try { const reply = await work(); if (!reply.ok) { report(reply.message); return null; } return reply; }
    catch { report('Something went wrong. Compare the files again.'); return null; }
    finally { working = false; update(); }
  }
  function report(message) { if (dialog.open) plainStatus(message); else panelStatus.textContent = message; }
  function update() {
    start.disabled = undoButton.disabled = other.disabled = close.disabled = back.disabled = working;
    for (const side of ['left', 'right']) {
      pickers[side].select.disabled = working;
      const changed = results.find(item => item.side === side)?.changed === true;
      write[side].disabled = working || !changed; if (!changed) write[side].checked = false;
    }
    review.disabled = working || !resultId || !(write.left.checked || write.right.checked);
    const consent = $('compare-consent'); save.disabled = working || Boolean(consent && !consent.checked);
  }
  async function chooseProject() {
    const reply = await call(() => window.ruleCompare.project()); if (!reply?.value) return;
    project = reply.value; panelStatus.textContent = '';
    for (const side of ['left', 'right']) {
      pickers[side].select.replaceChildren(...project[side].map(option => { const element = node('option', '', option.exists ? option.file : `${option.file} (does not exist yet)`); element.value = option.file; return element; }));
      pickers[side].select.value = (project[side].find(option => option.exists) || project[side][0]).file;
    }
    pickers.left.folder.textContent = 'Applies to every project'; pickers.right.folder.textContent = `${project.folder}${project.git ? ' · git project' : ''}`;
    compared = null; if (!dialog.open) dialog.showModal();
    showWork(); title.focus(); await compare();
  }
  async function compare() {
    compared = null; choices = {}; results = []; resultId = null; position = -1; showWork(); plainStatus('Comparing…');
    const reply = await call(() => window.ruleCompare.open(pickers.left.select.value, pickers.right.select.value)); if (!reply) return;
    compared = reply.value; shown = 'right';
    const count = compared.entries.filter(entry => entry.kind !== 'same').length;
    plainStatus(`${count ? `${count} ${count === 1 ? 'difference' : 'differences'}. Choose what to do with each one.` : 'These files hold the same rules.'}${project.notices.length ? ` Left out: ${project.notices.map(notice => `${notice.file} (${notice.message})`).join(' ')}` : ''}`);
    showWork(); renderList(); await refresh();
  }
  const segments = parts => parts.map(part => node(part.changed ? 'mark' : 'span', '', part.text));
  function renderList() {
    if (!compared) return;
    const top = list.scrollTop; position = -1;
    list.replaceChildren(...compared.entries.filter(entry => !only.checked || entry.kind !== 'same').map(entry => {
      const line = node('div', 'compare-line'); line.dataset.kind = entry.kind; line.dataset.entry = entry.id;
      const pane = side => { const element = node('pre', entry[side].length ? '' : 'compare-none'); element.append(...segments(entry[side])); if (!entry[side].length) element.setAttribute('aria-label', 'Not in this file'); return element; };
      const middle = node('div', 'compare-choices');
      if (entry.kind !== 'same') {
        middle.setAttribute('role', 'radiogroup'); middle.setAttribute('aria-label', 'What to do with this difference');
        for (const [choice, text] of Object.entries(labels[entry.kind])) {
          if (!entry.choices.includes(choice)) continue;
          const option = button('', text, () => { choices[entry.id] = choice; closing = false; mark(); void refresh(); }); option.dataset.choice = choice; option.setAttribute('role', 'radio'); middle.append(option);
        }
        const mark = () => { for (const option of middle.children) option.setAttribute('aria-checked', String(option.dataset.choice === (choices[entry.id] || 'leave'))); }; mark();
      }
      line.append(pane('left'), middle, pane('right')); if (entry.note) line.append(node('p', 'compare-note', entry.note));
      return line;
    }));
    list.scrollTop = top;
  }
  function step(direction) {
    const lines = Array.from(list.querySelectorAll('.compare-line:not([data-kind="same"])')); if (!lines.length) return;
    lines[position]?.classList.remove('current');
    position = position < 0 ? (direction > 0 ? 0 : lines.length - 1) : (position + direction + lines.length) % lines.length;
    lines[position].classList.add('current'); lines[position].scrollIntoView({ block: 'center' }); lines[position].querySelector('[aria-checked="true"]').focus({ preventScroll: true });
  }
  // The main process builds the result, so what is shown is exactly what would be written.
  async function refresh() {
    const mine = ++request, id = compared.id;
    // Until the new result is here, the one on screen is out of date and cannot be reviewed.
    resultId = null; result.setAttribute('aria-busy', 'true'); update();
    let reply; try { reply = await window.ruleCompare.result(id, choices); } catch { reply = { ok: false, message: 'The result could not be built.' }; }
    if (mine !== request || compared?.id !== id) return;
    result.removeAttribute('aria-busy'); results = reply.ok ? reply.value.views : []; resultId = reply.ok ? reply.value.id : null; if (!reply.ok) plainStatus(reply.message);
    renderResult(); update();
  }
  const resultText = item => { const pre = node('pre'); if (!item.pieces.length) pre.textContent = '(empty)'; else pre.append(...item.pieces.map(piece => piece.own ? document.createTextNode(piece.text) : node('ins', '', piece.text))); return pre; };
  function renderResult() {
    for (const side of ['left', 'right']) { const item = results.find(entry => entry.side === side); tab[side].textContent = `${sideNames[side]}${item ? `: ${item.changed ? 'changes' : 'no change'}` : ''}`; tab[side].setAttribute('aria-selected', String(shown === side)); }
    const item = results.find(entry => entry.side === shown);
    result.replaceChildren(...(item ? [resultText(item)] : [])); warnings.replaceChildren(...(item?.changed ? item.warnings : []).map(text => node('li', '', text)));
  }
  function openReview() {
    const items = results.filter(item => write[item.side].checked); if (!items.length || !resultId) return;
    reviewedId = resultId;
    title.textContent = items.length === 1 ? 'Write this file?' : 'Write these two files?';
    plainStatus('This is the complete new text. Copied rules are highlighted; rules you removed no longer appear. A backup of the earlier text is kept on this computer, outside the project.');
    reviewPanel.replaceChildren(...items.map(item => {
      const part = node('section'); const notes = node('ul', 'compare-warnings'); notes.append(...item.warnings.map(text => node('li', '', text)));
      const box = node('div', 'compare-result'); box.append(resultText(item)); part.append(node('h3', '', `${sideNames[item.side]}: ${item.file}${item.isNew ? ' (new file)' : ''}`), notes, box); return part;
    }));
    if (items.some(item => item.needsConsent)) {
      const label = node('label', 'compare-consent'), input = node('input'); input.type = 'checkbox'; input.id = 'compare-consent'; input.addEventListener('change', update);
      label.append(input, node('span', '', 'I checked that the copied text may be in this git project. It contains no information about my Claude accounts.')); reviewPanel.append(label);
    }
    for (const part of work) part.hidden = true; for (const part of reviewParts) part.hidden = false; update(); title.focus();
  }
  async function saveFiles() {
    const sides = ['left', 'right'].filter(side => write[side].checked), consent = $('compare-consent')?.checked === true, id = reviewedId;
    const reply = await call(() => window.ruleCompare.save(id, sides, consent)); if (!reply) return;
    choices = {}; dialog.close(); panelStatus.textContent = `Saved ${reply.value === 1 ? 'one file' : 'two files'}. New Claude sessions use the merged rules.`; await readLast();
  }
  async function readLast() {
    try { const reply = await window.ruleCompare.last(); const last = reply.ok ? reply.value : null; undoButton.hidden = !last; undoButton.title = last ? `${formattedTime(last.at)}: ${last.files.join(', ')}` : ''; } catch { undoButton.hidden = true; }
  }
  async function undoLast() {
    const reply = await call(() => window.ruleCompare.undo()); if (!reply) return;
    panelStatus.textContent = reply.value.kept ? 'Not everything was undone: a file changed after the merge or could not be written, so it was left as is.' : 'The last merge was undone.'; await readLast();
  }
  $('nav-rules').addEventListener('click', () => { void readLast(); });
}
