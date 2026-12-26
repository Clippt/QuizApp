// Checks site/hiragana.json so that a typo can't break the live quiz.
import { existsSync, readFileSync } from 'node:fs';

const data = JSON.parse(readFileSync(new URL('../site/hiragana.json', import.meta.url), 'utf8'));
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

const ids = new Set();
const seen = new Set();
for (const { id, name, group, letters } of data.sets ?? []) {
  if (!/^[a-z0-9]+$/.test(id ?? '')) problems.push(`set id "${id}" must be lowercase letters and digits`);
  if (ids.has(id)) problems.push(`set id "${id}" is already used`);
  ids.add(id);
  if (!['words', 'phrases', 'letters'].includes(group)) problems.push(`set "${id}" needs "group": "words", "phrases" or "letters"`);
  if (!inBoth(name)) problems.push(`the name of set "${id}" must have an "id" (Indonesian) and an "en" (English) text`);
  for (const letter of letters ?? []) {
    if (!Array.isArray(letter) || letter.length !== (group === 'letters' ? 2 : 4) || !letter.every(isText)) {
      problems.push(`${id}: ${JSON.stringify(letter)} must look like ["あ", "a"], or ["ありがとう", "arigatou", "Terima kasih", "Thank you"] for a phrase`);
      continue;
    }
    if (seen.has(letter[0])) problems.push(`${id}: ${letter[0]} is there twice`);
    seen.add(letter[0]);
    const sound = `../site/audio/${letter[1].toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')}.mp3`;
    if (!existsSync(new URL(sound, import.meta.url))) problems.push(`${id}: ${letter[0]} has no sound, run scripts/make-audio.py`);
  }
  if (new Set((letters ?? []).map(l => l?.[1])).size < 4) problems.push(`set "${id}" needs at least 4 different readings`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${seen.size} letters and phrases in ${data.sets.length} sets look good.`);
