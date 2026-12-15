// "My picture" background: one picture per account. The picture itself lives in users/{uid}/meta/bgpic (only you can read it) and in this
// device's IndexedDB, so it opens fast and offline. Its settings ({ at, fit, dim, lum }) travel with the synced prefs; when their
// timestamp changes, every device knows to fetch the new picture once. Without sync it simply stays on this device.
import { store } from './store.js';

const subs = new Set();
let cur = null, blob = null, have = '', busy = '', failed = 0, seen = '';
const dbp = () => new Promise((ok, no) => { const r = indexedDB.open('doo.pic', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idb = async (mode, f) => { const d = await dbp(); try { return await new Promise((ok, no) => { const t = d.transaction('p', mode), q = f(t.objectStore('p')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
const read = k => idb('readonly', s => s.get(k)).catch(() => null), write = (k, v) => idb('readwrite', s => (v ? s.put(v, k) : s.delete(k)));
const toBlob = d => { const [h, b] = d.split(','), s = atob(b), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return new Blob([a], { type: h.match(/data:(.*?);/)[1] }); };
const emit = () => subs.forEach(f => f());
function use(uid, m, data) {
  const key = uid + m.at; if (data && have !== key) { if (blob) { const old = blob; setTimeout(() => URL.revokeObjectURL(old), 3000); } blob = URL.createObjectURL(toBlob(data)); have = key; }
  cur = { url: blob, fit: m.fit === 'whole' ? 'whole' : 'fill', dim: Math.min(.7, Math.max(0, +m.dim || 0)), lum: +m.lum || 0, at: m.at }; emit();
}
export const pic = {
  MAX: 900000, // characters of the saved picture: a Firestore document holds 1 MB
  get cur() { return cur; },
  stamp: () => (cur ? [cur.at, cur.fit, cur.dim].join() : ''),
  onchange: f => subs.add(f),
  // Called whenever prefs change (also on sign-in and sign-out)
  async sync() {
    const uid = store.uid, m = store.prefs.pic, now = uid && m?.at ? uid + JSON.stringify(m) : ''; if (now === seen) return;
    if (!now) { seen = ''; if (cur) { cur = null; emit(); } return; }
    if (busy === now || (failed && Date.now() - failed < 20000)) return; busy = now;
    try {
      let r = have === uid + m.at ? {} : await read(uid);
      if (have !== uid + m.at && r?.at !== m.at) { if (store.mode === 'local') return; r = await store.getMeta('bgpic'); if (r?.at === m.at) await write(uid, { at: r.at, data: r.data }).catch(() => {}); else throw new Error('not there yet'); }
      if (store.uid !== uid) return; seen = now; failed = 0; use(uid, m, r.data);
    } catch { failed = Date.now(); setTimeout(() => pic.sync(), 21000); } finally { if (busy === now) busy = ''; }
  },
  // orig: the untouched file and crop, kept on this device so it can be cropped again without losing quality
  async save({ data, fit, dim, lum, orig, crop }) {
    const uid = store.uid, at = Date.now(); if (!uid) return;
    await write(uid, { at, data, orig, crop });
    const m = { at, fit, dim, lum }; seen = uid + JSON.stringify(m); use(uid, m, data);
    store.setMeta('bgpic', { at, data })?.catch(e => { console.warn('[Doo] picture sync failed', e); pic.onfail?.(); }); store.setPrefs({ pic: m });
  },
  source: async () => { const r = store.uid && await read(store.uid); return r && cur && r.at === cur.at ? r : null; },
  // This device's copy only (signing out of a synced account)
  forget: uid => write(uid, null).catch(() => {}),
  async remove() { const uid = store.uid; if (!uid) return; await write(uid, null).catch(() => {}); store.setMeta('bgpic', null)?.catch(() => {}); store.setPrefs({ pic: null }); },
};
