// Quick add: "math quiz fri 3pm" → { name, type, due, time, repeat, ... }
import { addD, ymd, mid, MONTHS } from './util.js';

const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WDRE = '(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)';
const MRE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const wd = w => WD.indexOf(w.slice(0, 3));
const mo = m => ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m.slice(0, 3));
export const TYPE_WORDS = {
  quiz: 'Quiz', quizzes: 'Quiz', exam: 'Exam', exams: 'Exam', test: 'Exam', midterm: 'Exam', midterms: 'Exam', finals: 'Exam',
  hw: 'Homework', homework: 'Homework', assignment: 'Homework', project: 'Project', activity: 'Activity', study: 'Study', review: 'Study',
  presentation: 'Presentation', defence: 'Defence', defense: 'Defence',
  workout: 'Workout', gym: 'Workout', exercise: 'Workout', jog: 'Workout', jogging: 'Workout', yoga: 'Workout', training: 'Workout',
  personal: 'Personal', chores: 'Personal', chore: 'Personal', laundry: 'Personal', errand: 'Personal', errands: 'Personal', groceries: 'Personal', shift: 'Personal', appointment: 'Personal',
  birthday: 'Birthday', bday: 'Birthday', holiday: 'Holiday',
};
const pad = n => String(n).padStart(2, '0');

export function parseQuick(input, today = mid(new Date())) {
  let s = ' ' + String(input || '').replace(/\s+/g, ' ').trim() + ' ';
  const out = { name: '', type: '', due: '', time: '', repeat: 'never', days: [], every: null, priority: '' };
  const take = (re, fn) => { const m = s.match(re); if (!m) return false; s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); fn(m); return true; };
  const date = d => { out.due = ymd(d); };
  const lead = '(?:(?:on|due|by|this)\\s+)?';

  // Priority: !high / !! , !incoming, !none
  take(/\s(!high|!!|!urgent)(?=\s)/i, () => (out.priority = 'high'))
    || take(/\s!(incoming|mid)(?=\s)/i, () => (out.priority = 'incoming'))
    || take(/\s!(none|low)(?=\s)/i, () => (out.priority = 'none'));

  // Repeats
  take(new RegExp(`\\s(?:every|each)\\s+${WDRE}((?:\\s*(?:,|and|&)\\s*${WDRE})*)(?=\\s)`, 'i'), m => {
    out.repeat = 'days'; out.days = [...new Set((m[0].match(new RegExp(WDRE, 'gi')) || []).map(w => wd(w.toLowerCase())))].sort();
  })
    || take(/\s(?:every\s+(\d{1,3})\s+days?)(?=\s)/i, m => { out.repeat = 'custom'; out.every = Math.min(365, Math.max(1, +m[1])); })
    || take(/\s(?:every\s*day|daily|everyday)(?=\s)/i, () => (out.repeat = 'daily'))
    || take(/\s(?:every\s+week|weekly)(?=\s)/i, () => (out.repeat = 'weekly'))
    || take(/\s(?:every\s+month|monthly)(?=\s)/i, () => (out.repeat = 'monthly'))
    || take(/\s(?:every\s+year|yearly|annually)(?=\s)/i, () => (out.repeat = 'yearly'));

  // Times: 3pm, 3:30 pm, 15:00, at 3, noon, midnight
  take(/\s(?:at\s+|@)?(\d{1,2})(?::(\d{2}))?\s?(am|pm|a|p)(?=\s)/i, m => {
    let h = +m[1] % 12; if (/p/i.test(m[3])) h += 12; if (+m[1] <= 12 && +(m[2] || 0) < 60) out.time = `${pad(h)}:${pad(m[2] || 0)}`;
  })
    || take(/\s(?:at\s+|@)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i, m => (out.time = `${pad(m[1])}:${m[2]}`))
    || take(/\s(?:at\s+)?noon(?=\s)/i, () => (out.time = '12:00'))
    || take(/\s(?:at\s+)?midnight(?=\s)/i, () => (out.time = '00:00'))
    || take(/\s(?:at|@)\s*(\d{1,2})(?=\s)/i, m => { const h = +m[1]; if (h >= 1 && h <= 12) out.time = `${pad(h < 8 ? h + 12 : h)}:00`; });

  // Evening words also set a time (8 PM) unless one was given
  if (/\s(?:tonight|mamayang\s+gabi)(?=\s)/i.test(s) && !out.time) out.time = '20:00';

  // Dates (English + Taglish: ngayon = today, mamaya = later today, bukas = tomorrow, kahapon = yesterday, makalawa = day after tomorrow)
  const future = d => (d < today ? new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()) : d);
  take(new RegExp(`\\s${lead}(\\d{4})-(\\d{2})-(\\d{2})(?=\\s)`, 'i'), m => date(new Date(+m[1], m[2] - 1, +m[3])))
    || take(new RegExp(`\\s${lead}${MRE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?=\\s)`, 'i'), m => {
      const d = new Date(m[3] ? +m[3] : today.getFullYear(), mo(m[1].toLowerCase()), +m[2]); date(m[3] ? d : future(d));
    })
    || take(new RegExp(`\\s${lead}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MRE}(?:,?\\s+(\\d{4}))?(?=\\s)`, 'i'), m => {
      const d = new Date(m[3] ? +m[3] : today.getFullYear(), mo(m[2].toLowerCase()), +m[1]); date(m[3] ? d : future(d));
    })
    || take(new RegExp(`\\s${lead}(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?(?=\\s)`, 'i'), m => {
      const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : today.getFullYear(), d = new Date(y, m[1] - 1, +m[2]);
      if (d.getMonth() === m[1] - 1) date(m[3] ? d : future(d));
    })
    || take(/\s(?:(?:the\s+)?day\s+after\s+(?:tomorrow|tmrw|tmr)|(?:sa\s+)?makalawa)(?=\s)/i, () => date(addD(today, 2)))
    || take(/\s(?:today|tonight|tdy|ngayon(?:g\s+araw)?|mamayang\s+gabi|mamaya)(?=\s)/i, () => date(today))
    || take(/\s(?:tomorrow|tmrw|tmr|tom|bukas)(?=\s)/i, () => date(addD(today, 1)))
    || take(/\s(?:yesterday|kahapon|yday)(?=\s)/i, () => date(addD(today, -1)))
    || take(/\s(?:in\s+(\d{1,3})\s+(day|days|week|weeks|wk|wks))(?=\s)/i, m => date(addD(today, +m[1] * (/^w/i.test(m[2]) ? 7 : 1))))
    || take(/\s(?:next\s+week)(?=\s)/i, () => date(addD(today, 7)))
    || take(new RegExp(`\\s${lead}(next\\s+)?${WDRE}(?=\\s)`, 'i'), m => {
      let n = (wd(m[2].toLowerCase()) - today.getDay() + 7) % 7;
      if (m[1] && n === 0) n = 7;
      date(addD(today, n));
    });
  if (out.repeat === 'days' && !out.due) { // start on the first matching day
    for (let i = 0; i < 7; i++) if (out.days.includes(addD(today, i).getDay())) { date(addD(today, i)); break; }
  }
  if (out.repeat !== 'never' && !out.due) out.due = ymd(today);
  if (out.time && !out.due) out.due = ymd(today);

  // Type: first matching word (kept in the name)
  for (const w of s.toLowerCase().match(/[a-z]+/g) || []) if (TYPE_WORDS[w]) { out.type = TYPE_WORDS[w]; break; }

  out.name = s.replace(/\s+/g, ' ').trim().replace(/\s+(?:on|at|by|due|for|every)$/i, '').replace(/^(?:on|at|by|due)\s+/i, '');
  out.name = out.name.charAt(0).toUpperCase() + out.name.slice(1);
  return out;
}

// Short labels for a preview line
export function quickBits(q) {
  const b = [];
  if (q.type) b.push(q.type);
  if (q.due) { const [y, m, d] = q.due.split('-').map(Number); b.push(`${MONTHS[m - 1].slice(0, 3)} ${d}${y !== new Date().getFullYear() ? ', ' + y : ''}`); }
  if (q.time) { const [h, mi] = q.time.split(':').map(Number); b.push(new Date(2000, 0, 1, h, mi).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })); }
  if (q.repeat !== 'never') b.push(q.repeat === 'days' ? 'Every ' + q.days.map(i => WD[i][0].toUpperCase() + WD[i].slice(1)).join(', ') : q.repeat === 'custom' ? `Every ${q.every} days` : q.repeat[0].toUpperCase() + q.repeat.slice(1));
  if (q.priority) b.push(q.priority === 'high' ? 'High' : q.priority === 'incoming' ? 'Incoming' : 'No priority');
  return b;
}
