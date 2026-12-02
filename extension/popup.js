const $ = id => document.getElementById(id);
function show() {
  chrome.runtime.sendMessage({ type: 'status' }, s => {
    if (!s) return;
    $('st').textContent = !s.campersUrl ? 'First, open Camp Flow in this Chrome once so the camper list can be found.' : s.busy ? 'Copying now…' : 'Ready.';
    const r = s.lastResult;
    $('last').textContent = r ? `${new Date(r.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}: ${r.text}` : 'It has not run yet.';
    $('last').className = r && !r.ok ? 'bad' : '';
    $('go').disabled = !s.campersUrl || s.busy;
  });
}
$('go').onclick = () => chrome.runtime.sendMessage({ type: 'run-now' }, () => { show(); setTimeout(show, 3000); });
show(); setInterval(show, 2000);
