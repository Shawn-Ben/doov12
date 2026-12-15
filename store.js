// Data layer: localStorage + live Firestore sync
const listeners = new Set();
let tasks = [], prefs = { types: [] }, key = null, remote = null, unsubs = [];

const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const write = () => { if (key) { save(key, tasks); save(key + '.prefs', prefs); } };
const emit = () => listeners.forEach(f => f(tasks));

// Move tasks from another key into this account (queued for upload)
function adopt(from) {
  const old = get(from);
  if (!Array.isArray(old) || !old.length || from === key) return;
  const have = new Set(tasks.map(t => t.id)), add = old.filter(t => !have.has(t.id));
  tasks = [...tasks, ...add]; write();
  save(key + '.pending', [...new Set([...(get(key + '.pending') || []), ...add.map(t => t.id)])]);
  save(from, null);
}

export const store = {
  mode: 'local',
  get types() { return prefs.types || []; },
  get prefs() { return prefs; },
  get uid() { return key ? key.slice('doo.tasks.v1.'.length) : null; },
  get: id => tasks.find(t => t.id === id),
  init(user, cloud) {
    store.reset(true);
    key = 'doo.tasks.v1.' + user.uid;
    tasks = get(key) || [];
    prefs = get(key + '.prefs') || { types: [] };
    adopt('doo.tasks.v1');
    if (user.carry) adopt('doo.tasks.v1.' + user.carry);
    emit();
    if (cloud) connect(user, cloud); else save(key + '.pending', null);
  },
  reset(silent) {
    unsubs.forEach(u => u()); unsubs = []; remote = key = null; tasks = []; prefs = { types: [] }; store.mode = 'local';
    if (!silent) emit();
  },
  subscribe(f) { listeners.add(f); f(tasks); return () => listeners.delete(f); },
  put(t) {
    if (!key) return;
    const i = tasks.findIndex(x => x.id === t.id);
    tasks = i < 0 ? [...tasks, t] : tasks.map(x => (x.id === t.id ? t : x));
    write(); emit();
    remote?.put(t).catch(e => console.warn('[Doo] sync failed', e));
  },
  remove(id) {
    if (!key) return;
    tasks = tasks.filter(x => x.id !== id);
    write(); emit();
    remote?.remove(id).catch(e => console.warn('[Doo] sync failed', e));
  },
  // Synced per-account settings: types [{ name, color }], circles [{ id, name, members }],
  // log [{ id, o, d, due, act }] (completions), focus { 'YYYY-MM-DD': minutes }
  setPrefs(patch) {
    if (!key) return;
    prefs = { ...prefs, ...patch }; write(); emit();
    remote?.prefs(prefs).catch(e => console.warn('[Doo] sync failed', e));
  },
  setTypes(types) { store.setPrefs({ types }); },
  // A private document of mine beside the prefs (users/{uid}/meta/{id}); only with sync on
  getMeta: id => remote?.meta(id), setMeta: (id, d) => remote?.setMeta(id, d),
};

function connect(user, { fs, db }) {
  const col = fs.collection(db, 'users', user.uid, 'tasks'), ref = id => fs.doc(col, id), k = key;
  const pref = fs.doc(db, 'users', user.uid, 'meta', 'prefs');
  remote = { put: t => fs.setDoc(ref(t.id), t), remove: id => fs.deleteDoc(ref(id)), prefs: p => fs.setDoc(pref, p),
    meta: id => fs.getDoc(fs.doc(db, 'users', user.uid, 'meta', id)).then(x => x.data()), setMeta: (id, d) => (d ? fs.setDoc(fs.doc(db, 'users', user.uid, 'meta', id), d) : fs.deleteDoc(fs.doc(db, 'users', user.uid, 'meta', id))) };
  store.mode = 'firebase';

  const pend = new Set(get(k + '.pending') || []);
  tasks.filter(t => pend.has(t.id)).forEach(t => remote.put(t).catch(e => console.warn('[Doo] upload failed', e)));
  save(k + '.pending', null);

  let server = false;
  unsubs.push(fs.onSnapshot(col, { includeMetadataChanges: true }, snap => {
    if (key !== k) return;
    if (!snap.metadata.fromCache) server = true;
    if (snap.empty && snap.metadata.fromCache && !server) return;
    tasks = snap.docs.map(d => d.data());
    write(); emit();
  }, e => console.warn('[Doo] sync error', e)));
  unsubs.push(fs.onSnapshot(pref, s => {
    if (key !== k) return;
    if (s.exists()) { prefs = { types: [], ...s.data() }; write(); emit(); }
    else if (prefs.types?.length) remote.prefs(prefs).catch(() => {});
  }, e => console.warn('[Doo] prefs error', e)));
}
