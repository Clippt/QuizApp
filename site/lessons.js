// What a lesson asks, without knowing anything about the page. A letter is a [hiragana, romaji] pair;
// a word or phrase also has its meaning in Indonesian and in English after those two.

const PER_LESSON = 5;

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

// Four options: the right one and three others that can't be right as well.
function options(letter, letters) {
  const wrong = [];
  for (const other of shuffle(letters)) {
    if (wrong.length < 3 && ![letter, ...wrong].some(taken => same(taken, other))) wrong.push(other);
  }
  return shuffle([letter, ...wrong]);
}

// The words of a phrase in the wrong order, with two that don't belong.
function wordBank(letter, letters) {
  const words = letter[0].split(' ');
  const others = shuffle(letters.flatMap(other => other[0].split(' '))).filter(word => !words.includes(word));
  return shuffle([...words, ...new Set(others.slice(0, 2))]);
}

// The daily assessment: the least known items first, and among those the ones not seen for longest.
// items: { letter, group, strength, day } of everything learned; poolOf(group) gives the letters to take wrong options from.
export function assessmentFor(items, count, poolOf) {
  const order = shuffle(items).sort((a, b) => a.strength - b.strength || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)).slice(0, count);
  const types = ['read', 'listen', 'recall'];
  return Array.from({ length: count }, (_, i) => {
    const { letter, group } = order[i % order.length];
    const pool = poolOf(group);
    const type = types[(i + Math.floor(i / order.length)) % types.length]; // the second time around, asked another way
    if (type === 'recall' && letter[0].split(' ').length > 2) return { type: 'build', letter, words: wordBank(letter, pool) };
    return { type, letter, options: options(letter, pool) };
  });
}

// One lesson: first everything in it on one page ("study"), then a short quiz that asks each of them twice.
// read (hiragana, pick the meaning or reading), listen (a sound, pick the hiragana),
// recall (meaning or reading, pick the hiragana) and build (put the words of a phrase in order).
export function exercisesFor(lesson, letters) {
  const ask = (type, letter) => ({ type, letter, options: options(letter, letters) });
  const first = shuffle(lesson).map(letter => ask('read', letter));
  const second = shuffle(lesson).map((letter, i) => {
    if (i % 2 === 0) return ask('listen', letter);
    if (letter[0].split(' ').length > 2) return { type: 'build', letter, words: wordBank(letter, letters) };
    return ask('recall', letter);
  });
  return [{ type: 'study', letters: lesson }, ...first, ...second];
}
