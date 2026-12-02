// Runs on the roster site. On the photo page (#photos-in) it carries messages between the page and the extension.
(() => {
  if (!/^#photos-in/.test(location.hash)) return;
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'roster-photos-ready' || e.data.type === 'roster-photos-result') chrome.runtime.sendMessage(e.data);
  });
  chrome.runtime.onMessage.addListener(msg => {
    if (msg.type === 'campflow-photo' || msg.type === 'campflow-photos-done') window.postMessage({ ...msg, via: 'extension' }, location.origin);
  });
})();
