// First-run tour: 3 short cards (quick add, calendar, friends) shown once to a new user with no tasks.
// Replay any time from the profile menu ("How to use Bukas").
const STEPS = [
  { sec: 'tasks', i: '✍️', h: 'Add tasks fast',
    p: 'Type it the way you\'d say it: <b>math quiz fri 3pm</b>, <b>laundry bukas</b> or <b>gym every mon and wed</b>. Bukas fills in the date, time and type. Tap <b>+</b> for every option.' },
  { sec: 'calendar', i: '📅', h: 'See your whole month',
    p: 'The bottom bar switches between <b>Calendar</b>, <b>Tasks</b> and <b>Friends</b>. Swipe a task card right to mark it done. Tap the little arrow on top of the bar to shrink it when you want more room.' },
  { sec: 'friends', i: '🤝', h: 'Do it with friends',
    p: 'Add friends to see each other\'s tasks, make <b>Set tasks</b> you finish together, send nudges and count your days together.' },
];

export function initTour({ setSec, hasTasks, uid }) {
  const d = document.createElement('dialog');
  d.className = 'dlg tour'; d.setAttribute('aria-label', 'How to use Bukas');
  d.innerHTML = `<div class="dlg-body"><div class="tour-i" aria-hidden="true"></div><h2></h2><p class="tour-p"></p>
    <div class="tour-dots" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</div>
    <div class="tour-act"><button type="button" class="btn sm plain" data-t="skip">Skip</button><button type="button" class="btn sm ok" data-t="next">Next</button></div></div>`;
  document.body.append(d);
  let n = 0;
  const key = () => 'doo.tour.' + (uid() || '');
  const draw = () => {
    const s = STEPS[n];
    d.querySelector('.tour-i').textContent = s.i; d.querySelector('h2').textContent = s.h; d.querySelector('.tour-p').innerHTML = s.p;
    d.querySelectorAll('.tour-dots i').forEach((x, i) => x.classList.toggle('on', i === n));
    d.querySelector('[data-t=next]').textContent = n === STEPS.length - 1 ? "Let's go" : 'Next';
    d.querySelector('[data-t=skip]').hidden = n === STEPS.length - 1;
    d.querySelector('.dlg-body').classList.remove('tour-in'); void d.offsetWidth; d.querySelector('.dlg-body').classList.add('tour-in');
    setSec(s.sec); // show the section being described, behind the card
  };
  const done = () => {
    try { localStorage.setItem(key(), '1'); } catch {}
    d.close(); setSec('tasks');
    if (matchMedia('(pointer: fine)').matches) document.querySelector('#qaForm [name=q]')?.focus();
  };
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    if (b.dataset.t === 'skip' || n === STEPS.length - 1) return done();
    n++; draw();
  });
  d.addEventListener('cancel', () => { try { localStorage.setItem(key(), '1'); } catch {} });
  const open = () => { n = 0; draw(); if (!d.open) d.showModal(); };
  return {
    open,
    // Show once per account, only if it has no tasks yet and nothing else is on screen
    maybe() {
      let seen = false; try { seen = !!localStorage.getItem(key()); } catch {}
      if (seen || hasTasks() || document.querySelector('dialog[open], #splash') || document.body.dataset.auth !== 'in') return;
      open();
    },
  };
}
