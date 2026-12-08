// Accounts: Firebase mode / local mode
import { firebaseConfig, FIREBASE_VERSION } from './firebase-config.js';
import { STATUS } from './util.js';

export const USER_RE = /^[a-z0-9_.-]{3,20}$/i;
export const COLORS = ['#7886AE', '#E2719F', '#3EA866', '#E0A43B', '#8E6CEF', '#2BB3B1', '#E06A5A', '#4C78D8'];
const FB = !!firebaseConfig?.apiKey;
const norm = u => u.trim().toLowerCase();
const fail = m => { throw new Error(m); };
const TAKEN = 'That username is taken.';
const pick = name => COLORS[[...norm(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const rid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---------- Firebase ---------- */
let P;
const sdk = () => P ||= (async () => {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/`;
  const [app, fs, au] = await Promise.all(['firebase-app.js', 'firebase-firestore.js', 'firebase-auth.js'].map(f => import(base + f)));
  const a = app.initializeApp(firebaseConfig);
  const db = fs.initializeFirestore(a, { ignoreUndefinedProperties: true, localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  return { fs, au, db, auth: au.getAuth(a) };
})().catch(() => { P = null; fail("Couldn't reach the server. Check your connection."); });

const email = (k, tag = '') => `${k}${tag}@users.doo.app`;
const MSG = {
  'auth/invalid-credential': 'Wrong username or password.', 'auth/wrong-password': 'Wrong password.',
  'auth/user-not-found': 'Wrong username or password.', 'auth/invalid-email': 'Wrong username or password.',
  'auth/email-already-in-use': TAKEN, 'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/too-many-requests': 'Too many attempts. Try again in a few minutes.',
  'auth/network-request-failed': "Couldn't reach the server. Check your connection.",
  'auth/operation-not-allowed': 'Turn on Email/Password sign-in in the Firebase console.',
  'auth/requires-recent-login': 'Please sign out and in again, then retry.',
  'permission-denied': 'Not allowed. Publish the latest firestore.rules in Firebase.',
};
const fbErr = e => new Error(MSG[e?.code] || e?.message || 'Something went wrong.');
const clean = p => p && ({ uid: p.uid, name: p.name, photo: p.photo || '', color: p.color || pick(p.name),
  status: STATUS[p.status] ? p.status : '', statusText: String(p.statusText || '').slice(0, 30), statusEmoji: String(p.statusEmoji || '').slice(0, 16), bday: /^\d{2}-\d{2}$/.test(p.bday || '') ? p.bday : '',
  card: /^[a-z]{1,20}$/.test(p.card || '') ? p.card : '', nick: String(p.nick || '').replace(/\s+/g, ' ').trim().slice(0, 30),
  sched: Array.isArray(p.sched) ? p.sched.filter(c => c && Array.isArray(c.d) && /^\d\d:\d\d$/.test(c.f) && /^\d\d:\d\d$/.test(c.t)).slice(0, 20).map(c => ({ n: String(c.n || 'Class').slice(0, 40), d: c.d.filter(d => d >= 0 && d < 7), f: c.f, t: c.t })) : [] });

// Profile + registry for a signed-in account
async function ensure(user, guess) {
  const { fs, db } = await sdk(), pref = fs.doc(db, 'profiles', user.uid), ps = await fs.getDoc(pref);
  if (ps.exists()) {
    if ('streak' in ps.data()) fs.updateDoc(pref, { streak: fs.deleteField() }).catch(() => {}); // streaks were removed
    return clean({ uid: user.uid, ...ps.data() });
  }
  const name = user.displayName || guess || user.email.split('@')[0], k = norm(name);
  const prof = { name, lower: k, photo: '', color: pick(name) };
  await fs.runTransaction(db, async tx => {
    const rref = fs.doc(db, 'usernames', k), r = await tx.get(rref);
    if (!r.exists()) tx.set(rref, { uid: user.uid, name, login: user.email });
    tx.set(pref, prof);
  });
  return clean({ uid: user.uid, ...prof });
}

/* ---------- Local ---------- */
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
async function hash(pw, salt) {
  if (!crypto.subtle) fail('Open Bukas over https (or localhost) to sign in.');
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: e.encode(salt), iterations: 100000, hash: 'SHA-256' }, k, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const pub = u => clean(u);
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
// Recovery codes: 16 characters (80 bits), shown once, stored only as a salted hash
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const newCode = () => { const r = crypto.getRandomValues(new Uint8Array(16)); return [...r].map(b => ABC[b & 31]).join('').match(/.{4}/g).join('-'); };
// Optional server (Vercel functions): push, recovery, calendar feed
let CFG;
export const serverCfg = () => CFG ||= fetch('/api/config').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
const mine = () => { const id = get('doo.session', null), users = get('doo.users', {}); const k = Object.keys(users).find(x => users[x].uid === id); return k ? [k, users] : [null, users]; };
const carry = name => get('doo.users', {})[norm(name)]?.uid;

export const auth = {
  mode: FB ? 'firebase' : 'local',
  async restore() {
    if (!FB) { const [k, users] = mine(); return k ? pub(users[k]) : null; }
    const { au, auth: a } = await sdk();
    const u = await new Promise(res => { const off = au.onAuthStateChanged(a, x => { off(); res(x); }); });
    return u ? ensure(u) : null;
  },
  async login(name, pw) {
    const k = norm(name);
    if (!FB) {
      const u = get('doo.users', {})[k];
      if (!u || (await hash(pw, u.salt)) !== u.hash) fail('Wrong username or password.');
      if ('streak' in u) { delete u.streak; const all = get('doo.users', {}); all[k] = u; set('doo.users', all); }
      set('doo.session', u.uid); return pub(u);
    }
    const { fs, au, db, auth: a } = await sdk();
    try {
      const r = await fs.getDoc(fs.doc(db, 'usernames', k));
      const { user } = await au.signInWithEmailAndPassword(a, r.exists() ? r.data().login : email(k), pw);
      const prof = await ensure(user, name.trim());
      // Block old usernames after a rename
      if (norm(prof.name) !== k) { await au.signOut(a); fail('Wrong username or password.'); }
      return { ...prof, carry: carry(name) };
    } catch (e) { throw fbErr(e); }
  },
  async signup(name, pw) {
    const k = norm(name), nm = name.trim();
    if (!FB) {
      const users = get('doo.users', {});
      if (users[k]) fail(TAKEN);
      const salt = rid(), u = { uid: rid(), name: nm, salt, hash: await hash(pw, salt), photo: '', color: pick(nm) };
      users[k] = u; set('doo.users', users); set('doo.session', u.uid); return pub(u);
    }
    const { fs, au, db, auth: a } = await sdk(), rref = fs.doc(db, 'usernames', k);
    let user;
    try {
      if ((await fs.getDoc(rref)).exists()) fail(TAKEN);
      ({ user } = await au.createUserWithEmailAndPassword(a, email(k), pw));
    } catch (e) { throw fbErr(e); }
    const prof = { name: nm, lower: k, photo: '', color: pick(nm) };
    try {
      await fs.runTransaction(db, async tx => {
        if ((await tx.get(rref)).exists()) fail(TAKEN);
        tx.set(rref, { uid: user.uid, name: nm, login: user.email });
        tx.set(fs.doc(db, 'profiles', user.uid), prof);
      });
      await au.updateProfile(user, { displayName: nm }).catch(() => {});
    } catch (e) { await au.deleteUser(user).catch(() => {}); throw fbErr(e); }
    return { ...clean({ uid: user.uid, ...prof }), carry: carry(name) };
  },
  async logout() {
    if (!FB) return localStorage.removeItem('doo.session');
    const { au, auth: a } = await sdk(); await au.signOut(a);
  },
  async rename(next) {
    const k = norm(next), nm = next.trim();
    if (!FB) {
      const [old, users] = mine(); if (!old) fail('Please sign in again.');
      if (users[k] && k !== old) fail(TAKEN);
      const u = { ...users[old], name: nm }; delete users[old]; users[k] = u; set('doo.users', users); return pub(u);
    }
    const { fs, au, db, auth: a } = await sdk(), me = a.currentUser, pref = fs.doc(db, 'profiles', me.uid);
    try {
      await fs.runTransaction(db, async tx => {
        const p = await tx.get(pref), nref = fs.doc(db, 'usernames', k), n = await tx.get(nref);
        if (n.exists() && n.data().uid !== me.uid) fail(TAKEN);
        const old = p.exists() ? p.data().lower : null;
        if (old && old !== k) tx.delete(fs.doc(db, 'usernames', old));
        tx.set(nref, { uid: me.uid, name: nm, login: me.email });
        tx.set(pref, { name: nm, lower: k }, { merge: true });
      });
      await au.updateProfile(me, { displayName: nm }).catch(() => {});
      return clean({ uid: me.uid, ...(await fs.getDoc(pref)).data() });
    } catch (e) { throw fbErr(e); }
  },
  async changePassword(cur, next) {
    if (!FB) {
      const [k, users] = mine(), u = users[k];
      if (!u || (await hash(cur, u.salt)) !== u.hash) fail('Current password is wrong.');
      u.salt = rid(); u.hash = await hash(next, u.salt); set('doo.users', users); return;
    }
    const { au, auth: a } = await sdk(), me = a.currentUser;
    try { await au.reauthenticateWithCredential(me, au.EmailAuthProvider.credential(me.email, cur)); }
    catch (e) { throw new Error(['auth/invalid-credential', 'auth/wrong-password'].includes(e?.code) ? 'Current password is wrong.' : fbErr(e).message); }
    try { await au.updatePassword(me, next); } catch (e) { throw fbErr(e); }
  },
  async patch(p) { // { photo, color, status, statusText, statusEmoji, bday }
    if (!FB) {
      const [k, users] = mine(); Object.assign(users[k], p); set('doo.users', users); return pub(users[k]);
    }
    const { fs, db, auth: a } = await sdk(), pref = fs.doc(db, 'profiles', a.currentUser.uid);
    try { await fs.setDoc(pref, p, { merge: true }); return clean({ uid: a.currentUser.uid, ...(await fs.getDoc(pref)).data() }); }
    catch (e) { throw fbErr(e); }
  },
  async lookup(name) {
    if (!FB || !USER_RE.test(name.trim())) return null;
    const { fs, db } = await sdk(), r = await fs.getDoc(fs.doc(db, 'usernames', norm(name)));
    if (!r.exists()) return null;
    const p = await fs.getDoc(fs.doc(db, 'profiles', r.data().uid));
    return clean({ uid: r.data().uid, ...(p.exists() ? p.data() : { name: r.data().name }) });
  },
  cloud: () => (FB ? sdk() : null),
  async token() { if (!FB) return ''; const { auth: a } = await sdk(); return a.currentUser ? a.currentUser.getIdToken() : ''; },
  // Make a new recovery code (replaces the old one). Returns the code to show once.
  async newRecovery() {
    const code = newCode(), salt = rid(), h = await sha(salt + ':' + normCode(code));
    if (!FB) { const [k, users] = mine(); if (!k) fail('Please sign in again.'); users[k].rec = { salt, hash: h }; set('doo.users', users); return code; }
    const { fs, db, auth: a } = await sdk();
    try { await fs.setDoc(fs.doc(db, 'recovery', a.currentUser.uid), { salt, hash: h, at: Date.now() }); } catch (e) { throw fbErr(e); }
    return code;
  },
  // Reset a forgotten password with a recovery code (the code is used up)
  async recover(name, code, pw) {
    const k = norm(name);
    if (!FB) {
      const users = get('doo.users', {}), u = users[k];
      if (!u?.rec || (await sha(u.rec.salt + ':' + normCode(code))) !== u.rec.hash) fail('That username and recovery code don\'t match.');
      u.salt = rid(); u.hash = await hash(pw, u.salt); delete u.rec; set('doo.users', users); return;
    }
    let r;
    try { r = await fetch('/api/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: k, code: normCode(code), password: pw }) }); }
    catch { fail("Couldn't reach the server. Check your connection."); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) fail(j.error || (r.status === 404 || r.status === 503 ? 'Password recovery isn\'t set up on this server yet.' : 'Something went wrong.'));
  },
};
export { clean as cleanProfile, pick as pickColor };
