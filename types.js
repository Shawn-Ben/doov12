// Task types window: every type in one place. Built-ins can be hidden from the type picker;
// custom types can be added, renamed, recolored or removed (their tasks follow, or keep the label).
// Opened from the profile menu and the Tasks toolbar.
import { store } from './store.js';
import { $, esc, low, TYPES, EVC, HEX, catOf, ask } from './util.js';

export function initTypes(api) {
  const { S, toast, show, close, busy } = api;
  const dlg = $('#tyDlg'), rmDlg = $('#tyRmDlg'), ed = $('#tyEd');
  const BASE = [...TYPES.map(n => ({ n, cls: n === 'Exam' ? 't-exam' : '' })), { n: 'Birthday', cls: 't-ev-birthday', ev: 'birthday' }, { n: 'Holiday', cls: 't-ev-holiday', ev: 'holiday' }];
  const isBuiltIn = n => BASE.some(b => low(b.n) === low(n));
  const plural = n => `${n} task${n === 1 ? '' : 's'}`;
  // A task's custom type name ('' for built-ins). Older tasks may carry a custom name in `type` only.
  const customName = t => (t.event === 'custom' ? t.eventName || t.type || '' : !t.event && t.type && !TYPES.includes(t.type) ? t.type : '');
  const usesBase = (t, b) => (b.ev ? t.event === b.ev : !t.event && t.type === b.n);
  // My tasks and the Set tasks I'm in; I change my own and the Set tasks I created
  const mine = () => api.pool(true).filter(o => o.src === 'own' || o.src === 'sh');
  const editable = o => o.src === 'own' || (o.src === 'sh' && (!o.raw?.by || o.raw.by === S.user?.uid));
  const usersOf = n => mine().filter(o => low(customName(o.t)) === low(n));
  const fields = t => ({ type: t.type || '', event: t.event || '', eventName: t.eventName || '', eventColor: t.eventColor || '', cat: t.cat || catOf(t) });

  function customs() {
    const m = new Map();
    store.types.forEach(c => m.set(low(c.name), { name: c.name, color: HEX.test(c.color) ? c.color : EVC[0], saved: true, n: 0 }));
    for (const o of mine()) {
      const n = customName(o.t); if (!n) continue;
      const k = low(n); if (!m.has(k)) m.set(k, { name: n, color: HEX.test(o.t.eventColor) ? o.t.eventColor : EVC[0], saved: false, n: 0 });
      m.get(k).n++;
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  function draw() {
    const hid = new Set(store.prefs.hideTypes || []), all = mine();
    $('#tyBase').innerHTML = BASE.map(b => {
      const off = hid.has(b.n), n = all.filter(o => usesBase(o.t, b)).length;
      return `<li class="ty-row${off ? ' off' : ''}"><i class="ty-dot ${b.cls}" aria-hidden="true"></i><span class="ty-n">${b.n}<small>${plural(n)}${off ? ' · hidden from the picker' : ''}</small></span>`
        + `<button type="button" class="btn sm ty-b" data-hide="${b.n}" aria-label="${off ? 'Show' : 'Hide'} ${b.n} in the type picker"><svg aria-hidden="true"><use href="#i-${off ? 'eyeoff' : 'eye'}"/></svg>${off ? 'Show' : 'Hide'}</button></li>`;
    }).join('');
    const cs = customs();
    $('#tyMine').innerHTML = cs.length ? cs.map(c => {
      const nm = esc(c.name), acts = c.saved
        ? `<button type="button" class="btn sm ty-b" data-edit="${nm}" aria-label="Edit ${nm}"><svg aria-hidden="true"><use href="#i-pen"/></svg>Edit</button><button type="button" class="btn sm ty-b danger" data-rm="${nm}" aria-label="Remove ${nm}"><svg aria-hidden="true"><use href="#i-trash"/></svg>Remove</button>`
        : `<button type="button" class="btn sm ty-b" data-back="${nm}" aria-label="Add ${nm} back to the type picker"><svg aria-hidden="true"><use href="#i-plus"/></svg>Add back</button><button type="button" class="btn sm ty-b" data-move="${nm}" aria-label="Move the ${nm} tasks to a built-in type">Move tasks</button>`;
      return `<li class="ty-row"><i class="ty-dot t-ev-custom" style="--evc:${c.color}" aria-hidden="true"></i><span class="ty-n">${nm}<small>${plural(c.n)}${c.saved ? '' : ' · not in the picker'}</small></span><span class="ty-acts">${acts}</span></li>`;
    }).join('') : '<li class="ty-empty">No custom types yet. Add one here, or pick "Custom…" when you add a task.</li>';
  }
  // After the app has taken in the new task list (it listens after this module)
  store.subscribe(() => { if (dlg.open) queueMicrotask(draw); });

  /* ---------- Hide / show built-ins ---------- */
  $('#tyBase').addEventListener('click', e => {
    const b = e.target.closest('[data-hide]'); if (!b) return;
    const n = b.dataset.hide, hid = new Set(store.prefs.hideTypes || []);
    const off = !hid.has(n); off ? hid.add(n) : hid.delete(n);
    store.setPrefs({ hideTypes: [...hid] });
    toast(off ? `${n} is hidden from the type picker` : `${n} is back in the type picker`);
    requestAnimationFrame(() => dlg.querySelector(`[data-hide="${n}"]`)?.focus());
  });

  /* ---------- Add / edit ---------- */
  let edName = null, edCol = EVC[0]; // edName: null = adding
  $('#tyEdPal').innerHTML = EVC.map(c => `<button type="button" role="radio" class="sw" data-c="${c}" style="--sw:${c}" aria-label="Color ${c}"></button>`).join('');
  const syncPal = () => $('#tyEdPal').querySelectorAll('.sw').forEach(b => b.setAttribute('aria-checked', String(b.dataset.c === edCol)));
  $('#tyEdPal').addEventListener('click', e => { const b = e.target.closest('.sw'); if (b) { edCol = b.dataset.c; syncPal(); } });
  function openEd(c) {
    edName = c ? c.name : null; edCol = c ? c.color : EVC[store.types.length % EVC.length];
    $('#tyEdT').textContent = c ? `Edit "${c.name}"` : 'New type';
    ed.n.value = c ? c.name : ''; $('#tyEdErr').textContent = ''; ed.n.classList.remove('bad');
    syncPal(); ed.hidden = false; $('#tyAdd').hidden = true; ed.n.focus();
  }
  const closeEd = () => { ed.hidden = true; $('#tyAdd').hidden = false; edName = null; };
  $('#tyAdd').onclick = () => openEd(null);
  $('#tyEdNo').onclick = () => { closeEd(); $('#tyAdd').focus(); };
  ed.addEventListener('submit', async e => {
    e.preventDefault();
    const n = ed.n.value.replace(/\s+/g, ' ').trim(), err = m => { $('#tyEdErr').textContent = m; ed.n.classList.add('bad'); ed.n.focus(); };
    if (!n) return err('Give the type a name.');
    if (isBuiltIn(n)) return err(`"${n}" is a built-in type already.`);
    if (customs().some(c => low(c.name) === low(n) && low(c.name) !== low(edName || ''))) return err(`You already have a type called "${n}".`);
    const prevTypes = [...store.types];
    if (edName === null) {
      store.setTypes([...store.types, { name: n, color: edCol }]);
      closeEd(); toast(`Added "${n}". Pick it when you add a task.`, { label: 'Undo', fn: () => { store.setTypes(prevTypes); toast('Removed'); } });
      return;
    }
    const old = edName, users = usersOf(old), can = users.filter(editable), skip = users.length - can.length;
    if (low(old) === low(n) && old === n && (store.types.find(c => low(c.name) === low(old))?.color === edCol)) return closeEd();
    await busy($('#tyEdGo'), async () => {
      store.setTypes(store.types.map(c => (low(c.name) === low(old) ? { name: n, color: edCol } : c)));
      const back = [];
      for (const o of can) {
        const t = { ...o.t, type: n, event: 'custom', eventName: n, eventColor: edCol };
        if (await api.saveTask(o, { type: n, event: 'custom', eventName: n, eventColor: edCol, cat: catOf(t) })) back.push([o.t.id, fields(o.t)]);
      }
      closeEd();
      toast(`Saved "${n}"${back.length ? ` · ${plural(back.length)} updated` : ''}${skip ? ` · ${skip} friend-made Set task${skip > 1 ? 's' : ''} keep the old one` : ''}`,
        { label: 'Undo', fn: () => restore(prevTypes, back) });
    });
  });
  async function restore(prevTypes, back) {
    store.setTypes(prevTypes);
    for (const [id, f] of back) { const o = api.byId(id); if (o) await api.saveTask(o, f); }
    toast('Put back');
  }

  $('#tyMine').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const find = n => customs().find(c => c.name === n);
    if (b.dataset.edit) { const c = find(b.dataset.edit); if (c) openEd(c); }
    else if (b.dataset.rm) remove(b.dataset.rm);
    else if (b.dataset.move) remove(b.dataset.move, null, true);
    else if (b.dataset.back) {
      const c = find(b.dataset.back); if (!c) return;
      store.setTypes([...store.types, { name: c.name, color: c.color }]); toast(`"${c.name}" is back in the type picker`);
    }
  });

  /* ---------- Remove: move its tasks to a built-in type, or keep the label on them ---------- */
  let rm = null;
  $('#tyRmTo').innerHTML = TYPES.map(x => `<option>${x}</option>`).join('');
  // moveOnly: the type isn't in the picker any more; this only moves its tasks
  async function remove(name, after, moveOnly) {
    const users = usersOf(name), can = users.filter(editable), skip = users.length - can.length;
    if (!can.length) {
      if (moveOnly) return toast(skip ? 'Only Set tasks made by friends use it. They can change those.' : 'No tasks use it.');
      if (!(await ask(`Remove "${name}" from your types? No tasks of yours use it.`))) return;
      const prev = [...store.types];
      store.setTypes(store.types.filter(c => low(c.name) !== low(name)));
      toast(`Removed "${name}"`, { label: 'Undo', fn: () => { store.setTypes(prev); toast('Put back'); } });
      return after?.();
    }
    rm = { name, can, after, moveOnly };
    $('#tyRmT').textContent = moveOnly ? `Move the "${name}" tasks?` : `Remove "${name}"?`;
    $('#tyRmTxt').textContent = `${plural(can.length)} of yours use${can.length === 1 ? 's' : ''} it.` + (skip ? ` ${skip} Set task${skip > 1 ? 's' : ''} made by friends keep${skip > 1 ? '' : 's'} it.` : '');
    $('#tyRmKeepT').textContent = `Keep "${name}" on them, so they look the same. It's only removed from the type picker.`;
    $('#tyRmKeepL').hidden = !!moveOnly; $('#tyRmMoveL').hidden = !!moveOnly;
    $('#tyRmForm').how.value = 'move'; $('#tyRmTo').value = 'Activity'; $('#tyRmTo').disabled = false;
    $('#tyRmGo').textContent = moveOnly ? 'Move' : 'Remove';
    show(rmDlg);
  }
  $('#tyRmForm').addEventListener('change', () => { $('#tyRmTo').disabled = $('#tyRmForm').how.value !== 'move'; });
  $('#tyRmForm').addEventListener('submit', async e => {
    e.preventDefault(); if (!rm) return;
    const { name, can, after, moveOnly } = rm, how = moveOnly ? 'move' : $('#tyRmForm').how.value, to = $('#tyRmTo').value;
    const prevTypes = [...store.types], back = [];
    await busy($('#tyRmGo'), async () => {
      if (!moveOnly) store.setTypes(store.types.filter(c => low(c.name) !== low(name)));
      if (how === 'move') for (const o of can) {
        const patch = { type: to, event: '', eventName: '', eventColor: '', cat: catOf({ type: to }) };
        if (await api.saveTask(o, patch)) back.push([o.t.id, fields(o.t)]);
      }
    });
    rm = null; close(rmDlg);
    const msg = how === 'move' ? `${moveOnly ? 'Moved' : `Removed "${name}" ·`} ${plural(back.length)} ${moveOnly ? 'to' : 'now'} ${to}` : `Removed "${name}" from the picker · its tasks keep it`;
    toast(msg, { label: 'Undo', fn: () => restore(prevTypes, back) });
    after?.();
  });

  return {
    open() { closeEd(); draw(); show(dlg); },
    remove,
  };
}
