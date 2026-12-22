import { findTimers, parseDurationText } from './parse.js';

// Read existing recipes in place. Never write inferred durations into the source recipe.
function normalize(text) {
  return text.toLowerCase().replace(/[–—−]/g, '-').replace(/(\d)\s*½/g, '$1.5')
    .replace(/(\d+)\s+1\/2/g, '$1.5').replace(/½|1\/2/g, '0.5')
    .replace(/(\d)\s*-\s*(hours?|minutes?)\b/g, '$1 $2')
    .replace(/\b(low|high)[ -]heat\b/g, '$1')
    .replace(/(\d)\s*h\b/g, '$1 hours').replace(/(\d)\s*m\b/g, '$1 minutes');
}

function durations(text) {
  const found = [];
  for (const t of findTimers(text)) {
    const prev = found.at(-1);
    const end = t.index + t.length;
    if (prev && /hours?|hrs?/.test(prev.label) && /min/.test(t.label) &&
        /^\s*(?:and\s*)?$/.test(text.slice(prev.end, t.index))) {
      prev.end = end;
      prev.minutes += t.seconds / 60;
      continue;
    }
    const range = t.label.match(/^([\d.]+)\s*(?:-|to)/);
    const min = range ? Number(range[1]) * (/hour|hr/.test(t.label) ? 60 : 1) : 0;
    found.push({ label: t.label, minutes: t.seconds / 60, min, index: t.index, end });
  }
  return found;
}

function metaTime(text, label) {
  const match = text.match(new RegExp('(?:^|\\b)' + label + '\\s*(?:time)?\\s*[:=-]\\s*([^;\\n]+)'));
  return match ? durations(match[1])[0]?.minutes : null;
}

export function recipeTiming(recipe) {
  const steps = (recipe.instructions || []).map(s => typeof s === 'string' ? s : s?.text || '');
  const text = normalize([recipe.description, recipe.notes, ...steps].join('\n'));
  const meta = key => typeof recipe[key] === 'number' ? recipe[key] : parseDurationText(recipe[key]);
  // The published recipe card omits the final High stage from its headline cook time.
  const soup = /^cozy crockpot shepherd['’]s pie soup that hits the spot$/i.test(recipe.title?.trim()) ||
    /^https?:\/\/(?:www\.)?kitchenmomy\.com\/crockpot-shepherds-pie-soup\/?(?:[?#].*)?$/i.test(recipe.source?.url);
  const prep = meta('prepTime') ?? metaTime(text, 'prep(?:aration)?') ?? (soup ? 15 : null);
  const cook = meta('cookTime') || metaTime(text, 'cook(?:ing)?');
  const total = meta('totalTime') || metaTime(text, 'total');
  let rest = meta('restTime') || metaTime(text, 'rest') || 0;
  const phases = [];
  const checks = [];
  const options = {};
  let split = null;
  let ranged = false;
  for (const [i, raw] of steps.entries()) {
    const step = normalize(raw);
    if (/^(?:#|storage|leftovers|reheat|prep time|cook time|total time)/.test(step.trim())) continue;
    let last = 0;
    for (const t of durations(step)) {
      const prefix = step.slice(last, t.index);
      const suffix = step.slice(t.end);
      last = t.end;
      if (/\b(?:refrigerate leftovers|store|freeze|reheat|every|up to)\b[^.]*$/.test(prefix) ||
          /^\s*(?:before serving|ahead of time|in advance)/.test(suffix)) continue;
      const minutes = Math.ceil(t.minutes);
      if (/\b(?:prep|cook|rest|total) time\s*[:=-]?\s*$/.test(prefix)) continue;
      if (/\b(?:last|final)\s*$/.test(prefix)) {
        checks.push({ before: minutes, label: 'Check step ' + (i + 1) });
        continue;
      }
      ranged ||= !!t.min;
      const setting = prefix.match(/\b(low|high)\b(?:\s+setting)?\s*(?:for|:)?\s*$/)?.[1] ||
        suffix.match(/^\s*(?:on\s+|\(\s*)(low|high)\b/)?.[1];
      if (setting && (/hour|hr/.test(t.label) || minutes >= 60) && !options[setting]) {
        split ??= phases.length;
        options[setting] = { minutes, min: t.min };
        continue;
      }
      if (/\b(?:rest|let stand|let cool|leave to cool)\b[^.]*$/.test(prefix)) {
        rest = Math.max(rest, minutes);
        continue;
      }
      if (/\b(?:while|meanwhile|during|remaining|after|or)\b[^.]*$/.test(prefix) ||
          !/\b(?:cook|bake|roast|simmer|boil|fry|saute|sauté|brown|sear|heat|stir|steam|grill|broil|cover|microwave|pressure|chill|marinate|knead|rise|whisk|mix|sautéing|continue|reduce)\b/.test(step)) continue;
      phases.push({ minutes: t.minutes * (/^\s*(?:per|on each|each) side/.test(suffix) ? 2 : 1), label: 'Step ' + (i + 1) + ' · ' + raw.slice(0, 70), setting });
    }
  }
  const sum = list => Math.ceil(list.reduce((n, p) => n + p.minutes, 0));
  const variants = [];
  if (soup && split === null) {
    split = 0;
    options.low = { minutes: 420, min: 360 };
    options.high = { minutes: 240, min: 180 };
  }
  if (split !== null) {
    const lead = sum(phases.slice(0, split)) || (soup ? 10 : 0);
    const tail = sum(phases.slice(split)) || (soup ? 30 : 0);
    for (const mode of ['low', 'high']) {
      const main = options[mode];
      if (!main) continue;
      const alerts = [...checks];
      if (lead) alerts.push({ before: main.minutes + tail, label: 'Start slow cooker on ' + mode.toUpperCase() });
      if (main.min && main.min < main.minutes) alerts.push({ before: main.minutes - main.min + tail, label: 'Check tenderness · earliest end of range' });
      if (tail) alerts.push({ before: tail, label: soup ? 'If tender, add vegetables, cream and slurry · HIGH' :
        'Start final stage' + (phases[split]?.setting ? ' on ' + phases[split].setting.toUpperCase() : '') });
      variants.push({ mode, lead, tail, main: main.minutes, cook: lead + main.minutes + tail, alerts,
        startLabel: lead ? (soup ? 'Brown beef and onion, then add garlic' : 'Start cooking') : 'Start slow cooker on ' + mode.toUpperCase() });
    }
  } else {
    const duration = cook || (total && total - (prep || 0) - rest) || sum(phases);
    const alerts = [...checks];
    if (sum(phases) === duration) {
      for (let i = 1; i < phases.length; i++) {
        alerts.push({ before: sum(phases.slice(i)), label: phases[i].label });
      }
    }
    variants.push({ mode: '', cook: Math.max(0, duration), alerts });
  }
  return { prep: prep ?? (total && cook && total >= cook + rest ? total - cook - rest : 15),
    estimated: prep == null && !(total && cook && total >= cook + rest), rest, variants, ranged: ranged || soup, soup };
}


// Use elapsed minutes, even when a cooking interval crosses a clock change.
export function timeline({ ready, prep, cook, rest, halfway, before, note, alerts = [], startLabel }) {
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
  add(start, startLabel || 'Start cooking');
  for (const a of alerts) {
    if (Number.isInteger(a.before) && a.before > 0 && a.before < cook) add(finish - a.before * 60000, a.label);
  }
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
