// First day: what you'll use Bukas for, how to add things, where the pages are, then one thing to start with. Shown once to a new user with no tasks.
// What you pick is synced as prefs.use (an empty list: skipped or nothing picked). It puts those pages on the bar and first under More,
// and adds their widgets to Today. Replay any time from Settings ("How to use Bukas").
import { esc } from './util.js';

const USES = [
  ['school', '🎓', 'School', 'Classes, deadlines, a folder for each course'],
  ['money', '💸', 'Money', 'Allowance, spending, bills, savings'],
  ['trips', '🧳', 'Trips', 'Plans day by day, packing, costs'],
  ['friends', '🤝', 'Friends', 'Tasks together, day counters, nudges'],
  ['love', '💞', 'My partner', 'A page for the two of you'],
];
const GO = { school: ['Add my study load', 'From one picture, or typed in'], money: ['Add my allowance', 'Then see what\'s free to spend'], trips: ['Plan a trip', 'A name and the dates are enough'], friends: ['Find a friend', 'By username, link or QR code'], love: ['Open the Love page', 'Pick your partner from your friends'] };
const tile = (at, ic, t, sub, cls = '') => `<button type="button" class="plain pg-t${cls}" ${at}><span class="tour-e" aria-hidden="true">${ic}</span><span class="pg-n"><b>${t}</b><small>${sub}</small></span></button>`;

// prefs(), bar(): your settings and the bar now · setUse(use, bar): save the picks, adding their pages to that bar
// page(use): its page's name · onBar(use): it fits on the bar · start(use): open the first thing to do for it
export function initTour({ setSec, hasTasks, uid, prefs, setUse, page, bar, onBar, start }) {
  const d = document.createElement('dialog');
  d.className = 'dlg tour'; d.setAttribute('aria-labelledby', 'tourT');
  d.innerHTML = `<div class="dlg-body"><div class="tour-i" aria-hidden="true"></div><h2 id="tourT" tabindex="-1"></h2><p class="tour-p"></p><div class="tour-g"></div>
    <div class="tour-dots" aria-hidden="true">${'<i></i>'.repeat(4)}</div>
    <div class="tour-act"><button type="button" class="btn sm plain" data-t="skip">Skip</button><button type="button" class="btn sm ok" data-t="next">Next</button></div></div>`;
  document.body.append(d);
  const q = s => d.querySelector(s);
  let n = 0, use = [], was = [], bar0 = [];
  const key = () => 'doo.tour.' + (uid() || '');
  const and = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l.at(-1) : l[0]);
  const bold = l => and(l.map(u => `<b>${esc(page(u))}</b>`));
  const STEPS = [
    () => ({ sec: 'today', i: '🌅', h: 'What will you use Bukas for?', p: 'Pick any, the main one first. You can still use everything.',
      g: USES.map(([k, ic, t, s]) => tile(`data-use="${k}" aria-pressed="${use.includes(k)}"`, ic, t, s)).join('') }),
    () => ({ sec: 'today', i: '✍️', h: 'Tap + to add anything',
      p: 'Type it the way you\'d say it: <b>math quiz fri 3pm</b>, <b>laundry bukas</b> or <b>gym every mon and wed</b>. The same <b>+</b> adds your study load, expenses, reminders and trips.' }),
    () => { const on = use.filter(onBar), off = use.filter(u => !onBar(u));
      return { sec: 'calendar', i: '📅', h: 'Your pages are down here',
        p: `<b>Today</b> shows what's next and <b>Calendar</b> the whole month. ${on.length ? `${bold(on)} ${on.length > 1 ? 'are' : 'is'} on your bar too. ` : ''}<b>More</b> has every other page${off.length ? `, with ${bold(off)} near the top` : ''}. Change the bar any time under <b>More → Customize</b>.` }; },
    () => ({ sec: 'today', i: '🚀', h: 'Start with one thing', p: 'Or look around first. Everything here can wait.',
      g: tile('data-go="add"', '✅', 'Add a task', 'Homework, a quiz, an errand') + use.slice(0, 3).map(u => tile(`data-go="${u}"`, USES.find(([k]) => k === u)[1], ...GO[u])).join('') }),
  ];
  const fill = s => { q('.tour-g').innerHTML = s.g || ''; q('.tour-g').hidden = !s.g; };
  const draw = () => {
    const s = STEPS[n](), last = n === STEPS.length - 1;
    q('.tour-i').textContent = s.i; q('h2').textContent = s.h; q('.tour-p').innerHTML = s.p; fill(s);
    d.querySelectorAll('.tour-dots i').forEach((x, i) => x.classList.toggle('on', i === n));
    q('[data-t=next]').textContent = last ? 'Look around' : 'Next'; q('[data-t=skip]').hidden = last;
    q('.dlg-body').scrollTop = 0; q('.dlg-body').classList.remove('tour-in'); void d.offsetWidth; q('.dlg-body').classList.add('tour-in');
    setSec(s.sec); // show the section being described, behind the card
  };
  // Seen: on this device, and (the picks, even none) on your other ones
  const seen = () => { try { localStorage.setItem(key(), '1'); } catch {} if (!Array.isArray(prefs().use)) setUse([]); };
  const done = go => { seen(); d.close(); setSec('today'); if (go) setTimeout(() => start(go), 170); };
  d.addEventListener('click', e => {
    const u = e.target.closest('[data-use]'), g = e.target.closest('[data-go]'), b = e.target.closest('[data-t]');
    if (u) { const k = u.dataset.use; use = use.includes(k) ? use.filter(x => x !== k) : [...use, k]; u.setAttribute('aria-pressed', String(use.includes(k))); navigator.vibrate?.(8); return; }
    if (g) return done(g.dataset.go);
    if (!b) return;
    if (b.dataset.t === 'skip' || n === STEPS.length - 1) return done();
    if (n === 0 && String(use) !== String(was)) { setUse(use, bar0); was = [...use]; }
    n++; draw(); q('h2').focus({ preventScroll: true });
  });
  d.addEventListener('cancel', seen);
  const open = () => { n = 0; was = Array.isArray(prefs().use) ? prefs().use.filter(u => GO[u]) : []; use = [...was]; bar0 = bar(); draw(); if (!d.open) d.showModal(); };
  let wait = 0;
  const api = {
    open,
    // Show once per account, only if it has no tasks yet, and not over anything else (a new account first gets its recovery code)
    maybe() {
      clearTimeout(wait); let was = Array.isArray(prefs().use); try { was ||= !!localStorage.getItem(key()); } catch {}
      if (was || hasTasks() || document.body.dataset.auth !== 'in') return;
      if (document.querySelector('dialog[open], #splash')) { wait = setTimeout(api.maybe, 800); return; }
      open();
    },
  };
  return api;
}
