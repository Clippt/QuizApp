// Checks site/japanese.json, site/chinese.json and site/trivia.json so that a typo can't break the live quiz.
import { existsSync, readFileSync } from 'node:fs';
import { isChinese, keyOf, syllablesOf, withMark } from '../site/pinyin.js';

const data = JSON.parse(readFileSync(new URL('../site/japanese.json', import.meta.url), 'utf8'));
const chinese = JSON.parse(readFileSync(new URL('../site/chinese.json', import.meta.url), 'utf8'));
const problems = [];
const isText = value => typeof value === 'string' && value.trim() !== '';

const inBoth = value => isText(value?.id) && isText(value?.en);

if (!inBoth(data.title)) problems.push('"title" must have an "id" (Indonesian) and an "en" (English) text');
for (const key of ['questionsPerRound', 'secondsPerQuestion', 'secondsBetweenQuestions']) {
  if (!Number.isInteger(data[key]) || data[key] < 1) problems.push(`"${key}" must be a whole number above 0`);
}
if (!data.questionCounts?.every(n => Number.isInteger(n) && n > 0) || !data.questionCounts.includes(data.questionsPerRound)) {
  problems.push('"questionCounts" must be whole numbers, and include "questionsPerRound"');
}
if (!data.timeChoices?.every(n => Number.isInteger(n) && n >= 0) || !data.timeChoices.includes(data.secondsPerQuestion)) {
  problems.push('"timeChoices" must be whole numbers (0 is no timer), and include "secondsPerQuestion"');
}
if (!data.pauseChoices?.every(n => Number.isInteger(n) && n >= 0) || !data.pauseChoices.includes(data.secondsBetweenQuestions)) {
  problems.push('"pauseChoices" must be whole numbers (0 is manual), and include "secondsBetweenQuestions"');
}
if (!Array.isArray(data.lookAlikes) || !data.lookAlikes.every(isText)) problems.push('"lookAlikes" must be a list of texts');
if (!Array.isArray(data.sets) || !data.sets.length) problems.push('"sets" is empty');

const PARTS = { letters: 2, words: 4, phrases: 4, katakana: 2, loanwords: 4, kanji: 5, tones: 5, chinese: 5 }; // how many texts each item has
const ids = new Set();
const seen = new Set();
const tones = new Set(chinese.sets.filter(({ group }) => group === 'tones').flatMap(({ letters }) => letters.map(letter => JSON.stringify(letter))));
for (const { id, name, group, letters } of [...data.sets ?? [], ...chinese.sets]) {
  if (!/^[a-z0-9]+$/.test(id ?? '')) problems.push(`set id "${id}" must be lowercase letters and digits`);
  if (ids.has(id)) problems.push(`set id "${id}" is already used`);
  ids.add(id);
  if (!(group in PARTS)) problems.push(`set "${id}" needs "group": one of ${Object.keys(PARTS).join(', ')}`);
  if (!inBoth(name)) problems.push(`the name of set "${id}" must have an "id" (Indonesian) and an "en" (English) text`);
  for (const letter of letters ?? []) {
    if (!Array.isArray(letter) || letter.length !== PARTS[group] || !letter.every(isText)) {
      problems.push(`${id}: ${JSON.stringify(letter)} must look like ["あ", "a"], or ["ありがとう", "arigatou", "Terima kasih", "Thank you"] for a phrase, and with the reading in hiragana at the end for kanji`);
      continue;
    }
    const isBoth = group === 'chinese' && tones.has(JSON.stringify(letter)); // a word may be in a topic about tones and in one about its meaning
    if (seen.has(keyOf(letter)) && !isBoth) problems.push(`${id}: ${letter[0]} is there twice`);
    seen.add(keyOf(letter));
    if (['tones', 'chinese'].includes(group)) {
      const plain = text => text.replace(/[ ']/g, '');
      if (!isChinese(letter) || syllablesOf(letter).length !== [...letter[0]].length) problems.push(`${id}: ${letter[0]} needs its pinyin with numbers at the end, such as "ni3 hao3"`);
      else if (plain(letter[1]) !== syllablesOf(letter).map(withMark).join('')) problems.push(`${id}: ${letter[0]} is ${letter[1]} but also ${letter[4]}`);
      else if (!existsSync(new URL(`../site/audio/zh/${letter[4].replaceAll(' ', '-')}.mp3`, import.meta.url))) problems.push(`${id}: ${letter[0]} has no sound, run scripts/chinese-audio.py`);
      continue;
    }
    const sound = `../site/audio/${letter[1].toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')}.mp3`;
    if (!existsSync(new URL(sound, import.meta.url))) problems.push(`${id}: ${letter[0]} has no sound, run scripts/make-audio.py`);
  }
  if (new Set((letters ?? []).map(l => l?.[1])).size < 4) problems.push(`set "${id}" needs at least 4 different readings`);
}

// Each text is one for both languages, or [Indonesian, English].
const trivia = JSON.parse(readFileSync(new URL('../site/trivia.json', import.meta.url), 'utf8'));
const asked = new Set();
for (const { id, name, questions } of trivia) {
  if (!/^[a-z0-9]+$/.test(id ?? '') || ids.has(id)) problems.push(`category id "${id}" must be new, in lowercase letters and digits`);
  ids.add(id);
  if (!inBoth(name)) problems.push(`the name of category "${id}" must have an "id" (Indonesian) and an "en" (English) text`);
  for (const question of questions ?? []) {
    const isBilingual = text => isText(text) || (Array.isArray(text) && text.length === 2 && text.every(isText));
    if (!Array.isArray(question) || question.length !== 6 || !question.every(isBilingual)) {
      problems.push(`${id}: ${JSON.stringify(question)} must be a question, its right answer, three wrong ones and an explanation`);
      continue;
    }
    const [text] = [question[0]].flat();
    if (asked.has(text)) problems.push(`${id}: "${text}" is there twice`);
    asked.add(text);
    for (const side of [0, 1]) {
      if (new Set(question.slice(1, 5).map(option => (Array.isArray(option) ? option[side] : option))).size < 4) problems.push(`${id}: "${text}" has the same answer twice`);
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${seen.size} letters and phrases in ${data.sets.length + chinese.sets.length} sets, and ${asked.size} questions in ${trivia.length} categories look good.`);
