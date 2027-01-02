// Portfolio: folders that collect tasks. A folder is a label on normal tasks (task.folder = folder id, task.fsec = its section),
// so folder tasks still show in Tasks and Calendar. Stored in folders/{id} (members = owner, or shared with friends);
// without sync they live in this device's prefs.
//   folder: owner, members[], name, theme, type, sched[{d:[0-6], f:'HH:MM', t:'HH:MM', room}], prof, cal, sections[{id, name}], at, updated
//   Course folders may also have: code, units, teacher, from and until ('YYYY-MM-DD', the first and last day of classes)
// Pinned and archived folders are personal, so they live in my prefs (fpin, farch), not on the shared folder.
import { social } from './social.js';
import { store } from './store.js';
import { normT } from './colors.js';
import { initGrades } from './grades.js';
import { $, $$, esc, newId, fmtTime, addD, ymd, T, pick, prio, markable, PNAME, tone, label, dueText, diff, avS, ask, DOW, fmt, parse, LONG } from './util.js';

const TYPES = ['Project', 'Course', 'Thesis'];
const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const mm = s => +String(s).slice(0, 2) * 60 + +String(s).slice(3, 5);
// "Tue & Thu · 8:00 AM – 9:00 AM"
export const slotText = s => `${(s.d || []).slice().sort().map(d => DAYN[d]).join(' & ')} · ${fmtTime(s.f)} – ${fmtTime(s.t)}${s.room ? ' · ' + s.room : ''}`;
// One class time to fill in (days, start, end, room), here and in the study load window
export const slotHTML = (s = {}) => `<div class="fd-slot"><div class="chips days" role="group" aria-label="Days">${DOW.map((l, d) => `<button type="button" class="chip" data-d="${d}" aria-pressed="${(s.d || []).includes(d)}" aria-label="${DAYN[d]}">${l}</button>`).join('')}</div>`
  + `<div class="fd-time"><input class="f" type="time" data-f value="${esc(s.f || '08:00')}" aria-label="Starts"><span>to</span><input class="f" type="time" data-t value="${esc(s.t || '09:00')}" aria-label="Ends"><button type="button" class="ic x" data-rm aria-label="Remove this class time">&times;</button></div>`
  + `<input class="f fd-room" data-room value="${esc(s.room || '')}" placeholder="Room (optional)" aria-label="Room" maxlength="30"></div>`;
// → { sched, err, el }: the finished class times, and what's wrong with the first one that isn't finished
export function readSlots(root) {
  const sched = []; let err = '', bad = null;
  for (const el of $$('.fd-slot', root)) {
    const d = $$('[data-d][aria-pressed=true]', el).map(b => +b.dataset.d), f = $('[data-f]', el).value, t = $('[data-t]', el).value, room = $('[data-room]', el).value.trim();
    if (!d.length) { if (f && !(f === '08:00' && t === '09:00' && !room) && !err) { err = 'Pick the days for each class time.'; bad = $('[data-d]', el); } continue; } // an untouched row is just left out
    if (!/^\d\d:\d\d$/.test(f) || !/^\d\d:\d\d$/.test(t) || mm(t) <= mm(f)) { if (!err) { err = 'Each class needs a start time before its end time.'; bad = $('[data-t]', el); } continue; }
    sched.push({ d, f, t, ...(room ? { room } : {}) });
  }
  return { sched, err, el: bad };
}

export function initFolders(api) {
  const { S, toast, oops, show, close, busy, fname } = api;
  const me = () => S.user?.uid;
  const view = $('#portfolio'), dlg = $('#fdDlg'), sdlg = $('#fsDlg');
  let open = null, D = null, showArch = false, SE = null; // open folder id, folder being edited, archived list open, section being edited

  const grades = initGrades(api, view, { folders: () => list(), render: () => render() });

  // ---------- Data ----------
  const all = () => (social.on ? social.s?.folders || [] : store.prefs.folders || []);
  const pins = () => store.prefs.fpin || [], archs = () => store.prefs.farch || [];
  const list = () => all().slice().sort((a, b) => pins().includes(b.id) - pins().includes(a.id) || (a.at || 0) - (b.at || 0));
  const byId = id => all().find(f => f.id === id) || null;
  async function put(f) {
    if (social.on) await social.putFolder(f);
    else store.setPrefs({ folders: [...(store.prefs.folders || []).filter(x => x.id !== f.id), f] });
    setTimeout(publish, 400);
  }
  async function del(f) {
    if (social.on) { if (f.owner === me()) await social.delFolder(f.id); else await social.leaveFolder(f); }
    else store.setPrefs({ folders: (store.prefs.folders || []).filter(x => x.id !== f.id) });
    // My own tasks keep existing, just without the folder
    for (const o of api.pool(true)) if (o.src === 'own' && o.t.folder === f.id) store.put({ ...o.t, folder: '', fsec: '', updated: Date.now() });
    store.setPrefs({ fpin: pins().filter(x => x !== f.id), farch: archs().filter(x => x !== f.id) });
    setTimeout(publish, 400);
  }
  const tasksIn = id => api.pool().filter(o => o.t.folder === id).map(o => {
    const k = pick(o.t, addD(T.today, -60), addD(T.today, 3650));
    return { ...o, d: k.d, done: markable(o.t) && k.done, n: k.d ? diff(k.d, T.today) : null, p: prio(o.t, k.d) };
  }).sort((a, b) => a.done - b.done || a.p - b.p || (a.d && b.d ? a.d - b.d : !a.d - !b.d) || a.t.name.localeCompare(b.t.name));
  const ended = f => !!f.until && f.until < ymd(T.today); // the semester is over
  const isCourse = f => f?.type === 'Course' && Array.isArray(f.sched) && f.sched.length > 0;

  // Course schedules I chose to show go on my profile, so friends see "In DSA until 9:00 AM" / "Next: DSA · Tue 8:00 AM"
  function publish() {
    if (!S.user) return;
    const sched = all().filter(f => isCourse(f) && f.prof && !ended(f)).flatMap(f => f.sched.map(s => ({ n: f.name.slice(0, 40), d: s.d, f: s.f, t: s.t, ...(f.from > ymd(T.today) ? { a: f.from } : {}), ...(f.until ? { u: f.until } : {}) }))).slice(0, 20);
    if (JSON.stringify(sched) !== JSON.stringify(S.user.sched || [])) api.patchMe({ sched }).catch(e => console.warn('[Bukas] schedule', e));
  }

  // ---------- Theme of a folder: any app color theme (animated ones animate on the folder) ----------
  const THEMES = () => [...$$('#themeSel optgroup:not([data-my]) option')].map(o => [o.value, o.textContent, o.parentElement.label]);
  const thOk = t => THEMES().some(([v]) => v === t);
  const thCls = f => (f?.theme && f.theme !== 'app' && thOk(normT(f.theme)) ? ` fth-${normT(f.theme)}` : '');
  const typeB = f => (f?.type ? `<span class="pf-type">${esc(f.type)}</span>` : '');

  // ---------- Render ----------
  function render() {
    if (view.hidden) return;
    if (grades.draw()) { view.className = 'view pf'; return; }
    const f = open && byId(open);
    if (open && !f) open = null;
    view.className = 'view pf' + (f ? thCls(f) : '');
    if (!f) return renderList();
    const ts = tasksIn(f.id), todo = ts.filter(x => !x.done && markable(x.t)).length, pinned = pins().includes(f.id);
    const mem = (f.members || []).filter(m => m !== me()), secs = f.sections || [];
    const about = f.type === 'Course' ? [f.code, f.units && `${f.units} unit${+f.units === 1 ? '' : 's'}`, f.teacher && '👤 ' + f.teacher].filter(Boolean).map(esc).join(' · ') : '';
    const sched = (about ? `<p class="pf-sched">${about}</p>` : '') + (isCourse(f) ? `<p class="pf-sched">🕒 ${f.sched.map(slotText).map(esc).join('<br>🕒 ')}${f.until ? `<br>📅 ${ended(f) ? 'Ended' : 'Until'} ${fmt(parse(f.until), LONG)}` : ''}</p>` : '');
    let body;
    if (secs.length) {
      const known = new Set(secs.map(s => s.id)), other = ts.filter(x => !known.has(x.t.fsec));
      body = secs.map(s => { const rows = ts.filter(x => x.t.fsec === s.id);
        return `<div class="pf-sec" data-sid="${esc(s.id)}"><div class="pf-sh"><b>${esc(s.name)}</b><small>${rows.length}</small><button class="ic" data-sadd="${esc(s.id)}" aria-label="Add a task to ${esc(s.name)}">＋</button><button class="ic" data-sed="${esc(s.id)}" aria-label="Rename or delete ${esc(s.name)}">✎</button></div>`
          + (rows.map(row).join('') || '<p class="pf-none">Nothing here yet.</p>') + '</div>'; }).join('')
        + `<div class="pf-sec pf-nosec" data-sid=""><div class="pf-sh"><b>No section</b><small>${other.length}</small></div>${other.map(row).join('') || '<p class="pf-none">Drag a task here to take it out of its section.</p>'}</div>`;
    } else body = ts.map(row).join('') || '<p class="empty">No tasks here yet. Add one, or move a task here from its editor.</p>';
    view.innerHTML = `<div class="pf-top"><button class="ic" id="pfBack" aria-label="Back to folders"><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg></button>
      <h2 class="pf-name">${esc(f.name)}</h2>${typeB(f)}<button class="ic${pinned ? ' on' : ''}" id="pfPin" aria-pressed="${pinned}" aria-label="${pinned ? 'Unpin folder' : 'Pin folder to the top'}" title="${pinned ? 'Unpin' : 'Pin to top'}">📌</button><button class="ic" id="pfEdit" aria-label="Edit folder">✎</button></div>
      <div class="pf-hero" aria-hidden="true"></div>
      <div class="fin-card pf-info"><p class="pf-sub">${todo} to do · ${ts.length} task${ts.length === 1 ? '' : 's'}${mem.length ? ' · shared with ' + mem.map(m => esc(fname(m))).join(', ') : ''}${archs().includes(f.id) ? ' · archived' : ''}</p>${sched}</div>${grades.folderRow(f)}
      ${secs.length && ts.length ? '<p class="pf-dnd">Tip: hold and drag a task onto a section to move it.</p>' : ''}<div class="pf-tasks">${body}</div>
      <div class="pf-acts"><button class="btn" id="pfAdd" type="button">＋ Add task</button><button class="btn" id="pfSecAdd" type="button">＋ Add section</button></div>`;
    api.bgfx(f.theme, $('.pf-hero', view), true);
  }
  function row(x) {
    const t = x.t, k = tone(t), due = x.d ? dueText(x.d, x.n) + (t.time ? ', ' + fmtTime(t.time) : '') : 'No deadline';
    const who = x.src !== 'own' ? social.s?.profiles.get(x.fid) : null;
    return `<button class="pf-row p${x.p}${k ? ' t-' + k : ''}${x.done ? ' done' : ''}" data-k="${esc(api.keyOf(x))}" data-o="${x.d ? ymd(x.d) : ''}">`
      + `<span class="pf-dot" aria-hidden="true"></span><span class="pf-t"><b>${esc(t.name)}</b><small>${esc(label(t))} · ${x.done ? 'Done' : due}${x.p < 3 && !x.done ? ' · ' + PNAME[x.p] : ''}</small></span>`
      + (who ? avS(who) : '') + '</button>';
  }
  function fcard(f) {
    const ts = tasksIn(f.id), n = ts.length, done = ts.filter(x => x.done).length, todo = ts.filter(x => !x.done && markable(x.t)).length;
    const sh = (f.members || []).length > 1, pin = pins().includes(f.id), next = ts.find(x => !x.done && x.d);
    const name = esc(f.name), items = `${n} item${n === 1 ? '' : 's'}`;
    // A 3D folder: back cover with a tab, a memo of its tasks that slides up on hover, and the front flap that tilts open.
    // The whole card opens the folder; the ⋮ button on the flap opens quick actions.
    const memo = ts.slice(0, 4).map(x => `<span class="pf-todo${x.done ? ' on' : ''}"><i></i><span>${esc(x.t.name)}</span></span>`).join('') || '<span class="pf-todo none"><span>Nothing here yet</span></span>';
    return `<div class="pf-card${thCls(f)}${archs().includes(f.id) ? ' arch' : ''}">`
      + `<button class="plain pf-open" type="button" data-fd="${esc(f.id)}" aria-label="Open folder ${name}, ${items}${todo ? ', ' + todo + ' to do' : ''}"></button>`
      + '<span class="pf-glow" aria-hidden="true"></span><span class="pf-back" aria-hidden="true"></span>'
      + `<span class="pf-paper" aria-hidden="true"><span class="pf-memo-h"><span>${next ? 'Next: ' + esc(dueText(next.d, next.n)) : 'No deadlines'}</span>${todo ? `<i>${todo} to do</i>` : ''}</span>`
      + `<span class="pf-memo"><b>Tasks <small>(${done}/${n})</small></b>${memo}</span>${f.type ? `<span class="pf-tag">#${esc(f.type.replace(/\s+/g, ''))}</span>` : ''}</span>`
      + `<span class="pf-front"><span class="pf-fx" aria-hidden="true" data-th="${esc(f.theme || '')}"></span><span class="pf-hl" aria-hidden="true"></span>`
      + `<span class="pf-fh" aria-hidden="true"><span class="pf-ft"><b>${name}${pin ? ' <i class="pf-pin">📌</i>' : ''}</b><small>${f.type ? esc(f.type) : 'Folder'}${sh ? ' · 👥 Shared' : ''}</small></span></span>`
      + `<button class="plain pf-dots" type="button" data-fm="${esc(f.id)}" aria-label="Quick actions for ${name}" aria-haspopup="menu" title="More"><svg aria-hidden="true"><use href="#i-dots"/></svg></button>`
      + `<span class="pf-ff" aria-hidden="true"><b class="pf-count">${items}</b><small>${todo ? todo + ' to do' : n ? 'All done ✓' : 'Empty'}</small></span></span></div>`;
  }
  function renderList() {
    const fs = list(), live = fs.filter(f => !archs().includes(f.id)), arch = fs.filter(f => archs().includes(f.id));
    view.innerHTML = `<div class="pf-top"><h2 class="pf-name">Portfolio</h2><button class="btn sm" id="pfLoad" type="button">📄 Upload study load</button></div>${grades.tile()}
      <div class="pf-grid">${live.map(fcard).join('')}<button class="plain pf-card pf-new" id="pfNew" type="button"><span class="pf-front"><b>＋</b>New folder</span></button></div>
      ${fs.length ? '' : '<p class="hint">Folders collect tasks: a class, a project, your thesis… Tasks in folders still show in Tasks and Calendar.</p>'}
      ${arch.length ? `<button class="pf-archt" id="pfArchT" type="button" aria-expanded="${showArch}">🗄 Archived (${arch.length}) <svg aria-hidden="true"><use href="#i-chev"/></svg></button>${showArch ? `<div class="pf-grid">${arch.map(fcard).join('')}</div>` : ''}` : ''}`;
    $$('.pf-fx', view).forEach(el => api.bgfx(el.dataset.th, el, true));
  }

  // ---------- Drag a task onto a section (mouse: drag; touch: hold, then drag) ----------
  let drag = null, eatClick = false;
  const endDrag = () => {
    if (!drag) return; clearTimeout(drag.timer);
    drag.ghost?.remove(); drag.row.classList.remove('dragging'); $$('.pf-sec.drop', view).forEach(s => s.classList.remove('drop'));
    document.body.classList.remove('pf-dragging'); drag = null;
  };
  const arm = () => {
    const r = drag.row.getBoundingClientRect(), g = drag.row.cloneNode(true);
    g.className += ' pf-ghost'; g.style.width = r.width + 'px'; g.removeAttribute('data-k');
    document.body.appendChild(g); drag.ghost = g; drag.dx = drag.x - r.left; drag.dy = drag.y - r.top;
    drag.row.classList.add('dragging'); document.body.classList.add('pf-dragging'); drag.on = true;
    navigator.vibrate?.(15); place(drag.x, drag.y);
  };
  const place = (x, y) => {
    drag.ghost.style.transform = `translate(${x - drag.dx}px,${y - drag.dy}px)`;
    const over = document.elementFromPoint(x, y)?.closest('.pf-sec');
    $$('.pf-sec', view).forEach(s => s.classList.toggle('drop', s === over && s.dataset.sid !== drag.from));
    drag.over = over; const b = innerHeight - y; if (b < 70) scrollBy(0, 12); else if (y < 90) scrollBy(0, -12);
  };
  view.addEventListener('pointerdown', e => {
    const row = e.target.closest('.pf-row'); if (!row || e.button > 0 || !$('.pf-sec', view)) return;
    const o = api.byKey(row.dataset.k); if (!o || o.src === 'fr') return;
    drag = { row, o, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', from: row.closest('.pf-sec')?.dataset.sid ?? '' };
    if (drag.touch) drag.timer = setTimeout(() => drag && arm(), 350);
  });
  addEventListener('pointermove', e => {
    if (!drag) return;
    const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (!drag.on) { if (drag.touch) { if (moved > 8) endDrag(); return; } if (moved < 6) return; arm(); }
    place(e.clientX, e.clientY);
  });
  // While dragging on a phone, the page must not scroll under the finger
  addEventListener('touchmove', e => { if (drag?.on) e.preventDefault(); }, { passive: false });
  addEventListener('pointerup', async () => {
    if (!drag) return;
    const { on, over, from, o } = drag; endDrag();
    if (!on) return;
    eatClick = true; setTimeout(() => (eatClick = false), 50);
    if (!over || over.dataset.sid === from) return;
    const to = over.dataset.sid, name = (byId(open)?.sections || []).find(s => s.id === to)?.name;
    if (await api.saveTask(o, { fsec: to })) { toast(to ? `Moved to ${name}` : 'Taken out of its section'); render(); }
  });
  addEventListener('pointercancel', endDrag);
  view.addEventListener('contextmenu', e => { if (drag) e.preventDefault(); });

  view.addEventListener('click', e => {
    if (eatClick) { eatClick = false; return; }
    if (grades.click(e)) return;
    const m = e.target.closest('[data-fm]'); if (m) return fmenu(m);
    const c = e.target.closest('[data-fd]'); if (c) { open = c.dataset.fd; render(); scrollTo(0, 0); return; }
    if (e.target.closest('#pfNew')) return edit(null);
    if (e.target.closest('#pfLoad')) return api.studyLoad.open();
    if (e.target.closest('#pfArchT')) { showArch = !showArch; return render(); }
    if (e.target.closest('#pfBack')) { open = null; render(); return; }
    if (e.target.closest('#pfEdit')) return edit(byId(open));
    if (e.target.closest('#pfPin')) { const on = !pins().includes(open); store.setPrefs({ fpin: on ? [...pins(), open] : pins().filter(x => x !== open) }); toast(on ? 'Pinned to the top 📌' : 'Unpinned'); return render(); }
    if (e.target.closest('#pfAdd')) return api.openForm(null, '', { preset: { folder: open } });
    if (e.target.closest('#pfSecAdd')) return editSec(null);
    const sa = e.target.closest('[data-sadd]'); if (sa) return api.openForm(null, '', { preset: { folder: open, fsec: sa.dataset.sadd } });
    const se = e.target.closest('[data-sed]'); if (se) return editSec((byId(open)?.sections || []).find(s => s.id === se.dataset.sed));
    const r = e.target.closest('.pf-row'); if (!r) return;
    const o = api.byKey(r.dataset.k); if (!o) return;
    o.src === 'fr' ? api.openTask(r.dataset.k, r.dataset.o) : api.openForm(o);
  });

  // ---------- Quick actions (⋮ on a folder card): a small card, never a browser pop-up ----------
  const fm = document.createElement('div');
  fm.className = 'menu pf-menu'; fm.id = 'pfMenu'; fm.setAttribute('role', 'menu'); fm.hidden = true;
  document.body.append(fm);
  let fmFor = null, fmBtn = null;
  const fmClose = (focus) => { if (fm.hidden) return; fm.hidden = true; fmBtn?.setAttribute('aria-expanded', 'false'); if (focus) fmBtn?.focus(); fmFor = fmBtn = null; };
  function fmenu(btn) {
    const f = byId(btn.dataset.fm); if (!f) return;
    if (fmFor === f.id) return fmClose();
    fmClose(); fmFor = f.id; fmBtn = btn; btn.setAttribute('aria-expanded', 'true');
    const pin = pins().includes(f.id), arch = archs().includes(f.id), mine = f.owner === me() || !social.on;
    const it = (a, icon, text, cls = '') => `<button class="plain mi${cls}" type="button" role="menuitem" data-fa="${a}">${icon}<span>${text}</span></button>`;
    fm.innerHTML = `<p class="pf-menu-t">${esc(f.name)}</p>`
      + it('open', '📂', 'Open') + it('add', '＋', 'Add a task')
      + it('design', '🎨', 'Change design') + it('edit', '✎', 'Rename and details')
      + it('pin', '📌', pin ? 'Unpin' : 'Pin to the top') + it('arch', '🗄', arch ? 'Unarchive' : 'Archive')
      + it('del', '🗑', mine ? 'Delete' : 'Leave', ' danger');
    fm.hidden = false;
    const r = btn.getBoundingClientRect(), w = fm.offsetWidth, h = fm.offsetHeight;
    fm.style.left = Math.max(10, Math.min(r.right - w, innerWidth - w - 10)) + 'px';
    fm.style.top = (r.bottom + 6 + h > innerHeight - 10 ? Math.max(10, r.top - h - 6) : r.bottom + 6) + 'px';
    fm.querySelector('.mi')?.focus({ preventScroll: true });
  }
  fm.addEventListener('click', async e => {
    const b = e.target.closest('[data-fa]'), f = byId(fmFor); if (!b || !f) return;
    const a = b.dataset.fa; fmClose();
    if (a === 'open') { open = f.id; render(); scrollTo(0, 0); }
    else if (a === 'add') api.openForm(null, '', { preset: { folder: f.id } });
    else if (a === 'design') { edit(f); setTimeout(() => $('#fdTheme').focus(), 60); }
    else if (a === 'edit') edit(f);
    else if (a === 'pin') { const on = !pins().includes(f.id); store.setPrefs({ fpin: on ? [...pins(), f.id] : pins().filter(x => x !== f.id) }); toast(on ? 'Pinned to the top 📌' : 'Unpinned'); render(); }
    else if (a === 'arch') { const on = !archs().includes(f.id); store.setPrefs({ farch: on ? [...archs(), f.id] : archs().filter(x => x !== f.id) }); toast(on ? 'Folder archived 🗄' : 'Folder is back'); render(); }
    else if (a === 'del') {
      const mine = f.owner === me() || !social.on;
      if (!(await ask(mine ? `Delete "${f.name}"? Its tasks stay in Tasks and Calendar, just without the folder.` : `Leave "${f.name}"?`))) return;
      try { await del(f); } catch (x) { console.warn(x); return oops(); }
      render(); toast(mine ? 'Folder deleted' : 'You left the folder');
    }
  });
  addEventListener('pointerdown', e => { if (!fm.hidden && !fm.contains(e.target) && !e.target.closest('[data-fm]')) fmClose(); }, true);
  addEventListener('keydown', e => {
    if (fm.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); fmClose(true); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); const its = $$('.mi', fm), i = its.indexOf(document.activeElement);
      its[(i + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length]?.focus();
    }
  });
  addEventListener('scroll', () => fmClose(), { passive: true });
  addEventListener('resize', () => fmClose());

  // ---------- Sections inside a folder ----------
  function editSec(s) {
    SE = s ? { ...s } : { id: newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 12), name: '' };
    $('#fsTitle').textContent = s ? 'Edit section' : 'New section'; $('#fsName').value = SE.name; $('#fsDel').hidden = !s; $('#fsErr').textContent = '';
    show(sdlg); setTimeout(() => $('#fsName').focus(), 50);
  }
  $('#fsForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = byId(open), name = $('#fsName').value.trim().slice(0, 30); if (!f) return close(sdlg);
    if (!name) { $('#fsErr').textContent = 'Give the section a name.'; return $('#fsName').focus(); }
    const secs = f.sections || [], had = secs.some(x => x.id === SE.id);
    if (!had && secs.length >= 20) { $('#fsErr').textContent = 'A folder can have up to 20 sections.'; return; }
    busy(e.submitter || $('#fsForm [type=submit]'), async () => {
      try { await put({ ...f, sections: had ? secs.map(x => (x.id === SE.id ? { ...x, name } : x)) : [...secs, { id: SE.id, name }], updated: Date.now() }); } catch (x) { console.warn(x); return oops(); }
      close(sdlg); render();
    });
  });
  $('#fsDel').onclick = async () => {
    const f = byId(open); if (!f || !SE) return;
    const sec = SE, i = (f.sections || []).findIndex(x => x.id === sec.id);
    const moved = api.pool(true).filter(o => o.src === 'own' && o.t.folder === f.id && o.t.fsec === sec.id).map(o => o.t.id);
    try {
      await put({ ...f, sections: (f.sections || []).filter(x => x.id !== sec.id), updated: Date.now() });
      for (const id of moved) { const t = store.get(id); if (t) store.put({ ...t, fsec: '', updated: Date.now() }); }
    } catch (x) { console.warn(x); return oops(); }
    close(sdlg); render();
    toast(`Section “${sec.name}” deleted. Its tasks stay in the folder.`, { label: 'Undo', fn: async () => {
      const g = byId(f.id); if (!g) return;
      const secs = (g.sections || []).filter(x => x.id !== sec.id); secs.splice(Math.min(i, secs.length), 0, sec);
      try {
        await put({ ...g, sections: secs, updated: Date.now() });
        for (const id of moved) { const t = store.get(id); if (t && t.folder === f.id && !t.fsec) store.put({ ...t, fsec: sec.id, updated: Date.now() }); }
        render();
      } catch (x) { console.warn(x); oops(); }
    } });
  };

  // ---------- New / edit folder ----------
  $('#fdTheme').innerHTML = '<option value="app">Same as the app</option>' + [...new Set(THEMES().map(x => x[2]))].map(g =>
    `<optgroup label="${esc(g)}">${THEMES().filter(x => x[2] === g).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</optgroup>`).join('');
  const friends = () => [...(social.s?.friends || [])].filter(([, f]) => f.status === 'friends').map(([fid]) => fid).sort((a, b) => fname(a).localeCompare(fname(b)));
  const myTypes = () => (store.prefs.ftypes || []).filter(t => !TYPES.includes(t));
  function typeOpts(cur) {
    const extra = cur && !TYPES.includes(cur) && !myTypes().includes(cur) ? [cur] : [];
    $('#fdType').innerHTML = '<option value="">Type: none</option>' + [...TYPES, ...myTypes(), ...extra].map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('') + '<option value="__c">＋ Custom…</option>';
    $('#fdType').value = cur || ''; syncType();
  }
  function syncType() { $('#fdTypeC').hidden = $('#fdType').value !== '__c'; $('#fdSched').hidden = $('#fdType').value !== 'Course'; }
  $('#fdType').onchange = () => { syncType(); if ($('#fdType').value === '__c') $('#fdTypeC').focus(); if ($('#fdType').value === 'Course' && !$('#fdSlots').children.length) addSlot(); };
  const addSlot = (s = {}) => $('#fdSlots').insertAdjacentHTML('beforeend', slotHTML(s));
  $('#fdSlotAdd').onclick = () => { if ($('#fdSlots').children.length < 6) addSlot(); };
  $('#fdSlots').addEventListener('click', e => {
    const d = e.target.closest('[data-d]'); if (d) return d.setAttribute('aria-pressed', String(d.getAttribute('aria-pressed') !== 'true'));
    const rm = e.target.closest('[data-rm]'); if (rm) rm.closest('.fd-slot').outerHTML = '';
  });
  $$('#fdProf, #fdCal').forEach(b => (b.onclick = () => b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true'))));
  function edit(f) {
    D = f ? { ...f, members: [...(f.members || [me()])] } : { id: newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 20), owner: me(), members: [me()], name: '', theme: 'app', type: '', sched: [], prof: false, cal: false, sections: [], at: Date.now() };
    const mine = D.owner === me();
    $('#fdTitle').textContent = f ? 'Edit folder' : 'New folder';
    $('#fdName').value = D.name; $('#fdTheme').value = thOk(normT(D.theme)) ? normT(D.theme) : 'app';
    typeOpts(D.type || ''); $('#fdTypeC').value = '';
    $('#fdSlots').innerHTML = ''; (D.sched || []).forEach(s => addSlot(s));
    $('#fdCode').value = D.code || ''; $('#fdUnits').value = D.units || ''; $('#fdTeach').value = D.teacher || ''; $('#fdUntil').value = D.until || '';
    $('#fdProf').setAttribute('aria-checked', String(!!D.prof)); $('#fdCal').setAttribute('aria-checked', String(!!D.cal));
    $('#fdProf').hidden = !social.on;
    $('#fdShareRow').hidden = !social.on || !mine;
    drawFdCir();
    $('#fdShare').innerHTML = friends().map(fid => `<button type="button" class="chip pchip" data-fid="${esc(fid)}" aria-pressed="${D.members.includes(fid)}">${avS(social.s.profiles.get(fid), 'mini')}${esc(fname(fid))}</button>`).join('') || '<p class="hint left">Add friends to share folders.</p>';
    $('#fdDel').hidden = !f; $('#fdDel').textContent = !f || mine ? 'Delete' : 'Leave';
    $('#fdArch').hidden = !f; $('#fdArch').textContent = f && archs().includes(f.id) ? 'Unarchive' : 'Archive';
    $('#fdErr').textContent = '';
    show(dlg); if (!f) setTimeout(() => $('#fdName').focus(), 50);
  }
  function drawFdCir() { $('#fdCir').innerHTML = api.cirRow(friends(), m => D.members.includes(m)); }
  $('#fdCir').addEventListener('click', e => {
    const b = e.target.closest('[data-icir]'); if (!b || !D) return;
    const ms = api.cirPool(b.dataset.icir, friends()), off = ms.every(m => D.members.includes(m));
    let next = off ? D.members.filter(m => !ms.includes(m)) : [...new Set([...D.members, ...ms])];
    if (next.length > 8) { next = next.slice(0, 8); toast('A folder can be shared with up to 7 friends.'); }
    D.members = next;
    $$('#fdShare [data-fid]').forEach(x => x.setAttribute('aria-pressed', String(D.members.includes(x.dataset.fid)))); drawFdCir();
  });
  document.addEventListener('bukas:circles', () => { if (D && dlg.open) drawFdCir(); });
  $('#fdShare').addEventListener('click', e => {
    const b = e.target.closest('[data-fid]'); if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    if (on && D.members.length >= 8) return toast('A folder can be shared with up to 7 friends.');
    b.setAttribute('aria-pressed', String(on));
    D.members = on ? [...D.members, b.dataset.fid] : D.members.filter(m => m !== b.dataset.fid);
  });
  $('#fdForm').addEventListener('submit', e => {
    e.preventDefault();
    const err = (m, el) => { $('#fdErr').textContent = m; el?.focus(); };
    const name = $('#fdName').value.trim().slice(0, 40);
    if (!name) return err('Give the folder a name.', $('#fdName'));
    let type = $('#fdType').value;
    if (type === '__c') { type = $('#fdTypeC').value.trim().slice(0, 20); if (!type) return err('Name your custom type.', $('#fdTypeC')); }
    const course = type === 'Course', r = course ? readSlots($('#fdSlots')) : { sched: [] }, sched = r.sched, val = id => (course ? $(id).value.replace(/\s+/g, ' ').trim() : '');
    if (r.err) return err(r.err, r.el);
    // Custom types are saved for next time
    if (type && !TYPES.includes(type) && !myTypes().includes(type)) store.setPrefs({ ftypes: [...myTypes(), type].slice(-12) });
    const until = val('#fdUntil'), extra = course || D.code || D.until ? { code: val('#fdCode'), units: val('#fdUnits'), teacher: val('#fdTeach'), until, from: until && D.from && D.from <= until ? D.from : '' } : {};
    const f = { ...D, ...extra, name, theme: $('#fdTheme').value, type, sched, prof: type === 'Course' && $('#fdProf').getAttribute('aria-checked') === 'true', cal: type === 'Course' && $('#fdCal').getAttribute('aria-checked') === 'true', updated: Date.now() };
    busy(e.submitter || $('#fdForm [type=submit]'), async () => {
      const isNew = !byId(f.id);
      try { await put(f); } catch (x) { console.warn(x); return oops(); }
      close(dlg); toast(isNew ? 'Folder created' : 'Folder saved'); render(); api.render();
    });
  });
  $('#fdArch').onclick = () => {
    const id = D?.id; if (!id) return;
    const on = !archs().includes(id); store.setPrefs({ farch: on ? [...archs(), id] : archs().filter(x => x !== id) });
    close(dlg); if (on) open = null; render(); toast(on ? 'Folder archived 🗄' : 'Folder is back');
  };
  $('#fdDel').onclick = async () => {
    const f = byId(D.id); if (!f) return close(dlg);
    const mine = f.owner === me();
    if (!(await ask(mine ? `Delete "${f.name}"? Its tasks stay in Tasks and Calendar, just without the folder.` : `Leave "${f.name}"?`))) return;
    try { await del(f); } catch (x) { console.warn(x); return oops(); }
    close(dlg); open = null; render(); toast(mine ? 'Folder deleted' : 'You left the folder');
  };

  // Class times as calendar events (only for Course folders with "Show on my calendar" turned on)
  const classes = () => all().filter(f => isCourse(f) && f.cal).flatMap(f => f.sched.map((s, i) => ({ src: 'cls', fd: f.id, t: {
    id: `cls-${f.id}-${i}`, name: f.name, type: 'Class', due: f.from || '2000-01-02', time: s.f, dur: Math.max(0, mm(s.t) - mm(s.f)), repeat: 'days', days: s.d, every: null, until: f.until || '', location: s.room || '',
    markable: false, event: 'custom', eventName: 'Class', eventColor: '#7C8CF8', priority: 'none', notes: '', subs: [], links: [], files: [], cls: f.id, clsTo: s.t } })));

  return {
    render, list, byId, classes, publish, put, drop: del, add: () => edit(null),
    reset() { open = null; grades.reset(); },
    openId(id) { if (byId(id)) { grades.reset(); open = id; render(); } },
    // Search: folders by name, type or section
    find(w, all) {
      return [...grades.find(w, all), ...list().filter(f => all(w, f.name, f.type, ...(f.sections || []).map(x => x.name)))
        .map(f => ({ key: 'fo:' + f.id, ic: '📁', t: f.name, sub: [f.type || 'Folder', archs().includes(f.id) && 'Archived'].filter(Boolean).join(' · '),
          go: () => { api.setSec('portfolio'); open = f.id; render(); } }))];
    },
    // Folder + section pickers for the task editor
    options: cur => '<option value="">Folder: None</option>' + list().filter(f => !archs().includes(f.id) || f.id === cur).map(f => `<option value="${esc(f.id)}"${f.id === cur ? ' selected' : ''}>📁 ${esc(f.name)}${(f.members || []).length > 1 ? ' 👥' : ''}</option>`).join(''),
    sections: id => byId(id)?.sections || [],
    badge(t) {
      const f = t?.folder && byId(t.folder); if (!f) return '';
      const s = (f.sections || []).find(x => x.id === t.fsec);
      return `<span class="fbadge${thCls(f)}">📁 ${esc(f.name)}${s ? ' · ' + esc(s.name) : ''}</span>`;
    },
  };
}
