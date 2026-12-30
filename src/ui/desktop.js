/* Puts the original Claude Desktop folder back after an earlier account switch. Nothing happens before the confirmation. */
let desktopPlan = null;
async function loadDesktop() {
  try {
    const result = await window.desktopAccount.view(allAccounts().map(account => account.id));
    if (result.ok) desktop = result.value; else toast(result.message);
  } catch { /* The Desktop line stays hidden. */ }
  render(); void loadRunning();
}
const processSummary = items => Object.entries(items.reduce((all, item) => ({ ...all, [item.name]: (all[item.name] || 0) + 1 }), {})).map(([name, count]) => count > 1 ? `${name} (${count})` : name).join(', ');
async function openDesktopRestore() {
  if (readinessBlocked('start-claude')) { showReadiness(); return; }
  const plan = await accountAction(() => window.desktopAccount.restore());
  if (!plan) return;
  desktopPlan = plan;
  const tasks = plan.processes.filter(item => item.kind === 'task'), others = plan.processes.filter(item => item.kind === 'child');
  $('desktop-again').hidden = true; $('desktop-confirm').hidden = false; $('desktop-again').onclick = () => { $('desktop-dialog').close(); void openDesktopRestore(); };
  $('desktop-title').textContent = 'Put your original Claude Desktop folder back?';
  $('desktop-intro').textContent = 'Your normal Claude Desktop then opens with its original folder again. The folder it uses now is set aside, not deleted.';
  const stops = plan.running ? [node('li', '', 'All Claude Desktop windows, including any Cowork task running in them')] : [node('li', '', 'Nothing. Claude Desktop is not running.')];
  if (tasks.length) {
    const starts = tasks.map(item => item.started).filter(value => value !== 'unknown').sort();
    stops.push(node('li', '', `${tasks.length} Claude Code ${tasks.length === 1 ? 'task or helper process' : 'tasks or helper processes'} run by Desktop${starts.length ? `, since ${formattedTime(starts[0])}` : ''}`));
  }
  if (plan.processes.some(item => item.kind === 'helper')) stops.push(node('li', '', 'The link between Chrome and Claude. Chrome itself stays open.'));
  if (plan.force && plan.running) stops.push(node('li', '', 'Forcing also ends Claude Code work that Desktop starts while it is closing. Unsaved work in those tasks is lost.'));
  if (plan.stopCowork) stops.push(node('li', '', 'Cowork\'s background service (CoworkVMService). It kept the folder locked or may have. Windows asks for administrator permission. Desktop normally starts it again; if Cowork does not work afterwards, restart Windows.'));
  $('desktop-stops').replaceChildren(...stops);
  $('desktop-other').hidden = !others.length; $('desktop-other-list').textContent = `${processSummary(others)}. They may lose their connection to Claude.`;
  $('desktop-notes').replaceChildren(...[
    'Keeps running: cloud tasks, and Claude Code started in its own terminal.',
    'Settings and local Cowork data from since the earlier switch stay in the folder that is set aside.',
    'If the login in the original folder has ended, Desktop asks you to sign in again.'
  ].map(text => node('li', '', text)));
  $('desktop-confirm').textContent = plan.running && plan.force ? 'Force close and put back' : plan.running ? 'Close Desktop and put back' : 'Put back'; $('desktop-error').hidden = true;
  // The close event of an earlier dialog may still be pending; keep this plan.
  $('desktop-confirm').disabled = false; $('desktop-dialog').showModal(); $('desktop-title').focus();
}
$('desktop-cancel').addEventListener('click', () => $('desktop-dialog').close());
$('desktop-dialog').addEventListener('cancel', event => { if (desktopSwitching) event.preventDefault(); });
$('desktop-confirm').addEventListener('click', async () => {
  if (!desktopPlan || desktopSwitching) return;
  const plan = desktopPlan; desktopPlan = null; desktopSwitching = true;
  $('desktop-confirm').disabled = $('desktop-cancel').disabled = true; $('desktop-confirm').textContent = 'Closing Desktop and moving the folder…';
  try {
    const result = await window.desktopAccount.apply(plan.id);
    if (!result.ok) { $('desktop-error').textContent = result.message; $('desktop-error').hidden = false; $('desktop-confirm').hidden = true; $('desktop-again').hidden = false; announce(result.message); return; }
    $('desktop-dialog').close(); activateAccount(plan.accountId);
    toast(`Your original Claude Desktop folder is back.${result.value.restarted ? '' : ' Start Desktop yourself from the Start menu.'}`);
  } catch { $('desktop-error').textContent = 'Something went wrong. Check Claude Desktop before you try again.'; $('desktop-error').hidden = false; }
  finally { desktopSwitching = false; $('desktop-cancel').disabled = false; await loadDesktop(); }
});
$('desktop-dialog').addEventListener('close', () => { if (!$('desktop-dialog').open) desktopPlan = null; });
void loadDesktop(); void loadEmails();
