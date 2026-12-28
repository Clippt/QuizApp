// Romaji and kana for the typing exercises: turns typed romaji into hiragana or katakana, and compares what was typed with the answer.

import { isChinese, isPinyinRight } from './pinyin.js';

const KATAKANA = 0x60; // how far each katakana comes after its hiragana
const moved = (text, from, step) => text.replace(from, kana => String.fromCharCode(kana.charCodeAt(0) + step));
export const toKatakana = hiragana => moved(hiragana, /[ぁ-ゖ]/g, KATAKANA).replace(/-/g, 'ー');
const toHiragana = text => moved(text, /[ァ-ヶ]/g, -KATAKANA);

// Which script a letter or word is in. One kanji makes it kanji, as in 食べる.
export const scriptOf = letter => (isChinese(letter) ? 'chinese' : /[一-鿿]/.test(letter[0]) ? 'kanji' : /[ァ-ヶ]/.test(letter[0]) ? 'katakana' : 'hiragana');
export const isCharacters = letter => ['kanji', 'chinese'].includes(scriptOf(letter)); // rather than letters for sounds
export const languagesToLearn = { japanese: ['hiragana', 'katakana', 'kanji'], chinese: ['chinese'] }; // their scripts, in the order to learn them
export const scripts = Object.values(languagesToLearn).flat();

const rows = {
  '': 'あいうえお', k: 'かきくけこ', s: 'さしすせそ', t: 'たちつてと', n: 'なにぬねの', h: 'はひふへほ', m: 'まみむめも', r: 'らりるれろ',
  g: 'がぎぐげご', z: 'ざじずぜぞ', d: 'だぢづでど', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ',
};
const VOWELS = 'aiueo';
const kanaOf = new Map(); // romaji → hiragana, in every common way of writing it
const romajiOf = new Map(); // hiragana → romaji, one way only, the same as plain() makes

for (const [consonant, row] of Object.entries(rows)) {
  [...row].forEach((kana, i) => {
    kanaOf.set(consonant + VOWELS[i], kana);
    romajiOf.set(kana, consonant + VOWELS[i]);
  });
  if (!consonant) continue;
  ['ゃ', 'ゅ', 'ょ'].forEach((small, i) => {
    kanaOf.set(`${consonant}y${'auo'[i]}`, row[1] + small);
    romajiOf.set(row[1] + small, `${consonant}y${'auo'[i]}`);
  });
}
for (const [romaji, kana] of Object.entries({
  ya: 'や', yu: 'ゆ', yo: 'よ', wa: 'わ', wo: 'を', shi: 'し', chi: 'ち', tsu: 'つ', fu: 'ふ', ji: 'じ', dzu: 'づ',
  sha: 'しゃ', shu: 'しゅ', sho: 'しょ', cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ', ja: 'じゃ', ju: 'じゅ', jo: 'じょ',
  jya: 'じゃ', jyu: 'じゅ', jyo: 'じょ', cya: 'ちゃ', cyu: 'ちゅ', cyo: 'ちょ',
})) kanaOf.set(romaji, kana);
for (const [kana, romaji] of Object.entries({ や: 'ya', ゆ: 'yu', よ: 'yo', わ: 'wa', を: 'o', ん: 'n' })) romajiOf.set(kana, romaji);
for (const [kana, romaji] of Object.entries({ ぢ: 'zi', づ: 'zu', ぢゃ: 'zya', ぢゅ: 'zyu', ぢょ: 'zyo' })) romajiOf.set(kana, romaji);

// Works while someone is typing: what can still become another letter stays romaji. At the end, a last n is ん.
export function toKana(text, isFinished = false) {
  let left = text.toLowerCase();
  let kana = '';
  while (left) {
    const length = [4, 3, 2, 1].find(n => left.length >= n && kanaOf.has(left.slice(0, n)));
    if (length) {
      kana += kanaOf.get(left.slice(0, length));
      left = left.slice(length);
    } else if (/^n'/.test(left)) {
      kana += 'ん';
      left = left.slice(2);
    } else if (/^n[^aiueoy']/.test(left) || (isFinished && left === 'n')) {
      kana += 'ん';
      left = left.slice(1);
    } else if (/^(?:([bcdfghjkmprstwz])\1|tch)/.test(left)) {
      kana += 'っ';
      left = left.slice(1);
    } else if (/^[a-z]{1,3}$/.test(left)) {
      return kana + left; // not a whole letter yet
    } else {
      kana += left[0];
      left = left.slice(1);
    }
  }
  return kana;
}

// Kana letter by letter in romaji, so the particle は is "ha". A ー makes the vowel before it longer.
function toRomaji(text) {
  const kana = toHiragana(text);
  let romaji = '';
  for (let i = 0; i < kana.length; i++) {
    const two = romajiOf.get(kana.slice(i, i + 2));
    if (kana[i] === 'ー') romaji += romaji.at(-1) ?? '';
    else if (kana[i] === 'っ') romaji += (romajiOf.get(kana.slice(i + 1, i + 3)) ?? romajiOf.get(kana[i + 1]) ?? '')[0] ?? '';
    else if (two && kana[i + 1]) { romaji += two; i++; } else romaji += romajiOf.get(kana[i]) ?? '';
  }
  return romaji;
}

// One way of writing for all the common ones: shi and si, tsu and tu, ō and ou, wo and o, with or without spaces.
function plain(romaji) {
  return romaji.toLowerCase().replace(/ā/g, 'aa').replace(/ī/g, 'ii').replace(/ū/g, 'uu').replace(/ē/g, 'ei').replace(/ō/g, 'ou')
    .replace(/[^a-z]/g, '')
    .replace(/tch/g, 'cch').replace(/ssh/g, 'ssy#').replace(/cch/g, 'tty#').replace(/sh/g, 'sy#').replace(/ch/g, 'ty#')
    .replace(/y#i/g, 'i').replace(/#/g, '')
    .replace(/cy/g, 'ty').replace(/dz/g, 'z').replace(/ts/g, 't').replace(/f/g, 'h').replace(/jy?i/g, 'zi').replace(/jy?/g, 'zy')
    .replace(/di/g, 'zi').replace(/du/g, 'zu').replace(/dy/g, 'zy').replace(/wo/g, 'o');
}

// In a phrase, は and へ can be typed as they sound or as they are written.
const loose = romaji => plain(romaji).replace(/ha/g, 'wa').replace(/he/g, 'e');

// Long vowels in katakana words are typed in many ways: koohii, kouhii, kōhī or ko-hi-.
const long = romaji => plain(romaji.toLowerCase().replace(/([aiueo])-/g, '$1$1')).replace(/ou/g, 'oo').replace(/ei/g, 'ee');

// Is the typed romaji, or kana, right for this letter, word or phrase?
export function isRight(typed, letter, needsTones) {
  if (isChinese(letter)) return isPinyinRight(typed, letter, needsTones);
  const [kana, romaji] = letter;
  const script = scriptOf(letter);
  const isKana = /[ぁ-ゖァ-ヶ]/.test(typed);
  const text = isKana ? toRomaji(toKana(typed, true)) : typed;
  if (!plain(text)) return false;
  const same = script === 'katakana' ? long : script === 'hiragana' && (kana.includes(' ') || kana.length > 4) ? loose : plain;
  return [romaji, ...(script === 'kanji' ? [] : [toRomaji(kana)])].some(answer => same(answer) === same(text));
}
