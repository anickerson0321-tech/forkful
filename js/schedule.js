// Use elapsed minutes, even when a cooking interval crosses a clock change.
export function timeline({ ready, prep, cook, rest, halfway, before, note }) {
  if (!Number.isSafeInteger(ready) || !Number.isFinite(new Date(ready).getTime())) return [];
  if (![prep, cook, rest, before].every(n => Number.isInteger(n) && n >= 0 && n <= 10080)
      || !cook || before >= cook) return [];
  const finish = ready - rest * 60000;
  const start = finish - cook * 60000;
  const events = new Map();
  function add(at, label) {
    events.set(at, events.has(at) ? events.get(at) + ' · ' + label : label);
  }
  if (prep) add(start - prep * 60000, 'Start prep');
  add(start, 'Start cooking');
  if (halfway && cook > 1) add(start + Math.floor(cook / 2) * 60000, 'Halfway check');
  if (before) add(finish - before * 60000, String(note || '').trim() || 'Check the dish');
  if (rest) add(finish, 'Finish cooking · start resting');
  add(ready, 'Planned serving time');
  return [...events].sort(([a], [b]) => a - b).map(([at, label]) => ({ at, label }));
}

export function dueEvent(plan, now) {
  if (!plan?.active) return null;
  return timeline(plan).filter(e => e.at > plan.last && e.at <= now).pop() || null;
}

export function calendar(plan, title, now = Date.now()) {
  const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const clean = s => s.replace(/[\r\n]+/g, ' ').replace(/[\\,;]/g, '\\$&');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Forkful//Ready by//EN'];
  for (const { at, label } of timeline(plan)) {
    if (at <= now) continue;
    const summary = clean(label + ' — ' + title);
    lines.push('BEGIN:VEVENT', 'UID:' + plan.id + '-' + at + '@forkful', 'DTSTAMP:' + stamp(now),
      'DTSTART:' + stamp(at), 'DURATION:PT1M', 'SUMMARY:' + summary,
      'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:' + summary,
      'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(line => new TextEncoder().encode(line).length <= 75 ? line : line.match(/.{1,18}/gu).join('\r\n ')).join('\r\n') + '\r\n';
}
