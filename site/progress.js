// What someone has learned so far, kept in this browser: XP per day, finished lessons, and how well each item is known.
// { goal, days: { '2026-12-26': { xp, test: { right, asked } } }, lessons: { 'home-0': 80 }, items: { 'ねこ': [strength, day] } }
import { lettersIn } from './game.js';
import { lessonsIn } from './lessons.js';
import { allSets, store } from './page.js';

export const goals = [15, 30, 50]; // XP a day
const LESSON_XP = 5;  // for finishing one, plus 1 for each answer that was right the first time
const TEST_XP = 2;    // for each right answer in the first daily assessment of a day
const STRONGEST = 5;

export const dayOf = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
export const daysAgo = n => { const date = new Date(); date.setHours(12); date.setDate(date.getDate() - n); return date; };

const empty = () => ({ goal: 30, days: {}, lessons: {}, items: {} });
let inMemory; // used when the browser doesn't let us save

// Read again every time, because another tab may have changed it.
export function load() {
  try { return { ...empty(), ...(JSON.parse(store.get('progress')) ?? inMemory) }; } catch { return empty(); }
}

function change(edit) {
  const progress = load();
  edit(progress);
  inMemory = progress;
  store.set('progress', JSON.stringify(progress));
}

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

export function setGoal(goal) { change(progress => { progress.goal = goal; }); }

export function saveAnswer(letter, isRight) {
  change(progress => {
    const [strength] = progress.items[letter[0]] ?? [0];
    progress.items[letter[0]] = [isRight ? Math.min(STRONGEST, strength + 1) : 0, dayOf(new Date())];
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

// Everything in the finished lessons, once each: { letter, group, strength, day }.
export function learned(data, progress) {
  const found = new Map();
  for (const { id } of allSets(data)) {
    const group = data.sets.find(set => set.id === id)?.group ?? id.slice('all-'.length);
    lessonsIn(lettersIn(data, id)).forEach((letters, i) => {
      if (progress.lessons[`${id}-${i}`] === undefined) return;
      for (const letter of letters) {
        const [strength, day] = progress.items[letter[0]] ?? [0, ''];
        found.set(letter[0], { letter, group, strength, day });
      }
    });
  }
  return [...found.values()];
}
