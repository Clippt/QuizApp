// What a lesson asks, without knowing anything about the page. A letter is a [hiragana, romaji] pair;
// a word or phrase also has its meaning in Indonesian and in English after those two, and one in kanji its reading in hiragana (for Chinese, see pinyin.js).

import { isLikeIt } from './game.js';
import { isCharacters } from './kana.js';
import { tonesOf, syllablesOf } from './pinyin.js';

const PER_LESSON = 5;
const TILES = 10; // letters to choose from when putting a word together

export function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Cuts a topic into lessons of 5. One or two left over go into the last lesson.
export function lessonsIn(letters) {
  const lessons = [];
  for (let i = 0; i < letters.length; i += PER_LESSON) lessons.push(letters.slice(i, i + PER_LESSON));
  if (lessons.length > 1 && lessons.at(-1).length < 3) lessons.at(-2).push(...lessons.pop());
  return lessons;
}

const same = (a, b) => a[0] === b[0] || a[1] === b[1] || (a[2] !== undefined && (a[2] === b[2] || a[3] === b[3]));

// Four options: the right one and three others that can't be right as well. The others are first of all from the same
// lesson, and then about as long, or the right one would stand out: a single i between ta, yu and se.
function options(letter, letters, lesson = []) {
  const wrong = [];
  const others = shuffle(letters);
  for (const other of [...shuffle(lesson), ...others.filter(one => isLikeIt(one, letter)), ...others]) {
    if (wrong.length < 3 && ![letter, ...wrong].some(taken => same(taken, other))) wrong.push(other);
  }
  return shuffle([letter, ...wrong]);
}

// Hearing which tones a Chinese word has: every tone for one syllable, and four combinations for a longer word.
function toneQuestion(letter) {
  const right = tonesOf(letter);
  if (right.length === 1) return { type: 'tone', letter, options: [1, 2, 3, 4, 5].map(tone => [tone]) };
  const written = syllablesOf(letter).map(syllable => Number(syllable.at(-1)));
  const all = right.reduce((found, tone) => found.flatMap(some => (tone === 5 ? [5] : [1, 2, 3, 4]).map(one => [...some, one])), [[]]);
  const different = tones => tones.filter((tone, i) => tone !== right[i]).length;
  const wrong = shuffle(all).filter(tones => different(tones) && tones.join() !== written.join()).sort((a, b) => different(a) - different(b));
  return { type: 'tone', letter, options: shuffle([right, ...wrong.slice(0, 3)]) };
}

// The words of a phrase in the wrong order, with two that don't belong.
function wordBank(letter, letters) {
  const words = letter[0].split(' ');
  const others = shuffle(letters.flatMap(other => other[0].split(' '))).filter(word => !words.includes(word));
  return shuffle([...words, ...new Set(others.slice(0, 2))]);
}

const leastKnown = (items, count) => shuffle(items).sort((a, b) => a.strength - b.strength || a.time - b.time).slice(0, count);

// Practice of one kind with what someone learned: romaji (read Japanese, type it in romaji), kana (type or put together
// the hiragana or katakana, or pick the characters) or speak. pool has the letters to take wrong tiles from.
// For the tones of Chinese, the first two are hearing the tone, and typing what was said.
export function practiceFor(kind, items, count, pool) {
  return leastKnown(items, count).map(({ letter, group }, i) => {
    if (group === 'tones' && kind !== 'speak') return kind === 'kana' ? { type: 'dictation', letter } : toneQuestion(letter);
    if (kind !== 'kana') return { type: kind === 'speak' ? 'speak' : 'typeRomaji', letter };
    if (group === 'phrases' || (['words', 'loanwords'].includes(group) && i % 2)) return { type: 'typeKana', letter };
    const own = [...letter[0]];
    const others = shuffle([...new Set(pool.flatMap(other => [...other[0].replaceAll(' ', '')]))].filter(kana => !own.includes(kana) && (isCharacters(letter) ? /[一-鿿]/ : /[ぁ-ゖァ-ヶー]/).test(kana)));
    return { type: 'spell', letter, words: shuffle([...own, ...others.slice(0, Math.max(4, TILES - own.length))]) };
  });
}

// An exam of one kind about a whole topic: read (type the reading, or pick the meaning), write (the hiragana) or speak.
export function examFor(kind, letters, group, count, pool) {
  const items = shuffle(letters).slice(0, count).map(letter => ({ letter, group, strength: 0, time: 0 }));
  if (kind !== 'read' || group === 'tones') return practiceFor({ read: 'romaji', write: 'kana', speak: 'speak' }[kind], items, count, pool);
  return items.map(({ letter }, i) => (letter.length > 2 && i % 2 ? { type: 'read', letter, options: options(letter, pool) } : { type: 'typeRomaji', letter }));
}

// The daily assessment: the least known items first, and among those the ones not seen for longest.
// items: { letter, group, strength, time } of everything learned; poolOf(group) gives the letters to take wrong options from.
export function assessmentFor(items, count, poolOf) {
  const order = leastKnown(items, count);
  const types = ['read', 'listen', 'recall'];
  return Array.from({ length: count }, (_, i) => {
    const { letter, group } = order[i % order.length];
    if (group === 'tones') return i % 2 ? { type: 'dictation', letter } : toneQuestion(letter);
    const pool = poolOf(group);
    const type = types[(i + Math.floor(i / order.length)) % types.length]; // the second time around, asked another way
    if (type === 'recall' && letter[0].split(' ').length > 2) return { type: 'build', letter, words: wordBank(letter, pool) };
    return { type, letter, options: options(letter, pool) };
  });
}

// One lesson: first everything in it on one page ("study"), then a short quiz that asks each of them three times.
// read (hiragana, pick the meaning or reading), listen (a sound, pick the hiragana),
// recall (meaning or reading, pick the hiragana) or build (put the words of a phrase in order), and speak (read it aloud).
// A lesson about tones asks which tone it was, and to type what was said.
export function exercisesFor(lesson, letters, group) {
  if (group === 'tones') {
    return [{ type: 'study', letters: lesson }, ...shuffle(lesson).map(toneQuestion), ...shuffle(lesson).map(letter => ({ type: 'dictation', letter })),
      ...shuffle(lesson).map(letter => ({ type: 'speak', letter }))];
  }
  const ask = (type, letter) => ({ type, letter, options: options(letter, letters, lesson) });
  const first = shuffle(lesson).map(letter => ask('read', letter));
  const second = shuffle(lesson).map((letter, i) => {
    if (i % 2 === 0) return ask('listen', letter);
    if (letter[0].split(' ').length > 2) return { type: 'build', letter, words: wordBank(letter, letters) };
    return ask('recall', letter);
  });
  return [{ type: 'study', letters: lesson }, ...first, ...second, ...shuffle(lesson).map(letter => ({ type: 'speak', letter }))];
}
