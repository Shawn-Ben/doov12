// Movable widgets (home and Love pages): press and hold one to start arranging, then drag to move it. Arrow keys work too.
// The page draws .lw-grid with .lw[data-k] tiles inside; this file only moves them and says what the new order is.
// Four sizes, in halves of the page's width (on a computer the grid is twice as wide): small is one square, wide goes
// across and is one high, medium is half across and two high, large goes across and is two high.
export const SIZES = ['small', 'wide', 'medium', 'large'], ZN = { small: 'Small', wide: 'Wide', medium: 'Medium', large: 'Large' };
export const sizeOf = s => (SIZES.includes(s) ? s : 'small');
export const nextSize = s => SIZES[(SIZES.indexOf(s) + 1) % SIZES.length];

// ---------- Shared by the home and Finance pages ----------
// Lists show as many whole rows as fit; the button under them says how many more there are
export function fitRows(root) {
  for (const r of root.querySelectorAll('.hw-rows')) {
    const m = r.nextElementSibling, rows = [...r.children]; if (!m) continue;
    rows.forEach(x => { x.hidden = false; }); m.hidden = true;
    if (r.scrollHeight <= r.clientHeight + 1 || rows[0]?.matches('.hw-none')) continue; // the empty message always shows
    m.hidden = false; let n = 0;
    while (rows.length > n && r.scrollHeight > r.clientHeight + 1) rows[rows.length - ++n].hidden = true;
    m.textContent = `${n} more`;
  }
}
// What shows on a widget while arranging: tap for its settings, − to remove it, the corner to change its size
export const tools = (k, name, z) => `<button type="button" class="plain hw-ed" data-wed="${k}" aria-label="Edit ${name}. Arrow keys move it"></button>`
  + `<button type="button" class="plain lw-tool rm" data-wrm="${k}" aria-label="Remove ${name}"><i aria-hidden="true">−</i></button>`
  + `<button type="button" class="plain lw-tool rs" data-wrs="${k}" aria-label="Change the size of ${name}, now ${z}"><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></i></button>`;
// One row of choices in a widget's settings
export const seg = (name, lbl, list, now) => `<div class="hw-f"><span class="lbl">${lbl}</span><div class="seg" role="group" aria-label="${lbl}">${list.map(([v, t]) => `<button type="button" data-set="${name}" data-v="${v}" aria-pressed="${String(v) === String(now)}">${t}</button>`).join('')}</div></div>`;

const HOLD = 380, HOLD_ED = 130, SLOP = 9; // ms to hold (shorter while arranging), px a finger may wander
const EASE = 'cubic-bezier(.2,.8,.2,1)';

// editing(): arranging now? · start(): a held widget turns arranging on · save(keys): the new order
export function initGrid(root, { editing, start, save }) {
  let d = null, moving = false; // d: the press or drag going on
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const grid = () => root.querySelector('.lw-grid');
  const tiles = () => [...root.querySelectorAll('.lw-grid > .lw')];
  const order = () => tiles().map(t => t.dataset.k);
  const glides = t => t.getAnimations().filter(a => a.id === 'glide');

  // Change the order, and let the others glide to their new places
  function reorder(change, skip) {
    const was = new Map(tiles().map(t => [t, t.getBoundingClientRect()]));
    tiles().forEach(t => glides(t).forEach(a => a.cancel()));
    change();
    if (calm.matches) return;
    for (const [t, a] of was) {
      if (t === skip) continue;
      const b = t.getBoundingClientRect(), x = a.left - b.left, y = a.top - b.top;
      if (x || y) t.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 280, easing: EASE, id: 'glide' });
    }
  }

  const follow = () => { // the slot may have changed under it, so measure from where it was picked up
    d.tx = d.left + d.x - d.x0 - d.el.offsetLeft; d.ty = d.top + d.y + scrollY - d.y0 - d.el.offsetTop;
    d.el.style.transform = `translate(${d.tx}px,${d.ty}px) scale(1.04)`;
  };
  // Trade places once the finger is past the middle of another widget
  function over() {
    const g = grid().getBoundingClientRect(), x = d.x - g.left, y = d.y - g.top, all = tiles(), from = all.indexOf(d.el);
    for (const t of all) {
      if (t === d.el) continue;
      const l = t.offsetLeft, u = t.offsetTop, w = t.offsetWidth, h = t.offsetHeight;
      if (x < l || x > l + w || y < u || y > u + h) continue;
      const to = all.indexOf(t), beside = Math.abs(u - d.el.offsetTop) < 8, past = beside ? x > l + w / 2 : y > u + h / 2;
      if (to > from ? !past : past) return;
      reorder(() => (to > from ? t.after(d.el) : t.before(d.el)), d.el);
      return follow();
    }
  }
  // Near the top or bottom of the screen the page scrolls along
  function edge() {
    if (!d?.on) return;
    const near = Math.min(0, d.y - 90) + Math.max(0, d.y - (innerHeight - 120));
    if (near) { scrollBy(0, near / 9); follow(); over(); }
    d.raf = requestAnimationFrame(edge);
  }
  function lift() {
    if (!d || !d.el.isConnected) return drop();
    clearTimeout(d.t); d.on = moving = true;
    if (!editing()) start();
    navigator.vibrate?.(12); getSelection()?.removeAllRanges();
    d.left = d.el.offsetLeft; d.top = d.el.offsetTop; d.x0 = d.x; d.y0 = d.y + scrollY;
    d.el.classList.add('air'); try { d.el.setPointerCapture(d.id); } catch {}
    follow(); edge();
  }
  function drop() {
    if (!d) return;
    const { el, on, raf, t, tx, ty } = d; d = null; clearTimeout(t); cancelAnimationFrame(raf);
    if (!on) return;
    const done = () => { el.classList.remove('air'); moving = false; save(order()); };
    el.style.transform = '';
    if (calm.matches) return done();
    const a = el.animate([{ transform: `translate(${tx}px,${ty}px) scale(1.04)` }, { transform: 'none' }], { duration: 200, easing: EASE });
    a.onfinish = a.oncancel = () => { a.onfinish = a.oncancel = null; done(); };
  }

  root.addEventListener('pointerdown', e => {
    const el = e.target.closest('.lw-grid > .lw');
    if (!el || d || moving || !e.isPrimary || e.button || e.target.closest('.lw-tool')) return;
    d = { el, id: e.pointerId, mouse: e.pointerType === 'mouse', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: setTimeout(lift, editing() ? HOLD_ED : HOLD) };
  });
  addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    d.x = e.clientX; d.y = e.clientY;
    if (d.on) { follow(); return over(); }
    if (Math.hypot(d.x - d.sx, d.y - d.sy) < (d.mouse ? 4 : SLOP)) return;
    if (d.mouse && editing()) lift(); else drop(); // a mouse picks up right away while arranging; a finger is scrolling
  });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (d && e.pointerId === d.id) drop(); });
  root.addEventListener('touchmove', e => { if (d?.on && e.cancelable) e.preventDefault(); }, { passive: false }); // the page stays put under a drag
  root.addEventListener('contextmenu', e => { if (e.target.closest('.lw')) e.preventDefault(); });
  root.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], el = e.target.closest?.('.lw');
    if (!step || !el || !editing()) return;
    e.preventDefault();
    const keys = order(), i = keys.indexOf(el.dataset.k), to = i + step; if (to < 0 || to >= keys.length) return;
    keys.splice(to, 0, ...keys.splice(i, 1)); save(keys, el.dataset.k);
  });
  return { busy: () => moving }; // don't redraw the page now
}
