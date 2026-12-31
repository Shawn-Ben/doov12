// Study load: a picture of your classes (or typed in) → check the list → calendar and Portfolio folders.
// Opened from the + menu and the Portfolio page. The picture is read by api/studyload.js; nothing is added until the last step.
import { auth, serverCfg } from './auth.js';
import { social } from './social.js';
import { store } from './store.js';
import { squeeze } from './crop.js';
import { clashes, MAX_COURSES } from './loads.js';
import { slotHTML, slotText, readSlots } from './folders.js';
import { $, $$, esc, fmt, LONG, low, newId, parse, addD, ymd, T, ask } from './util.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function initStudyLoad(api) {
  const { S, toast, oops, show, close, busy } = api;
  const dlg = $('#slDlg'), listEl = $('#slList'), err = $('#slErr');
  let L = [], ed = new Set(), step = 'pick', run = 0; // the courses, which ones are open for editing, and the picture being read
  const canRead = async () => social.on && !!(await serverCfg()).read;
  const HEAD = { pick: ['Study load', 'Add all your classes in one go.'], read: ['Reading your study load', ''], list: ['Check your classes', ''], save: ['Almost done', ''] };

  function go(to) {
    step = to; err.textContent = '';
    $$('[data-step]', dlg).forEach(s => (s.hidden = s.dataset.step !== to));
    $('#slT').textContent = HEAD[to][0]; $('#slSub').textContent = to === 'list' ? 'Reading a picture can go wrong, so compare it with your study load.' : HEAD[to][1]; $('#slSub').hidden = !$('#slSub').textContent;
    if (to === 'list') draw(); if (to === 'save') drawSave();
    $('.dlg-body', dlg).scrollTop = 0;
  }
  async function open() {
    go(L.length ? 'list' : 'pick'); show(dlg); // closed halfway? the list is still here
    const ok = await canRead();
    $('#slPick').hidden = !ok; $('#slNote').hidden = !ok; $('#slOff').hidden = ok; $('#slType').textContent = ok ? 'Type it in instead' : 'Type in my classes';
  }

  // ---------- 1. The picture ----------
  $('#slPick').onclick = () => $('#slIn').click();
  $('#slIn').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    err.textContent = '';
    let cut; try { cut = await api.crop(f, { shapes: ['free'], title: 'Keep only your classes' }); } catch (x) { console.warn(x); err.textContent = "Couldn't open that picture. Try another one."; return; }
    if (cut) read(cut.canvas);
  };
  async function read(canvas) {
    const mine = ++run; go('read');
    const stop = m => { if (mine !== run) return; go('pick'); err.textContent = m; };
    try {
      const image = squeeze(canvas, 1.5e6, [[2200, .85], [1900, .8], [1600, .75], [1300, .7]]), token = await auth.token();
      const r = await fetch('/api/studyload', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ image }) });
      const out = await r.json().catch(() => ({}));
      if (mine !== run) return;
      if (!r.ok) return stop(out.error || "Couldn't read it this time. Try again.");
      const got = (out.courses || []).slice(0, MAX_COURSES);
      if (!got.length) return stop("No classes found in that picture. Try a sharper one, or type them in.");
      L = got.map(c => ({ ...c, id: newId() })); ed = new Set(L.filter(c => !c.sched.length).map(c => c.id)); go('list');
    } catch (x) { console.warn('[Bukas] study load', x); stop(navigator.onLine ? "Couldn't read it this time. Try again." : "You're offline. Connect, then try again."); }
  }
  $('#slStop').onclick = () => { run++; go('pick'); };
  $('#slType').onclick = () => { add(); go('list'); $('.sl-c input', listEl)?.focus(); };

  // ---------- 2. The list ----------
  const blank = () => ({ id: newId(), code: '', title: '', units: '', teacher: '', sched: [] });
  function add() { const c = blank(); L.push(c); ed.add(c.id); }
  const inp = (k, v, ph, n, more = '') => `<input class="f" data-k="${k}" value="${esc(v)}" placeholder="${ph}" aria-label="${ph}" maxlength="${n}" ${more}>`;
  function draw() {
    const hit = new Map(); clashes(L).forEach(([a, b]) => { hit.set(a, L[b]); hit.set(b, L[a]); });
    listEl.innerHTML = L.map((c, i) => ed.has(c.id)
      ? `<section class="sl-c on" data-c="${esc(c.id)}"><div class="sl-r">${inp('code', c.code, 'Course code', 20)}${inp('units', c.units, 'Units', 5, 'inputmode="decimal"')}</div>${inp('title', c.title, 'Course title', 80)}${inp('teacher', c.teacher, 'Professor (optional)', 60)}
        <div class="sl-slots">${(c.sched.length ? c.sched : [{}]).map(slotHTML).join('')}</div>
        <div class="sl-act"><button type="button" class="btn sm" data-sl="slot">＋ Class time</button><button type="button" class="btn sm danger" data-sl="rm">Remove</button><button type="button" class="btn sm ok" data-sl="ok">Done</button></div><p class="err" role="alert"></p></section>`
      : `<section class="sl-c" data-c="${esc(c.id)}"><div class="sl-h"><b>${esc(c.code || c.title)}</b>${c.units ? `<small>${esc(c.units)} unit${+c.units === 1 ? '' : 's'}</small>` : ''}<button type="button" class="ic" data-sl="ed" aria-label="Edit ${esc(c.title)}"><svg aria-hidden="true"><use href="#i-pen"/></svg></button></div>
        ${c.code && c.title !== c.code ? `<p class="sl-t">${esc(c.title)}</p>` : ''}${c.sched.map(s => `<p class="sl-s">🕒 ${esc(slotText(s))}</p>`).join('') || '<p class="sl-s sl-w">⚠️ No class time yet</p>'}${c.teacher ? `<p class="sl-s">👤 ${esc(c.teacher)}</p>` : ''}
        ${hit.has(i) ? `<p class="sl-s sl-w">⚠️ Same time as ${esc(hit.get(i).code || hit.get(i).title)}. Check AM and PM.</p>` : ''}</section>`).join('');
    $('#slAdd').hidden = L.length >= MAX_COURSES;
    $('#slNext').textContent = L.length > 1 ? `Looks right (${L.length})` : 'Looks right';
  }
  // Takes what's typed in the open cards into the list. strict: stop at the first card that isn't complete
  function pull(strict) {
    for (const el of $$('.sl-c.on', listEl)) {
      const c = L.find(x => x.id === el.dataset.c); if (!c) continue;
      for (const i of $$('[data-k]', el)) c[i.dataset.k] = i.value.replace(/\s+/g, ' ').trim();
      const r = readSlots(el), bad = !c.title && !c.code ? ['Give this course a title or a code.', $('[data-k=title]', el)] : c.units && !/^\d{1,2}(\.\d{1,2})?$/.test(c.units) ? ['Units should be a number, like 3.', $('[data-k=units]', el)] : r.err ? [r.err, r.el] : null;
      c.sched = r.sched; // the finished rows, even when one isn't
      if (strict && bad && (strict === true || strict === c.id)) { $('.err', el).textContent = bad[0]; bad[1]?.focus(); el.scrollIntoView({ block: 'nearest' }); return false; }
      if (strict === true || strict === c.id) { c.title ||= c.code; ed.delete(c.id); }
    }
    return true;
  }
  const chips = e => { const d = e.target.closest('[data-d]'); if (d) d.setAttribute('aria-pressed', String(d.getAttribute('aria-pressed') !== 'true')); return !!d; };
  listEl.addEventListener('click', e => {
    if (chips(e)) return;
    const el = e.target.closest('.sl-c'), rm = e.target.closest('[data-rm]'), b = e.target.closest('[data-sl]'), id = el?.dataset.c; if (!id) return;
    if (rm) return rm.closest('.fd-slot').remove();
    if (!b) return;
    const a = b.dataset.sl;
    if (a === 'slot') { const box = $('.sl-slots', el); if (box.children.length < 6) box.insertAdjacentHTML('beforeend', slotHTML({})); return; }
    if (a === 'ok') { if (!pull(id)) return; draw(); return $(`[data-c="${id}"] [data-sl=ed]`, listEl)?.focus(); }
    pull();
    if (a === 'ed') { ed.add(id); draw(); $(`[data-c="${id}"] input`, listEl)?.focus(); }
    if (a === 'rm') {
      const i = L.findIndex(x => x.id === id), c = L[i]; L.splice(i, 1); ed.delete(id); draw(); $('#slAdd').focus();
      if (c.title || c.code) toast(`${c.code || c.title} removed`, { label: 'Undo', fn: () => { pull(); L.splice(i, 0, c); if (step === 'list') draw(); } });
    }
  });
  $('#slAdd').onclick = () => { pull(); add(); draw(); $('.sl-c:last-child input', listEl)?.focus(); };
  $('#slOver').onclick = async () => { if (await ask('Start over? This list is cleared.', { ok: 'Start over', danger: true })) { L = []; ed.clear(); go('pick'); } };
  $('#slNext').onclick = () => {
    if (!L.length) return (err.textContent = 'Add at least one course first.');
    if (pull(true)) go('save');
  };

  // ---------- 3. Calendar and folders ----------
  const isOn = id => $(id).getAttribute('aria-checked') === 'true';
  // The folder this course already has (mine, same name, or the only one with its code), so uploading again updates it
  const nameOf = c => (c.title || c.code).slice(0, 40).trim();
  const mineOf = c => {
    const fs = api.folders.list().filter(f => f.type === 'Course' && (f.owner === S.user?.uid || !social.on)), code = x => c.code && low(x.code) === low(c.code);
    return fs.find(f => low(f.name) === low(nameOf(c))) || (fs.filter(code).length === 1 && L.filter(code).length === 1 ? fs.find(code) : null);
  };
  function drawSave() {
    const n = L.filter(c => c.sched.length).length, had = L.filter(mineOf).length, cal = isOn('#slCal'), fd = isOn('#slFd');
    $('#slCalT').textContent = n === L.length ? 'Your class times show on the days you have them.' : `${n} of ${L.length} courses have a class time.`;
    $('#slDates').hidden = !cal; if (!$('#slFrom').value) $('#slFrom').value = ymd(T.today);
    $('#slFdT').textContent = `${L.length} separate folder${L.length === 1 ? '' : 's'}, named after ${L.length === 1 ? 'the course' : 'each course'}.${had ? ` ${had} you already have will be updated.` : ''}`;
    const u = $('#slUntil').value; $('#slEnd').textContent = YMD.test(u) ? `Classes stop showing after ${fmt(parse(u), LONG)}.` : 'Classes stop showing after this day.';
    $('#slGo').disabled = !cal && !fd;
  }
  for (const id of ['#slCal', '#slFd']) $(id).onclick = () => { $(id).setAttribute('aria-checked', String(!isOn(id))); drawSave(); };
  $('#slFrom').onchange = $('#slUntil').onchange = drawSave;
  $('#slBack').onclick = () => go('list');

  const firstOn = (days, from) => { let d = parse(from); for (let i = 0; i < 7 && !days.includes(d.getDay()); i++) d = addD(d, 1); return ymd(d); };
  // Calendar only: each class time becomes a repeating item. The same one from an earlier upload just gets the new dates.
  function classTask(c, s, from, until) {
    const name = [c.code, c.title !== c.code && c.title].filter(Boolean).join(' · ').slice(0, 80), dur = (+s.t.slice(0, 2) - +s.f.slice(0, 2)) * 60 + +s.t.slice(3) - +s.f.slice(3);
    const had = S.tasks.find(t => t.eventName === 'Class' && !t.archived && t.name === name && t.time === s.f && String([...(t.days || [])].sort()) === String(s.d));
    return { had, t: { ...api.newTask({ name, type: 'Class', event: 'custom', eventName: 'Class', eventColor: '#7C8CF8', markable: false, priority: 'none' }), ...had,
      due: firstOn(s.d, from), time: s.f, dur, repeat: 'days', days: s.d, until, location: s.room || '', notes: [c.teacher && 'Professor: ' + c.teacher, c.units && 'Units: ' + c.units].filter(Boolean).join('\n'), updated: Date.now() } };
  }
  $('#slForm').addEventListener('submit', e => {
    e.preventDefault(); if (step !== 'save') return;
    const cal = isOn('#slCal'), fd = isOn('#slFd'), from = $('#slFrom').value, until = $('#slUntil').value;
    const no = (m, el) => { err.textContent = m; el.focus(); };
    if (cal && !L.some(c => c.sched.length)) return no('None of these courses has a class time yet. Go back and add one.', $('#slBack'));
    if (cal && !YMD.test(from)) return no('Pick the first day of classes.', $('#slFrom'));
    if (cal && !YMD.test(until)) return no('When is the last day of classes this semester?', $('#slUntil'));
    if (cal && until < from) return no('The last day has to be after the first day.', $('#slUntil'));
    if (cal && until < ymd(T.today)) return no('That last day has already passed.', $('#slUntil'));
    busy($('#slGo'), async () => {
      const undo = [], n = L.length;
      const back = async () => { for (const f of undo.reverse()) await f(); api.render(); };
      try {
        if (fd) for (const [i, c] of L.entries()) {
          const had = mineOf(c), id = had?.id || newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 20), me = S.user.uid;
          const f = { ...(had || { id, owner: me, members: [me], theme: 'app', prof: false, sections: [], at: Date.now() + i }),
            name: nameOf(c), type: 'Course', code: c.code, units: c.units, teacher: c.teacher, sched: c.sched, cal: cal || !!had?.cal, from: cal ? from : had?.from || '', until: cal ? until : had?.until || '', updated: Date.now() };
          await api.folders.put(f); undo.push(() => (had ? api.folders.put(had) : api.folders.drop(f)));
        }
        else for (const c of L) for (const s of c.sched) {
          const { had, t } = classTask(c, s, from, until); store.put(t); undo.push(() => (had ? store.put({ ...had, updated: Date.now() }) : store.remove(t.id)));
        }
      } catch (x) { console.warn('[Bukas] study load', x); await back().catch(() => {}); return oops(); }
      L = []; ed.clear(); $('#slUntil').value = ''; close(dlg);
      api.setSec(fd ? 'portfolio' : 'calendar');
      toast(`${n} course${n === 1 ? '' : 's'} added${fd && cal ? ' to Portfolio and your calendar' : fd ? ' to Portfolio' : ' to your calendar'} 📚`, { label: 'Undo', fn: () => back().then(() => toast('Taken out again'), oops) });
    });
  });

  return { open };
}
