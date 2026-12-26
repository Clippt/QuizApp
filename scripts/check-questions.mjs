// Checks site/questions.json so that a typo can't break the live quiz.
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? new URL('../site/questions.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const problems = [];
const isText = value => typeof value === 'string' && value.trim() !== '';

if (!isText(data.title)) problems.push('"title" is missing');
for (const key of ['questionsPerRound', 'secondsPerQuestion']) {
  if (!Number.isInteger(data[key]) || data[key] < 1) problems.push(`"${key}" must be a whole number above 0`);
}
if (!Array.isArray(data.categories) || !data.categories.length) problems.push('"categories" is empty');

const ids = new Set(['mixed']);
let count = 0;
for (const category of data.categories ?? []) {
  if (!/^[a-z0-9]+$/.test(category.id ?? '')) problems.push(`category id "${category.id}" must be lowercase letters and digits`);
  if (ids.has(category.id)) problems.push(`category id "${category.id}" is already used`);
  ids.add(category.id);
  if (!isText(category.name)) problems.push(`category "${category.id}" has no name`);
  if (!category.questions?.length) problems.push(`category "${category.id}" has no questions`);
  for (const item of category.questions ?? []) {
    count++;
    const where = `${category.id}: "${item.q}"`;
    const options = item.options ?? [];
    if (!isText(item.q)) problems.push(`${category.id}: a question has no text`);
    if (options.length < 2 || options.length > 6 || !options.every(isText)) problems.push(`${where} needs 2 to 6 text options`);
    if (new Set(options).size !== options.length) problems.push(`${where} has a repeated option`);
    if (!options.includes(item.answer)) problems.push(`${where}: the answer must match one option exactly`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${count} questions in ${data.categories.length} categories look good.`);
