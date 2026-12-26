// Learning alone: a topic with its lessons, cards and word list, and the screen of one lesson.
import { lettersIn } from './game.js';
import { lessonsIn, exercisesFor, assessmentFor } from './lessons.js';
import { $, el, store, chosen, nameOf, allSets, inLearningOrder, show, choices, card, listenButton, stopSound } from './page.js';
import { goals, load, setGoal, saveAnswer, saveLesson, saveTest, importOldLessons, streakOf, xpToday, xpInAll, learned, dayOf, daysAgo } from './progress.js';
import { t, language } from './text.js';

const ASSESSMENT = 10; // questions
const MOST_WEAK = 8;   // items shown under "worth repeating"

let data;
let topic;    // the chosen set
let letters;  // everything in it
let at = 0;   // the card on screen
let viewed;   // the admin is looking at someone else's progress: { name, progress, onBack }
let lesson;   // the lesson or daily assessment being done: { index, isTest, left, total, done, asked, wrong }

const meaningOf = letter => letter[language === 'id' ? 2 : 3];
// What the hiragana stands for: the meaning of a word or phrase, or the reading of a letter.
const answerOf = letter => meaningOf(letter) ?? letter[1];
const japanese = (tag, text) => { const node = el(tag, text); node.lang = 'ja'; return node; };
const lessonKey = index => `${topic}-${index}`;

function button(text, className, onClick) {
  const node = el('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

/* A topic */

function selectTopic(id) {
  topic = id;
  letters = lettersIn(data, topic);
}

export function openTopic(id) {
  selectTopic(id);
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
  const done = load().lessons;
  const results = lessons.map((_, i) => done[lessonKey(i)]);
  const next = results.indexOf(undefined);
  $('lessonsDone').textContent = t('lessonsDone', results.filter(r => r !== undefined).length, lessons.length);
  $('lessonList').replaceChildren(...lessons.map((items, i) => {
    const item = el('li');
    const state = results[i] === undefined ? '' : 'done';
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

/* Progress */

function drawStats(target, stats) {
  $(target).replaceChildren(...stats.map(([name, value]) => {
    const item = el('div');
    item.append(el('dt', t(name)), el('dd', value.toLocaleString(language)));
    return item;
  }));
}

// The short version on the front page.
export function drawToday() {
  const progress = load();
  const xp = xpToday(progress);
  drawStats('todayStats', [['streak', streakOf(progress)], ['xpToday', xp], ['itemsLearned', learned(data, progress).length]]);
  $('goalBar').max = progress.goal;
  $('goalBar').value = xp;
  $('goalNote').textContent = xp < progress.goal ? t('goalLeft', progress.goal - xp) : t('goalReached');
}

export function openProgress(someone) {
  viewed = someone;
  $('progressTitle').textContent = someone?.name ?? t('progressTitle');
  $('assessmentPanel').hidden = $('goals').hidden = $('topicLead').hidden = Boolean(someone);
  $('manage').hidden = true;
  drawProgressPage();
  show('myProgress');
  $('progressTitle').focus({ preventScroll: true });
}

function drawProgressPage() {
  const progress = viewed?.progress ?? load();
  const items = learned(data, progress);
  drawStats('stats', [['streak', streakOf(progress)], ['xpToday', xpToday(progress)], ['xpTotal', xpInAll(progress)], ['itemsLearned', items.length]]);

  const test = progress.days[dayOf(new Date())]?.test;
  $('assessmentNote').textContent = !items.length ? t('assessmentLocked') : test ? t('assessmentToday', test.right, test.asked) : t('assessmentLead');
  $('startAssessment').textContent = t(test ? 'repeatAssessment' : 'startAssessment');
  $('startAssessment').disabled = !items.length;

  drawWeek(progress);
  $(`goal-${progress.goal}`).checked = true;
  const known = new Set(items.map(item => item.letter[0]));
  $('topicBars').replaceChildren(...inLearningOrder(data).map(set => topicRow(set, known)));

  // Answered wrong the last time they were asked.
  const weak = items.filter(item => item.time && item.strength === 0).slice(0, MOST_WEAK);
  $('weak').hidden = !weak.length;
  $('weakWords').replaceChildren(...weak.map(item => wordRow(item.letter, 'li')));
}

// A topic with a numbered button for each lesson, which shows whether it's done and opens it.
function topicRow(set, known) {
  const lessons = lessonsIn(set.letters);
  const isDone = index => lessons[index].every(([kana]) => known.has(kana)); // also when learned through "All vocabulary"
  const done = lessons.filter((_, i) => isDone(i)).length;
  const row = el('li');
  const state = done === lessons.length ? 'finished' : done ? 'underway' : 'notStarted';
  const numbers = el('div');
  numbers.append(...lessons.map((_, i) => {
    const open = button(isDone(i) ? '✓' : i + 1, isDone(i) ? 'done' : '', () => { selectTopic(set.id); startLesson(i); });
    open.ariaLabel = `${t('lesson', i + 1)}: ${t(isDone(i) ? 'finished' : 'notDone')}`;
    open.title = open.ariaLabel;
    open.disabled = Boolean(viewed);
    return open;
  }));
  row.append(el('strong', set.name[language]), el('span', t(state), `state ${state}`), el('p', t('lessonsDone', done, lessons.length)), numbers);
  return row;
}

function drawWeek(progress) {
  const days = [6, 5, 4, 3, 2, 1, 0].map(daysAgo).map(date => ({ date, ...progress.days[dayOf(date)] }));
  const highest = Math.max(progress.goal, ...days.map(day => day.xp ?? 0));
  $('week').replaceChildren(...days.map(({ date, xp = 0, test }) => {
    const item = el('li', undefined, xp >= progress.goal ? 'reached' : '');
    const bar = el('i');
    bar.style.height = `${100 * xp / highest}%`;
    const column = el('span');
    column.append(bar);
    item.append(el('strong', xp), column, el('small', date.toLocaleDateString(language, { weekday: 'short' })),
      el('em', test ? `${test.right}/${test.asked}` : '–'));
    item.title = `${date.toLocaleDateString(language, { dateStyle: 'full' })}: ${xp} XP`;
    return item;
  }));
}

function startAssessment() {
  const items = learned(data, load());
  if (!items.length) { openProgress(); return; }
  const poolOf = group => lettersIn(data, `all-${group}`);
  begin({ isTest: true, left: assessmentFor(items, ASSESSMENT, poolOf), missed: [] });
}

/* A lesson, or the daily assessment */

function startLesson(index) {
  begin({ index, left: exercisesFor(lessonsIn(letters)[index], letters) });
}

function begin(started) {
  lesson = { ...started, total: started.left.length, done: 0, asked: started.left.filter(e => e.type !== 'study').length, wrong: 0 };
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
    if (lesson.isTest) lesson.missed.push(exercise.letter);
  }
  if (!exercise.again) saveAnswer(exercise.letter, isRight);
  exercise.failed = !isRight;
  $('check').hidden = true;
  $('checked').hidden = false;
  $('checked').className = isRight ? 'good' : 'bad';
  $('outcome').textContent = t(isRight ? 'right' : lesson.isTest ? 'wrong' : 'comesBack');
  $('solution').replaceChildren(...card(exercise.letter), listenButton(exercise.letter));
  $('continue').textContent = t('continue');
  $('continue').focus({ preventScroll: true });
  $('checked').scrollIntoView({ block: 'nearest' });
}

// What went wrong comes back at the end of the lesson, until it's right. The assessment asks everything once.
function goOn() {
  const exercise = lesson.left.shift();
  if (exercise.failed && !lesson.isTest) lesson.left.push({ ...exercise, failed: false, again: true });
  else lesson.done++;
  drawExercise();
}

function finishLesson() {
  stopSound();
  const { index, isTest, asked, wrong } = lesson;
  const right = asked - wrong;
  const xp = isTest ? saveTest(right, asked) : saveLesson(lessonKey(index), right, asked);
  const missed = isTest ? [...new Set(lesson.missed)] : [];
  $('exercise').hidden = true;
  $('lessonEnd').hidden = false;
  $('endTitle').textContent = isTest ? t('assessmentDone') : t('lessonFinished', index + 1);
  $('endRemark').textContent = t(isTest ? 'correctOf' : 'firstTry', right, asked) + (wrong ? '' : t('perfect'));
  $('endXp').hidden = !xp;
  $('endXp').textContent = t('earned', xp);
  $('endMissed').hidden = !missed.length;
  $('endMissed').replaceChildren(...missed.map(letter => wordRow(letter, 'li')));
  $('nextLesson').hidden = isTest || index + 1 >= lessonsIn(letters).length;
  $('endBack').textContent = t(isTest ? 'seeProgress' : 'toTopic');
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
  importOldLessons(data);
  $('goals').append(...choices('goal', goals.map(xp => ({ id: xp, name: `${xp} XP` }))));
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
  const leaveLesson = () => (lesson.isTest ? openProgress() : openTopic(topic));
  on('lessonBack', 'click', leaveLesson);
  on('endBack', 'click', leaveLesson);
  on('assessment', 'click', startAssessment);
  on('startAssessment', 'click', startAssessment);
  on('seeProgress', 'click', () => openProgress());
  on('progressBack', 'click', () => (viewed ? viewed.onBack() : onBack()));
  on('goals', 'change', () => { setGoal(Number(chosen('goal'))); drawProgressPage(); });
  on('continue', 'click', goOn);
  on('nextLesson', 'click', () => startLesson(lesson.index + 1));
  addEventListener('keydown', onKey);
}
