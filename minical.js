// Mini calendar for the Repeat field of the task form.
// mode 'rule' (Daily, Weekly, Monthly, Yearly, Custom days): shows the repeats; tap a day to make it the last one.
// mode 'dates' (Pick dates): tap days to add or remove them; drag across days for one multi-day task (a span).
// Shift+click (or Shift+Enter) also makes a span from the last day you tapped. Dots mark tasks you already have.
import { esc, ymd, parse, addD, fmt, T, occs, spanList, spanStr, spanText, MONTHS, DOW, SHORT } from './util.js';

const MAXP = 120, MAXSPAN = 366;
const DAYF = { weekday: 'short', month: 'short', day: 'numeric' };

// marks(a, b) → Map('YYYY-MM-DD' → ['Task name', ...]) of the tasks already on those days
export function miniCal(root, { marks, onPick }) {
  const S = { mode: 'rule', y: T.today.getFullYear(), m: T.today.getMonth(), rule: null, until: '', picked: [], anchor: '', focus: '', say: '' };
  let D = null, names = new Map();

  root.innerHTML = `<div class="mc-top">
      <button type="button" class="plain mc-nav" data-nav="-1" aria-label="Previous month"><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg></button>
      <span class="mc-t"><select class="mc-sel mc-m" aria-label="Month">${MONTHS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select><select class="mc-sel mc-y" aria-label="Year"></select></span>
      <button type="button" class="plain mc-nav" data-nav="1" aria-label="Next month"><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></button>
    </div>
    <div class="mc-g" role="group"></div>
    <p class="mc-say" aria-live="polite"></p>
    <div class="chips sm mc-pk" hidden></div>
    <p class="mc-hint"></p>`;
  const G = root.querySelector('.mc-g'), selM = root.querySelector('.mc-m'), selY = root.querySelector('.mc-y');
  const say = root.querySelector('.mc-say'), pk = root.querySelector('.mc-pk'), hint = root.querySelector('.mc-hint');

  const has = k => S.picked.find(s => s.f <= k && k <= s.e);
  const sorted = () => S.picked.sort((x, y) => (x.f < y.f ? -1 : 1));
  const label = k => fmt(parse(k), DAYF);
  const tasksOn = k => { const l = names.get(k) || []; return l.length ? `${l.slice(0, 3).join(', ')}${l.length > 3 ? ` +${l.length - 3} more` : ''}` : ''; };

  function draw() {
    const y = S.y, m = S.m, a = new Date(y, m, 1), b = new Date(y, m + 1, 0), n = b.getDate();
    names = marks(a, b);
    selM.value = String(m);
    const ty = T.today.getFullYear(), y0 = Math.min(ty - 1, y), y1 = Math.max(ty + 6, y);
    selY.innerHTML = Array.from({ length: y1 - y0 + 1 }, (_, i) => `<option>${y0 + i}</option>`).join(''); selY.value = String(y);
    // Rule mode: the repeats in this month (all of them, then dimmed after the last one)
    let rep = new Set(), due = '';
    if (S.mode === 'rule' && S.rule?.due) {
      due = S.rule.due;
      occs({ ...S.rule, until: '' }, a, b, 40).forEach(d => rep.add(ymd(d)));
    }
    const pv = D && D.moved ? [D.a < D.b ? D.a : D.b, D.a < D.b ? D.b : D.a] : null;
    if (!S.focus || parse(S.focus).getMonth() !== m || parse(S.focus).getFullYear() !== y) {
      const td = ymd(T.today); S.focus = td.slice(0, 7) === ymd(a).slice(0, 7) ? td : ymd(a);
    }
    let h = DOW.map(d => `<span class="mc-w" aria-hidden="true">${d}</span>`).join('') + '<span class="mc-x"></span>'.repeat(a.getDay());
    for (let i = 1; i <= n; i++) {
      const d = new Date(y, m, i), k = ymd(d), c = ['mc-d'], st = [];
      if (+d === +T.today) { c.push('now'); st.push('today'); }
      if (S.mode === 'rule') {
        if (k === due) { c.push('start'); st.push('deadline, first repeat'); }
        if (rep.has(k)) { c.push('rep'); if (S.until && k > S.until) c.push('off'); else if (k !== due) st.push('repeats'); }
        if (k === S.until) { c.push('end'); st.push('last repeat'); }
      } else {
        const s = has(k);
        if (s) {
          if (s.e === s.f) c.push('pk');
          else { c.push('in', k === s.f ? 'sf' : k === s.e ? 'se' : 'sm'); if (i === 1 && k !== s.f) c.push('cl'); if (i === n && k !== s.e) c.push('cr'); }
          st.push(s.e === s.f ? 'picked' : 'part of ' + spanText(s));
        }
        if (pv && k >= pv[0] && k <= pv[1]) c.push('pv');
      }
      const l = names.get(k) || [];
      if (l.length) st.push(`${l.length} task${l.length > 1 ? 's' : ''}: ${tasksOn(k)}`);
      const pressed = S.mode === 'dates' ? ` aria-pressed="${!!has(k)}"` : '';
      h += `<button type="button" class="plain ${c.join(' ')}" data-d="${k}" tabindex="${k === S.focus ? 0 : -1}"${pressed} aria-label="${esc(label(k) + (st.length ? ' · ' + st.join(' · ') : ''))}"><b>${i}</b>${l.length ? `<i class="mc-dots" aria-hidden="true">${'<s></s>'.repeat(Math.min(3, l.length))}</i>` : ''}</button>`;
    }
    G.innerHTML = h;
    G.dataset.mode = S.mode; root.dataset.mode = S.mode;
    G.setAttribute('aria-label', `${MONTHS[m]} ${y}${S.mode === 'dates' ? ': pick days' : ': pick the last repeat'}`);
    info();
  }

  // The line under the grid: the tasks on the day you're on, else a summary of the choice
  function info() {
    if (S.say) { say.textContent = S.say; }
    else if (S.mode === 'rule') {
      say.textContent = !S.rule?.due ? 'Set a deadline first: the repeats start there.'
        : S.until ? `Last repeat on or before ${fmt(parse(S.until), SHORT)}${parse(S.until).getFullYear() !== T.today.getFullYear() ? ', ' + parse(S.until).getFullYear() : ''}.`
          : 'Repeats with no end.';
    } else {
      const n = S.picked.length;
      say.textContent = n ? `${n} picked · first on ${fmt(parse(S.picked[0].f), SHORT)}` : 'Nothing picked yet.';
    }
    hint.textContent = S.mode === 'rule'
      ? (S.until ? 'Tap another day to change the last repeat, or tap it again to repeat forever. Dots are tasks you already have.' : 'Tap a day to stop repeating after it. Dots are tasks you already have.')
      : 'Tap days to pick them. Drag across days for one task that lasts several days. Dots are tasks you already have.';
    pk.hidden = S.mode !== 'dates' || !S.picked.length;
    pk.innerHTML = S.picked.map(s => `<span class="chip mc-chip">${esc(spanText(s))}${s.e > s.f ? ` <small>${Math.round((parse(s.e) - parse(s.f)) / 864e5) + 1} days</small>` : ''}<button type="button" class="plain" data-rm="${s.f}" aria-label="Remove ${esc(spanText(s))}">&times;</button></span>`).join('');
  }
  const sayFor = k => { const l = tasksOn(k); S.say = `${label(k)} · ${l || 'no tasks yet'}`; info(); };

  function go(y, m, keepFocus) {
    const d = new Date(y, m, 1); S.y = d.getFullYear(); S.m = d.getMonth();
    if (!keepFocus) S.focus = '';
    S.say = ''; draw();
  }

  // Dates mode edits
  function toggle(k) {
    const s = has(k);
    if (s) { S.picked = S.picked.filter(x => x !== s); S.say = `Removed ${spanText(s)}`; }
    else {
      if (S.picked.length >= MAXP) { S.say = `Up to ${MAXP} picks per task.`; return draw(); }
      S.picked.push({ f: k, e: k }); sorted(); S.say = `Added ${label(k)}`;
    }
    S.anchor = k; draw(); onPick();
  }
  function addSpan(a, b) {
    let f = a < b ? a : b, e = a < b ? b : a;
    if ((parse(e) - parse(f)) / 864e5 + 1 > MAXSPAN) e = ymd(addD(parse(f), MAXSPAN - 1));
    S.picked = S.picked.filter(x => x.e < f || x.f > e);
    if (S.picked.length >= MAXP) { S.say = `Up to ${MAXP} picks per task.`; return draw(); }
    const s = { f, e }; S.picked.push(s); sorted();
    S.say = f === e ? `Added ${label(f)}` : `Added ${spanText(s)} as one task (${Math.round((parse(e) - parse(f)) / 864e5) + 1} days)`;
    S.anchor = e; draw(); onPick();
  }
  // Rule mode: the last repeat
  function setEnd(k) {
    if (!S.rule?.due) { S.say = 'Set a deadline first: the repeats start there.'; return info(); }
    if (k < S.rule.due) { S.say = `Pick ${fmt(parse(S.rule.due), SHORT)} or later: that's the first repeat.`; return info(); }
    S.until = S.until === k ? '' : k; S.say = ''; draw(); onPick();
  }

  // Pointer: press, drag across days, let go
  const cellAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('.mc-d');
  G.addEventListener('pointerdown', e => {
    if (S.mode !== 'dates' || e.button) return;
    const c = e.target.closest('.mc-d'); if (!c) return;
    e.preventDefault(); c.focus({ preventScroll: true });
    D = { a: c.dataset.d, b: c.dataset.d, moved: false, shift: e.shiftKey, id: e.pointerId };
    try { G.setPointerCapture(e.pointerId); } catch {}
  });
  G.addEventListener('pointermove', e => {
    const c = cellAt(e.clientX, e.clientY);
    if (!D) { if (c && e.pointerType === 'mouse' && c.dataset.d !== S.hover) { S.hover = c.dataset.d; sayFor(c.dataset.d); } return; }
    if (c && G.contains(c) && c.dataset.d !== D.b) { D.b = c.dataset.d; D.moved = D.b !== D.a; S.focus = D.b; draw(); S.say = D.moved ? `${spanText({ f: D.a < D.b ? D.a : D.b, e: D.a < D.b ? D.b : D.a })} · let go to pick` : ''; info(); }
  });
  G.addEventListener('pointerup', () => {
    if (!D) return;
    const d = D; D = null;
    if (d.moved) addSpan(d.a, d.b);
    else if (d.shift && S.anchor && S.anchor !== d.a) addSpan(S.anchor, d.a);
    else toggle(d.a);
  });
  G.addEventListener('pointercancel', () => { if (D) { D = null; draw(); } });
  G.addEventListener('pointerleave', () => { if (!D && S.hover) { S.hover = ''; S.say = ''; info(); } });
  // Clicks: rule mode (any pointer) and keyboard presses in dates mode
  G.addEventListener('click', e => {
    const c = e.target.closest('.mc-d'); if (!c) return;
    S.focus = c.dataset.d;
    if (S.mode === 'rule') return setEnd(c.dataset.d);
    if (e.detail === 0) { if (e.shiftKey && S.anchor && S.anchor !== c.dataset.d) addSpan(S.anchor, c.dataset.d); else toggle(c.dataset.d); refocus(); }
  });
  G.addEventListener('focusin', e => { const c = e.target.closest('.mc-d'); if (c && !D) { S.focus = c.dataset.d; if (e.target.matches(':focus-visible')) sayFor(c.dataset.d); } });
  // Arrow keys move between days (and months); Page Up / Page Down change the month
  G.addEventListener('keydown', e => {
    const c = e.target.closest('.mc-d'); if (!c) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    let d = null;
    if (step) d = addD(parse(c.dataset.d), step);
    else if (e.key === 'PageUp' || e.key === 'PageDown') { const p = parse(c.dataset.d); d = new Date(p.getFullYear(), p.getMonth() + (e.key === 'PageUp' ? -1 : 1), 1); }
    if (!d) return;
    e.preventDefault();
    S.focus = ymd(d);
    if (d.getMonth() !== S.m || d.getFullYear() !== S.y) go(d.getFullYear(), d.getMonth(), true);
    else draw();
    refocus(); sayFor(S.focus);
  });
  const refocus = () => G.querySelector(`[data-d="${S.focus}"]`)?.focus({ preventScroll: true });
  root.querySelector('.mc-top').addEventListener('click', e => { const b = e.target.closest('[data-nav]'); if (b) go(S.y, S.m + +b.dataset.nav); });
  selM.addEventListener('change', () => go(S.y, +selM.value));
  selY.addEventListener('change', () => go(+selY.value, S.m));
  pk.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (!b) return; const s = S.picked.find(x => x.f === b.dataset.rm); if (s) { S.picked = S.picked.filter(x => x !== s); S.say = `Removed ${spanText(s)}`; draw(); onPick(); } });

  return {
    // mode: 'rule' | 'dates'; rule: { due, repeat, days, every }; until; dates: stored strings; at: month to show
    set({ mode, rule, until, dates, at } = {}) {
      if (mode) S.mode = mode;
      if (rule !== undefined) S.rule = rule;
      if (until !== undefined) S.until = until || '';
      if (dates !== undefined) { S.picked = spanList({ dates }); S.anchor = ''; }
      if (at) { const d = parse(at); S.y = d.getFullYear(); S.m = d.getMonth(); S.focus = ''; }
      S.say = ''; draw();
    },
    dates: () => S.picked.map(spanStr),
    until: () => S.until,
    first: () => S.picked[0]?.f || '',
    last: () => S.picked.reduce((m, s) => (s.e > m ? s.e : m), ''),
    redraw: draw,
  };
}
