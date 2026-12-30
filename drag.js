// Drag to reschedule.
// Time grids (Tasks Day/Week, Calendar Week): drag a block to a new time or day, stretch its top or bottom edge,
// drag an all-day item into the grid to give it a time (or a timed one up to All day to clear it).
// Task cards: drop them on a day in the dock that slides up. Keyboard: Shift+arrows on a focused task.
// Mouse drags right away; touch picks up after a long press so a normal swipe still scrolls.
import { $, esc, ymd, parse, addD, diff, fmt, fmtTime, T, MONTHS, DOW, SHORT, weekOf, fixedDays, shiftDue } from './util.js';

export function initDrag(api) {
  const { S, toast } = api;
  const HH = 46, STEP = 15, HOLD = 420, DAY = 1440; // HH: px per hour, same as plan.js
  const DAYF = { weekday: 'short', month: 'short', day: 'numeric' };
  const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const snap = m => Math.round(m / STEP) * STEP;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const span = (s, len) => `${fmtTime(hm(s))} – ${fmtTime(hm((s + len) % DAY))}${s + len > DAY ? ' (next day)' : ''}`;
  const q = t => `“${t.name.length > 40 ? t.name.slice(0, 39) + '…' : t.name}”`;
  const fromKey = k => { const [src, fid] = String(k).split(':'); return { src, fid }; };

  // Why an item can't be moved ('' when it can). day: moving it to another day (repeats can't).
  function why(o, day) {
    if (!o) return '';
    if (o.src === 'fr') return `${api.fname(o.fid)}'s task is view only. Copy it to your tasks to change it.`;
    if (o.src === 'cls') return 'Class times come from your Course folder. Change them in Portfolio.';
    if (o.src === 'fin') return 'Fund and bill dates follow their plan. Change them on the Finance page.';
    if (o.src === 'rem') return 'Reminders follow their schedule. Change them in Profile Management → Reminders.';
    if (o.src === 'trp') return 'Trip plans move on the Plans page.';
    if (o.src === 'trip') return '';
    if (o.src !== 'own' && o.src !== 'sh') return "This item can't be moved.";
    if (day && o.t && fixedDays(o.t)) return 'Repeating tasks keep their days. Edit the task to change them.';
    return '';
  }

  // Save with an Undo toast. prev: what Undo puts back (defaults to the task as it is now).
  // A multi-day (picked dates) task moves whole: a new start day shifts all its days.
  let kb = null; // keyboard: a run of presses on one task shares one Undo
  const stateOf = t => ({ due: t.due || '', time: t.time || '', dur: +t.dur || 0, ...(t.repeat === 'dates' ? { dates: [...(t.dates || [])], until: t.until || '' } : {}) });
  async function apply(o, patch, msg, prev) {
    const cur = stateOf(o.t);
    if ('due' in patch) patch = { ...patch, ...shiftDue(o.t, patch.due) };
    if (Object.keys(patch).every(k => JSON.stringify(patch[k]) === JSON.stringify(cur[k]))) return false;
    const back = prev || cur;
    if (!(await api.saveTask(o, patch))) return false;
    navigator.vibrate?.(10);
    toast(msg + (o.src === 'sh' ? ' · for everyone' : ''), { label: 'Undo', fn: async () => {
      kb = null;
      const now = api.byId(o.t.id);
      if (now && (await api.saveTask(now, back))) toast('Put back');
    } });
    return true;
  }
  const moveDay = (o, d) => apply(o, { due: ymd(d) }, `Moved ${q(o.t)} to ${fmt(d, DAYF)}`);

  /* ---------- Floating label (cards, the All day row, the dock) ---------- */
  const tip = document.createElement('div');
  tip.className = 'drag-ghost dg-tip'; tip.hidden = true; tip.setAttribute('aria-hidden', 'true');
  document.body.appendChild(tip);
  const tipAt = (x, y, text) => { // kept inside the screen (on a phone the finger is often near an edge)
    tip.hidden = false; if (tip.textContent !== text) tip.textContent = text;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.transform = `translate(${Math.max(8, Math.min(x + 14, innerWidth - w - 8))}px, ${Math.max(8, y - h - 14)}px)`;
  };
  const tipOff = () => { tip.hidden = true; };

  /* ---------- Drop dock: a week strip or a month you drop a task on ---------- */
  const dock = (() => {
    const el = document.createElement('div');
    el.className = 'ddock'; el.hidden = true; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="dd-top"><span class="dd-nav" data-nav="-1"><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg></span><b class="dd-t"></b><span class="dd-nav" data-nav="1"><svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg></span></div>'
      + '<div class="dd-g"></div><p class="dd-h">Drop on a day · hold over ‹ › to turn the page · let go anywhere else to cancel</p>';
    document.body.appendChild(el);
    const g = el.querySelector('.dd-g');
    let mode = 'week', base = T.today, from = null, over = null, navEl = null, navT = 0;
    function draw() {
      let days, title;
      if (mode === 'week') {
        days = Array.from({ length: 7 }, (_, i) => addD(base, i));
        title = `${fmt(days[0], SHORT)} – ${fmt(days[6], SHORT)}${days[6].getFullYear() !== T.today.getFullYear() ? ' ' + days[6].getFullYear() : ''}`;
      } else {
        const y = base.getFullYear(), m = base.getMonth(), n = new Date(y, m + 1, 0).getDate();
        days = [...Array(new Date(y, m, 1).getDay()).fill(null), ...Array.from({ length: n }, (_, i) => new Date(y, m, i + 1))];
        title = `${MONTHS[m]} ${y}`;
      }
      el.dataset.mode = mode; el.querySelector('.dd-t').textContent = title;
      g.innerHTML = (mode === 'month' ? DOW.map(d => `<span class="dd-w">${d[0]}</span>`).join('') : '')
        + days.map(d => (!d ? '<i></i>' : `<span class="dd-d${+d === +T.today ? ' now' : ''}${from && +d === +from ? ' from' : ''}" data-date="${ymd(d)}">${mode === 'week' ? `<small>${DOW[d.getDay()]}</small>` : ''}<b>${d.getDate()}</b></span>`)).join('');
      over = null;
    }
    const page = dir => { base = mode === 'week' ? addD(base, 7 * dir) : new Date(base.getFullYear(), base.getMonth() + dir, 1); draw(); };
    function nav(n) {
      if (n === navEl) return;
      navEl?.classList.remove('on'); clearTimeout(navT); navEl = n;
      if (!n) return;
      n.classList.add('on');
      const go = () => { page(+n.dataset.nav); navigator.vibrate?.(8); navT = setTimeout(go, 750); };
      navT = setTimeout(go, 450);
    }
    function set(d) { if (d === over) return; over?.classList.remove('drop'); over = d; d?.classList.add('drop'); }
    const hit = (x, y) => { if (el.hidden) return false; const r = el.getBoundingClientRect(); return x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 8 && y <= r.bottom + 8; };
    return {
      get on() { return !el.hidden; },
      top: () => (el.hidden ? Infinity : el.getBoundingClientRect().top),
      hit,
      open(m, d, f) {
        mode = m; from = f || null; base = m === 'week' ? weekOf(d)[0] : new Date(d.getFullYear(), d.getMonth(), 1);
        draw(); el.hidden = false; void el.offsetWidth; el.classList.add('on');
      },
      close() { nav(null); set(null); el.classList.remove('on'); el.hidden = true; },
      // Highlights the day under the pointer (or turns the page after a short hold on ‹ ›) and returns its date
      hover(x, y) {
        if (!hit(x, y)) { set(null); nav(null); return null; }
        const t = document.elementFromPoint(x, y);
        nav(t?.closest?.('.ddock .dd-nav') || null);
        const d = t?.closest?.('.ddock .dd-d') || null; set(d);
        return d ? parse(d.dataset.date) : null;
      },
    };
  })();

  /* ---------- Time grid drag ---------- */
  // edge: 'move' | 'top' | 'bot'
  function gridDrag(el, o, x, y, edge, touch) {
    const tg = el.closest('.tg'), wrap = tg.parentElement, body = tg.querySelector('.tg-b'), top = tg.querySelector('.tg-top');
    const cols = [...body.querySelectorAll('.tg-c')], ads = [...tg.querySelectorAll('.tg-ad > div')];
    const a = parse(tg.dataset.a), h0 = +tg.dataset.h0 * 60, h1 = +tg.dataset.h1 * 60, rep = fixedDays(o.t);
    const timed = el.classList.contains('tgb'), i0 = +el.dataset.i, d0 = parse(el.dataset.o);
    // A multi-day bar (All day row): it moves by how many days you drag, from wherever you grabbed it
    const bar = el.classList.contains('tgs');
    if (!timed) edge = 'move';
    const s0 = timed ? +el.dataset.s : null, len0 = timed ? +el.dataset.len : +o.t.dur || 60;
    // ov: minutes a past-midnight task runs into the next day (its block stops at midnight).
    // Moving it or dragging its top edge keeps that; pulling the bottom edge up makes it end the same day.
    const ov = timed ? +el.dataset.ov || 0 : 0;
    const minAt = py => (py - body.getBoundingClientRect().top) / HH * 60 + h0;
    const grab = timed ? minAt(y) - s0 : 15;
    // Day view on Tasks: other days come from the dock
    const useDock = tg.dataset.n === '1' && !tg.dataset.nodock && !rep && edge === 'move'; // (Plans keeps to the trip's own days)
    if (useDock) dock.open('week', d0, d0);
    const colAt = px => {
      let best = 0, bd = Infinity;
      cols.forEach((c, k) => { const r = c.getBoundingClientRect(), d = px < r.left ? r.left - px : px > r.right ? px - r.right : 0; if (d < bd) { bd = d; best = k; } });
      return best;
    };
    const c0 = bar ? colAt(x) : 0, N = cols.length;
    // bar: the day it would start on and the column that day is in (kept on screen)
    const barAt = px => { const day = addD(d0, rep ? 0 : colAt(px) - c0); return { day, i: clamp(diff(day, a), 0, N - 1) }; };
    const ghost = document.createElement('div');
    ghost.className = 'tgb tg-ghost ' + [...el.classList].filter(c => /^(p\d|t-|src-|done$)/.test(c)).join(' ');
    const evc = el.style.getPropertyValue('--evc'); if (evc) ghost.style.setProperty('--evc', evc);
    ghost.setAttribute('aria-hidden', 'true'); ghost.innerHTML = `<b>${esc(o.t.name)}</b><small></small>`;
    el.classList.add('lifting');
    let adEl = null, cur = null;
    const adOver = i => { const n = i == null ? null : ads[i]; if (n === adEl) return; adEl?.classList.remove('drop'); adEl = n; n?.classList.add('drop'); };
    const dayName = d => fmt(d, { weekday: 'short' });
    return {
      move(px, py) {
        if (useDock && dock.hit(px, py)) {
          ghost.remove(); adOver(null);
          const d = dock.hover(px, py);
          cur = { kind: 'dock', day: d };
          tipAt(px, py, d ? `${o.t.name} → ${fmt(d, DAYF)}` : o.t.name);
          return;
        }
        if (useDock) dock.hover(-1, -1);
        const tr = top.getBoundingClientRect();
        let i = rep || edge !== 'move' ? i0 : colAt(px);
        const bd = bar ? barAt(px) : null; if (bd) i = bd.i;
        if (edge === 'move' && py < tr.bottom && py >= tr.top - 24) { // over the All day row
          ghost.remove(); adOver(i);
          cur = { kind: 'ad', i, day: bd ? bd.day : addD(a, i) };
          tipAt(px, py, bd ? `${o.t.name} · starts ${dayName(cur.day)} ${fmt(cur.day, SHORT)}${+cur.day === +d0 ? '' : ` (${diff(cur.day, d0) > 0 ? '+' : ''}${diff(cur.day, d0)} days)`}`
            : `${o.t.name} · All day${i !== i0 ? ' · ' + dayName(cur.day) : ''}`);
          return;
        }
        adOver(null); tipOff();
        let s = s0, len = len0;
        if (edge === 'move') { s = clamp(snap(minAt(py) - grab), h0, ov ? h1 - STEP : h1 - len); len = len0 + ov; }
        else if (edge === 'top') { const e = s0 + len0; s = clamp(snap(minAt(py)), h0, e - STEP); len = e - s + ov; }
        else len = clamp(snap(minAt(py)), s0 + STEP, h1) - s0;
        if (ghost.parentElement !== cols[i]) cols[i].appendChild(ghost);
        const hpx = Math.max(22, Math.min(len, h1 - s) / 60 * HH - 2);
        ghost.style.top = (s - h0) / 60 * HH + 'px'; ghost.style.height = hpx + 'px'; ghost.classList.toggle('one', hpx < 40);
        const day = bd ? bd.day : addD(a, i), other = rep && edge === 'move' && colAt(px) !== (bar ? c0 : i0);
        ghost.querySelector('small').textContent = ((bd ? +day !== +d0 : i !== i0) ? dayName(day) + ' · ' : '') + span(s, len) + (other ? ' · repeats keep their day' : '') + (bar ? ' · every day' : '');
        cur = { kind: 'time', i, s, len, day };
      },
      scroll(px, py) { // keep the grid scrolling while you hold near its edges
        if (cur?.kind === 'dock') return;
        // the dock covers the bottom of the screen in Day view: holding just above it scrolls to later hours
        const r = wrap.getBoundingClientRect(), t = top.getBoundingClientRect().bottom, b = Math.min(r.bottom, innerHeight, useDock ? dock.top() - 4 : Infinity);
        let dy = 0, dx = 0;
        if (py > t && py < t + 36 && edge !== 'bot') dy = -Math.min(14, Math.ceil((t + 36 - py) / 3));
        else if (py > b - 36) dy = Math.min(14, Math.ceil((py - b + 36) / 3));
        if (wrap.scrollWidth > wrap.clientWidth + 2 && edge === 'move') { if (px < r.left + 30) dx = -10; else if (px > r.right - 30) dx = 10; }
        const st = wrap.scrollTop, sl = wrap.scrollLeft;
        if (dy) wrap.scrollTop += dy; if (dx) wrap.scrollLeft += dx;
        if (wrap.scrollTop !== st || wrap.scrollLeft !== sl) this.move(px, py);
      },
      end(cancel) {
        el.classList.remove('lifting'); ghost.remove(); tipOff(); adOver(null); if (useDock) dock.close();
        const c = cur, key = api.keyOf(o);
        if (touch && !cancel) sel = { k: key, o: ymd(c?.kind === 'time' && !rep ? c.day : d0) };
        if (cancel || !c) return decorateAll();
        if (c.kind === 'dock') { if (c.day && +c.day !== +d0) moveDay(o, c.day); else decorateAll(); return; }
        if (c.kind === 'ad') {
          if (bar) { // a multi-day bar keeps its time and moves whole
            if (rep || +c.day === +d0) return decorateAll();
            apply(o, { due: ymd(c.day) }, `Moved ${q(o.t)} to start ${fmt(c.day, DAYF)}`).then(ok => ok || decorateAll());
            return;
          }
          if (!timed && +c.day === +d0) return;
          const patch = rep ? { time: '' } : { due: ymd(c.day), time: '' };
          apply(o, patch, `${q(o.t)} is now all day${rep ? '' : ' · ' + fmt(c.day, DAYF)}`);
          return;
        }
        if (timed && c.s === s0 && c.len === len0 + ov && c.i === i0) return decorateAll(); // picked up and put back
        const patch = { time: hm(c.s) };
        if (!rep) patch.due = ymd(c.day);
        if (edge !== 'move' || !timed) patch.dur = c.len;
        const msg = edge === 'move' && (c.i !== i0 || !timed) ? `Moved ${q(o.t)} to ${fmt(c.day, DAYF)} · ${span(c.s, c.len)}` : `${q(o.t)} is now ${span(c.s, c.len)}`;
        apply(o, patch, msg + (rep ? ' (every repeat)' : '')).then(ok => ok || decorateAll());
      },
    };
  }

  /* ---------- Card drag (Tasks card lists): drop on a day in the dock ---------- */
  function cardDrag(el, o) {
    const w = why(o, true); if (w) { toast(w); return null; }
    const from = el.dataset.o ? parse(el.dataset.o) : null;
    const month = S.range === 'month' || S.range === 'year';
    dock.open(month ? 'month' : 'week', from || (month ? new Date(S.y, S.m, 1) : S.range === 'day' ? S.dd : T.today), from);
    el.classList.add('lifted');
    let day = null;
    return {
      move(px, py) { day = dock.hover(px, py); tipAt(px, py, day ? `${o.t.name} → ${fmt(day, DAYF)}` : o.t.name); },
      end(cancel) {
        el.classList.remove('lifted'); tipOff(); dock.close();
        if (!cancel && day && (!from || +day !== +from)) moveDay(o, day);
      },
    };
  }

  /* ---------- Picked-up block on touch: knobs on its edges stretch it ---------- */
  let sel = null; // { k, o }
  function decorate(tg) {
    tg.querySelectorAll('.tg-knob').forEach(k => k.remove());
    if (!sel) return;
    const b = [...tg.querySelectorAll('.tgb.mv')].find(x => x.dataset.k === sel.k && x.dataset.o === sel.o);
    if (!b) return;
    b.classList.add('sel');
    const t = parseFloat(b.style.top), h = parseFloat(b.style.height);
    for (const edge of ['top', 'bot']) {
      const k = document.createElement('i');
      k.className = 'tg-knob ' + edge; k.dataset.edge = edge; k.setAttribute('aria-hidden', 'true');
      k.style.top = (edge === 'top' ? t : t + h) + 'px';
      k.style.left = `calc(${b.style.left} + ${b.style.width} / 2)`;
      b.parentElement.appendChild(k);
    }
  }
  const grids = () => [$('#tg'), $('#ctg'), $('#ptg')].filter(Boolean);
  const decorateAll = () => grids().forEach(decorate);
  function unselect() {
    if (!sel) return;
    sel = null;
    grids().forEach(g => { g.querySelectorAll('.tgb.sel').forEach(b => b.classList.remove('sel')); g.querySelectorAll('.tg-knob').forEach(k => k.remove()); });
  }

  /* ---------- Pointer plumbing ---------- */
  const BOXES = ['#tg', '#ctg', '#ptg', '#grid'];
  const SRC = '#tg .tgb:not(.tail), #tg .tga, #ctg .tgb:not(.tail), #ctg .tga, #ptg .tgb:not(.tail), #ptg .tga, #grid .card'; // a past-midnight piece (.tail) only opens the task
  let P = null, D = null, lastX = 0, lastY = 0, dropAt = 0, raf = 0;
  const busy = () => !!D || Date.now() - dropAt < 400;
  function begin(el, x, y, target, touch) {
    const k = el.dataset.k, o = api.byKey(k), w = why(o || fromKey(k));
    if (w) { toast(w); return null; }
    if (!o) return null;
    if (el.classList.contains('card')) return cardDrag(el, o);
    const rz = target?.closest?.('.tg-rz');
    return gridDrag(el, o, x, y, typeof target === 'string' ? target : rz ? (rz.classList.contains('top') ? 'top' : 'bot') : 'move', touch);
  }
  function go(d, touch) { // touch: a finger drag ignores the mouse and the other way round (touch-screen laptops)
    if (!d) return;
    D = d; D.touch = touch; document.body.classList.add('dragging'); navigator.vibrate?.(15);
    D.move(lastX, lastY);
    cancelAnimationFrame(raf);
    const loop = () => { if (!D) return; D.scroll?.(lastX, lastY); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
  }
  function finish(cancel) {
    if (!D) return;
    const d = D; D = null; dropAt = Date.now(); cancelAnimationFrame(raf);
    document.body.classList.remove('dragging');
    d.end(cancel);
  }
  const clearP = () => { if (P) clearTimeout(P.timer); P = null; };
  const knobDrag = (knob, x, y, touch) => {
    const el = knob.parentElement.querySelector('.tgb.sel'), o = el && api.byKey(el.dataset.k);
    if (o) { lastX = x; lastY = y; go(gridDrag(el, o, x, y, knob.dataset.edge, touch), touch); }
  };

  // Mouse: drag after a few pixels
  document.addEventListener('mousedown', e => {
    if (e.button || D) return;
    const knob = e.target.closest?.('.tg-knob');
    if (knob) { e.preventDefault(); return knobDrag(knob, e.clientX, e.clientY, false); }
    if (!e.target.closest?.('.tgb.sel')) unselect();
    const el = e.target.closest?.(SRC);
    if (el) P = { el, x: e.clientX, y: e.clientY, target: e.target };
  });
  addEventListener('mousemove', e => {
    if (D?.touch || P?.touch) return;
    lastX = e.clientX; lastY = e.clientY;
    if (D) { e.preventDefault(); return D.move(lastX, lastY); }
    if (P && !P.touch && Math.hypot(lastX - P.x, lastY - P.y) > 5) { const p = P; P = null; go(begin(p.el, p.x, p.y, p.target, false), false); }
  });
  addEventListener('mouseup', () => { if (!P?.touch) clearP(); if (D && !D.touch) finish(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && D) { e.preventDefault(); finish(true); } }, true);
  addEventListener('blur', () => { clearP(); finish(true); });

  // Touch: press and hold to pick up; moving first means you're scrolling
  for (const sel0 of BOXES) {
    const box = $(sel0); if (!box) continue;
    box.addEventListener('touchstart', e => {
      if (D || e.touches.length > 1) { clearP(); return; }
      const t = e.touches[0]; lastX = t.clientX; lastY = t.clientY;
      const knob = e.target.closest('.tg-knob');
      if (knob) return knobDrag(knob, lastX, lastY, true);
      if (!e.target.closest('.tgb.sel')) unselect();
      const el = e.target.closest(SRC); if (!el) return;
      clearP();
      const p = { el, x: lastX, y: lastY, target: e.target, touch: true };
      p.timer = setTimeout(() => { if (P !== p) return; P = null; go(begin(p.el, p.x, p.y, p.target, true), true); }, HOLD);
      P = p;
    }, { passive: true });
    box.addEventListener('touchmove', e => {
      const t = e.touches[0]; lastX = t.clientX; lastY = t.clientY;
      if (D?.touch) { if (e.cancelable) e.preventDefault(); D.move(lastX, lastY); return; }
      if (P && Math.hypot(lastX - P.x, lastY - P.y) > 10) clearP();
    }, { passive: false });
    box.addEventListener('touchend', e => { clearP(); if (D?.touch) { if (e.cancelable) e.preventDefault(); finish(false); } });
    box.addEventListener('touchcancel', () => { clearP(); finish(true); });
    box.addEventListener('contextmenu', e => { if (D || P || Date.now() - dropAt < 600) e.preventDefault(); });
    box.addEventListener('keydown', onKey);
  }

  /* ---------- Keyboard: Shift+arrows on a focused task ---------- */
  function onKey(e) {
    if (!e.shiftKey || e.altKey || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
    const el = e.target.closest?.('[data-k]'); if (!el) return;
    e.preventDefault(); e.stopPropagation();
    const k = el.dataset.k, o = api.byKey(k), ctrl = e.ctrlKey || e.metaKey, side = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
    const w = why(o || fromKey(k), side); if (w) return toast(w);
    if (!o || (side && ctrl)) return;
    const t = o.t, dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    if (!kb || kb.id !== t.id || Date.now() - kb.at > 8000) kb = { id: t.id, prev: stateOf(t) };
    kb.at = Date.now();
    let patch, msg, occ = el.dataset.o;
    if (side) {
      const d = addD(occ ? parse(occ) : T.today, dir);
      patch = { due: ymd(d) }; occ = ymd(d); msg = `Moved ${q(t)} to ${fmt(d, DAYF)}`;
    } else {
      if (!/^\d{2}:\d{2}$/.test(t.time || '')) return toast(`${q(t)} has no time yet. Drag it into the time grid or edit it to add one.`);
      const s = toMin(t.time), len = +t.dur || 30;
      // The end can go past midnight (up to just under a day); a task that already does can still move later
      if (ctrl) { const n = clamp(len + dir * STEP, STEP, DAY - STEP); patch = { dur: n }; msg = `${q(t)} is now ${span(s, n)}`; }
      else { const n = clamp(s + dir * STEP, 0, s + len > DAY ? DAY - STEP : DAY - len); patch = { time: hm(n) }; msg = `${q(t)} is now ${span(n, len)}`; }
      if (fixedDays(t)) msg += ' (every repeat)';
    }
    const box = el.closest(BOXES.join(','));
    apply(o, patch, msg, kb.prev).then(ok => ok && refocus(box, k, occ));
  }
  // The list redraws after a save: put focus back on the same task
  function refocus(box, k, occ) {
    let n = 0;
    const find = () => [...box.querySelectorAll('[data-k]')].filter(x => x.dataset.k === k).sort((x, y) => (y.dataset.o === occ) - (x.dataset.o === occ))[0];
    const step = () => {
      const a = document.activeElement;
      if (!(a?.isConnected && a.dataset?.k === k)) find()?.focus();
      if (n++ < 30) requestAnimationFrame(step);
    };
    step(); // own tasks redraw right away: refocus now so a quick next key press still lands on the task
  }

  return { why, busy, active: () => !!D, decorate, moveDay };
}
