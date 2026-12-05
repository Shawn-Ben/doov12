// Portfolio: folders that collect tasks. A folder is a label on normal tasks (task.folder = folder id),
// so folder tasks still show in Tasks and Calendar. Stored in folders/{id} (members = owner, or shared with friends);
// without sync they live in this device's prefs.
import { social } from './social.js';
import { store } from './store.js';
import { $, $$, esc, newId, fmtTime, addD, ymd, T, pick, prio, markable, PNAME, tone, label, dueText, diff, avS , ask} from './util.js';

export function initFolders(api) {
  const { S, toast, oops, show, close, busy, fname } = api;
  const me = () => S.user?.uid;
  const view = $('#portfolio'), dlg = $('#fdDlg');
  let open = null, D = null; // open folder id, folder being edited

  // ---------- Data ----------
  const list = () => (social.on ? social.s?.folders || [] : store.prefs.folders || []).slice().sort((a, b) => (a.at || 0) - (b.at || 0));
  const byId = id => list().find(f => f.id === id) || null;
  async function put(f) {
    if (social.on) return social.putFolder(f);
    store.setPrefs({ folders: [...(store.prefs.folders || []).filter(x => x.id !== f.id), f] });
  }
  async function del(f) {
    if (social.on) { if (f.owner === me()) await social.delFolder(f.id); else await social.leaveFolder(f); }
    else store.setPrefs({ folders: (store.prefs.folders || []).filter(x => x.id !== f.id) });
    // My own tasks keep existing, just without the folder
    for (const o of api.pool(true)) if (o.src === 'own' && o.t.folder === f.id) store.put({ ...o.t, folder: '', updated: Date.now() });
  }
  const tasksIn = id => api.pool().filter(o => o.t.folder === id).map(o => {
    const k = pick(o.t, addD(T.today, -60), addD(T.today, 3650));
    return { ...o, d: k.d, done: markable(o.t) && k.done, n: k.d ? diff(k.d, T.today) : null, p: prio(o.t, k.d) };
  }).sort((a, b) => a.done - b.done || a.p - b.p || (a.d && b.d ? a.d - b.d : !a.d - !b.d) || a.t.name.localeCompare(b.t.name));

  // ---------- Theme of a folder: any app color theme (animated ones animate on the folder) ----------
  const THEMES = () => [...$$('#themeSel option')].map(o => [o.value, o.textContent, o.parentElement.label]);
  const thOk = t => THEMES().some(([v]) => v === t);
  const thCls = f => (f?.theme && f.theme !== 'app' && thOk(f.theme) ? ` fth-${f.theme}` : '');

  // ---------- Render ----------
  function render() {
    if (view.hidden) return;
    const f = open && byId(open);
    if (open && !f) open = null;
    view.className = 'view pf' + (f ? thCls(f) : '');
    if (!f) return renderList();
    const ts = tasksIn(f.id), todo = ts.filter(x => !x.done && markable(x.t)).length;
    const mem = (f.members || []).filter(m => m !== me());
    view.innerHTML = `<div class="pf-top"><button class="ic" id="pfBack" aria-label="Back to folders">&lsaquo;</button>
      <h2 class="pf-name">${esc(f.name)}</h2><button class="ic" id="pfEdit" aria-label="Edit folder">✎</button></div>
      <div class="pf-hero" aria-hidden="true"></div>
      <p class="pf-sub">${todo} to do · ${ts.length} task${ts.length === 1 ? '' : 's'}${mem.length ? ' · shared with ' + mem.map(m => esc(fname(m))).join(', ') : ''}</p>
      <div class="pf-tasks">${ts.map(row).join('') || '<p class="empty">No tasks here yet. Add one, or move a task here from its editor.</p>'}</div>
      <button class="add pf-add" id="pfAdd" aria-label="Add a task to this folder">+</button>`;
    api.bgfx(f.theme, $('.pf-hero', view), true);
  }
  function row(x) {
    const t = x.t, k = tone(t), due = x.d ? dueText(x.d, x.n) + (t.time ? ', ' + fmtTime(t.time) : '') : 'No deadline';
    const who = x.src !== 'own' ? social.s?.profiles.get(x.fid) : null;
    return `<button class="pf-row p${x.p}${k ? ' t-' + k : ''}${x.done ? ' done' : ''}" data-k="${esc(api.keyOf(x))}" data-o="${x.d ? ymd(x.d) : ''}">`
      + `<span class="pf-dot" aria-hidden="true"></span><span class="pf-t"><b>${esc(t.name)}</b><small>${esc(label(t))} · ${x.done ? 'Done' : due}${x.p < 3 && !x.done ? ' · ' + PNAME[x.p] : ''}</small></span>`
      + (who ? avS(who) : '') + '</button>';
  }
  function renderList() {
    const fs = list();
    view.innerHTML = `<div class="pf-top"><h2 class="pf-name">Portfolio</h2></div>
      <div class="pf-grid">${fs.map(f => {
        const ts = tasksIn(f.id), todo = ts.filter(x => !x.done && markable(x.t)).length, sh = (f.members || []).length > 1;
        // A folder: back panel with a tab, a sheet of paper peeking out, and the front flap with the name
        return `<button class="plain pf-card${thCls(f)}" data-fd="${esc(f.id)}" aria-label="Open folder ${esc(f.name)}"><span class="pf-back" aria-hidden="true"></span><span class="pf-paper" aria-hidden="true"></span>`
          + `<span class="pf-front"><span class="pf-fx" aria-hidden="true" data-th="${esc(f.theme || '')}"></span><b>${esc(f.name)}</b><small>${todo ? todo + ' to do' : ts.length ? 'All done ✓' : 'Empty'}${sh ? ' · 👥 Shared' : ''}</small></span></button>`;
      }).join('')}<button class="plain pf-card pf-new" id="pfNew" type="button"><span class="pf-front"><b>＋</b>New folder</span></button></div>
      ${fs.length ? '' : '<p class="hint">Folders collect tasks: a class, a project, a trip… Tasks in folders still show in Tasks and Calendar.</p>'}`;
    $$('.pf-fx', view).forEach(el => api.bgfx(el.dataset.th, el, true));
  }

  view.addEventListener('click', e => {
    const c = e.target.closest('[data-fd]'); if (c) { open = c.dataset.fd; render(); scrollTo(0, 0); return; }
    if (e.target.closest('#pfNew')) return edit(null);
    if (e.target.closest('#pfBack')) { open = null; render(); return; }
    if (e.target.closest('#pfEdit')) return edit(byId(open));
    if (e.target.closest('#pfAdd')) return api.openForm(null, '', { preset: { folder: open } });
    const r = e.target.closest('.pf-row'); if (!r) return;
    const o = api.byKey(r.dataset.k); if (!o) return;
    o.src === 'fr' ? api.openTask(r.dataset.k, r.dataset.o) : api.openForm(o);
  });

  // ---------- New / edit folder ----------
  $('#fdTheme').innerHTML = '<option value="app">Same as the app</option>' + [...new Set(THEMES().map(x => x[2]))].map(g =>
    `<optgroup label="${esc(g)}">${THEMES().filter(x => x[2] === g).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</optgroup>`).join('');
  const friends = () => [...(social.s?.friends || [])].filter(([, f]) => f.status === 'friends').map(([fid]) => fid).sort((a, b) => fname(a).localeCompare(fname(b)));
  function edit(f) {
    D = f ? { ...f, members: [...(f.members || [me()])] } : { id: newId().replace(/[^A-Za-z0-9]/g, '').slice(0, 20), owner: me(), members: [me()], name: '', theme: 'app', at: Date.now() };
    const mine = D.owner === me();
    $('#fdTitle').textContent = f ? 'Edit folder' : 'New folder';
    $('#fdName').value = D.name; $('#fdTheme').value = thOk(D.theme) ? D.theme : 'app';
    $('#fdShareRow').hidden = !social.on || !mine;
    $('#fdShare').innerHTML = friends().map(fid => `<button type="button" class="chip pchip" data-fid="${esc(fid)}" aria-pressed="${D.members.includes(fid)}">${avS(social.s.profiles.get(fid), 'mini')}${esc(fname(fid))}</button>`).join('') || '<p class="hint left">Add friends to share folders.</p>';
    $('#fdDel').hidden = !f; $('#fdDel').textContent = !f || mine ? 'Delete folder' : 'Leave folder';
    $('#fdErr').textContent = '';
    show(dlg); if (!f) setTimeout(() => $('#fdName').focus(), 50);
  }
  $('#fdShare').addEventListener('click', e => {
    const b = e.target.closest('[data-fid]'); if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    if (on && D.members.length >= 8) return toast('A folder can be shared with up to 7 friends.');
    b.setAttribute('aria-pressed', String(on));
    D.members = on ? [...D.members, b.dataset.fid] : D.members.filter(m => m !== b.dataset.fid);
  });
  $('#fdForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#fdName').value.trim().slice(0, 40);
    if (!name) { $('#fdErr').textContent = 'Give the folder a name.'; return $('#fdName').focus(); }
    const f = { ...D, name, theme: $('#fdTheme').value, updated: Date.now() };
    busy(e.submitter || $('#fdForm [type=submit]'), async () => {
      try { await put(f); } catch (x) { console.warn(x); return oops(); }
      close(dlg); toast(D.at && byId(f.id) ? 'Folder saved' : 'Folder created'); open = open || null; render();
    });
  });
  $('#fdDel').onclick = async () => {
    const f = byId(D.id); if (!f) return close(dlg);
    const mine = f.owner === me();
    if (!(await ask(mine ? `Delete "${f.name}"? Its tasks stay in Tasks and Calendar, just without the folder.` : `Leave "${f.name}"?`))) return;
    try { await del(f); } catch (x) { console.warn(x); return oops(); }
    close(dlg); open = null; render(); toast(mine ? 'Folder deleted' : 'You left the folder');
  };

  return {
    render, list, byId,
    reset() { open = null; },
    // Folder picker for the task editor
    options: cur => '<option value="">Folder: None</option>' + list().map(f => `<option value="${esc(f.id)}"${f.id === cur ? ' selected' : ''}>📁 ${esc(f.name)}${(f.members || []).length > 1 ? ' 👥' : ''}</option>`).join(''),
    badge(t) { const f = t?.folder && byId(t.folder); return f ? `<span class="fbadge${thCls(f)}">📁 ${esc(f.name)}</span>` : ''; },
  };
}
