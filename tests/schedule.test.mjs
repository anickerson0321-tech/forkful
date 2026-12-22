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
