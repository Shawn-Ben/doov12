// Calculate Grades, on the Portfolio page: a widget, a page with each semester's courses and average, and a page per course.
// Only yours, even for a shared folder: prefs.grades {
//   scale: 'ph' | 'us', tables: { ph: [{ g, m }], us: [...] } (only the ones you changed), terms: [{ id, n }], term (the one showing, 'all' for every one),
//   courses: [{ id, n, c (code), u (units), t (semester id), fd (its Portfolio folder), skip (not in the average), f: { v, s } (the final grade, on scale s), parts (see gradecalc.js) }] }
import { store } from './store.js';
import { SCALES, tableOf, startTable, used, tableErr, letter, show as fix, toGrade, convert, partPct, courseOf, needs, average, termGuess } from './gradecalc.js';
import { $, $$, esc, newId, T, ask } from './util.js';

const PARTS = ['Quizzes', 'Activities', 'Project', 'Midterms', 'Finals', 'Attendance'];
const MAXC = 150, MAXP = 12, MAXS = 60;
const nid = () => newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
const pc = p => `${Math.round(p * 10) / 10}%`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const arrow = '<svg class="arw" aria-hidden="true"><use href="#i-arw"/></svg>';

// folders(): my Portfolio folders · render(): draw the Portfolio page again
export function initGrades(api, view, { folders, render }) {
  const { toast, show, close } = api;
  let on = false, cid = '', last = '', listY = 0, via = ''; // is a grades page open, which course, what's drawn, how far the list was scrolled, the folder it was opened from

  // ---------- Data ----------
  const G = () => { const g = store.prefs.grades || {}; return { scale: 'ph', tables: {}, terms: [], term: '', courses: [], ...g }; };
  const save = patch => { store.setPrefs({ grades: { ...G(), ...patch } }); render(); };
  const sc = () => (SCALES[G().scale] ? G().scale : 'ph');
  const table = (s = sc()) => tableOf(s, G().tables?.[s]);
  const byId = id => G().courses.find(c => c.id === id) || null;
  const put = c => { const l = G().courses; save({ courses: l.some(x => x.id === c.id) ? l.map(x => (x.id === c.id ? c : x)) : [...l, c] }); };
  const term = () => { const g = G(); return g.term === 'all' && g.terms.length > 1 ? 'all' : (g.terms.find(t => t.id === g.term) || g.terms.at(-1))?.id || ''; };
  // The semester a new course goes in; the first one is made by itself
  function needTerm() {
    const g = G(), t = term(); if (t && t !== 'all') return { id: t };
    if (g.terms.length) return { id: g.terms.at(-1).id };
    const x = { id: nid(), n: termGuess(T.today) }; return { id: x.id, terms: [x] };
  }
  // → { g: the grade or null, how: 'final' | 'scores' | '', pct, from: the other scale it was set on }
  function gradeOf(c) {
    const s = sc(), r = courseOf(c.parts);
    if (c.f && SCALES[c.f.s]) { const g = c.f.s === s ? c.f.v : convert(c.f.v, table(c.f.s), table(s)); if (g != null) return { g, how: 'final', pct: r.pct, from: c.f.s === s ? '' : c.f.s }; }
    return r.pct == null ? { g: null, how: '', pct: null } : { g: toGrade(table(), r.pct), how: 'scores', pct: r.pct };
  }
  const avgOf = l => average(l.map(c => ({ g: gradeOf(c).g, u: c.u, skip: c.skip })));
  const inTerm = t => G().courses.filter(c => t === 'all' || c.t === t);
  const courseFolders = () => { const have = new Set(G().courses.map(c => c.fd).filter(Boolean)); return folders().filter(f => f.type === 'Course' && !have.has(f.id)); };
  const fromFolder = (f, t) => ({ id: nid(), n: f.name.slice(0, 60), c: f.code || '', u: f.units || '', t, fd: f.id, skip: false, f: null, parts: [] });
  const gtxt = g => { const l = letter(sc(), g); return fix(sc(), g) + (l ? ` ${l}` : ''); };

  // ---------- The widget on the Portfolio page ----------
  function tile() {
    const t = term(), l = inTerm(t), a = avgOf(l), g = G(), name = t === 'all' ? 'All semesters' : g.terms.find(x => x.id === t)?.n || '';
    const done = l.map(c => [c, gradeOf(c)]).filter(([, r]) => r.g != null);
    return `<button type="button" class="plain fin-card gr-tile" data-gr="home"><span class="gr-th"><b>🧮 Calculate Grades</b>${arrow}</span>`
      + (a.avg == null ? `<span class="gr-sub">${l.length ? `${plural(l.length, 'course')} ready. Add a grade or your first scores.` : 'Work out your GWA, and what you need on the finals.'}</span>`
        : `<span class="gr-tb"><span class="gr-avg"><b>${a.avg.toFixed(2)}</b><small>${SCALES[sc()].avg} · ${esc(name)}</small></span><span class="gr-chips">${done.slice(0, 4).map(([c, r]) => `<span><span>${esc(c.c || c.n)}</span><b>${fix(sc(), r.g)}</b></span>`).join('')}${done.length > 4 ? `<small>${done.length - 4} more</small>` : ''}</span></span>`) + '</button>';
  }
  // On a course folder's page
  function folderRow(f) {
    if (f?.type !== 'Course') return '';
    const c = G().courses.find(x => x.fd === f.id), r = c && gradeOf(c);
    return `<button type="button" class="plain fin-card gr-fd" data-grfd="${esc(f.id)}"><span>🧮 ${r?.g != null ? `${r.how === 'final' ? 'Final grade' : 'Grade so far'}` : 'Calculate my grade'}<small>Only you see this</small></span>${r?.g != null ? `<b>${gtxt(r.g)}</b>` : ''}${arrow}</button>`;
  }

  // ---------- Pages ----------
  const top = (title, back, act = '') => `<div class="pf-top"><button type="button" class="ic" data-gr="back" aria-label="Back to ${back}"><svg class="arw l" aria-hidden="true"><use href="#i-arw"/></svg></button><h2 class="pf-name">${title}</h2>${act}</div>`;
  function gradeSel(c, big) {
    const s = sc(), r = gradeOf(c), calc = courseOf(c.parts).pct, mine = r.how === 'final' ? r.g : null, rows = used(table()).map(x => x.g);
    if (mine != null && !rows.includes(mine)) rows.push(mine);
    return `<select class="f gr-sel${r.g == null ? ' none' : ''}${big ? ' big' : ''}" data-gsel="${esc(c.id)}" aria-label="Final grade in ${esc(c.n)}"><option value="">${calc == null ? (big ? 'Not out yet' : 'No grade') : `${fix(s, toGrade(table(), calc))} so far`}</option>${rows.map(g => `<option value="${g}"${g === mine ? ' selected' : ''}>${gtxt(g)}</option>`).join('')}</select>`;
  }
  const scaleSeg = () => `<div class="seg gr-scale" role="group" aria-label="Grading system">${Object.entries(SCALES).map(([k, x]) => `<button type="button" data-gscale="${k}" aria-pressed="${k === sc()}">${x.long}</button>`).join('')}</div>`;
  function home() {
    const g = G(), t = term(), l = inTerm(t), a = avgOf(l), s = SCALES[sc()], add = courseFolders(), graded = l.filter(c => !c.skip && gradeOf(c).g != null).length, every = g.terms.length > 1 && t !== 'all' ? avgOf(g.courses) : null;
    const loose = a.n && !a.units, sofar = l.some(c => !c.skip && gradeOf(c).how === 'scores');
    const pick = g.terms.length ? `<div class="gr-term"><select class="f" id="grTerm" aria-label="Semester">${g.terms.map(x => `<option value="${esc(x.id)}"${x.id === t ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}${g.terms.length > 1 ? `<option value="all"${t === 'all' ? ' selected' : ''}>All semesters</option>` : ''}<option value="+">＋ New semester…</option></select>${t === 'all' ? '' : '<button type="button" class="ic" data-gr="term" aria-label="Rename or delete this semester">✎</button>'}</div>` : '';
    const addB = add.length ? `<button type="button" class="btn" data-gr="folders">＋ Add my ${plural(add.length, 'course folder')}</button>` : '';
    return top('Calculate Grades', 'Portfolio') + scaleSeg() + pick
      + (l.length ? `<section class="fin-card fw-sum"><span class="fw-big">${a.avg == null ? '–' : a.avg.toFixed(2)}</span><p>${a.avg == null ? `Your ${s.avg} shows here once a course has a grade` : `${s.avg}${sofar ? ' so far' : ''} · ${graded} of ${plural(l.filter(c => !c.skip).length, 'course')}${a.units ? ` · ${plural(a.units, 'unit')}` : ''}`}</p>${every?.avg != null ? `<p class="gr-all">All semesters: <b>${every.avg.toFixed(2)}</b></p>` : ''}</section>`
        + `<section class="fin-card"><ul class="fin-rows gr-list">${l.map(c => { const r = gradeOf(c), sub = [c.c, c.u && plural(+c.u || 0, 'unit'), c.skip && 'not in the average', r.from && `from ${SCALES[r.from].t}`].filter(Boolean).map(esc).join(' · ');
          return `<li><button type="button" class="plain gr-c" data-gc="${esc(c.id)}"><b>${esc(c.n)}</b><small>${sub || 'Tap to add units and scores'}</small></button>${gradeSel(c)}</li>`; }).join('')}</ul></section>`
        : `<section class="fin-card fin-empty"><p class="fin-big" aria-hidden="true">🧮</p><h3>${g.terms.length ? 'No courses here yet' : 'Start with your courses'}</h3><p>Pick each course's final grade for your ${s.avg}, or open a course to add quizzes and exams and see what you need on the finals.</p></section>`)
      + `<div class="pf-acts">${addB}<button type="button" class="btn" data-gr="add">＋ Add course</button></div>`
      + `<section class="fin-card gr-foot"><p>${loose ? 'No units yet, so every course counts the same. ' : ''}${s.hint}. Only you can see your grades.</p><button type="button" class="btn sm" data-gr="table">${s.t} grade table</button></section>`;
  }
  function needHtml(c) {
    const n = needs(c.parts, table()); if (!n.length) return '';
    const { left } = courseOf(c.parts), names = left.map(p => esc(p.n)), on = names.length < 3 ? names.join(' and ') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
    const fail = table().at(-1).g, rows = n.filter(r => r.g !== fail), best = rows.find(r => r.ok !== 'out'), all = rows.length && rows.every(r => r.ok === 'have');
    const text = !best ? `Even 100% isn't enough to pass now. Ask your professor what you can still do.` : all ? 'Nothing left to worry about here.' : best !== rows[0] ? `The best you can still get is ${gtxt(best.g)}.` : 'The highest grade is still possible.';
    return `<section class="fin-card"><h4>What you need on ${on}</h4><p class="gr-note">${left.length > 1 ? 'On average, in all of them. ' : ''}${text}</p>`
      + (best ? `<ul class="gr-need">${rows.filter(r => r.ok !== 'out').map(r => `<li><b>${gtxt(r.g)}</b><span>${r.ok === 'have' ? 'Yours already' : pc(r.need)}</span></li>`).join('')}</ul>` : '') + '</section>';
  }
  function course(c) {
    const r = gradeOf(c), x = courseOf(c.parts), info = [c.c, c.u && plural(+c.u || 0, 'unit'), G().terms.find(t => t.id === c.t)?.n].filter(Boolean).map(esc).join(' · ');
    return top(esc(c.n), via ? 'the folder' : 'all courses', `<button type="button" class="ic" data-gr="edit" aria-label="Edit ${esc(c.n)}">✎</button>`)
      + `<section class="fin-card fw-sum"><span class="fw-big">${r.g == null ? '–' : gtxt(r.g)}</span><p>${r.how === 'final' ? `Final grade${r.from ? `, converted from ${SCALES[r.from].t} ${fix(r.from, c.f.v)}` : ''}` : r.pct == null ? 'Your grade so far shows here' : `${pc(r.pct)} so far`}</p>${info ? `<p class="gr-all">${info}</p>` : ''}</section>`
      + `<section class="fin-card"><h4>What makes up the grade<small>${x.weight ? `${Math.round(x.weight * 10) / 10}%` : ''}</small></h4>${c.parts.length ? `<ul class="fin-rows">${c.parts.map(p => { const v = partPct(p), n = p.s.filter(y => y.a !== '').length;
          return `<li><button type="button" class="plain tp-li" data-gp="${esc(p.id)}"><span><b>${esc(p.n)}</b><small>${+p.w || 0}% of the grade${n ? ` · ${plural(n, 'score')}` : ''}</small></span><span class="tp-v">${v == null ? '<small>Add scores</small>' : pc(v)}</span></button></li>`; }).join('')}</ul>`
        : '<p class="fin-none">Copy this from your syllabus: how much quizzes, projects and exams count.</p><div class="fin-acts"><button type="button" class="btn sm" data-gr="common">Use Quizzes 30, Midterms 30, Finals 40</button></div>'}`
      + `${c.parts.length && Math.abs(x.weight - 100) > 0.05 ? `<p class="gr-note warn">These add up to ${Math.round(x.weight * 10) / 10}%, not 100%. ${x.weight < 100 ? 'Add what\'s missing' : 'Lower some of them'} so the grade is right.</p>` : ''}${c.parts.length < MAXP ? '<button type="button" class="lv-addb" data-gr="part">＋ Add a part</button>' : ''}</section>`
      + needHtml(c)
      + `<section class="fin-card gr-fin"><span><b>Final grade</b><small>Once it's out, pick it here. It replaces the one from your scores.</small></span>${gradeSel(c, true)}</section>`;
  }
  // true when a grades page is showing, so Portfolio doesn't draw its own
  function draw() {
    if (!on) { last = ''; return false; }
    const c = cid && byId(cid); if (cid && !c) cid = '';
    const html = c ? course(c) : home(), a = document.activeElement, was = view.contains(a) && ['gsel', 'gc', 'gp', 'gr', 'gscale'].map(k => a.dataset[k] && `[data-${k}="${CSS.escape(a.dataset[k])}"]`).find(Boolean) || (a?.id === 'grTerm' && '#grTerm');
    if (html === last && view.querySelector('.gr-page')) return true;
    last = html; view.innerHTML = `<div class="gr-page">${html}</div>`; if (was) $(was, view)?.focus({ preventScroll: true });
    return true;
  }
  const go = (id = '') => { if (on && !cid && id) listY = scrollY; on = true; cid = id; render(); scrollTo(0, 0); $('[data-gr=back]', view)?.focus({ preventScroll: true }); };
  function back() {
    if (via) { const was = via; on = false; cid = via = ''; render(); scrollTo(0, 0); $(`[data-grfd="${CSS.escape(was)}"]`, view)?.focus({ preventScroll: true }); } else if (cid) { const was = cid; cid = ''; render(); scrollTo(0, listY); $(`[data-gc="${CSS.escape(was)}"]`, view)?.focus({ preventScroll: true }); } else { on = false; render(); scrollTo(0, 0); $('[data-gr=home]', view)?.focus({ preventScroll: true }); }
  }
  function openFolder(id) {
    let c = G().courses.find(x => x.fd === id);
    if (!c) { const f = folders().find(x => x.id === id); if (!f) return; const t = needTerm(); c = fromFolder(f, t.id); save({ courses: [...G().courses, c], ...(t.terms ? { terms: t.terms } : {}) }); }
    go(c.id); via = id; last = ''; render(); $('[data-gr=back]', view)?.focus({ preventScroll: true });
  }

  // ---------- Clicks: true when it was something of ours ----------
  function click(e) {
    const b = e.target.closest('[data-gr],[data-grfd],[data-gc],[data-gp],[data-gscale]'); if (!b) return on && !!e.target.closest('.gr-page');
    const d = b.dataset;
    if (d.grfd) openFolder(d.grfd);
    else if (d.gc) go(d.gc);
    else if (d.gp) editPart(byId(cid)?.parts.find(p => p.id === d.gp));
    else if (d.gscale) { if (d.gscale !== sc()) save({ scale: d.gscale }); }
    else if (d.gr === 'home') go();
    else if (d.gr === 'back') back();
    else if (d.gr === 'add') editCourse(null);
    else if (d.gr === 'edit') editCourse(byId(cid));
    else if (d.gr === 'part') editPart(null);
    else if (d.gr === 'term') editTerm(G().terms.find(t => t.id === term()));
    else if (d.gr === 'table') openTable();
    else if (d.gr === 'common') { const c = byId(cid); if (c) put({ ...c, parts: [['Quizzes', 30], ['Midterms', 30], ['Finals', 40]].map(([n, w]) => ({ id: nid(), n, w, s: [] })) }); }
    else if (d.gr === 'folders') {
      const l = courseFolders(), t = needTerm(); save({ courses: [...G().courses, ...l.map(f => fromFolder(f, t.id))].slice(0, MAXC), ...(t.terms ? { terms: t.terms } : {}), ...(term() === 'all' ? { term: t.id } : {}) });
      toast(`${plural(l.length, 'course')} added`);
    }
    return true;
  }
  view.addEventListener('change', e => {
    const s = e.target.closest('[data-gsel]');
    if (s) { const c = byId(s.dataset.gsel); if (c) put({ ...c, f: s.value === '' ? null : { v: +s.value, s: sc() } }); return; }
    if (e.target.id === 'grTerm') { if (e.target.value === '+') { e.target.value = term(); editTerm(null); } else save({ term: e.target.value }); }
  });
  view.addEventListener('keydown', e => { if (on && e.key === 'Escape' && !$('dialog[open]')) back(); });

  // ---------- Windows ----------
  const undo = (was, msg) => toast(msg, { label: 'Undo', fn: () => { store.setPrefs({ grades: was }); render(); } });
  const err = (id, m, el) => { $(id).textContent = m; el?.focus(); };
  const numIn = v => { const s = String(v).trim().replace(',', '.'); return s === '' ? '' : Number.isFinite(+s) ? Math.round(+s * 100) / 100 : NaN; };

  let C = null, C0 = null; const cdlg = $('#grCDlg');
  function editCourse(c) {
    const g = G(); if (!c && g.courses.length >= MAXC) return toast(`You can keep up to ${MAXC} courses here.`);
    C = c; const t = needTerm(), terms = t.terms || g.terms;
    $('#grCT').textContent = c ? 'Edit course' : 'Add course'; $('#grCN').value = c?.n || ''; $('#grCC').value = c?.c || ''; $('#grCU').value = c?.u || ''; $('#grCErr').textContent = '';
    $('#grCTerm').innerHTML = terms.map(x => `<option value="${esc(x.id)}">${esc(x.n)}</option>`).join(''); $('#grCTerm').value = terms.some(x => x.id === c?.t) ? c.t : t.id; C0 = t;
    $('#grCAvg').setAttribute('aria-checked', String(!c?.skip)); $('#grCDel').hidden = !c; show(cdlg); if (!c) setTimeout(() => $('#grCN').focus(), 60);
  }
  $('#grCAvg').onclick = () => $('#grCAvg').setAttribute('aria-checked', String($('#grCAvg').getAttribute('aria-checked') !== 'true'));
  $('#grCForm').addEventListener('submit', e => {
    e.preventDefault(); const n = $('#grCN').value.replace(/\s+/g, ' ').trim().slice(0, 60), u = numIn($('#grCU').value), t = $('#grCTerm').value;
    if (!n) return err('#grCErr', 'Give the course a name.', $('#grCN'));
    if (u !== '' && !(u >= 0 && u <= 30)) return err('#grCErr', 'Units are a number from 0 to 30.', $('#grCU'));
    const now = C && byId(C.id), c = { id: nid(), fd: '', f: null, parts: [], ...(now || {}), n, c: $('#grCC').value.trim().slice(0, 20), u: u === '' ? '' : String(u), t, skip: $('#grCAvg').getAttribute('aria-checked') !== 'true' }, l = G().courses;
    close(cdlg); save({ courses: now ? l.map(x => (x.id === c.id ? c : x)) : [...l, c], ...(C0?.terms && !G().terms.length ? { terms: C0.terms } : {}), ...(term() !== 'all' && term() !== t && !now ? { term: t } : {}) });
  });
  $('#grCDel').onclick = async () => {
    const c = C && byId(C.id); if (!c) return close(cdlg);
    const was = store.prefs.grades; close(cdlg); if (via) { via = ''; on = false; } cid = ''; save({ courses: G().courses.filter(x => x.id !== c.id) }); undo(was, `“${c.n}” removed from your grades`);
  };

  let P = null; const pdlg = $('#grPDlg');
  const scoreRow = (x = {}) => `<div class="gr-s" data-sid="${esc(x.id || nid())}"><input class="f" data-n value="${esc(x.n || '')}" maxlength="30" placeholder="Name" aria-label="What it was"><input class="f" data-a type="text" inputmode="decimal" value="${esc(x.a ?? '')}" maxlength="7" placeholder="Score" aria-label="Score"><span>/</span><input class="f" data-b type="text" inputmode="decimal" value="${esc(x.b ?? '')}" maxlength="7" placeholder="Out of" aria-label="Out of"><button type="button" class="ic x" data-rm aria-label="Remove this score">&times;</button></div>`;
  function syncPart() {
    const s = readScores(), v = partPct({ s: s.list }); $('#grPPct').textContent = v == null ? '' : `That's ${pc(v)} so far`;
    $('#grPAdd').hidden = $$('#grPS .gr-s').length >= MAXS;
    $$('#grPSug [data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === $('#grPN').value.trim())));
  }
  function readScores() {
    const list = []; let bad = null;
    for (const r of $$('#grPS .gr-s')) {
      const q = k => $(`[data-${k}]`, r), a = numIn(q('a').value), b = numIn(q('b').value), n = q('n').value.trim().slice(0, 30);
      if (a === '' && b === '' && !n) continue;
      const wrong = a !== '' && !(a >= 0) ? 'a' : (b === '' ? a !== '' : !(b > 0)) ? 'b' : ''; if (wrong) { bad ||= q(wrong); continue; }
      list.push({ id: r.dataset.sid, n, a, b });
    }
    return { list, bad };
  }
  function editPart(p) {
    const c = byId(cid); if (!c) return; P = p || null; const left = Math.max(0, Math.round((100 - courseOf(c.parts).weight) * 100) / 100), have = c.parts.map(x => x.n);
    $('#grPT').textContent = p ? p.n : 'Add a part'; $('#grPN').value = p?.n || ''; $('#grPW').value = p ? p.w : left || ''; $('#grPErr').textContent = '';
    $('#grPSug').innerHTML = p ? '' : PARTS.filter(x => !have.includes(x)).map(x => `<button type="button" class="chip" data-v="${x}" aria-pressed="false">${x}</button>`).join(''); $('#grPSug').hidden = !!p;
    $('#grPS').innerHTML = (p?.s.length ? p.s : [{}]).map(scoreRow).join(''); $('#grPDel').hidden = !p; syncPart(); show(pdlg);
  }
  $('#grPSug').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { $('#grPN').value = b.dataset.v; syncPart(); $('#grPW').focus(); } });
  $('#grPForm').addEventListener('input', syncPart);
  $('#grPAdd').onclick = () => { $('#grPS').insertAdjacentHTML('beforeend', scoreRow()); const r = $('#grPS').lastElementChild; syncPart(); $('[data-a]', r).focus(); r.scrollIntoView({ block: 'nearest' }); };
  $('#grPS').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (!b) return; b.closest('.gr-s').remove(); if (!$('#grPS').children.length) $('#grPS').innerHTML = scoreRow(); syncPart(); $('#grPAdd').focus(); });
  $('#grPForm').addEventListener('submit', e => {
    e.preventDefault(); const c = byId(cid); if (!c) return close(pdlg);
    const n = $('#grPN').value.replace(/\s+/g, ' ').trim().slice(0, 30), w = numIn($('#grPW').value), s = readScores();
    if (!n) return err('#grPErr', 'Give this part a name, like Quizzes.', $('#grPN'));
    if (!(w > 0 && w <= 100)) return err('#grPErr', 'How much does it count? Use a percent from 1 to 100.', $('#grPW'));
    if (s.bad) return err('#grPErr', s.bad.matches('[data-b]') ? 'Fill in what the score is out of, like 18 out of 20.' : 'That score isn\'t a number.', s.bad);
    const p = { id: P?.id || nid(), n, w, s: s.list }; close(pdlg); put({ ...c, parts: P && c.parts.some(x => x.id === p.id) ? c.parts.map(x => (x.id === p.id ? p : x)) : [...c.parts, p] });
  });
  $('#grPDel').onclick = () => { const c = byId(cid), p = P; if (!c || !p) return close(pdlg); const was = store.prefs.grades; close(pdlg); put({ ...c, parts: c.parts.filter(x => x.id !== p.id) }); undo(was, `“${p.n}” deleted`); };

  let S = null; const tdlg = $('#grTDlg');
  function editTerm(t) { S = t || null; $('#grTT').textContent = t ? 'Edit semester' : 'New semester'; $('#grTN').value = t?.n || (G().terms.some(x => x.n === termGuess(T.today)) ? '' : termGuess(T.today)); $('#grTErr').textContent = ''; $('#grTDel').hidden = !t; show(tdlg); setTimeout(() => $('#grTN').focus(), 60); }
  $('#grTForm').addEventListener('submit', e => {
    e.preventDefault(); const n = $('#grTN').value.replace(/\s+/g, ' ').trim().slice(0, 30), g = G(); if (!n) return err('#grTErr', 'Give the semester a name.', $('#grTN'));
    if (g.terms.some(t => t.n.toLowerCase() === n.toLowerCase() && t.id !== S?.id)) return err('#grTErr', 'You already have a semester with that name.', $('#grTN'));
    const id = S?.id || nid(); close(tdlg); save({ terms: S ? g.terms.map(t => (t.id === id ? { ...t, n } : t)) : [...g.terms, { id, n }], term: id });
  });
  $('#grTDel').onclick = async () => {
    const t = S, g = G(), n = g.courses.filter(c => c.t === t?.id).length; if (!t) return;
    if (n && !(await ask(`Delete “${t.n}” and the grades of its ${plural(n, 'course')}? Your Portfolio folders stay.`))) return;
    const was = store.prefs.grades; close(tdlg); save({ terms: g.terms.filter(x => x.id !== t.id), courses: g.courses.filter(c => c.t !== t.id), term: '' }); undo(was, `“${t.n}” deleted`);
  };

  const bdlg = $('#grBDlg'); let BS = 'ph';
  function drawTable(rows) {
    $('#grBL').innerHTML = rows.map((r, i) => { const end = i === rows.length - 1;
      return `<li><b>${gname(BS, r.g)}</b>${end ? '<span class="gr-below">anything lower</span>' : `<span><input class="f" data-g="${r.g}" type="text" inputmode="decimal" maxlength="5" value="${r.m ?? ''}" placeholder="Not used" aria-label="Lowest percent for ${gname(BS, r.g)}"><i>% and up</i></span>`}</li>`; }).join('');
  }
  const gname = (s, g) => `${fix(s, g)}${letter(s, g) ? ' ' + letter(s, g) : ''}`;
  function openTable() { BS = sc(); $('#grBT').textContent = `${SCALES[BS].t} grade table`; $('#grBErr').textContent = ''; $('#grBReset').hidden = !G().tables?.[BS]; drawTable(table(BS)); show(bdlg); }
  $('#grBForm').addEventListener('submit', e => {
    e.preventDefault(); const rows = startTable(BS).map(r => { const i = $(`#grBL [data-g="${r.g}"]`), v = i ? numIn(i.value) : 0; return { g: r.g, m: v === '' ? null : v }; }), bad = tableErr(rows);
    if (bad || rows.some(r => Number.isNaN(r.m))) return err('#grBErr', bad || 'Use numbers only.');
    if (used(rows).length < 2) return err('#grBErr', 'Fill in at least one passing grade.');
    close(bdlg); save({ tables: { ...(G().tables || {}), [BS]: rows } }); toast('Grade table saved');
  });
  $('#grBReset').onclick = () => { const { [BS]: _, ...rest } = G().tables || {}; close(bdlg); save({ tables: rest }); toast('Back to the usual table'); };

  return {
    tile, folderRow, draw, click, reset() { on = false; cid = via = ''; last = ''; },
    // Search: the page itself, and courses by name or code
    find(w, all) {
      const open = id => () => { api.setSec('portfolio'); go(id); }, out = all(w, 'calculate grades', 'gwa gpa grade average units', 'portfolio') ? [{ key: 'gr:', ic: '🧮', t: 'Calculate Grades', sub: 'Portfolio · GWA, GPA and finals', go: open('') }] : [];
      return [...out, ...G().courses.filter(c => all(w, c.n, c.c, 'grades')).map(c => { const r = gradeOf(c); return { key: 'gr:' + c.id, ic: '🧮', t: c.n, sub: ['Grades', c.c, r.g != null && gtxt(r.g)].filter(Boolean).join(' · '), go: open(c.id) }; })];
    },
  };
}
