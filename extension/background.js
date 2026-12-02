// Camp Roster photos: once a day (5 a.m. or later, whenever Chrome is next running) open Camp Flow's camper list
// and the roster's photo page in background tabs, pass new pictures from one to the other, and close them.
// Nothing is stored here but the camper list's address and the outcome of the last run. No passwords.
const ROSTER = 'https://roster.wgcamps.com';
const local = chrome.storage.local, session = chrome.storage.session;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const getRun = async () => (await session.get('run')).run || null;
const setRun = run => session.set({ run });

chrome.runtime.onInstalled.addListener(() => chrome.alarms.create('tick', { periodInMinutes: 30, delayInMinutes: 1 }));
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create('tick', { periodInMinutes: 30, delayInMinutes: 1 }); });
chrome.alarms.onAlarm.addListener(async a => {
  if (a.name === 'tick') return maybeRun();
  if (a.name === 'timeout') {
    const run = await getRun(); if (!run) return;
    return finish(run, false, !run.ready ? 'The roster did not answer. Open roster.wgcamps.com in Chrome and make sure you are signed in.'
      : !run.list ? 'Camp Flow\'s camper list did not load. Open Camp Flow in Chrome and make sure you are signed in.' : 'It took too long and was stopped. It will try again later.');
  }
});

async function maybeRun() {
  const s = await local.get(['campersUrl', 'lastOk', 'lastTry']);
  if (!s.campersUrl || await getRun()) return;
  if (new Date().getHours() < 5 || s.lastOk === today()) return;          // after the 4 a.m. Camp Flow import, once a day
  if (s.lastTry && Date.now() - s.lastTry < 3 * 3600e3) return;            // after a failure, wait three hours
  return start();
}

async function start() {
  const s = await local.get('campersUrl');
  if (!s.campersUrl) return record(false, 'Open Camp Flow in Chrome once, so this extension learns where your camper list is.');
  if (await getRun()) return;
  await local.set({ lastTry: Date.now() });
  const u = new URL(s.campersUrl); u.search = ''; u.searchParams.set('campersperPage', '500');
  // Open both tabs empty, note which they are, and only then load the pages (so their first messages are recognised).
  const cf = await chrome.tabs.create({ url: 'about:blank', active: false });
  const ro = await chrome.tabs.create({ url: 'about:blank', active: false });
  await setRun({ cfTab: cf.id, rosterTab: ro.id, started: Date.now() });
  // autoDiscardable off: Chrome must not put these background tabs to sleep to save memory while they work.
  await chrome.tabs.update(cf.id, { url: u.toString(), autoDiscardable: false });
  await chrome.tabs.update(ro.id, { url: ROSTER + '/#photos-in', autoDiscardable: false });
  chrome.alarms.create('timeout', { delayInMinutes: 4 });
}

async function record(ok, text) { await local.set({ lastResult: { at: Date.now(), ok, text } }); if (ok) await local.set({ lastOk: today() }); }
async function finish(run, ok, text) {
  await setRun(null); chrome.alarms.clear('timeout');
  await record(ok, text);
  for (const id of [run.cfTab, run.rosterTab]) { try { await chrome.tabs.remove(id); } catch (e) { /* already closed */ } }
}
// Both sides have reported: ask Camp Flow's tab for the pictures the roster still needs.
async function go(run) {
  if (!run.ready || !run.list || run.asked) return;
  const have = new Set(run.have), known = new Set(run.known);
  const need = run.list.filter(id => known.has(id) && !have.has(id));
  run.asked = true; run.need = need.length; run.unknown = run.list.filter(id => !known.has(id)).length; await setRun(run);
  if (!need.length) return finish(run, true, `Nothing new. All ${run.list.length - run.unknown} campers with a photo already have it on the roster` + (run.unknown ? ` (${run.unknown} not on the roster yet).` : '.'));
  chrome.tabs.sendMessage(run.cfTab, { type: 'fetch', ids: need });
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  (async () => {
    const tab = sender.tab && sender.tab.id, run = await getRun();
    if (m.type === 'run-now') { if (run) return reply({ busy: true }); await start(); return reply({ started: true }); }
    if (m.type === 'status') { if (!(await chrome.alarms.get('tick'))) chrome.alarms.create('tick', { periodInMinutes: 30, delayInMinutes: 1 }); return reply({ ...(await local.get(['campersUrl', 'lastResult', 'lastOk'])), busy: !!run }); }
    if (m.type === 'campflow-loaded') {
      if (run && tab === run.cfTab) return reply({ sync: true });
      if (m.campers) await local.set({ campersUrl: m.campers });           // remember where the camper list lives
      return reply({ sync: false });
    }
    if (!run) return reply({});
    if (m.type === 'campflow-list' && tab === run.cfTab) { run.list = m.ids; await setRun(run); await go(run); }
    else if (m.type === 'roster-photos-ready' && tab === run.rosterTab) { run.ready = true; run.known = m.known || []; run.have = m.have || []; run.camp = m.camp || ''; await setRun(run); await go(run); }
    else if ((m.type === 'campflow-photo' || m.type === 'campflow-photos-done') && tab === run.cfTab) chrome.tabs.sendMessage(run.rosterTab, m);
    else if (m.type === 'roster-photos-result' && tab === run.rosterTab) {
      const failed = (m.failed || []).length;
      await finish(run, !failed, `${m.saved} new photo${m.saved === 1 ? '' : 's'} saved` + (failed ? `, ${failed} could not be saved` : '') + (run.unknown ? `, ${run.unknown} not on the roster yet` : '') + '.');
    }
    reply({});
  })();
  return true;   // the answer comes later
});
