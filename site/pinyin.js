// Chinese: a word is [characters, pinyin, Indonesian, English, pinyin with numbers for the tones], such as ['女儿', "nǚ'ér", …, 'nv3er2'].
// v is ü, and 5 is no tone.

export const isChinese = letter => /[1-5]$/.test(letter[4] ?? '');

// What progress is kept under. Many Chinese characters are Japanese ones too.
export const keyOf = letter => (isChinese(letter) ? `zh-${letter[0]}` : letter[0]);

export const syllablesOf = letter => letter[4].match(/[a-z]+[1-5]/g);
const MARKS = { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 };

// What was typed, taken apart: the letters without tones, and the tones that were given, as marks or numbers.
function takeApart(text) {
  const parts = text.toLowerCase().replace(/u:/g, 'v').normalize('NFD').replace(/u([\u0304\u0301\u030c\u0300]?)\u0308/g, 'v$1');
  const tones = [...parts].map(one => MARKS[one] ?? (/[1-4]/.test(one) ? Number(one) : 0)).filter(Boolean);
  return { letters: parts.replace(/[^a-z]/g, ''), tones };
}

export const plainPinyin = letter => syllablesOf(letter).map(syllable => syllable.slice(0, -1)).join('');

// hao3 → hǎo
const TONES = ['', '\u0304', '\u0301', '\u030c', '\u0300', '']; // 0 and 5 are none
export function withMark(syllable) {
  const letters = syllable.slice(0, -1);
  const at = /[ae]/.test(letters) ? letters.search(/[ae]/) : letters.includes('ou') ? letters.indexOf('o') : letters.search(/[iouv][^iouv]*$/);
  return (letters.slice(0, at + 1) + TONES[syllable.at(-1)] + letters.slice(at + 1)).replace(/v/, 'u\u0308').normalize('NFC');
}

// The tones may be left out unless they are what is being learned, but when they are there, they have to be right:
// as the word is written, or as it is spoken.
export function isPinyinRight(typed, letter, needsTones) {
  const { letters, tones } = takeApart(typed);
  const wanted = [syllablesOf(letter), spokenOf(letter)].map(syllables => syllables.map(toneOf).filter(tone => tone < 5).join());
  return letters === plainPinyin(letter) && ((!tones.length && !needsTones) || wanted.includes(tones.join()));
}

const toneOf = syllable => Number(syllable.at(-1));
export const tonesOf = letter => spokenOf(letter).map(toneOf);

// The pinyin of a word with these tones instead of its own.
export const withTones = (letter, tones) => syllablesOf(letter).map((syllable, i) => (i && /^[aeo]/.test(syllable) ? "'" : '') + withMark(syllable.slice(0, -1) + tones[i])).join('');

// The syllables as they are spoken, for a word in characters: a third tone before another one becomes a second tone, 不 (bù) gets
// a second tone before a fourth one, and 一 (yī) a second tone before a fourth one and otherwise a fourth tone.
export const spokenAs = (written, characters) => written.map((syllable, i) => {
  const next = written[i + 1]?.at(-1);
  if (syllable === 'yi1' && characters[i] === '一' && next) return next === '4' ? 'yi2' : 'yi4';
  if (syllable.endsWith('3') && next === '3') return `${syllable.slice(0, -1)}2`;
  return syllable === 'bu4' && next === '4' ? 'bu2' : syllable;
});
export const spokenOf = letter => spokenAs(syllablesOf(letter), letter[0]);
