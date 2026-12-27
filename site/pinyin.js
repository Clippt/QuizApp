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

// The tones may be left out, but when they are there, they have to be right.
export function isPinyinRight(typed, letter) {
  const { letters, tones } = takeApart(typed);
  const wanted = syllablesOf(letter).map(syllable => Number(syllable.at(-1))).filter(tone => tone < 5);
  return letters === plainPinyin(letter) && (!tones.length || tones.join() === wanted.join());
}

// The same syllables as they are spoken: a third tone before another one becomes a second tone, and so does 不 (bù) before a fourth tone.
export const spokenAs = written => written.map((syllable, i) => {
  const next = written[i + 1]?.at(-1);
  if (syllable.endsWith('3') && next === '3') return `${syllable.slice(0, -1)}2`;
  return syllable === 'bu4' && next === '4' ? 'bu2' : syllable;
});
