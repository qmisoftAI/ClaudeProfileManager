/* The process panel: closed until opened, and ending one selected process after a confirmation. */
let processesOpen = false, endPlan = null, ending = false;
// Why a row cannot be ended, or an empty text. The main process checks all of this again.
function endBlocked(row) {
  if (!desktop.supported) return 'Ending a process is only available on Windows';
  if (row.role === 'context') return 'Not part of Claude, so this app does not end it';
  if (row.started === 'unknown') return 'Start time unknown, so it cannot be identified safely';
  return '';
}
function renderProcessPanel(selected) {
  const instances = observed.filter(row => row.instance), labels = [...new Set(instances.map(row => accountLabel(row.accountId) || 'account unknown'))];
  $('process-body').hidden = !processesOpen; $('toggle-processes').setAttribute('aria-expanded', String(processesOpen)); $('toggle-mark').textContent = processesOpen ? '▾' : '▸';
  $('process-summary').textContent = !observationAvailable ? (observedAt ? 'Status unknown' : 'Not observed yet') : instances.length ? `${instances.length} running · ${labels.join(', ')}` : 'None running';
  $('process-summary').title = $('process-summary').textContent;
  const reason = !selected ? 'Select a process first' : !observationAvailable ? 'The list is not up to date' : endBlocked(selected);
  $('end-process').disabled = Boolean(reason) || ending || accountBusy; $('end-process').title = reason || `End ${selected.name} (process ${selected.pid})`;
}
$('toggle-processes').addEventListener('click', () => { processesOpen = !processesOpen; if (!processesOpen) selectedId = null; render(); });
async function openEndDialog() {
  const row = observed.find(row => row.id === selectedId); if (!row || ending) return;
  const plan = await accountAction(() => window.sessions.prepareEnd(row.id));
  if (!plan) { void refresh(); return; }
  endPlan = plan;
  const alias = aliases[row.id] ? ` “${aliases[row.id]}”` : '', account = accountLabel(row.accountId);
  $('end-target').textContent = `${plan.name}${alias}, process ${plan.pid}, started ${formattedTime(plan.started)}. ${account ? `Opened for: ${account}.` : 'Account unknown.'}`;
  $('end-losses').replaceChildren(...plan.losses.map(text => node('li', '', text)));
  $('end-error').hidden = true; $('end-confirm').hidden = false; $('end-confirm').disabled = false; $('end-cancel').textContent = 'Cancel';
  $('end-dialog').showModal(); $('end-cancel').focus();
}
$('end-process').addEventListener('click', () => { void openEndDialog(); });
$('end-cancel').addEventListener('click', () => $('end-dialog').close());
$('end-dialog').addEventListener('cancel', event => { if (ending) event.preventDefault(); });
$('end-dialog').addEventListener('close', () => { if (!$('end-dialog').open) endPlan = null; });
$('end-confirm').addEventListener('click', async () => {
  if (!endPlan || ending) return;
  const plan = endPlan; endPlan = null; ending = true; $('end-confirm').disabled = $('end-cancel').disabled = true;
  try {
    const result = await window.sessions.end(plan.id);
    if (result.ok) { $('end-dialog').close(); if (selectedId === plan.rowId) selectedId = null; toast(`${plan.name} (process ${plan.pid}) has ended.`); announce(`${plan.name} has ended.`); }
    else { $('end-error').textContent = result.message; $('end-error').hidden = false; $('end-confirm').hidden = true; $('end-cancel').textContent = 'Close'; }
  } catch { $('end-error').textContent = 'Something went wrong. Refresh the list to see what is running.'; $('end-error').hidden = false; $('end-confirm').hidden = true; $('end-cancel').textContent = 'Close'; }
  finally {
    ending = false; $('end-cancel').disabled = false; render();
    // An observation that was already running may still contain the ended process.
    for (let i = 0; busy && i < 300; i++) await new Promise(resolve => setTimeout(resolve, 100));
    void refresh();
  }
});
