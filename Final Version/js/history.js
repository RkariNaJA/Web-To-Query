// ── History ────────────────────────────────────────────────────────
function addHistory(po, m, count) {
  history.unshift({ po, mode: m, count });
  if (history.length > 12) history.pop();
  renderHistory();
}
function renderHistory() {
  document.getElementById('history-list').innerHTML = history.map(h => `
    <button class="history-item" type="button" title="${(MODES[h.mode] || {}).label || h.mode}"
      onclick="restoreHistory('${h.po}','${h.mode}')">
      <span class="history-dot" aria-hidden="true"></span>
      <span class="history-po">${h.po}</span>
      <span class="history-count">${h.count}</span>
    </button>`).join('');
}
function restoreHistory(po, m) {
  document.getElementById('po-input').value = po;
  setMode(m);
  updateSQLPreview();
}
