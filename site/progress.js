// What someone has learned so far, kept in this browser for each account and for whoever isn't signed in: XP per day, finished lessons, and how well each item is known.
// talks: how well a conversation went at best, in percent, { 'ja-meet': 80 }.
// { goal, days: { '2026-12-26': { xp, test: { right, asked } } }, lessons: { 'home-0': 80 }, exams: { 'home-read': 90 }, items: { 'ねこ': [strength, time] },
//   nickname, nicknameAt, goalAt, at: when the goal and anything at all changed, resetAt: when the admin last cleared it }
import { lettersIn } from './game.js';
import { keyOf } from './pinyin.js';
import { lessonsIn } from './lessons.js';
import { allSets, store } from './page.js';

export const goals = [15, 30, 50]; // XP a day
const LESSON_XP = 5;  // for finishing one, plus 1 for each answer that was right the first time
const TEST_XP = 2;    // for each right answer in the first daily assessment of a day
const STRONGEST = 5;
export const examKinds = ['read', 'write', 'speak'];
export const PASS = 80; // percent

export const dayOf = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
export const daysAgo = n => { const date = new Date(); date.setHours(12); date.setDate(date.getDate() - n); return date; };

const empty = (resetAt = 0) => ({ nickname: '', nicknameAt: 0, goal: 30, goalAt: 0, at: 0, resetAt, days: {}, lessons: {}, exams: {}, talks: {}, items: {} });
let key = 'progress';
let onChange;
let inMemory; // used when the browser doesn't let us save

// The letters used to be cut into other topics, with the same lessons: old topic → where its lessons are now.
const MOVED = {
  first: index => `basic-${index}`,
  second: index => `basic-${index + 5}`,
  marks: index => (index < 4 ? `dakuten-${index}` : 'handakuten-0'),
};

function upToDate(progress) {
  const lessons = {};
  for (const [key, score] of Object.entries(progress.lessons)) {
    const [, topic, index] = key.match(/^(.+)-(\d+)$/);
    const now = MOVED[topic]?.(Number(index)) ?? key;
    lessons[now] = Math.max(score, lessons[now] ?? 0);
  }
  return { ...empty(), ...progress, lessons };
}

// Read again every time, because another tab may have changed it.
export function load() {
  let progress;
  try { progress = upToDate(JSON.parse(store.get(key)) ?? inMemory ?? empty()); } catch { return empty(); }
  for (const item of Object.values(progress.items)) if (typeof item[1] === 'string') item[1] = Date.parse(item[1]) || 0; // an earlier version kept the day
  return progress;
}

function save(progress) {
  inMemory = progress;
  store.set(key, JSON.stringify(progress));
}

function change(edit) {
  const progress = load();
  edit(progress);
  progress.at = Date.now();
  save(progress);
  onChange?.();
}

export function onProgress(handler) { onChange = handler; }

// What the admin cleared stays cleared, also when an older copy turns up. Only the goal and the nickname stay.
export function afterReset(progress, resetAt = 0) {
  const { goal, goalAt, nickname, nicknameAt } = { ...empty(), ...progress };
  return progress && (progress.resetAt ?? 0) >= resetAt ? upToDate({ ...empty(), ...progress }) : { ...empty(resetAt), goal, goalAt, nickname, nicknameAt };
}

// Switches to the progress of an account, or without one, to that of whoever isn't signed in.
// The first account to sign in here takes over what was learned before.
export function useAccount(account) {
  const before = account && key === 'progress' ? load() : undefined;
  inMemory = undefined;
  key = account ? `progress-${account.id}` : 'progress';
  if (!account) return;
  const isNew = store.get(key) === null && !account.resetAt;
  if (isNew && before && Object.keys(before.lessons).length) {
    save(before);
    store.set('progress', JSON.stringify(empty()));
  } else save(afterReset(load(), account.resetAt));
}

const better = (a, b) => (!a ? b : !b ? a : a.right >= b.right ? a : b);

// Puts two copies together, such as from a phone and a computer. The order doesn't matter.
export function merge(a, b) {
  [a, b] = [a, b].map(progress => ({ ...empty(), ...progress })); // an older version has no exams
  if ((a.resetAt ?? 0) !== (b.resetAt ?? 0)) return (a.resetAt ?? 0) > (b.resetAt ?? 0) ? a : b;
  const joined = (name, pick) => Object.fromEntries([...new Set([...Object.keys(a[name]), ...Object.keys(b[name])])].sort()
    .map(id => [id, a[name][id] === undefined ? b[name][id] : b[name][id] === undefined ? a[name][id] : pick(a[name][id], b[name][id])]));
  const named = (a.nicknameAt ?? 0) >= (b.nicknameAt ?? 0) ? a : b;
  return {
    nickname: named.nickname ?? '',
    nicknameAt: named.nicknameAt ?? 0,
    goal: a.goalAt === b.goalAt ? Math.max(a.goal, b.goal) : a.goalAt > b.goalAt ? a.goal : b.goal,
    goalAt: Math.max(a.goalAt, b.goalAt),
    at: Math.max(a.at, b.at),
    resetAt: a.resetAt ?? 0,
    days: joined('days', (x, y) => ({ xp: Math.max(x.xp, y.xp), ...(x.test || y.test ? { test: better(x.test, y.test) } : {}) })),
    lessons: joined('lessons', Math.max),
    exams: joined('exams', Math.max),
    talks: joined('talks', Math.max),
    items: joined('items', (x, y) => (x[1] > y[1] || (x[1] === y[1] && x[0] <= y[0]) ? x : y)),
  };
}

export const sameProgress = (a, b) => JSON.stringify(merge(a, a)) === JSON.stringify(merge(b, b));
export function takeIn(arrived) { save(merge(load(), upToDate({ ...empty(), ...arrived }))); }

// Lessons finished before there was a progress page were saved one by one.
export function importOldLessons(data) {
  if (store.get('progress')) return;
  const found = {};
  for (const { id } of allSets(data)) {
    lessonsIn(lettersIn(data, id)).forEach((_, i) => {
      const score = store.get(`lesson-${id}-${i}`);
      if (score !== null) found[`${id}-${i}`] = Number(score);
    });
  }
  if (Object.keys(found).length) change(progress => { progress.lessons = found; });
}

const today = progress => (progress.days[dayOf(new Date())] ??= { xp: 0 });

export function setGoal(goal) { change(progress => { progress.goal = goal; progress.goalAt = Date.now(); }); }

export function setNickname(name) { change(progress => { progress.nickname = name; progress.nicknameAt = Date.now(); }); }

export function saveAnswer(letter, isRight) {
  change(progress => {
    const [strength] = progress.items[keyOf(letter)] ?? [0];
    progress.items[keyOf(letter)] = [isRight ? Math.min(STRONGEST, strength + 1) : 0, Date.now()];
  });
}

// Both return the XP earned.
export function saveLesson(key, right, asked) {
  const xp = LESSON_XP + right;
  change(progress => {
    progress.lessons[key] = Math.max(Math.round(100 * right / asked), progress.lessons[key] ?? 0);
    today(progress).xp += xp;
  });
  return xp;
}

// XP only for passing it the first time.
export function saveExam(key, right, asked) {
  const score = Math.round(100 * right / asked);
  let xp = 0;
  change(progress => {
    const before = progress.exams[key] ?? 0;
    if (before < PASS && score >= PASS) xp = right * TEST_XP;
    progress.exams[key] = Math.max(score, before);
    today(progress).xp += xp;
  });
  return xp;
}

export const examsPassed = (progress, topic) => examKinds.filter(kind => progress.exams[`${topic}-${kind}`] >= PASS);

// How many answers were right in a topic's finished lessons, counting the best time for each: { right, asked }.
export function rightAnswers(data, progress, topics = allSets(data).map(({ id }) => id)) {
  const sum = { right: 0, asked: 0 };
  for (const id of topics) {
    lessonsIn(lettersIn(data, id)).forEach((letters, i) => {
      const score = progress.lessons[`${id}-${i}`];
      if (score === undefined) return;
      const asked = letters.length * 3; // exercisesFor asks each of them three times
      sum.asked += asked;
      sum.right += Math.round(score * asked / 100);
    });
  }
  return sum;
}

export function saveTalk(id, right, asked) {
  const xp = LESSON_XP + right;
  change(progress => {
    progress.talks[id] = Math.max(Math.round(100 * right / asked), progress.talks[id] ?? 0);
    today(progress).xp += xp;
  });
  return xp;
}

// For practice, which has no lesson to finish.
export function savePractice(right) {
  change(progress => { today(progress).xp += right; });
  return right;
}

export function saveTest(right, asked) {
  let xp = 0;
  change(progress => {
    const day = today(progress);
    if (!day.test) xp = right * TEST_XP;
    if (!day.test || right > day.test.right) day.test = { right, asked };
    day.xp += xp;
  });
  return xp;
}

// Days in a row, up to today, or up to yesterday while today can still be done.
export function streakOf(progress) {
  let days = 0;
  for (let ago = progress.days[dayOf(new Date())] ? 0 : 1; progress.days[dayOf(daysAgo(ago))]; ago++) days++;
  return days;
}

export const xpToday = progress => progress.days[dayOf(new Date())]?.xp ?? 0;
export const xpInAll = progress => Object.values(progress.days).reduce((sum, day) => sum + day.xp, 0);

// Everything in the finished lessons, once each: { letter, group, strength, time }.
export function learned(data, progress) {
  const found = new Map();
  for (const { id } of allSets(data)) {
    const group = data.sets.find(set => set.id === id)?.group ?? id.slice('all-'.length);
    lessonsIn(lettersIn(data, id)).forEach((letters, i) => {
      if (progress.lessons[`${id}-${i}`] === undefined) return;
      for (const letter of letters) {
        const [strength, time] = progress.items[keyOf(letter)] ?? [0, 0];
        found.set(keyOf(letter), { letter, group, strength, time });
      }
    });
  }
  return [...found.values()];
}
