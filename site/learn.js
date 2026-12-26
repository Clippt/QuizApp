// Learning alone: a topic with its lessons, cards and word list, and the screen of one lesson.
import { lettersIn } from './game.js';
import { lessonsIn, exercisesFor } from './lessons.js';
import { $, el, store, chosen, nameOf, allSets, show, choices, card, listenButton, stopSound } from './page.js';
import { t, language } from './text.js';

let data;
let topic;    // the chosen set
let letters;  // everything in it
let at = 0;   // the card on screen
let lesson;   // the lesson being done: { index, left, total, done, asked, wrong }

const meaningOf = letter => letter[language === 'id' ? 2 : 3];
// What the hiragana stands for: the meaning of a word or phrase, or the reading of a letter.
const answerOf = letter => meaningOf(letter) ?? letter[1];
const japanese = (tag, text) => { const node = el(tag, text); node.lang = 'ja'; return node; };
const lessonKey = index => `lesson-${topic}-${index}`;

function button(text, className, onClick) {
  const node = el('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

/* A topic */

export function openTopic(id) {
  topic = id;
  letters = lettersIn(data, topic);
  const last = Number(store.get(`card-${topic}`));
  at = last < letters.length ? last : 0;
  $('search').value = '';
  $('topicTitle').textContent = nameOf(allSets(data), topic);
  drawLessons();
  drawCard();
  drawList();
  show('topic');
  $('topicTitle').focus({ preventScroll: true });
}

function drawView() {
  stopSound();
  for (const view of ['lessons', 'cards', 'list']) $(view).hidden = view !== chosen('view');
}

function drawLessons() {
  const lessons = lessonsIn(letters);
  const results = lessons.map((_, i) => store.get(lessonKey(i)));
  const next = results.indexOf(null);
  $('lessonsDone').textContent = t('lessonsDone', results.filter(r => r !== null).length, lessons.length);
  $('lessonList').replaceChildren(...lessons.map((items, i) => {
    const item = el('li');
    const state = results[i] === null ? '' : 'done';
    const start = button(undefined, `${state} ${i === next ? 'upNext' : ''}`, () => startLesson(i));
    const text = el('span');
    text.append(el('strong', t('lesson', i + 1)), japanese('small', items.map(letter => letter[0]).join('、')));
    start.append(el('b', state ? '✓' : i + 1), text);
    if (state) start.append(el('em', t('lessonScore', results[i])));
    item.append(start);
    return item;
  }));
}

function drawCard(hidden = $('hideAnswer').checked) {
  stopSound();
  const letter = letters[at];
  store.set(`card-${topic}`, at);
  $('cardCount').textContent = t('cardOf', at + 1, letters.length);
  $('card').classList.toggle('phrase', letter.length > 2);
  const [written, ...answer] = card(letter);
  $('card').replaceChildren(written, ...(hidden ? [button(t('reveal'), '', () => drawCard(false))] : [...answer, listenButton(letter)]));
  $('previous').disabled = at === 0;
  $('following').disabled = at === letters.length - 1;
}

function turnCard(step) {
  if (!step || !letters[at + step]) return;
  at += step;
  drawCard();
}

// The word list, with everything that has the searched text in it, in any of its forms.
function drawList() {
  const search = $('search').value.trim().toLowerCase();
  const tight = search.replaceAll(' ', '');
  const found = letters.filter(letter => letter.some((text, i) =>
    (i < 2 ? text.replaceAll(' ', '').includes(tight) : text.toLowerCase().includes(search))));
  $('found').textContent = found.length ? t('found', found.length) : t('nothingFound');
  $('words').replaceChildren(...found.map(letter => wordRow(letter, 'li')));
}

function wordRow(letter, tag) {
  const row = el(tag);
  const text = el('div');
  text.append(...card(letter));
  row.append(text, listenButton(letter, true));
  return row;
}

/* A lesson */

function startLesson(index) {
  const exercises = exercisesFor(lessonsIn(letters)[index], letters);
  lesson = { index, left: exercises, total: exercises.length, done: 0, asked: exercises.filter(e => e.type !== 'study').length, wrong: 0 };
  $('lessonEnd').hidden = true;
  $('exercise').hidden = false;
  show('lesson', () => { lesson = undefined; });
  drawExercise();
}

function drawProgress() {
  $('progress').max = lesson.total;
  $('progress').value = lesson.done;
}

function drawExercise() {
  drawProgress();
  if (!lesson.left.length) { finishLesson(); return; }
  const { type, letter } = lesson.left[0];
  const isPhrase = lesson.left[0].type !== 'study' && letter.length > 2;
  $('task').textContent = t({
    study: 'taskStudy',
    read: isPhrase ? 'taskMeaning' : 'askReading',
    listen: 'taskListen',
    recall: isPhrase ? 'taskJapanese' : 'askHiragana',
    build: 'taskBuild',
  }[type]);
  $('exercise').classList.toggle('phrase', isPhrase);
  $('checked').hidden = true;
  $('check').hidden = true;
  $('choices').replaceChildren();
  ({ study: drawStudy, build: drawBuild }[type] ?? drawPick)();
  $('task').focus({ preventScroll: true });
  scrollTo(0, 0);
}

function setPrompt(...parts) { $('asked').replaceChildren(...parts); }

function drawStudy() {
  const studied = lesson.left[0].letters;
  $('asked').className = `study ${studied[0].length > 2 ? 'wordRows' : 'letterCards'}`;
  setPrompt(...studied.map(letter => wordRow(letter, 'div')));
  $('checked').hidden = false;
  $('checked').className = '';
  $('outcome').textContent = '';
  $('solution').replaceChildren();
  $('continue').textContent = t('startQuiz');
}

function drawPick() {
  const { type, letter, options } = lesson.left[0];
  $('asked').className = '';
  if (type === 'listen') {
    const listen = listenButton(letter);
    setPrompt(listen);
    listen.click(); // plays right away; the button plays it again
  } else {
    setPrompt(type === 'read' ? japanese('b', letter[0]) : el('strong', answerOf(letter)));
  }
  $('choices').replaceChildren(...options.map((option, i) => {
    const pick = button(undefined, '', () => answer(option === letter, pick));
    pick.dataset.right = option === letter;
    pick.append(el('b', i + 1), type === 'read' ? el('span', answerOf(option)) : japanese('span', option[0]));
    return pick;
  }));
}

// Words move between the bank and the line when they are tapped.
function drawBuild() {
  const { letter, words } = lesson.left[0];
  $('asked').className = '';
  const line = el('div', undefined, 'line');
  const bank = el('div', undefined, 'bank');
  setPrompt(el('strong', meaningOf(letter)));
  bank.append(...words.map(word => {
    const tile = button(word, 'tile', () => {
      (tile.parentNode === bank ? line : bank).append(tile);
      $('check').disabled = !line.children.length;
      tile.focus({ preventScroll: true });
    });
    tile.lang = 'ja';
    return tile;
  }));
  line.ariaLabel = t('yourAnswer');
  line.role = 'group';
  $('choices').replaceChildren(line, bank);
  $('check').hidden = false;
  $('check').disabled = true;
  $('check').onclick = () => {
    const built = [...line.children].map(tile => tile.textContent).join(' ');
    line.classList.add(built === letter[0] ? 'right' : 'wrong');
    answer(built === letter[0]);
  };
}

function answer(isRight, picked) {
  const exercise = lesson.left[0];
  stopSound();
  for (const node of $('choices').querySelectorAll('button')) {
    node.disabled = true;
    if (node.dataset.right === 'true') node.classList.add('right');
  }
  if (!isRight) {
    picked?.classList.add('wrong');
    if (!exercise.again) lesson.wrong++;
  }
  exercise.failed = !isRight;
  $('check').hidden = true;
  $('checked').hidden = false;
  $('checked').className = isRight ? 'good' : 'bad';
  $('outcome').textContent = t(isRight ? 'right' : 'comesBack');
  $('solution').replaceChildren(...card(exercise.letter), listenButton(exercise.letter));
  $('continue').textContent = t('continue');
  $('continue').focus({ preventScroll: true });
  $('checked').scrollIntoView({ block: 'nearest' });
}

// What went wrong comes back at the end of the lesson, until it's right.
function goOn() {
  const exercise = lesson.left.shift();
  if (exercise.failed) lesson.left.push({ ...exercise, failed: false, again: true });
  else lesson.done++;
  drawExercise();
}

function finishLesson() {
  stopSound();
  const { index, asked, wrong } = lesson;
  const score = Math.round(100 * (asked - wrong) / asked);
  store.set(lessonKey(index), Math.max(score, Number(store.get(lessonKey(index)) ?? 0)));
  $('exercise').hidden = true;
  $('lessonEnd').hidden = false;
  $('endTitle').textContent = t('lessonFinished', index + 1);
  $('endRemark').textContent = t('firstTry', asked - wrong, asked) + (wrong ? '' : t('perfect'));
  $('nextLesson').hidden = index + 1 >= lessonsIn(letters).length;
  $('endTitle').focus({ preventScroll: true });
}

function onKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('input[type=search]')) return;
  if (!$('topic').hidden && !$('cards').hidden && !event.target.matches('input')) turnCard({ ArrowLeft: -1, ArrowRight: 1 }[event.key] ?? 0);
  if ($('lesson').hidden || $('exercise').hidden) return;
  const pick = $('choices').children[Number(event.key) - 1];
  if (pick?.matches('button') && !pick.disabled) pick.click();
}

export function setUpLearning(quizData, { onBack, onQuiz }) {
  data = quizData;
  $('views').append(...choices('view', ['lessons', 'cards', 'list'].map(id => ({ id, name: t(`view-${id}`) })), 'lessons'));
  drawView();
  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  on('views', 'change', drawView);
  on('topicBack', 'click', onBack);
  on('previous', 'click', () => turnCard(-1));
  on('following', 'click', () => turnCard(1));
  on('hideAnswer', 'change', () => drawCard());
  on('search', 'input', drawList);
  on('quizThis', 'click', () => onQuiz(topic));
  on('lessonBack', 'click', () => openTopic(topic));
  on('endBack', 'click', () => openTopic(topic));
  on('continue', 'click', goOn);
  on('nextLesson', 'click', () => startLesson(lesson.index + 1));
  addEventListener('keydown', onKey);
}
