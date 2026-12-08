import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../app/logic.js';
import { badges } from '../app/badges.js';

const plan = JSON.parse(readFileSync(new URL('../app/plan.json', import.meta.url)));
const settings = { startDate: '2026-10-01', golfFrom: null };
const empty = () => ({ version: 1, settings, days: {}, sessions: {} });
const goblet = plan.sessions.A.exercises.find((e) => e.id === 'goblet_squat');

test('weeks run Thursday to Wednesday from a Thursday start', () => {
  assert.equal(L.weekOf('2026-10-01', settings.startDate), 1);
  assert.equal(L.weekOf('2026-10-07', settings.startDate), 1);
  assert.equal(L.weekOf('2026-10-08', settings.startDate), 2);
  assert.equal(L.weekOf('2026-11-05', settings.startDate), 6);
  assert.equal(L.weekOf('2026-12-23', settings.startDate), 12);
  assert.equal(L.weekOf('2026-09-30', settings.startDate), 0);
});

test('week numbers ignore the clock change on 25 Oct', () => {
  assert.equal(L.weekOf('2026-10-21', settings.startDate), 3);
  assert.equal(L.weekOf('2026-10-25', settings.startDate), 4);
  assert.equal(L.weekOf('2026-10-28', settings.startDate), 4);
  assert.equal(L.weekOf('2026-10-29', settings.startDate), 5);
});

test('Monday A, Wednesday B, Friday C, nothing on rest days', () => {
  assert.equal(L.scheduledSession('2026-10-01', plan, settings), null);
  assert.equal(L.scheduledSession('2026-10-02', plan, settings), 'C');
  assert.equal(L.scheduledSession('2026-10-05', plan, settings), 'A');
  assert.equal(L.scheduledSession('2026-10-06', plan, settings), null);
  assert.equal(L.scheduledSession('2026-10-07', plan, settings), 'B');
  assert.equal(L.scheduledSession('2026-10-09', plan, settings), 'C');
  assert.equal(L.scheduledSession('2026-10-10', plan, settings), null);
});

test('the retest is the last session of week 12 and nothing comes after', () => {
  assert.equal(L.scheduledSession('2026-12-17', plan, settings), 'B');
  assert.equal(L.scheduledSession('2026-12-19', plan, settings), 'C');
  assert.equal(L.scheduledSession('2026-12-22', plan, settings), 'R');
  assert.equal(L.scheduledSession('2026-12-23', plan, settings), null);
  assert.equal(L.scheduledSession('2026-12-26', plan, settings), null);
});

test('a Monday start puts the retest on the last lift day of week 12', () => {
  assert.equal(L.scheduledSession('2026-12-26', plan, { ...settings, startDate: '2026-10-05' }), 'R');
});

test('golf mode keeps A and B only, from its start date', () => {
  const golf = { ...settings, golfFrom: '2026-11-16' };
  assert.equal(L.scheduledSession('2026-11-14', { ...plan, moves: [] }, golf), 'C'); // Sat, before golf mode
  assert.equal(L.scheduledSession('2026-11-17', plan, golf), 'A');   // Tue
  assert.equal(L.scheduledSession('2026-11-19', plan, golf), 'B');   // Thu
  assert.equal(L.scheduledSession('2026-11-21', plan, golf), null);  // Sat, golf day
  assert.equal(L.sessionTarget(7, plan, golf), 3);
  assert.equal(L.sessionTarget(8, plan, golf), 2);
});

test('sets: 2 in week 1, 3 normally, 2 on deloads, 2 in golf mode', () => {
  assert.equal(L.setsFor(goblet, 1, plan, false), 2);
  assert.equal(L.setsFor(goblet, 3, plan, false), 3);
  assert.equal(L.setsFor(goblet, 6, plan, false), 2);
  assert.equal(L.setsFor(goblet, 12, plan, false), 2);
  assert.equal(L.setsFor(goblet, 8, plan, true), 2);
});

test('upper body priority lifts get a 4th set in weeks 7 to 11 only', () => {
  const press = plan.sessions.A.exercises.find((e) => e.id === 'floor_press');
  assert.equal(L.setsFor(press, 6, plan, false), 2);
  assert.equal(L.setsFor(press, 7, plan, false), 4);
  assert.equal(L.setsFor(press, 10, plan, false), 4);
  assert.equal(L.setsFor(press, 11, { ...plan, deloadWeeks: [6, 12] }, false), 4);
  assert.equal(L.setsFor(press, 11, plan, false), 2); // week 11 became a deload, 8 Dec (burnt out)
  assert.equal(L.setsFor(press, 12, plan, false), 2);
  assert.equal(L.setsFor(press, 8, plan, true), 2);
  assert.equal(L.setsFor(goblet, 8, plan, false), 3);
});

test('add weight only when every set hits the top of the range', () => {
  assert.equal(L.progressionCall(goblet, [{ w: 12, r: 12 }, { w: 12, r: 12 }, { w: 12, r: 12 }], 3), 'up');
  assert.equal(L.progressionCall(goblet, [{ w: 12, r: 12 }, { w: 12, r: 11 }, { w: 12, r: 12 }], 3), 'hold');
  assert.equal(L.progressionCall(goblet, [{ w: 12, r: 12 }, { w: 12, r: 12 }], 3), 'incomplete');
});

test('streak counts back from yesterday when today is not ticked yet', () => {
  const done = new Set(['2026-10-05', '2026-10-06', '2026-10-07']);
  const s = L.streak((d) => done.has(d), '2026-10-08', '2026-10-05');
  assert.deepEqual(s, { current: 3, best: 3 });
  const broken = L.streak((d) => done.has(d), '2026-10-10', '2026-10-05');
  assert.deepEqual(broken, { current: 0, best: 3 });
});

test('sleep hours cross midnight', () => {
  assert.equal(L.sleepHours('23:30', '06:15'), 6.75);
  assert.equal(L.sleepHours('00:30', '07:30'), 7);
  assert.equal(L.sleepHours('', '07:30'), null);
});

test('gym check needs 20 kg, 12 reps on every set and 2+ in reserve', () => {
  const at20 = [{ w: 20, r: 12 }, { w: 20, r: 12 }, { w: 20, r: 12 }];
  const state = {
    ...empty(),
    sessions: {
      '2026-11-02': { letter: 'A', sets: { goblet_squat: at20, db_rdl: at20 }, reserve: { goblet_squat: true, db_rdl: false } },
    },
  };
  const g = L.gymStatus(state, plan);
  assert.equal(g.find((x) => x.id === 'goblet_squat').ready, true);
  assert.equal(g.find((x) => x.id === 'db_rdl').ready, false);
});

test('weight increases are counted per exercise', () => {
  const state = {
    ...empty(),
    sessions: {
      '2026-10-05': { letter: 'A', sets: { goblet_squat: [{ w: 12, r: 12 }] } },
      '2026-10-12': { letter: 'A', sets: { goblet_squat: [{ w: 14, r: 10 }] } },
      '2026-10-19': { letter: 'A', sets: { goblet_squat: [{ w: 14, r: 12 }] } },
    },
  };
  assert.equal(L.countWeightIncreases(state, plan), 1);
});

test('badges unlock from data and show progress when locked', () => {
  const state = { ...empty(), sessions: { '2026-10-05': { letter: 'A', done: true, sets: {} } } };
  const list = badges(state, plan, '2026-10-06');
  assert.equal(list.find((b) => b.id === 'first').earned, true);
  const all = list.find((b) => b.id === 'all_sessions');
  assert.equal(all.earned, false);
  assert.equal(all.cur, 1);
});

test('at the 20 kg limit the call switches to reps, sets or slower lowering', () => {
  assert.equal(L.upMessage(goblet, 18, 20), 'Add 1 to 2.5 kg next time');
  assert.match(L.upMessage(goblet, 20, 20), /^At 20 kg: add a rep/);
});

test('pain flag blocks the gym check and shows up in recent pain', () => {
  const at20 = [{ w: 20, r: 12 }, { w: 20, r: 12 }, { w: 20, r: 12 }];
  const state = {
    ...empty(),
    sessions: {
      '2026-11-02': { letter: 'A', sets: { goblet_squat: at20 }, reserve: { goblet_squat: true }, pain: { goblet_squat: true } },
    },
  };
  assert.equal(L.gymStatus(state, plan).find((x) => x.id === 'goblet_squat').ready, false);
  assert.deepEqual(L.recentPain(state, '2026-11-05'), [{ date: '2026-11-02', exId: 'goblet_squat' }]);
  assert.deepEqual(L.recentPain(state, '2026-11-30'), []);
});

test('every exercise and warm-up item has written steps', () => {
  const keys = [
    ...Object.values(plan.sessions).flatMap((s) => s.exercises.map((e) => e.how || e.id)),
    ...plan.warmup.map((w) => w.how),
  ];
  for (const k of keys) {
    assert.ok(plan.howTo[k]?.steps?.length >= 3, `missing steps for ${k}`);
  }
});

const pushUp = plan.sessions.C.exercises.find((e) => e.id === 'push_up');
const withHistory = (sessions, extra = {}) => ({ ...empty(), settings: { ...settings, ...extra }, sessions });

test('suggestion: beat last time by one rep a set at the same weight', () => {
  const st = withHistory({ '2026-10-05': { letter: 'A', sets: { goblet_squat: [{ w: 12, r: 10 }, { w: 12, r: 9 }, { w: 12, r: 12 }] } } });
  const s = L.suggestFor(st, plan, goblet, '2026-10-12');
  assert.equal(s.w, 12);
  assert.deepEqual(s.reps, [11, 10, 12]);
});

test('suggestion: top of range on every set adds the jump and drops to the bottom of the range', () => {
  const st = withHistory({ '2026-10-05': { letter: 'A', sets: { goblet_squat: [{ w: 12, r: 12 }, { w: 12, r: 12 }] } } }, { jumpKg: 2.5 });
  const s = L.suggestFor(st, plan, goblet, '2026-10-12');
  assert.equal(s.w, 14.5);
  assert.deepEqual(s.reps, [8, 8, 8]);
});

test('suggestion: never above 20 kg, adds reps instead', () => {
  const st = withHistory({ '2026-10-05': { letter: 'A', sets: { goblet_squat: [{ w: 20, r: 12 }, { w: 20, r: 12 }, { w: 20, r: 12 }] } } });
  const s = L.suggestFor(st, plan, goblet, '2026-10-12');
  assert.equal(s.w, 20);
  assert.deepEqual(s.reps, [13, 13, 13]);
});

test('suggestion: bodyweight exercises get reps only', () => {
  const st = withHistory({ '2026-10-02': { letter: 'C', sets: { push_up: [{ r: 8 }, { r: 7 }] } } });
  const s = L.suggestFor(st, plan, pushUp, '2026-10-09');
  assert.equal(s.w, null);
  assert.deepEqual(s.reps, [9, 8, 8]);
});

test('suggestion: pain or deload means no push', () => {
  const pain = withHistory({ '2026-10-05': { letter: 'A', sets: { goblet_squat: [{ w: 12, r: 12 }, { w: 12, r: 12 }] }, pain: { goblet_squat: true } } });
  assert.equal(L.suggestFor(pain, plan, goblet, '2026-10-12').w, 12);
  const deload = withHistory({ '2026-11-02': { letter: 'A', sets: { goblet_squat: [{ w: 16, r: 12 }, { w: 16, r: 12 }, { w: 16, r: 12 }] } } });
  const s = L.suggestFor(deload, plan, goblet, '2026-11-09');
  assert.equal(s.w, 16);
  assert.deepEqual(s.reps, [8, 8]);
});

test('suggestion: first time gives guidance, no numbers', () => {
  const s = L.suggestFor(empty(), plan, goblet, '2026-10-05');
  assert.equal(s.w, null);
  assert.deepEqual(s.reps, []);
});

test('time steps wrap round midnight', () => {
  assert.equal(L.addMinutes('23:45', 15), '00:00');
  assert.equal(L.addMinutes('00:00', -15), '23:45');
  assert.equal(L.addMinutes('06:15', 15), '06:30');
});

test('merge keeps the most recently edited version of each day and session', async () => {
  const { mergeStates } = await import('../app/store.js');
  const phone = { version: 1, settings: { startDate: '2026-10-01', _t: 1 },
    days: { '2026-10-06': { habits: { physio_am: true }, _t: 50 } }, sessions: {} };
  const cloud = { version: 1, settings: { startDate: '2026-10-01', golfFrom: '2026-11-16', _t: 9 },
    days: { '2026-10-02': { habits: { physio_am: true }, _t: 10 }, '2026-10-06': { habits: {}, _t: 5 } },
    sessions: { '2026-10-02': { letter: 'C', done: true, _t: 10 } } };
  const m = mergeStates(phone, cloud);
  assert.equal(m.settings.golfFrom, '2026-11-16');
  assert.equal(m.days['2026-10-06'].habits.physio_am, true);
  assert.ok(m.days['2026-10-02']);
  assert.equal(m.sessions['2026-10-02'].letter, 'C');
});

test('a fresh install merged with the cloud loses nothing', async () => {
  const { mergeStates, emptyState } = await import('../app/store.js');
  const cloud = { ...emptyState(plan), days: { '2026-10-02': { habits: { physio_am: true }, _t: 10 } } };
  const m = mergeStates(emptyState(plan), cloud);
  assert.deepEqual(Object.keys(m.days), ['2026-10-02']);
});

test('fresh install does not overwrite cloud settings saved before edit times existed', async () => {
  const { mergeStates, emptyState } = await import('../app/store.js');
  const cloud = { ...emptyState(plan), settings: { startDate: '2026-10-01', golfFrom: null, jumpKg: 2.5 } };
  assert.equal(mergeStates(emptyState(plan), cloud).settings.jumpKg, 2.5);
});

test('same day edited on both copies keeps ticks from both, newer wins on clashes', async () => {
  const { mergeStates, emptyState } = await import('../app/store.js');
  const cloud = { ...emptyState(plan), days: { '2026-10-06': { habits: { physio_am: true, app_cap: true }, asleep: '23:30', wake: '07:30', _t: 10 } } };
  const phone = { ...emptyState(plan), days: { '2026-10-06': { habits: { physio_pm: true, app_cap: false }, _t: 20 } } };
  const d = mergeStates(phone, cloud).days['2026-10-06'];
  assert.deepEqual(d.habits, { physio_am: true, app_cap: false, physio_pm: true });
  assert.equal(d.asleep, '23:30');
});

test('another activity in place of a session counts, mobility is a daily habit', () => {
  const st = { ...empty(), sessions: { '2026-10-14': { letter: 'X', activity: 'Climbing', done: true } },
    days: { '2026-10-14': { habits: { mobility: true } } } };
  assert.equal(L.sessionsDoneInWeek(st, 2, settings), 1);
  assert.equal(L.habitStreak(st, 'mobility', '2026-10-14', settings.startDate).current, 1);
  const undone = { ...st, sessions: { '2026-10-14': { letter: null, activity: null, done: false } } };
  assert.equal(L.sessionsDoneInWeek(undone, 2, settings), 0);
});

test('old mobility sessions move onto the day as a habit', async () => {
  const { validate } = await import('../app/store.js');
  const v = validate({ version: 1, settings: {}, days: {}, sessions: {
    '2026-10-11': { letter: 'M', done: true, ticks: { mob_90_90: true } },
    '2026-10-12': { letter: 'A', done: true } } }, plan);
  assert.equal(v.days['2026-10-11'].habits.mobility, true);
  assert.equal(v.days['2026-10-11'].mobTicks.mob_90_90, true);
  assert.deepEqual(Object.keys(v.sessions), ['2026-10-12']);
});

test('every mobility drill has steps', () => {
  for (const ex of plan.sessions.M.exercises) assert.ok(plan.howTo[ex.id]?.steps?.length >= 3, ex.id);
});

test('each mobility drill says which screen result it targets and has an easier version', () => {
  for (const ex of plan.sessions.M.exercises) {
    assert.ok(ex.why?.length > 20, `${ex.id} why`);
    assert.ok(ex.easier?.length > 10, `${ex.id} easier`);
  }
});

test('free moment version is short, and every item has steps and a reason', () => {
  const { quick } = plan.sessions.M;
  assert.ok(quick.items.length >= 3 && quick.items.length <= 5);
  for (const q of quick.items) {
    assert.ok(plan.howTo[q.id]?.steps?.length >= 3, q.id);
    assert.ok(q.why?.length > 20, `${q.id} why`);
  }
});

test('golf warm-up items have steps and a reason, and the screen has a retest date', () => {
  const { warmup, screen } = plan.sessions.M;
  assert.ok(warmup.items.length >= 4 && warmup.items.length <= 6);
  for (const w of warmup.items) {
    assert.ok(plan.howTo[w.id]?.steps?.length >= 3, w.id);
    assert.ok(w.why?.length > 20, `${w.id} why`);
  }
  assert.equal(screen.baseline.length, 5);
  assert.ok(screen.retest > screen.date);
});

test('mobility is only due on non-gym days, and gym days do not break its streak', () => {
  const mob = plan.habits.find((h) => h.id === 'mobility');
  assert.equal(L.habitDue(mob, '2026-10-12', plan, settings), false); // Monday, Session A
  assert.equal(L.habitDue(mob, '2026-10-13', plan, settings), true);  // Tuesday
  const st = { ...empty(), days: {
    '2026-10-10': { habits: { mobility: true } }, '2026-10-11': { habits: { mobility: true } },
    '2026-10-13': { habits: { mobility: true } }, '2026-10-15': { habits: { mobility: true } } } };
  assert.deepEqual(L.habitStreak(st, 'mobility', '2026-10-16', settings.startDate, plan), { current: 4, best: 4 });
});

test('reading habits sit in the morning check-in, after the screen cap', () => {
  const morning = plan.habits.filter((h) => h.when === 'morning').map((h) => h.id);
  assert.deepEqual(morning.slice(-3), ['app_cap', 'read_book', 'read_article']);
});

test('day score only counts habits due that day', () => {
  const ids = plan.habits.filter((h) => h.id !== 'mobility').map((h) => h.id);
  const st = { ...empty(), days: { '2026-10-12': { habits: Object.fromEntries(ids.map((id) => [id, true])) } } };
  assert.equal(L.dayScore(st, '2026-10-12', plan), 1);
});

test('from 19 Oct lifting moves to Tue, Thu, Sat; earlier weeks keep Mon, Wed, Fri', () => {
  assert.equal(L.scheduledSession('2026-10-16', plan, settings), 'C');   // Fri, old schedule
  assert.equal(L.scheduledSession('2026-10-19', plan, settings), null);  // Mon, now an office rest day
  assert.equal(L.scheduledSession('2026-10-20', plan, settings), 'A');   // Tue
  assert.equal(L.scheduledSession('2026-10-21', plan, settings), null);  // Wed
  assert.equal(L.scheduledSession('2026-10-22', plan, settings), 'B');   // Thu
  assert.equal(L.scheduledSession('2026-10-24', plan, settings), 'C');   // Sat
  assert.equal(L.sessionTarget(3, plan, settings), 2);                   // week 3: Fri C + Tue A
  assert.equal(L.sessionTarget(4, plan, settings), 3);
});

test('retest is still the last session of week 12 on the new days', () => {
  assert.equal(L.scheduledSession('2026-12-19', plan, settings), 'C');
  assert.equal(L.scheduledSession('2026-12-22', plan, settings), 'R');
});

test('mobility moves to the new non-gym days', () => {
  const mob = plan.habits.find((h) => h.id === 'mobility');
  assert.equal(L.habitDue(mob, '2026-10-19', plan, settings), true);   // Mon
  assert.equal(L.habitDue(mob, '2026-10-20', plan, settings), false);  // Tue, Session A
});

test('the full block badge counts the planned sessions, less cancelled ones', () => {
  const b = badges(empty(), plan, '2026-10-20').find((x) => x.id === 'all_sessions');
  assert.equal(b.target, 34); // 35 planned, Tue 8 Dec cancelled as a rest date
});

test('a one-off move shifts a session to another day', async () => {
  const { scheduledSession } = await import('../app/logic.js');
  const base = { ...plan, moves: [] };
  const moved = { ...plan, moves: [{ from: '2026-10-31', to: '2026-11-01' }] };
  const settings = { startDate: '2026-10-01' };
  assert.equal(scheduledSession('2026-10-31', base, settings), 'C');
  assert.equal(scheduledSession('2026-10-31', moved, settings), null);
  assert.equal(scheduledSession('2026-11-01', moved, settings), 'C');
  assert.equal(scheduledSession('2026-11-03', moved, settings), 'A');
});

test('core circuit is due on non-gym days from its start date only', async () => {
  const { habitDue } = await import('../app/logic.js');
  const core = plan.habits.find((h) => h.id === 'core');
  const settings = { startDate: '2026-10-01' };
  assert.ok(core, 'core habit exists');
  assert.equal(habitDue(core, '2026-11-04', plan, settings), false); // before it started
  assert.equal(habitDue(core, '2026-11-09', plan, settings), true);  // Monday, non-gym
  assert.equal(habitDue(core, '2026-11-10', plan, settings), false); // Tuesday, Session A
});

test('core level moves to 2 after 6 circuits before that day', async () => {
  const { coreLevel } = await import('../app/logic.js');
  const days = {};
  ['2026-11-09', '2026-11-11', '2026-11-13', '2026-11-15', '2026-11-16'].forEach((d) => { days[d] = { habits: { core: true } }; });
  const state = { days };
  assert.equal(coreLevel(state, '2026-11-18', plan), 1);
  state.days['2026-11-18'] = { habits: { core: true } };
  assert.equal(coreLevel(state, '2026-11-18', plan), 1); // today's own circuit doesn't count
  assert.equal(coreLevel(state, '2026-11-20', plan), 2);
});

test('core weight suggestion starts light and goes up after 2 circuits at a weight', async () => {
  const { coreLoadFor } = await import('../app/logic.js');
  const chop = plan.sessions.K.exercises.find((x) => x.id === 'core_chop');
  const day = (kg) => ({ habits: { core: true }, coreLoad: { core_chop: kg } });
  const state = { days: { '2026-11-09': { habits: { core: true } } } };
  assert.equal(coreLoadFor(state, plan, chop, '2026-11-11').kg, 4);
  state.days['2026-11-11'] = day(4);
  assert.equal(coreLoadFor(state, plan, chop, '2026-11-13').kg, 4);
  state.days['2026-11-13'] = day(4);
  assert.equal(coreLoadFor(state, plan, chop, '2026-11-15').kg, 5);
  state.days['2026-11-15'] = { habits: { core: false }, coreLoad: { core_chop: 5 } }; // not finished, ignored
  assert.equal(coreLoadFor(state, plan, chop, '2026-11-16').kg, 5);
});

test('Fridays from 13 Nov and days a session moved away from are rest days', async () => {
  const { habitDue, scheduledSession } = await import('../app/logic.js');
  const mob = plan.habits.find((h) => h.id === 'mobility');
  const core = plan.habits.find((h) => h.id === 'core');
  const physio = plan.habits.find((h) => h.id === 'physio_am');
  const settings = { startDate: '2026-10-01' };
  assert.equal(habitDue(mob, '2026-11-06', plan, settings), true);   // Friday before the change
  assert.equal(habitDue(mob, '2026-11-20', plan, settings), false);  // Friday rest day
  assert.equal(habitDue(core, '2026-11-20', plan, settings), false);
  assert.equal(habitDue(physio, '2026-11-20', plan, settings), true); // physio still daily
  assert.equal(habitDue(mob, '2026-11-14', plan, settings), false);  // Sat 14 Nov, session moved away (golf)
  assert.equal(scheduledSession('2026-11-15', plan, settings), 'C');
  assert.equal(habitDue(mob, '2026-11-16', plan, settings), true);   // Monday as normal
  assert.equal(habitDue(mob, '2026-11-22', plan, settings), false);  // one-off rest date, wiped after a big Saturday
  assert.equal(habitDue(core, '2026-11-22', plan, settings), false);
  assert.equal(scheduledSession('2026-12-08', plan, settings), null); // rest date cancels a lift day too
});
