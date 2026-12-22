import test from 'node:test';
import assert from 'node:assert/strict';
import { timeline, calendar, dueEvent } from '../js/schedule.js';

const ready = Date.parse('2026-12-23T01:00:00Z');
const plan = { id: 's1', ready, prep: 20, cook: 360, rest: 10, halfway: true, before: 30, note: 'Check potatoes' };

test('works back across midnight including prep, rest and two checks', () => {
  const steps = timeline(plan);
  assert.deepEqual(steps.map(e => (ready - e.at) / 60000), [390, 370, 190, 40, 10, 0]);
  assert.equal(steps[3].label, 'Check potatoes');
  assert.equal(new Date(steps[0].at).toISOString(), '2026-12-22T18:30:00.000Z');
});

test('missing timing and invalid checks never produce a guessed start', () => {
  for (const bad of [{ prep: null }, { cook: 0 }, { ready: NaN }, { before: 360 }, { rest: -1 }]) {
    assert.deepEqual(timeline({ ...plan, ...bad }), []);
  }
  const simple = timeline({ ...plan, prep: 0, rest: 0, before: 180 });
  assert.equal(simple.length, 3);
  assert.match(simple[1].label, /Halfway check · Check potatoes/);
});

test('only the latest due reminder fires, once, and cancellation suppresses it', () => {
  const p = { ...plan, last: 0, active: true };
  const now = ready - 39 * 60000;
  assert.equal(dueEvent(p, now).label, 'Check potatoes');
  assert.equal(dueEvent({ ...p, last: now }, now + 1000), null);
  assert.equal(dueEvent({ ...p, active: false }, now), null);
});

test('calendar includes future alarms with UTC timestamps and escaped titles', () => {
  const file = calendar(plan, 'Soup, stew\r\nBEGIN:BAD', ready - 60001).replace(/\r\n /g, '');
  assert.equal(file.match(/BEGIN:VEVENT/g).length, 1);
  assert.match(file, /DTSTART:20261223T010000Z/);
  assert.ok(file.includes('Soup\\, stew BEGIN:BAD'));
  assert.ok(file.includes('TRIGGER:PT0M'));
});
import { recipeTiming } from '../js/schedule.js';

test('reads alternative slow cooker ranges and keeps the finishing stage separate', () => {
  const recipe = { title: 'Stew', prepTime: 15, instructions: [
    'Brown meat for 7–9 minutes.', 'Stir in garlic for 30 seconds.',
    'Cook on low for 6–7 hours or high for 3–4 hours.', 'Add the cream.', 'Cook on high for 25-30 minutes.',
  ] };
  const { variants } = recipeTiming(recipe);
  assert.deepEqual(variants.map(v => [v.mode, v.cook]), [['low', 460], ['high', 280]]);
  const schedule = { ...plan, prep: 15, rest: 0, before: 0, halfway: false, ...variants[1] };
  const events = timeline(schedule);
  assert.deepEqual(events.map(e => (ready - e.at) / 60000), [295, 280, 270, 90, 30, 0]);
  assert.match(events[2].label, /HIGH/);
  assert.equal(recipe.cookTime, undefined);
});

test('old soup import without durations has a source-based fallback', () => {
  const timing = recipeTiming({ title: 'Cozy Crockpot Shepherd’s Pie Soup That Hits the Spot' });
  assert.equal(timing.prep, 15);
  assert.equal(timing.estimated, false);
  assert.equal(timing.variants[1].cook, 280);
});

test('reads timing labels, multiple stages and rest, skipping storage', () => {
  const result = recipeTiming({ notes: 'Prep time: 12 minutes', instructions: [
    'Sear 2 minutes per side.', 'Roast for 1 hour and 10 minutes.', 'Let rest for 5 minutes.', 'Store for 24 hours.',
  ] });
  assert.equal(result.prep, 12);
  assert.equal(result.rest, 5);
  assert.equal(result.variants[0].cook, 74);
  assert.equal(result.variants[0].alerts[0].before, 70);
});

test('prefers normal recipe timing over incidental mentions and labels missing prep', () => {
  const result = recipeTiming({ cookTime: 40, instructions: ['Stir every 5 minutes.'] });
  assert.equal(result.estimated, true);
  assert.equal(result.variants[0].cook, 40);
  assert.equal(recipeTiming({ instructions: ['Cook until tender.'] }).variants[0].cook, 0);
  assert.equal(recipeTiming({ totalTime: 45, cookTime: 30 }).prep, 15);
});

test('time-first alternatives and last-minute additions', () => {
  const result = recipeTiming({ instructions: ['Cook 8 hours on low or 4 hours on high.', 'Add peas during the last 20 minutes.'] });
  assert.deepEqual(result.variants.map(v => v.cook), [480, 240]);
  assert.equal(result.variants[1].alerts[0].before, 20);
});
