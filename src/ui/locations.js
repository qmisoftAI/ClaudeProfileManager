/* Lists where logins are stored. The main process sends paths and dates only and opens nothing but listed folders. */
const platformNotes = {
  win32: 'Windows: in each Desktop folder the login is encrypted. Its key is in "Local State" and is protected by your Windows user. The Claude Code login file is protected by the access rights of your user folder.',
  linux: 'Ubuntu: Claude Desktop (beta) keeps the key for its login in the system keyring, such as GNOME Keyring. This app cannot open accounts in separate Claude Desktop windows on Ubuntu, so only the normal Desktop is listed. The Claude Code login file is readable only by your user.',
  darwin: 'macOS: Claude Code normally keeps its login in the Keychain, which has no folder to open.'
};
async function openLocations() {
  const result = await window.loginLocations.list().catch(() => null);
  if (!result?.ok) { toast(result?.message || 'The login locations could not be read.'); return; }
  const { platform, incomplete, entries } = result.value, groups = new Map();
  const nameOf = id => id ? accountName(id) : 'No account in your list';
  for (const account of [...allAccounts().map(item => item.id), ...entries.map(item => item.accountId)]) if (!groups.has(account)) groups.set(account, entries.filter(item => item.accountId === account));
  $('locations-list').replaceChildren(...[...groups].map(([id, items]) => {
    const section = node('section', 'location-group'); const account = allAccounts().find(item => item.id === id);
    section.append(node('h3', '', nameOf(id))); if (account && emailOf(account)) section.append(node('p', 'quiet', emailOf(account)));
    if (!items.length) section.append(node('p', 'quiet', 'No stored login found in the usual folders.'));
    for (const item of items) {
      const block = node('div', 'location'), row = node('div', 'location-row');
      const link = node('button', 'location-link', item.path); link.type = 'button'; link.title = 'Open this folder';
      link.addEventListener('click', async () => { const opened = await window.loginLocations.open(item.id).catch(() => null); if (!opened?.ok) $('locations-status').textContent = opened?.message || 'The folder could not be opened.'; });
      const copy = node('button', 'secondary', 'Copy path'); copy.type = 'button'; copy.setAttribute('aria-label', `Copy path: ${item.path}`);
      copy.addEventListener('click', async () => { const copied = await window.loginLocations.copy(item.id).catch(() => null); $('locations-status').textContent = copied?.ok ? 'Path copied.' : copied?.message || 'The path could not be copied.'; });
      row.append(link, copy);
      block.append(node('strong', '', `${item.product === 'code' ? 'Claude Code' : 'Claude Desktop'} · ${item.note}`), row, node('p', 'quiet', item.files.map(file => `${file.name} (changed ${formattedTime(file.modified)})`).join(' · ')));
      section.append(block);
    }
    return section;
  }));
  $('locations-platform').textContent = `${incomplete ? 'This app\'s saved e-mail addresses or folder choices could not be read, so some folders may be missing or shown without their account. ' : ''}Linked folders are not listed. ${platformNotes[platform] || ''}`; $('locations-status').textContent = '';
  if (!$('locations-dialog').open) $('locations-dialog').showModal(); $('locations-title').focus();
}
$('show-locations').addEventListener('click', () => { void openLocations(); });
$('locations-close').addEventListener('click', () => $('locations-dialog').close());
