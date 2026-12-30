const scan = document.getElementById('scan');
const status = document.getElementById('status');
scan.addEventListener('click', async () => {
  scan.disabled = true;
  document.getElementById('json').disabled = true;
  document.getElementById('txt').disabled = true;
  status.textContent = 'Metadaten werden gelesen …';
  try {
    const report = await window.diagnostics.collect();
    const list = document.getElementById('risks');
    list.replaceChildren(...report.risks.map(r => { const li = document.createElement('li'); li.textContent = `${r.code}: ${r.message}`; return li; }));
    document.getElementById('report').textContent = JSON.stringify(report, null, 2);
    status.textContent = `Diagnose abgeschlossen · ${report.limitations.length} Hinweise auf Grenzen der Erfassung.`;
    document.getElementById('json').disabled = false;
    document.getElementById('txt').disabled = false;
  } catch { status.textContent = 'Diagnose fehlgeschlagen. Bestehende Konfigurationen bleiben unverändert.'; }
  finally { scan.disabled = false; }
});
for (const format of ['json', 'txt']) document.getElementById(format).addEventListener('click', async () => {
  try { status.textContent = `Gespeichert: ${await window.diagnostics.export(format)}`; }
  catch { status.textContent = 'Export fehlgeschlagen. Prüfe den lokalen reports-Ordner.'; }
});
