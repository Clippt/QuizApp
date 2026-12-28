// Learning alone: a topic with its lessons, cards and word list, and the screen of one lesson.
import { lettersIn } from './game.js';
import { lessonsIn, exercisesFor, assessmentFor, practiceFor, examFor } from './lessons.js';
import { $, el, store, chosen, nameOf, allSets, inLearningOrder, show, choices, card, listenButton, stopSound, scriptNames, scriptOfSet, langOf, toneLines } from './page.js';
import { load, saveAnswer, saveLesson, savePractice, saveTest, saveExam, examsPassed, examKinds, rightAnswers, PASS, importOldLessons, streakOf, xpToday, xpInAll, learned, dayOf, daysAgo } from './progress.js';
import { toKana, toKatakana, scriptOf, isCharacters, scripts, isRight as isTypedRight } from './kana.js';
import { isChinese, keyOf, plainPinyin, tonesOf, withTones } from './pinyin.js';
import { checkRecording, warmUpCheck } from './pronounce.js';
import { canRecord, startRecording, stopRecording } from './record.js';
import { t, language } from './text.js';

const ASSESSMENT = 10; // questions
const PRACTICE = 10;
const EXAM = 15;
const MOST_WEAK = 8;   // items shown under "worth repeating"

let data;
let topic;    // the chosen set
let letters;  // everything in it
let at = 0;   // the card on screen
let viewed;   // the admin is looking at someone else's progress: { name, progress, onBack }
let lesson;   // the lesson or daily assessment being done: { index, isTest, practice, exam, once, left, total, done, asked, wrong }

const meaningOf = letter => letter[language === 'id' ? 2 : 3];
// What the letters stand for: the meaning of a word or phrase, or the reading of a letter.
const answerOf = letter => meaningOf(letter) ?? letter[1];
const written = (tag, letter, text = letter[0]) => { const node = el(tag, text); node.lang = langOf(letter); return node; };
const nameOfScript = letter => scriptNames[scriptOf(letter)];
const groupOf = letter => data.sets.find(set => set.letters.includes(letter)).group;
const examText = (what, kind) => t(`${what}-${kind}${groupOf(letters[0]) === 'tones' && kind !== 'speak' ? '-tones' : ''}`);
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
  const chinese = isChinese(letters[0]);
  const byPicking = isCharacters(letters[0]);
  const forTones = groupOf(letters[0]) === 'tones';
  $('readingTitle').textContent = forTones ? t('practiceTone') : t('practiceReading', t(chinese ? 'pinyin' : 'romaji'));
  $('readingNote').textContent = t(forTones ? 'practiceToneNote' : 'practiceRomajiNote');
  $('kanaTitle').textContent = t(forTones ? 'practiceDictation' : chinese ? 'practiceCharacters' : byPicking ? 'practiceKanji' : 'practiceKana', nameOfScript(letters[0]));
  $('kanaNote').textContent = t(forTones ? 'practiceDictationNote' : byPicking ? 'practiceCharactersNote' : 'practiceKanaNote', nameOfScript(letters[0]));
  $('voice').hidden = chinese;
  $('voiceChinese').hidden = !chinese;
  $('about').replaceChildren(...aboutTopic());
  drawLessons();
  drawExams();
  drawCard();
  drawList();
  show('topic');
  markCurrent(); // the list can only scroll once it's on the page
  $('topicTitle').focus({ preventScroll: true });
}

// What to know before starting: the four tones, or what the topic is about.
function aboutTopic() {
  const { id, note, letters: all } = data.sets.find(set => set.letters.includes(letters[0]));
  if (topic !== id && !lesson) return [];
  if (note) return [el('p', note[language])];
  if (id !== 'zhtones') return [];
  const guide = el('ol', undefined, 'toneGuide');
  guide.append(...[1, 2, 3, 4, 5].map((tone, i) => {
    const item = el('li');
    const text = el('div');
    text.append(el('strong', t(`tone-${tone}`)), el('span', t(`toneNote-${tone}`)));
    item.append(toneLines([tone]), text, listenButton(all[i], true));
    return item;
  }));
  return [el('p', t('toneLead')), guide];
}

function drawView() {
  stopSound();
  const views = { cards: 'cards', lessons: 'lessons', practice: 'practiceKinds', exam: 'exams' };
  for (const [view, id] of Object.entries(views)) $(id).hidden = view !== chosen('view');
  markCurrent();
}

function drawLessons() {
  const lessons = lessonsIn(letters);
  const done = load().lessons;
  const results = lessons.map((_, i) => done[lessonKey(i)]);
  const next = results.indexOf(undefined);
  const { right, asked } = rightAnswers(data, load(), [topic]);
  $('lessonsDone').textContent = t('lessonsDone', results.filter(r => r !== undefined).length, lessons.length) + (asked ? `, ${t('rightOf', right, asked)}` : '');
  $('lessonList').replaceChildren(...lessons.map((items, i) => {
    const item = el('li');
    const state = results[i] === undefined ? '' : 'done';
    const start = button(undefined, `${state} ${i === next ? 'upNext' : ''}`, () => startLesson(i));
    const text = el('span');
    text.append(el('strong', t('lesson', i + 1)), written('small', items[0], items.map(letter => letter[0]).join('、')));
    start.append(el('b', state ? '✓' : i + 1), text);
    if (state) start.append(el('em', t('lessonScore', results[i])));
    item.append(start);
    return item;
  }));
}

// A topic is finished once its lessons are done and all three exams are passed.
function topicState(progress, id, known) {
  const lessons = lessonsIn(lettersIn(data, id));
  const done = lessons.filter(items => items.every(letter => known.has(keyOf(letter)))).length; // also when learned through "All vocabulary"
  const passed = examsPassed(progress, id);
  const isFinished = done === lessons.length && passed.length === examKinds.length;
  return { done, lessons: lessons.length, passed, isFinished, isReady: done === lessons.length };
}

const knownIn = progress => new Set(learned(data, progress).map(item => keyOf(item.letter)));

function drawExams() {
  const progress = load();
  const { done, lessons, passed, isFinished, isReady } = topicState(progress, topic, knownIn(progress));
  $('examLead').textContent = t('examLead', Math.min(EXAM, letters.length), PASS);
  $('examState').textContent = isFinished ? t('topicFinished') : t('topicLeft', done, lessons, passed.length, examKinds.length);
  $('examState').className = isFinished ? 'state finished' : isReady ? 'state underway' : 'state';
  $('examKinds').replaceChildren(...examKinds.map(kind => {
    const best = progress.exams[`${topic}-${kind}`];
    const start = button(undefined, passed.includes(kind) ? 'done' : '', () => startExam(kind));
    const text = el('span');
    text.append(el('strong', examText('exam', kind)), el('small', examText('examNote', kind)));
    start.append(text, el('em', best === undefined ? t('examNew') : t(passed.includes(kind) ? 'examPassed' : 'examFailed', best)));
    const item = el('li');
    item.append(start);
    return item;
  }));
}

function drawCard() {
  stopSound();
  const letter = letters[at];
  store.set(`card-${topic}`, at);
  $('cardCount').textContent = t('cardOf', at + 1, letters.length);
  $('card').classList.toggle('phrase', letter.length > 2);
  $('card').replaceChildren(...card(letter), listenButton(letter));
  markCurrent();
}

// With the arrow keys.
function turnCard(step) {
  if (!step || !letters[at + step]) return;
  at += step;
  drawCard();
}

// Which one in the list is on the card.
function markCurrent() {
  const list = $('words');
  for (const pick of list.querySelectorAll('.pick')) {
    const isCurrent = pick.dataset.kana === letters[at][0];
    pick.ariaCurrent = String(isCurrent);
    if (!isCurrent) continue;
    // Keeps it in sight in the list, without moving the page.
    const [row, box] = [pick.parentNode.getBoundingClientRect(), list.getBoundingClientRect()];
    if (row.top < box.top) list.scrollTop -= box.top - row.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  }
}

function openCard(letter) {
  at = letters.indexOf(letter);
  drawCard();
  if ($('cardCount').getBoundingClientRect().top < 0) $('cardCount').scrollIntoView({ block: 'start' });
}

// The list beside the card, with everything that has the searched text in it, in any of its forms.
function drawList() {
  const search = $('search').value.trim().toLowerCase();
  const tight = search.replaceAll(' ', '');
  const found = letters.filter(letter => (isChinese(letter) && plainPinyin(letter).includes(tight.replaceAll('ü', 'v'))) || letter.some((text, i) =>
    (i < 2 ? text.replaceAll(' ', '').includes(tight) : text.toLowerCase().includes(search))));
  $('found').textContent = found.length ? t('found', found.length) : t('nothingFound');
  $('words').replaceChildren(...found.map(letter => wordRow(letter, 'li', () => openCard(letter))));
  $('words').scrollTop = 0;
  if (search && found.length && !found.includes(letters[at])) { at = letters.indexOf(found[0]); drawCard(); } // the card shows what was searched
  else markCurrent();
}

// onPick: what happens when someone presses the row itself.
function wordRow(letter, tag, onPick) {
  const row = el(tag);
  const text = onPick ? button(undefined, 'pick', onPick) : el('div');
  text.dataset.kana = letter[0];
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

// Progress came from another device: shows it at once on the page that is open.
export function drawArrived() {
  if (!$('home').hidden) drawToday();
  else if (!$('myProgress').hidden && !viewed) drawProgressPage();
}

export function openProgress(someone) {
  viewed = someone;
  $('progressTitle').textContent = someone?.name ?? t('progressTitle');
  $('assessmentPanel').hidden = $('goalLine').hidden = $('topicLead').hidden = $('syncLine').hidden = Boolean(someone);
  $('manage').hidden = true;
  drawProgressPage();
  show('myProgress');
  $('progressTitle').focus({ preventScroll: true });
}

function drawProgressPage() {
  const progress = viewed?.progress ?? load();
  const items = learned(data, progress);

  const test = progress.days[dayOf(new Date())]?.test;
  $('assessmentNote').textContent = !items.length ? t('assessmentLocked') : test ? t('assessmentToday', test.right, test.asked) : t('assessmentLead');
  $('startAssessment').textContent = t(test ? 'repeatAssessment' : 'startAssessment');
  $('startAssessment').disabled = !items.length;

  drawWeek(progress);
  $('goalNow').textContent = t('goalNow', progress.goal);
  const known = knownIn(progress);
  const states = inLearningOrder(data).map(set => topicState(progress, set.id, known));
  const total = pick => states.reduce((sum, state) => sum + pick(state), 0);
  const { right, asked } = rightAnswers(data, progress);
  drawStats('stats', [['streak', streakOf(progress)], ['xpToday', xpToday(progress)], ['xpTotal', xpInAll(progress)], ['itemsLearned', items.length],
    ['totalLessons', `${total(state => state.done)}/${total(state => state.lessons)}`],
    ['totalRight', asked ? `${right}/${asked}` : '–'],
    ['totalExams', `${total(state => state.passed.length)}/${states.length * examKinds.length}`],
    ['totalTopics', `${states.filter(state => state.isFinished).length}/${states.length}`]]);
  $('topicBars').replaceChildren(...scripts.flatMap(script => [el('li', scriptNames[script], 'script'),
    ...inLearningOrder(data).filter(set => scriptOfSet(set) === script).map(set => topicRow(set, known, progress))]));

  // Answered wrong the last time they were asked.
  const weak = items.filter(item => item.time && item.strength === 0).slice(0, MOST_WEAK);
  $('weak').hidden = !weak.length;
  $('weakWords').replaceChildren(...weak.map(item => wordRow(item.letter, 'li')));
}

// A topic with a numbered button for each lesson, which shows whether it's done and opens it.
function topicRow(set, known, progress) {
  const lessons = lessonsIn(set.letters);
  const isDone = index => lessons[index].every(letter => known.has(keyOf(letter))); // also when learned through "All vocabulary"
  const { done, passed, isFinished, isReady } = topicState(progress, set.id, known);
  const { right, asked } = rightAnswers(data, progress, [set.id]);
  const row = el('li');
  const state = isFinished ? 'finished' : isReady ? 'examsLeft' : done || passed.length ? 'underway' : 'notStarted';
  const numbers = el('div');
  const exam = button(t('view-exam'), passed.length === examKinds.length ? 'done exam' : 'exam', () => { $('view-exam').checked = true; drawView(); openTopic(set.id); });
  exam.disabled = Boolean(viewed);
  numbers.append(...lessons.map((_, i) => {
    const open = button(isDone(i) ? '✓' : i + 1, isDone(i) ? 'done' : '', () => { selectTopic(set.id); startLesson(i); });
    open.ariaLabel = `${t('lesson', i + 1)}: ${t(isDone(i) ? 'finished' : 'notDone')}`;
    open.title = open.ariaLabel;
    open.disabled = Boolean(viewed);
    return open;
  }), exam);
  row.append(el('strong', set.name[language]), el('span', t(state), `state ${state}`), el('p', [t('lessonsDone', done, lessons.length), ...(asked ? [t('rightOf', right, asked)] : []), t('examsDone', passed.length, examKinds.length)].join(', ')), numbers);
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
  begin({ isTest: true, once: true, left: assessmentFor(items, ASSESSMENT, poolOf), missed: [] });
}

// With what was learned in this topic, or its first items when nothing was yet.
function startPractice(kind) {
  const group = groupOf(letters[0]);
  const all = new Map(learned(data, load()).map(item => [keyOf(item.letter), item]));
  const known = letters.filter(letter => all.has(keyOf(letter))).map(letter => ({ ...all.get(keyOf(letter)), letter, group })); // a word may be in two groups
  const items = known.length ? known : letters.slice(0, PRACTICE).map(letter => ({ letter, group, strength: 0, time: 0 }));
  begin({ practice: kind, left: practiceFor(kind, items, PRACTICE, lettersIn(data, `all-${group}`)) });
}

function startExam(kind) {
  const group = groupOf(letters[0]);
  begin({ exam: kind, once: true, left: examFor(kind, letters, group, EXAM, lettersIn(data, `all-${group}`)), missed: [] });
}

/* A lesson, practice, an exam, or the daily assessment */

function startLesson(index) {
  begin({ index, left: exercisesFor(lessonsIn(letters)[index], letters, groupOf(letters[0])) });
}

function begin(started) {
  lesson = { ...started, total: started.left.length, done: 0, asked: started.left.filter(e => e.type !== 'study').length, wrong: 0 };
  $('lessonEnd').hidden = true;
  $('exercise').hidden = false;
  show('lesson', () => { lesson = undefined; stopRecording(); });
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
  const scriptName = type !== 'study' && nameOfScript(letter);
  $('task').textContent = t({
    study: 'taskStudy',
    read: isPhrase ? 'taskMeaning' : 'askReading',
    listen: 'taskListen',
    recall: isPhrase ? (isChinese(letter) ? 'taskChinese' : 'taskJapanese') : 'askHiragana',
    build: 'taskBuild',
    spell: !isPhrase || !isCharacters(letter) ? 'taskSpell' : isChinese(letter) ? 'taskCharacters' : 'taskKanji',
    typeRomaji: 'taskTypeRomaji',
    typeKana: 'taskTypeKana',
    speak: 'taskSpeak',
    tone: type === 'tone' && tonesOf(letter).length > 1 ? 'taskTones' : 'taskTone',
    dictation: 'taskDictation',
  }[type], scriptName);
  $('exercise').classList.toggle('phrase', isPhrase);
  $('exercise').classList.toggle('kanji', isPhrase && isCharacters(letter));
  $('checked').hidden = true;
  $('check').hidden = true;
  $('choices').replaceChildren();
  ({ study: drawStudy, build: drawBuild, spell: drawBuild, typeRomaji: drawTyping, typeKana: drawTyping, dictation: drawTyping, speak: drawSpeaking }[type] ?? drawPick)();
  $('task').focus({ preventScroll: true });
  scrollTo(0, 0);
}

function setPrompt(...parts) { $('asked').replaceChildren(...parts); }

function drawStudy() {
  $('recordAgain').hidden = true;
  const studied = lesson.left[0].letters;
  $('asked').className = `study ${studied[0].length > 2 ? 'wordRows' : 'letterCards'}`;
  setPrompt(...(groupOf(studied[0]) === 'tones' ? aboutTopic() : []), ...studied.map(letter => wordRow(letter, 'div')));
  $('checked').hidden = false;
  $('checked').className = '';
  $('outcome').textContent = '';
  $('solution').replaceChildren();
  $('continue').textContent = t('startQuiz');
}

// Plays right away; the button plays it again.
function askSound(letter) {
  const listen = listenButton(letter);
  setPrompt(listen);
  listen.click();
}

function drawPick() {
  const { type, letter, options } = lesson.left[0];
  $('asked').className = '';
  if (['listen', 'tone'].includes(type)) askSound(letter);
  else {
    setPrompt(type === 'read' ? written('b', letter) : el('strong', answerOf(letter)));
  }
  $('choices').replaceChildren(...options.map((option, i) => {
    const isRight = type === 'tone' ? option.join() === tonesOf(letter).join() : option === letter;
    const pick = button(undefined, '', () => answer(isRight, pick));
    pick.dataset.right = isRight;
    if (type === 'tone') {
      const text = el('span', withTones(letter, option));
      if (option.length === 1) text.append(el('small', t(`tone-${option[0]}`)));
      pick.append(el('b', i + 1), text, toneLines(option));
    } else pick.append(el('b', i + 1), type === 'read' ? el('span', answerOf(option)) : written('span', option));
    return pick;
  }));
}

// Words move between the bank and the line when they are tapped.
function drawBuild() {
  const { type, letter, words } = lesson.left[0];
  $('asked').className = '';
  const line = el('div', undefined, 'line');
  const bank = el('div', undefined, 'bank');
  const byMeaning = isCharacters(letter); // 日 and 火 are both hi, so the meaning has to be there
  setPrompt(el('strong', type !== 'spell' ? meaningOf(letter) : byMeaning ? `${meaningOf(letter)} (${letter[1]})` : letter[1]));
  bank.append(...words.map(word => {
    const tile = button(word, 'tile', () => {
      (tile.parentNode === bank ? line : bank).append(tile);
      $('check').disabled = !line.children.length;
      tile.focus({ preventScroll: true });
    });
    tile.lang = langOf(letter);
    return tile;
  }));
  line.ariaLabel = t('yourAnswer');
  line.role = 'group';
  $('choices').replaceChildren(line, bank);
  $('check').hidden = false;
  $('check').disabled = true;
  $('check').onclick = () => {
    const built = [...line.children].map(tile => tile.textContent).join(type === 'spell' ? '' : ' ');
    line.classList.add(built === letter[0] ? 'right' : 'wrong');
    answer(built === letter[0]);
  };
}

// Romaji for Japanese, or kana for a meaning. Typed romaji turns into kana, so no Japanese keyboard is needed.
function drawTyping() {
  const { type, letter } = lesson.left[0];
  const inKana = type === 'typeKana';
  const isDictation = type === 'dictation';
  const isKatakana = scriptOf(letter) === 'katakana';
  const kanaFrom = (text, isFinished) => (isKatakana ? toKatakana(toKana(text, isFinished)) : toKana(text, isFinished));
  $('asked').className = '';
  if (isDictation) askSound(letter);
  else setPrompt(inKana ? el('strong', answerOf(letter)) : written('b', letter));
  const field = el('input');
  Object.assign(field, { type: 'text', id: 'typed', autocomplete: 'off', spellcheck: false, autocapitalize: 'none', enterKeyHint: 'done', ariaLabel: t('yourAnswer') });
  field.setAttribute('autocorrect', 'off');
  if (inKana) field.lang = 'ja';
  const help = el('p', t(isDictation ? 'dictationHelp' : isChinese(letter) ? 'typePinyinHelp' : !inKana ? 'typeRomajiHelp' : isKatakana ? 'typeKatakanaHelp' : 'typeKanaHelp'));
  $('choices').replaceChildren(field, help);
  $('check').hidden = false;
  $('check').disabled = true;
  field.addEventListener('input', event => {
    if (inKana && !event.isComposing && field.selectionStart === field.value.length) field.value = kanaFrom(field.value);
    $('check').disabled = !field.value.trim();
  });
  const check = () => {
    if (!field.value.trim() || field.disabled) return;
    if (inKana) field.value = kanaFrom(field.value, true);
    const isRight = isTypedRight(field.value, letter, isDictation);
    field.disabled = true;
    field.classList.add(isRight ? 'right' : 'wrong');
    answer(isRight);
  };
  $('check').onclick = check;
  field.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault(); // or it would also press Continue
    check();
  });
  field.focus({ preventScroll: true });
}

// Someone says it, and pronounce.js checks it on their own device. Without a microphone, practice can still be done by ear.
function drawSpeaking() {
  const { letter } = lesson.left[0];
  const mine = lesson;
  const isExam = Boolean(lesson.exam);
  const inLesson = lesson.index !== undefined;
  const isTest = isExam || (inLesson && !lesson.left[0].again); // the reading and the example would give it away
  const group = groupOf(letter);
  $('asked').className = '';
  setPrompt(written('b', letter), ...(isTest ? [] : [el('strong', letter[1])]));
  const tools = el('div', undefined, 'speaking');
  const note = el('p', t(isTest ? 'speakTestHelp' : 'speakHelp'));
  note.role = 'status';
  const example = listenButton(letter);
  example.addEventListener('click', stopRecording);
  example.hidden = isTest;
  const byEar = el('div', undefined, 'verdicts');
  const judge = isRight => () => { stopRecording(); answer(isRight); };
  byEar.append(button(t('soundsAlike'), 'main', judge(true)), button(t('soundsDifferent'), '', judge(false)));
  byEar.hidden = true;
  const withoutCheck = key => {
    note.textContent = t(isExam ? 'examNeedsMicrophone' : key);
    record.hidden = !isExam && key === 'noMicrophone';
    example.hidden = isExam;
    byEar.hidden = isExam;
  };
  const isOpen = () => lesson === mine && record.isConnected;
  const playbackOf = url => {
    const playback = el('div', undefined, 'playback');
    playback.append(el('span', t('yourVoice')), Object.assign(el('audio'), { src: url, controls: true }));
    return playback;
  };
  // In a lesson, someone listens to the recording first, and makes it again as often as they like until they confirm it.
  const review = el('div', undefined, 'review');
  const recorded = (url, blob) => {
    delete record.dataset.on;
    if (!isOpen()) return;
    if (!inLesson) { check(url, blob); return; }
    record.textContent = t('recordAgain');
    record.classList.remove('main');
    note.textContent = t('reviewHelp');
    const confirm = button(t('confirmRecording'), 'main', () => { review.replaceChildren(); check(url, blob); });
    review.replaceChildren(playbackOf(url), confirm);
    confirm.focus({ preventScroll: true });
  };
  const check = async (url, blob) => {
    record.disabled = true;
    record.textContent = t('checking');
    let result;
    try { result = await checkRecording(blob, letter, lettersIn(data, `all-${group}`)); } catch (error) { console.error(error); }
    if (!isOpen()) return;
    record.disabled = false;
    record.textContent = t('recordAgain');
    if (!result) { withoutCheck('checkFailed'); if (isExam) note.textContent = t('tooQuiet'); return; }
    if (result.isQuiet) { note.textContent = t('tooQuiet'); return; }
    answer(result.isRight);
    if (isExam) return;
    tools.hidden = true;
    const heardAs = !result.isRight && result.heardAs;
    if (heardAs) $('outcome').textContent = `${t('soundedLike', `${heardAs[0] ? `${heardAs[0]} (${heardAs[1]})` : heardAs[1]}`)} ${t(comesBack() ? 'comesBack' : 'wrong')}`;
    $('solution').append(playbackOf(url));
  };
  const record = button(t('record'), 'main record', async () => {
    if (record.dataset.on) { stopRecording(); return; }
    stopSound();
    review.replaceChildren();
    record.classList.add('main');
    record.disabled = true;
    try {
      await startRecording(recorded);
      if (!isOpen()) { stopRecording(); return; }
      record.dataset.on = 'yes';
      record.textContent = t('stopRecording');
    } catch { withoutCheck('noMicrophone'); }
    record.disabled = false;
  });
  tools.append(note, review, record, example, byEar);
  if (inLesson) tools.append(button(t('skipSpeaking'), 'plain', skipSpeaking));
  if (canRecord()) warmUpCheck(letter); else withoutCheck('noMicrophone');
  $('choices').replaceChildren(tools);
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
    if (lesson.once) lesson.missed.push(exercise.letter);
  }
  if (!exercise.again && exercise.type !== 'speak') saveAnswer(exercise.letter, isRight);
  exercise.failed = !isRight;
  if (lesson.exam) { goOn(); return; } // an exam doesn't say what was right until the end
  $('check').hidden = true;
  $('checked').hidden = false;
  $('checked').className = isRight ? 'good' : 'bad';
  $('outcome').textContent = t(isRight ? 'right' : comesBack() ? 'comesBack' : 'wrong');
  const text = el('div');
  text.append(...card(exercise.letter));
  $('solution').replaceChildren(text, listenButton(exercise.letter));
  $('recordAgain').hidden = isRight || exercise.type !== 'speak' || lesson.index !== undefined; // in a lesson, that was possible before confirming
  $('continue').textContent = t('continue');
  $('continue').focus({ preventScroll: true });
  $('checked').scrollIntoView({ block: 'nearest' });
}

// What went wrong comes back at the end of the lesson, until it's right. The assessment and the exams ask everything once.
const comesBack = () => !lesson.once;

// For someone who can't talk where they are. The lesson isn't finished until these are done too.
function skipSpeaking() {
  stopRecording();
  lesson.skipped = lesson.left.filter(({ type }) => type === 'speak');
  lesson.left = lesson.left.filter(({ type }) => type !== 'speak');
  drawExercise();
}

function askSkipped() {
  lesson.left = lesson.skipped;
  lesson.skipped = undefined;
  $('lessonEnd').hidden = true;
  $('exercise').hidden = false;
  drawExercise();
}

function goOn() {
  const exercise = lesson.left.shift();
  if (exercise.failed && comesBack()) lesson.left.push({ ...exercise, failed: false, again: true });
  else lesson.done++;
  drawExercise();
}

function finishLesson() {
  stopSound();
  const { index, isTest, practice, exam, once, asked, wrong, skipped } = lesson;
  const right = asked - wrong;
  const xp = isTest ? saveTest(right, asked) : exam ? saveExam(`${topic}-${exam}`, right, asked) : practice ? savePractice(right) : skipped ? 0 : saveLesson(lessonKey(index), right, asked);
  const missed = once ? [...new Set(lesson.missed)] : [];
  const isPassed = Math.round(100 * right / asked) >= PASS;
  $('exercise').hidden = true;
  $('lessonEnd').hidden = false;
  $('endTitle').textContent = isTest ? t('assessmentDone') : exam ? t(isPassed ? 'examDone' : 'examNotYet', examText('exam', exam)) : practice ? t('practiceDone') : t(skipped ? 'lessonUnfinished' : 'lessonFinished', index + 1);
  $('endRemark').textContent = skipped ? t('speakingLeft', skipped.length) : t(once ? 'correctOf' : 'firstTry', right, asked) + (wrong ? '' : t('perfect')) + (exam && !isPassed ? ` ${t('examNeeds', PASS)}` : '');
  $('endXp').hidden = !xp;
  $('endXp').textContent = t('earned', xp);
  $('endMissed').hidden = !missed.length;
  $('endMissed').replaceChildren(...missed.map(letter => wordRow(letter, 'li')));
  $('practiceAgain').hidden = !practice && !exam && !skipped;
  $('practiceAgain').textContent = t(skipped ? 'doSpeaking' : exam ? 'examAgain' : 'practiceAgain');
  $('nextLesson').hidden = once || practice || skipped || index + 1 >= lessonsIn(letters).length;
  $('endBack').textContent = t(isTest ? 'seeProgress' : 'toTopic');
  $('endTitle').focus({ preventScroll: true });
}

function onKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('input[type=search], input[type=text]')) return;
  if (!$('topic').hidden && !$('cards').hidden && !event.target.matches('input')) turnCard({ ArrowLeft: -1, ArrowRight: 1 }[event.key] ?? 0);
  if ($('lesson').hidden || $('exercise').hidden) return;
  const pick = $('choices').children[Number(event.key) - 1];
  if (pick?.matches('button') && !pick.disabled) pick.click();
}

export function setUpLearning(quizData, { onBack, onQuiz }) {
  data = quizData;
  importOldLessons(data);
  $('views').append(...choices('view', ['cards', 'lessons', 'practice', 'exam'].map(id => ({ id, name: t(`view-${id}`) })), 'cards'));
  drawView();
  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  on('views', 'change', drawView);
  on('topicBack', 'click', onBack);
  on('search', 'input', drawList);
  on('quizThis', 'click', () => onQuiz(topic));
  const leaveLesson = () => (lesson.isTest ? openProgress() : openTopic(topic));
  on('lessonBack', 'click', leaveLesson);
  on('endBack', 'click', leaveLesson);
  on('assessment', 'click', startAssessment);
  on('startAssessment', 'click', startAssessment);
  on('seeProgress', 'click', () => openProgress());
  on('progressBack', 'click', () => (viewed ? viewed.onBack() : onBack()));
  on('continue', 'click', goOn);
  on('recordAgain', 'click', () => { lesson.left[0].again = true; drawExercise(); });
  for (const start of document.querySelectorAll('[data-practice]')) start.addEventListener('click', () => startPractice(start.dataset.practice));
  on('practiceAgain', 'click', () => (lesson.skipped ? askSkipped() : lesson.exam ? startExam(lesson.exam) : startPractice(lesson.practice)));
  on('nextLesson', 'click', () => startLesson(lesson.index + 1));
  addEventListener('keydown', onKey);
}
