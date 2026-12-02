// Runs on Camp Flow pages. Tells the extension where the camper list is, and, in the background tab the
// extension opens for the daily copy, reads the pictures on the list and hands them over.
(() => {
  const m = location.pathname.match(/^\/c\/[^/]+/);
  if (!m) return;
  const onList = /^\/c\/[^/]+\/campers\/?$/.test(location.pathname);
  chrome.runtime.sendMessage({ type: 'campflow-loaded', campers: location.origin + m[0] + '/campers' }, r => {
    if (chrome.runtime.lastError || !r || !r.sync || !onList) return;
    let tries = 0;
    const cells = () => {
      const hs = [...document.querySelectorAll('th')].map(t => t.textContent.trim()), pi = hs.indexOf('Photo'), ii = hs.indexOf('ID'), ni = hs.indexOf('Name');
      if (pi < 0 || ii < 0) return null;
      const rows = [...document.querySelectorAll('tbody tr')].map(tr => {
        const img = tr.children[pi] && tr.children[pi].querySelector('img');
        return img && /camper-profiles/.test(img.src) ? { id: tr.children[ii].textContent.trim(), name: ni >= 0 ? tr.children[ni].innerText.trim().split('\n')[0] : '', src: img.src } : null;
      }).filter(Boolean);
      return rows;
    };
    let rows = null;
    const wait = setInterval(() => {
      const now = cells(); tries++;
      // wait until the list has settled (same count twice), or give up after a minute
      if (now && rows && now.length === rows.length && (now.length || tries > 10)) { clearInterval(wait); rows = now; chrome.runtime.sendMessage({ type: 'campflow-list', ids: rows.map(x => x.id) }); return; }
      rows = now;
      if (tries > 60) clearInterval(wait);
    }, 1000);
    chrome.runtime.onMessage.addListener(msg => {
      if (msg.type !== 'fetch' || !rows) return;
      const want = new Set(msg.ids), list = rows.filter(x => want.has(x.id));
      let sent = 0;
      const next = k => {
        if (k >= list.length) { chrome.runtime.sendMessage({ type: 'campflow-photos-done', total: list.length, sent }); return; }
        fetch(list[k].src).then(res => { if (!res.ok) throw 0; return res.blob(); })
          .then(b => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(b); }))
          .then(dataUrl => { sent++; return chrome.runtime.sendMessage({ type: 'campflow-photo', id: list[k].id, name: list[k].name, dataUrl }); })
          .catch(() => {}).then(() => next(k + 1));
      };
      next(0);
    });
  });
})();
