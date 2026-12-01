// Today, Session and Settings screens. Each view returns { title, sub, nav, body } as HTML strings.
import {
  addDays, dayOfWeek, habitStreak, habitsDueOn, isDeload, isGolfMode, lastPerformance, parseIso, phaseFor,
  progressionCall, scheduledSession, sessionIsDone, setsFor, sleepHours, suggestFor, topWeight, upMessage, weekOf,
  isWeekend, coreExercises, coreLevel, coreLoadFor,
} from './logic.js';

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fmtDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return parseIso(iso).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });
}

export function weekLabel(iso, plan, settings) {
  const w = weekOf(iso, settings.startDate);
  if (w < 1) return `Plan starts ${fmtDate(settings.startDate)}`;
  if (w > plan.weeks) return 'Plan finished';
  const phase = phaseFor(w, plan);
  return `Week ${w} of ${plan.weeks}, ${phase ? phase.name : ''}${isGolfMode(iso, settings) ? ', golf mode' : ''}`;
}

function streakText(n) {
  return n ? `<span class="streak">${n} day${n === 1 ? '' : 's'}</span>` : '<span class="streak zero">0</span>';
}

export function habitRow(habit, pressed, streakNow) {
  return `<button class="habit" data-habit="${habit.id}" aria-pressed="${pressed}">
    <span class="tick" aria-hidden="true"></span>
    <span class="label">${esc(habit.label)}${habit.hint ? `<span class="hint">${esc(habit.hint)}</span>` : ''}</span>
    ${streakText(streakNow)}
  </button>`;
}

// Default sleep times: your last logged value, else the plan's usual times for that weekday.
export function sleepDefaults(plan, state, date) {
  const before = Object.keys(state.days).filter((d) => d < date).sort().reverse();
  const lastAsleep = before.map((d) => state.days[d].asleep).find(Boolean);
  const sameDay = before.filter((d) => dayOfWeek(d) === dayOfWeek(date)).map((d) => state.days[d].wake).find(Boolean);
  return { asleep: lastAsleep || '23:15', wake: sameDay || plan.wakeDefaults[String(dayOfWeek(date))] };
}

function stepper(field, label, value, logged) {
  return `<div class="stepper${logged ? ' logged' : ''}"><span class="lbl">${label}</span>
    <button class="step" data-action="t-step" data-field="${field}" data-d="-15" aria-label="${label} 15 minutes earlier">−</button>
    <b class="num">${value}</b>
    <button class="step" data-action="t-step" data-field="${field}" data-d="15" aria-label="${label} 15 minutes later">+</button></div>`;
}

function activityCard(day) {
  const list = day.activities || [];
  const chips = list.map((a, i) => `<button class="chip act" data-action="remove-activity" data-i="${i}" aria-label="Remove ${esc(a)}">${esc(a)} ×</button>`).join('');
  return `<section class="card"><h2>Other activity</h2>
    <div class="chips act-row">${chips}<button class="chip add" data-action="add-activity">+ Log activity</button></div>
    ${list.length ? '' : '<p class="fine">Golf, a walk, climbing: anything extra you did today.</p>'}
  </section>`;
}

export function todayView({ plan, state, date, today, cloud }) {
  const s = state.settings;
  const day = state.days[date] || {};
  const week = weekOf(date, s.startDate);
  const loggedLetter = state.sessions[date]?.letter;
  const letter = (loggedLetter !== 'X' && loggedLetter) || scheduledSession(date, plan, s);
  const hours = sleepHours(day.asleep, day.wake);
  const logged = hours !== null;
  const defaults = sleepDefaults(plan, state, date);
  const defaultHours = sleepHours(day.asleep || defaults.asleep, day.wake || defaults.wake) ?? 0;
  const isToday = date === today;
  const rows = (when) => plan.habits.filter((h) => h.when === when)
    .map((h) => habitRow(h, Boolean(day.habits?.[h.id]), habitStreak(state, h.id, today, s.startDate, plan).current)).join('');
  const dueToday = habitsDueOn(date, plan, s);
  const doneCount = dueToday.filter((h) => day.habits?.[h.id]).length;
  const weighDay = plan.calendar.weighInDays.includes(dayOfWeek(date));

  let banner = cloud.signedIn ? '' : '<button class="banner blue banner-btn" data-action="go-settings">Turn on cloud backup so you never lose your streaks ›</button>';
  if (isDeload(week, plan)) banner += `<div class="banner">Deload week: half the sets, same weights.</div>`;
  if (scheduledSession(date, plan, s) === 'R') banner += `<div class="banner">Retest day. Max push ups, goblet squat reps, single arm row reps.</div>`;

  let lift = '';
  const mobDone = Boolean(day.habits?.mobility);
  const mobDue = habitsDueOn(date, plan, s).some((h) => h.id === 'mobility');
  const mobility = !mobDue && !mobDone ? '' : `<button class="lift mob${mobDone ? ' done' : ''}" data-action="open-mobility" style="border:0;width:100%;text-align:left;cursor:pointer">
      <span class="letter">M</span>
      <span class="meta"><b>${mobDone ? 'Golf mobility done' : 'Golf mobility, 20 min'}</b><span>Hip turn, not sway. ${habitStreak(state, 'mobility', today, s.startDate, plan).current} in a row</span></span>
      <span aria-hidden="true" style="font-size:22px">›</span>
    </button>`;
  const coreDone = Boolean(day.habits?.core);
  const coreDue = habitsDueOn(date, plan, s).some((h) => h.id === 'core');
  const core = !coreDue && !coreDone ? '' : `<button class="lift mob${coreDone ? ' done' : ''}" data-action="open-core" style="border:0;width:100%;text-align:left;cursor:pointer">
      <span class="letter">K</span>
      <span class="meta"><b>${coreDone ? 'Core circuit done' : 'Core circuit, 15 min'}</b><span>Level ${coreLevel(state, date, plan)}. ${habitStreak(state, 'core', today, s.startDate, plan).current} in a row</span></span>
      <span aria-hidden="true" style="font-size:22px">›</span>
    </button>`;
  if (loggedLetter === 'X') {
    lift = `<button class="lift done" data-action="open-session" style="border:0;width:100%;text-align:left;cursor:pointer">
      <span class="letter">${esc(state.sessions[date].activity.charAt(0).toUpperCase())}</span>
      <span class="meta"><b>${esc(state.sessions[date].activity)} done</b><span>Counts as today's session</span></span>
      <span aria-hidden="true" style="font-size:22px">›</span>
    </button>`;
  } else if (letter) {
    const title = plan.sessions[letter].title;
    const done = sessionIsDone(state.sessions[date]);
    lift = `<button class="lift${done ? ' done' : ''}" data-action="open-session" style="border:0;width:100%;text-align:left;cursor:pointer">
      <span class="letter">${letter}</span>
      <span class="meta"><b>${done ? 'Session done' : `Session ${letter} today`}</b><span>${esc(title)}</span></span>
      <span aria-hidden="true" style="font-size:22px">›</span>
    </button>`;
  }

  const body = `${banner}
    <section class="card" aria-labelledby="checkin-h">
      <h2 id="checkin-h">Morning check-in</h2>
      ${stepper('asleep', 'Fell asleep', day.asleep || defaults.asleep, logged)}
      ${stepper('wake', 'Woke up', day.wake || defaults.wake, logged)}
      <p class="sleep-note">${logged ? `<b class="num">${hours.toFixed(1)} h</b> asleep. Use − and + to adjust.` : `<button class="btn red" data-action="log-sleep">Log ${defaultHours.toFixed(1)} h sleep</button> Adjust first with − and + if needed.`}</p>
      <label class="field weight-field">Weight kg${weighDay ? ', weigh-in day' : ''}<input type="text" inputmode="decimal" data-field="weight" placeholder="${weighDay ? 'weigh in' : 'optional'}" value="${esc(day.weight)}"></label>
      ${rows('morning')}
    </section>
    ${lift}
    ${mobility}
    ${core}
    ${activityCard(day)}
    <section class="card" aria-labelledby="physio-h">
      <h2 id="physio-h">Physio</h2>
      ${rows('day')}
    </section>
    <p class="fine" style="text-align:center"><span class="num">${doneCount} of ${dueToday.length}</span> done ${isToday ? 'today' : 'this day'}${isToday ? '' : `. <button class="small-btn" data-action="go-today">Back to today</button>`}</p>`;

  return {
    title: isToday ? 'Today' : fmtDate(date),
    sub: `${isToday ? `${fmtDate(date)}. ` : ''}${weekLabel(date, plan, s)}`,
    nav: ['day-prev', 'day-next'],
    body,
  };
}

const YOUTUBE = 'https://www.youtube.com/results?search_query=';

// Written steps plus a YouTube search. Physio exercises have no video: the physio sheet photos are the reference.
export function howToHtml(plan, key, label = 'How to do it') {
  const how = plan.howTo[key];
  if (!how) return '';
  const video = how.video
    ? `<a class="btn ghost video" href="${YOUTUBE}${encodeURIComponent(how.video)}" target="_blank" rel="noopener">Watch videos on YouTube</a>`
    : '<p class="fine">No video for this one. It is your physio\'s version, so use the photo on your sheet.</p>';
  return `<details class="how"><summary>${esc(label)}</summary><ol>${how.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>${video}</details>`;
}

function lastLine(last, ex, maxKg) {
  if (!last) return '<div class="last">First time. Start light.</div>';
  const reps = last.sets.map((x) => x.r).join(', ');
  const w = topWeight(last.sets);
  const unit = ex.unit === 'sec' ? ' sec' : '';
  const up = !last.session.pain?.[ex.id] && progressionCall(ex, last.sets, last.sets.length) === 'up' ? ` <b>Top of range last time. ${esc(upMessage(ex, w, maxKg).replace(' next time', ' today'))}.</b>` : '';
  return `<div class="last">Last time, ${fmtDate(last.date)}: ${w !== null ? `${w} kg x ` : ''}${reps}${unit}.${up}</div>`;
}

export function callHtml(ex, sets, required, maxKg, pain = false) {
  if (pain) return '<span class="call up">Pain: same or lighter weight next time. If it is sharp, builds with each rep or lasts into the next day, drop this exercise and see your GP.</span>';
  const call = progressionCall(ex, sets, required);
  if (call === 'up') return `<span class="call up">${esc(upMessage(ex, topWeight(sets), maxKg))}</span>`;
  if (call === 'hold') return `<span class="call hold">Same weight next time, beat the reps</span>`;
  return '';
}

function exerciseCard(ex, ctx, week, golf) {
  const { state, date } = ctx;
  const session = state.sessions[date] || {};
  const sets = session.sets?.[ex.id] || [];
  const required = setsFor(ex, week, ctx.plan, golf);
  const extra = ctx.extraSets[ex.id] || 0;
  const rowsCount = Math.max(required + extra, sets.length);
  const last = lastPerformance(state, ex.id, date);
  const target = suggestFor(state, ctx.plan, ex, date);
  const loaded = ex.load === 'db';
  const range = ex.max === null ? 'max effort' : ex.min === ex.max ? `${ex.max}` : `${ex.min}-${ex.max}`;
  const unit = ex.unit === 'sec' ? ' sec' : '';
  let rows = '';
  for (let i = 0; i < rowsCount; i += 1) {
    const set = sets[i] || {};
    const tr = target.reps[i] ?? target.reps[target.reps.length - 1];
    const filled = Number.isFinite(set.r);
    rows += `<div class="set-row${loaded ? '' : ' noload'}">
      <span class="n">${i + 1}</span>
      ${loaded ? `<input type="text" inputmode="decimal" aria-label="${esc(ex.name)} set ${i + 1} weight kg" placeholder="${esc(target.w ?? 'kg')}" data-ex="${ex.id}" data-i="${i}" data-f="w" value="${esc(set.w)}">` : ''}
      <input type="text" inputmode="numeric" aria-label="${esc(ex.name)} set ${i + 1} ${ex.unit}" placeholder="${esc(tr ?? (ex.unit === 'sec' ? 'sec' : 'reps'))}" data-ex="${ex.id}" data-i="${i}" data-f="r" value="${esc(set.r)}">
      <button class="fill${filled ? ' on' : ''}" data-action="fill-set" data-ex="${ex.id}" data-i="${i}" aria-label="Set ${i + 1} done as suggested"${tr === undefined ? ' disabled' : ''}>✓</button>
    </div>`;
  }
  const targetText = target.reps.length
    ? `${target.w !== null ? `${target.w} kg x ` : ''}${target.reps.join(', ')}${ex.unit === 'sec' ? ' sec' : ''}`
    : '';
  const targetHtml = `<div class="target">${targetText ? `<b>Today: <span class="num">${esc(targetText)}</span></b>` : ''}<span>${esc(target.note)}${targetText ? ' Tap ✓ when a set matches.' : ''}</span></div>`;
  const reserve = ex.load === 'db' && ex.max !== null
    ? `<label class="toggle"><input type="checkbox" data-reserve="${ex.id}" ${session.reserve?.[ex.id] ? 'checked' : ''}>2+ reps left</label>` : '';
  return `<section class="card ex" id="ex-${ex.id}">
    <h3>${esc(ex.name)}${ex.priority ? ' <span class="tag">upper body priority</span>' : ''}</h3>
    <div class="sub num">${required} x ${range}${unit}${ex.each ? ' each side' : ''}, rest ${esc(ex.rest)}</div>
    <div class="cue">${esc(ex.cue)}</div>
    ${howToHtml(ctx.plan, ex.how || ex.id)}
    ${lastLine(last, ex, ctx.plan.maxDumbbellKg)}
    ${targetHtml}
    ${rows}
    <div class="ex-foot">
      <span id="call-${ex.id}">${callHtml(ex, sets, required, ctx.plan.maxDumbbellKg, Boolean(session.pain?.[ex.id]))}</span>
      ${reserve}
      <label class="toggle"><input type="checkbox" data-pain="${ex.id}" ${session.pain?.[ex.id] ? 'checked' : ''}>Pain</label>
      <button class="small-btn" data-action="add-set" data-ex="${ex.id}">+ set</button>
    </div>
  </section>`;
}

function mobilityCard(ex, plan, ticked) {
  return `<section class="card ex">
    <h3>${esc(ex.name)}</h3>
    <div class="sub num">${esc(ex.dose)}</div>
    <div class="cue">${esc(ex.cue)}</div>
    ${ex.why ? `<p class="fine"><b>Why:</b> ${esc(ex.why)}</p>` : ''}
    ${ex.easier ? `<p class="fine"><b>Sore or too hard:</b> ${esc(ex.easier)}</p>` : ''}
    ${howToHtml(plan, ex.id)}
    <button class="habit mob-tick" data-action="mob-tick" data-ex="${ex.id}" aria-pressed="${ticked}"><span class="tick" aria-hidden="true"></span><span class="label">Done</span></button>
  </section>`;
}

// Short drill lists (golf warm-up, free moment). Collapsed so they don't crowd the main block.
function drillListHtml(plan, list) {
  if (!list) return '';
  const items = list.items.map((w) => `<div class="warm-item"><b>${esc(w.name)}</b>, <span class="num">${esc(w.dose)}</span>
    <p class="fine">${esc(w.why)}</p>${howToHtml(plan, w.id)}</div>`).join('');
  return `<details class="card warm"><summary>${esc(list.title)}</summary><p class="fine">${esc(list.intro)}</p><div class="warm-list">${items}</div></details>`;
}

function screenHtml(screen) {
  if (!screen) return '';
  const rows = screen.baseline.map((b) => `<li><b>${esc(b.test)}:</b> ${esc(b.result)}</li>`).join('');
  return `<details class="card warm"><summary>Retest ${esc(fmtDate(screen.retest))}</summary><p class="fine">Where you started on ${esc(fmtDate(screen.date))}. Film the retest so you can compare.</p><ul>${rows}</ul></details>`;
}

function mobilityView(ctx, letters) {
  const { plan, state, date } = ctx;
  const m = plan.sessions.M;
  const day = state.days[date] || {};
  const chips = letters.map((l) => `<button class="chip" data-letter="${l}" aria-pressed="${l === 'M'}">${l}</button>`).join('');
  const finish = day.habits?.mobility
    ? '<button class="btn ghost block" data-action="unfinish">Mobility done. Tap to undo</button>'
    : '<button class="btn red block" data-action="finish">Finish mobility</button>';
  return {
    title: 'Golf mobility',
    sub: `${fmtDate(date)}. About ${plan.calendar.mobilityMinutes} min`,
    nav: ['day-prev', 'day-next'],
    body: `<div class="chips" role="group" aria-label="Choose session">${chips}</div>
      <div class="banner blue">${esc(m.intro)}</div>
      ${drillListHtml(plan, m.quick)}
      ${drillListHtml(plan, m.warmup)}
      ${screenHtml(m.screen)}
      ${m.exercises.map((ex) => mobilityCard(ex, plan, Boolean(day.mobTicks?.[ex.id]))).join('')}
      ${finish}`,
  };
}

function coreLoadHtml(ex, ctx) {
  if (!ex.load) return '';
  const { plan, state, date } = ctx;
  const target = coreLoadFor(state, plan, ex, date);
  const logged = state.days[date]?.coreLoad?.[ex.id];
  return `<div class="target"><b>Today: <span class="num">${target.kg} kg</span></b><span>${esc(target.note)} No dumbbell? Weigh a backpack on your scales and add or take out books.</span></div>
    <label class="field">kg used<input type="text" inputmode="decimal" data-core-load="${ex.id}" placeholder="${target.kg}" value="${esc(logged)}"></label>`;
}

function coreCard(ex, ctx) {
  const { plan } = ctx;
  return `<section class="card ex">
    <h3>${esc(ex.name)}</h3>
    <div class="sub num">${esc(ex.dose)}</div>
    <div class="cue">${esc(ex.cue)}</div>
    ${coreLoadHtml(ex, ctx)}
    ${howToHtml(plan, ex.id)}
  </section>`;
}

// Rounds are ticked on the day (in mobTicks as core_r1, core_r2, ...), like mobility drills.
function coreView(ctx, letters) {
  const { plan, state, date } = ctx;
  const k = plan.sessions.K;
  const day = state.days[date] || {};
  const level = coreLevel(state, date, plan);
  const done = Object.values(state.days).filter((d) => d.habits?.core).length;
  const toGo = Math.max(k.levelUpAfter - done, 0);
  const chips = letters.map((l) => `<button class="chip" data-letter="${l}" aria-pressed="${l === 'K'}">${l}</button>`).join('');
  const rounds = [...Array(k.rounds).keys()].map((i) => {
    const id = `core_r${i + 1}`;
    return `<button class="habit mob-tick" data-action="core-round" data-ex="${id}" aria-pressed="${Boolean(day.mobTicks?.[id])}"><span class="tick" aria-hidden="true"></span><span class="label">Round ${i + 1}</span></button>`;
  }).join('');
  const finish = day.habits?.core
    ? '<button class="btn ghost block" data-action="unfinish">Core done. Tap to undo</button>'
    : '<button class="btn red block" data-action="finish">Finish core</button>';
  const levelNote = level === 2
    ? 'Level 2. Make it harder again once every round hits the top of the range with 2 reps in the tank.'
    : `Level 1. Level 2 unlocks after ${k.levelUpAfter} circuits${toGo ? `, ${toGo} to go` : ''}, if your scar has felt fine.`;
  return {
    title: 'Core circuit',
    sub: `${fmtDate(date)}. About 15 min`,
    nav: ['day-prev', 'day-next'],
    body: `<div class="chips" role="group" aria-label="Choose session">${chips}</div>
      <div class="banner blue">${esc(k.intro)}</div>
      <div class="banner">${esc(levelNote)}</div>
      ${coreExercises(plan, level).map((ex) => coreCard(ex, ctx)).join('')}
      <section class="card"><h2>Rounds</h2>${rounds}</section>
      ${finish}`,
  };
}

function otherActivityView(ctx, letters) {
  const { state, date } = ctx;
  const rec = state.sessions[date];
  const chips = letters.map((l) => `<button class="chip" data-letter="${l}" aria-pressed="false">${l}</button>`).join('');
  return {
    title: rec.activity,
    sub: `${fmtDate(date)}. In place of today's session`,
    nav: ['day-prev', 'day-next'],
    body: `<div class="chips" role="group" aria-label="Choose session">${chips}</div>
      <section class="card"><h3>${esc(rec.activity)} logged</h3>
        <p>This counts as today's session, so your weekly streak stays intact.</p>
        <button class="btn ghost" data-action="unswap">Undo, I'll do the planned session</button></section>`,
  };
}

export function sessionLetterFor(ctx) {
  const { plan, state, date } = ctx;
  if (ctx.pickedLetter === 'M' || ctx.pickedLetter === 'K') return ctx.pickedLetter;
  return state.sessions[date]?.letter || ctx.pickedLetter || scheduledSession(date, plan, state.settings) || (isWeekend(date) ? 'M' : 'A');
}

export function sessionView(ctx) {
  const { plan, state, date } = ctx;
  const s = state.settings;
  const week = Math.min(Math.max(weekOf(date, s.startDate), 1), plan.weeks);
  const golf = isGolfMode(date, s);
  const letter = sessionLetterFor(ctx);
  const session = plan.sessions[letter];
  const done = sessionIsDone(state.sessions[date]) && state.sessions[date]?.done;
  const letters = [...(week === plan.retestWeek || letter === 'R' ? ['A', 'B', 'C', 'R'] : ['A', 'B', 'C']), 'M', 'K'];
  if (letter === 'M') return mobilityView(ctx, letters);
  if (letter === 'K') return coreView(ctx, letters);
  if (letter === 'X') return otherActivityView(ctx, letters);
  const phase = phaseFor(week, plan);

  const chips = letters.map((l) => `<button class="chip" data-letter="${l}" aria-pressed="${l === letter}">${l}</button>`).join('');
  const warm = session.retest ? '' : `<details class="card warm"><summary>Warm up, 8 to 10 min</summary><div class="warm-list">${plan.warmup.map((w) => howToHtml(plan, w.how, w.name)).join('')}</div></details>`;
  const cards = session.exercises.map((ex) => exerciseCard(ex, ctx, week, golf)).join('');
  const finish = done
    ? `<button class="btn ghost block" data-action="unfinish">Session done. Tap to undo</button>`
    : `<button class="btn red block" data-action="finish">Finish session ${letter}</button>`;

  return {
    title: `Session ${letter}`,
    sub: `${fmtDate(date)}. ${esc(session.title)}`,
    nav: ['day-prev', 'day-next'],
    body: `<div class="chips" role="group" aria-label="Choose session">${chips}</div>
      ${phase ? `<div class="banner ${isDeload(week, plan) ? '' : 'blue'}">${esc(phase.name)}: ${esc(phase.note)}${golf ? ' Golf mode: 2 sets.' : ''}</div>` : ''}
      ${!state.sessions[date]?.letter && scheduledSession(date, plan, s) ? '<button class="btn ghost block swap" data-action="swap-activity">Doing something else today? Log it instead</button>' : ''}
      ${warm}
      <p class="fine">Stop a set if your lower back arches, shoulder blades flare, or neck and traps take over. Drop the weight, not the quality.</p>
      ${cards}${finish}`,
  };
}

function nextMonday(today) {
  const dow = dayOfWeek(today);
  return addDays(today, ((8 - dow) % 7) || 7);
}

function cloudCard(c) {
  if (c.signedIn) {
    const line = c.busy ? 'Saving...' : c.error || (c.lastSync ? `Saved to the cloud at ${new Date(c.lastSync).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Saved to the cloud');
    return `<section class="card"><h2>Cloud backup</h2>
      <p>On, as <b>${esc(c.email)}</b>. Every change saves within a few seconds.</p>
      <p class="fine" id="cloud-status">${esc(line)}</p>
      <div class="btn-row"><button class="btn ghost" data-action="cloud-sync">Sync now</button><button class="btn ghost" data-action="cloud-signout">Sign out</button></div>
    </section>`;
  }
  return `<section class="card"><h2>Cloud backup</h2>
    <p class="fine">Saves everything to your own private Firebase project, so deleting the app or changing phone loses nothing. Only you can read it.</p>
    <label class="field">Email<input id="cloud-email" type="email" autocomplete="username" autocapitalize="off" spellcheck="false"></label>
    <label class="field" style="margin-top:8px">Password (6+ characters)<input id="cloud-password" type="password" autocomplete="current-password"></label>
    ${c.error ? `<p class="warn" style="font-size:14px">${esc(c.error)}</p>` : ''}
    <div class="btn-row" style="margin-top:10px">
      <button class="btn" data-action="cloud-signup"${c.busy ? ' disabled' : ''}>Create account</button>
      <button class="btn ghost" data-action="cloud-signin"${c.busy ? ' disabled' : ''}>Sign in</button>
      <button class="small-btn" data-action="cloud-reset">Forgot password</button>
    </div>
  </section>`;
}

export function settingsView({ plan, state, today, cloud }) {
  const s = state.settings;
  const golf = s.golfFrom
    ? `<div class="settings-row"><span>Golf mode on from <b>${fmtDate(s.golfFrom)}</b>. Sessions A and B, 2 sets each.</span><button class="btn ghost" data-action="golf-off">Turn off</button></div>`
    : `<div class="settings-row"><label class="field" style="flex:1">Switch to 2 sessions a week from<input type="date" id="golf-date" value="${nextMonday(today)}"></label><button class="btn" data-action="golf-on">Turn on</button></div>`;
  return {
    title: 'Settings',
    sub: cloud.signedIn ? 'Saved on this phone and in the cloud' : 'Saved on this phone only',
    nav: [],
    body: `${cloudCard(cloud)}<section class="card"><h2>Plan</h2>
        <div class="settings-row"><span>Week 1 starts</span><input type="date" data-setting="startDate" value="${esc(s.startDate)}"></div>
        ${golf}
        <div class="settings-row"><span>Smallest dumbbell jump</span><select data-setting="jumpKg">${[1, 1.25, 2, 2.5].map((j) => `<option value="${j}"${(s.jumpKg || 2) === j ? ' selected' : ''}>${j} kg</option>`).join('')}</select></div>
      </section>
      <section class="card"><h2>Backup</h2>
        <p class="fine">Save a backup every Sunday at your weekly review. Put it in iCloud Drive.</p>
        <div class="btn-row">
          <button class="btn" data-action="export-json">Save backup</button>
          <button class="btn ghost" data-action="export-csv">CSV for R or Python</button>
          <label class="btn ghost">Restore<input type="file" accept="application/json,.json" data-action="import" hidden></label>
        </div>
      </section>
      <section class="card"><h2>Screen Time setup, 2 minutes</h2>
        <ol class="list-plain">
          <li>Settings, Screen Time, App Limits, Add Limit. Pick Instagram and TikTok, set 30 min.</li>
          <li>Screen Time, Downtime, Scheduled: 22:30 to 06:15.</li>
          <li>To switch either off for a day, tap Ignore Limit when it appears.</li>
        </ol>
      </section>
      <section class="card"><h2>Where the habits come from</h2>
        <ol class="list-plain fine">
          <li>7+ hours: Watson et al. 2015, <i>Sleep</i>. AASM and SRS consensus. Strong.</li>
          <li>Regular timing also matters: Windred et al. 2024, <i>Sleep</i>. UK Biobank, observational. Your work days already fix most wake times, so keep weekend lie-ins within about 2 hours.</li>
          <li>Phone away at night: Exelmans and Van den Bulck 2016, <i>Soc Sci Med</i> (survey), and stimulus control from CBT for insomnia, Edinger et al. 2021, <i>JCSM</i>. The phone step itself is an extrapolation.</li>
          <li>30 min social media: Hunt et al. 2018, <i>J Soc Clin Psychol</i>. Small student trial.</li>
          <li>Screen light before bed: Chang et al. 2015, <i>PNAS</i>. About 10 min later sleep, lab study of 12 people.</li>
        </ol>
        <p class="fine">Not medical advice. See your GP if you often take over 30 min to fall asleep, wake and cannot get back to sleep, snore loudly or gasp, or feel very sleepy in the day after 7+ hours.</p>
      </section>
      <section class="card"><h2>Danger zone</h2>
        <button class="btn red" data-action="reset">Delete all data on this phone</button>
      </section>`,
  };
}
