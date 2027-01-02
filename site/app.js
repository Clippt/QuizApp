import { Game } from './game.js';
import { openRoom, joinRoom, cleanCode, warmUp, CODE_LENGTH } from './net.js';
import { $, el, store, chosen, nameOf, setsIn, amountIn, show, choices, card, listenButton, stopSound, inLearningOrder, groupsOf, scriptNames, scriptOfSet } from './page.js';
import { scripts, languagesToLearn } from './kana.js';
import { setUpLearning, openTopic, drawToday } from './learn.js';
import { setUpTalking, openTalk, talksIn } from './talk.js';
import { load, setNickname } from './progress.js';
import { setUpNews } from './news.js';
import { setUpAccounts, needsGoal, isSignedIn, userName, changeUserName } from './admin.js';
import { setUpSettings, askGoal } from './settings.js';
import { t, fillPage, language, languages, saveLanguage } from './text.js';

const VERSION = 'dev'; // filled in when the site is published
const CHECK_UPDATE_EVERY = 30000;

const HOST = 'host'; // the host's player id; guests use their connection id

let data;     // japanese.json, with the topics of chinese.json, and trivia.json as data.trivia
let myName = '';
let myId;     // which player on the board is me
let game;     // set only while hosting
let room;     // network connection, when there is one
let gameCode; // set once a hosted game can be joined
let current;  // the question on screen
let lamps = [];
let missed = []; // what I got wrong this round, as the parts to show
let ticker;

const hosting = () => Boolean(game);
const topicBoxes = () => [...document.querySelectorAll('[name=set]')];
const chosenSetup = () => ({ sets: topicBoxes().filter(box => box.checked).map(box => box.value), direction: chosen('direction'), count: Number(chosen('count')), seconds: Number(chosen('seconds')), pause: Number(chosen('pause')) });
const isLanguage = id => data.sets.some(set => set.id === id);
const bestKey = ({ sets, direction, count }) => `points-${sets.join('+')}-${sets.some(isLanguage) ? direction : 'general'}-${count}`;
const inMyLanguage = text => (Array.isArray(text) ? text[language === 'id' ? 0 : 1] : text);

const directions = [
  { id: 'read', name: t('read') },
  { id: 'write', name: t('write') },
  { id: 'both', name: t('both') },
];
const points = number => number.toLocaleString(language);

function podium(name, note) {
  const svg = $('podium').content.firstElementChild.cloneNode(true);
  setPlate(svg, name, note);
  return svg;
}

function setPlate(svg, name, note = '') {
  svg.querySelector('.plate').textContent = name.length > 11 ? name.slice(0, 10) + '…' : name;
  svg.querySelector('.note').textContent = note;
}

function drawPodiums(target, players, note) {
  target.replaceChildren(...players.map((player, i) => {
    const item = el('li', undefined, player.id === myId ? 'me' : '');
    item.classList.toggle('notReady', !player.ready);
    item.append(podium(player.name, note(player, i)), el('span', `${player.name}, ${note(player, i)}`, 'sr'));
    return item;
  }));
}

/* Name screen */

function showName() {
  $('playerName').value = myName;
  drawMyPlate();
  show('name');
}

function drawMyPlate() {
  setPlate($('myPodium').firstElementChild, $('playerName').value.trim() || t('yourName'));
}

function submitName(event) {
  event.preventDefault();
  const name = $('playerName').value.trim();
  $('nameError').textContent = name ? '' : t('nameMissing');
  if (!name) { $('playerName').focus(); return; }
  setMyName(name);
  showHome();
}

// With an account, the nickname also goes to the other devices.
function setMyName(name) {
  myName = name;
  store.set('name', name);
  store.set('nameFrom', isSignedIn() ? 'account' : 'typed');
  if (isSignedIn()) setNickname(name);
}

function takeNickname() {
  const { nickname } = load();
  if (!nickname || nickname === myName) return;
  myName = nickname;
  store.set('name', nickname);
  $('player').textContent = t('playingAs', myName);
}

/* Home screen */

function showHome(message = '') {
  leave();
  $('player').textContent = t('playingAs', myName);
  $('homeError').textContent = message;
  if (needsGoal()) { askGoal(() => showHome()); return; }
  drawToday();
  show('home');
  $('topics').querySelector(':checked')?.scrollIntoView({ block: 'nearest' }); // the list forgets where it was when hidden
  scrollTo(0, 0);
}

function leaveRoom() {
  game?.stop();
  room?.close();
  game = room = gameCode = current = undefined;
}

function leave() {
  leaveRoom();
  setJoining(false);
}

// Quiz or learning: the same page, with another job for the big button.
function drawMode() {
  const mode = chosen('mode');
  const learning = mode !== 'quiz';
  store.set('mode', mode);
  $('modeLead').textContent = t({ learn: 'learnLead', talk: 'talkLead', quiz: 'quizLead' }[mode]);
  $('joinForm').hidden = learning;
  $('pickScript').hidden = $('topics').hidden = $('learnStatus').hidden = !learning;
  $('home').classList.toggle('learning', learning);
  $('scripts').hidden = mode === 'talk' || languagesToLearn[chosen('learning')].length < 2;
  $('homeTitle').textContent = mode === 'learn' ? t('learningTitle', scriptNames[chosen('script')]) : mode === 'talk' ? t('talkTitle', t(chosen('learning'))) : data.title[language];
  const label = { learn: 'startLearning', talk: 'startTalking', quiz: 'createRoom' }[mode];
  $('buzzer').ariaLabel = t(label);
  $('buzzer1').textContent = t(`${label}1`);
  $('buzzer2').textContent = t(`${label}2`);
}

// Japanese or Chinese: its scripts, unless it has only one.
function drawLanguage() {
  const own = languagesToLearn[chosen('learning')];
  $('scripts').replaceChildren(el('legend', t('script')), ...choices('script', own.map(id => ({ id, name: scriptNames[id] })), own.includes(store.get('script')) ? store.get('script') : own[0]));
  drawScript();
}

// A script: its topics, or the conversations in its language, with the first one chosen.
function drawScript() {
  const script = chosen('script');
  store.set('script', script);
  const groups = chosen('mode') === 'talk' ? [{ title: t('talkScenes'), list: talksIn(chosen('learning')) }]
    : groupsOf(script).map(({ id, title }) => ({ title, list: setsIn(data, id).map(set => ({ ...set, note: amountIn(data, set.id) })) }));
  $('topics').replaceChildren(...groups.map(({ title, list }) => {
    const group = el('fieldset');
    group.append(el('legend', title), ...choices('topic', list));
    return group;
  }));
  $('topics').querySelector('input').checked = true;
  $('topics').scrollTop = 0;
  drawMode();
}

// A finished conversation gets its mark.
function backFromTalk() {
  const topic = chosen('topic');
  drawScript();
  $(`topic-${topic}`).checked = true;
  showHome();
}

// The page starts again in the other language, and keeps what was typed.
function changeLanguage(choice) {
  if (choice === language || !saveLanguage(choice)) return;
  keepTyped();
  if (!$('settings').hidden) try { sessionStorage.setItem('quiz-in-settings', 'yes'); } catch { /* the home screen opens */ }
  location.reload();
}

function keepTyped() {
  try {
    sessionStorage.setItem('quiz-code', $('joinCode').value);
    sessionStorage.setItem('quiz-typed-name', $('name').hidden ? '' : $('playerName').value);
  } catch { /* typed text is lost */ }
}

// While looking for a room, nothing else on the front screen can be started.
function setJoining(joining) {
  $('joinSubmit').textContent = t(joining ? 'joining' : 'joinRoom');
  for (const id of ['joinSubmit', 'joinCode', 'buzzer']) $(id).disabled = joining;
  for (const node of document.querySelectorAll('#modes input, #settingsLink')) node.disabled = joining;
}

// Joining never opens a room: only Create room makes someone the host.
function enterCode() {
  const code = cleanCode($('joinCode').value);
  if (code.length !== CODE_LENGTH) {
    showHome(t('codeWrong', CODE_LENGTH));
    $('joinCode').focus();
    return;
  }
  showHome();
  setJoining(true);
  join(code);
  const joining = room;
  setTimeout(() => {
    if (room === joining && !$('home').hidden) $('homeError').textContent = t('stillLooking', code);
  }, 5000);
}

function host() {
  leaveRoom();
  startHosting();
  $('code').textContent = '…';
  $('copy').disabled = true;
  $('roomStatus').textContent = t('connecting');
  const failed = () => {
    if (gameCode) return;
    $('codeLine').hidden = true;
    $('retry').hidden = false;
    $('roomStatus').textContent = t('noConnection');
  };
  try {
    room = openRoom({
      onOpen(code) {
        if (gameCode === code) return;
        gameCode = code;
        $('code').textContent = code;
        $('copy').disabled = false;
        $('codeLine').hidden = false;
        $('retry').hidden = true;
        $('roomStatus').textContent = t('shareCode');
      },
      onMessage(id, message) {
        if (message.type === 'hello') {
          room.send(id, { type: 'you', id });
          const refusal = game.add(id, message.name);
          if (refusal) room.send(id, { type: 'refused', reason: refusal });
        } else if (message.type === 'pick') {
          game.pick(id, message.index, message.option);
        } else if (message.type === 'ready') {
          game.setReady(id, message.ready);
        }
      },
      onLeave: id => game?.remove(id),
      onError: failed,
    });
  } catch { failed(); }
}

function startHosting() {
  myId = HOST;
  game = new Game(data, {
    send: (id, message) => (id === HOST ? receive(message) : room?.send(id, message)),
    broadcast: message => { room?.broadcast(message); receive(message); },
  });
  $('codeLine').hidden = false;
  $('retry').hidden = true;
  game.add(HOST, myName, true);
  game.setup(chosenSetup());
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(gameCode);
    $('copy').textContent = t('copied');
  } catch { // the browser doesn't allow it: select the code, so it can be copied by hand
    getSelection().selectAllChildren($('code'));
    $('copy').textContent = t('copyByHand');
  }
  setTimeout(() => { $('copy').textContent = t('copyCode'); }, 2500);
}

function join(code) {
  leaveRoom();
  const fail = reason => { room = undefined; showHome(t(reason, code)); };
  try {
    room = joinRoom(code, {
      onOpen: () => room.send({ type: 'hello', name: myName }),
      onMessage: message => (message.type === 'refused' ? fail(message.reason, room.close()) : receive(message)),
      onClose: fail,
    });
  } catch { fail('cantConnect'); }
}

/* Messages from the host, which the host's own page receives too */

function receive(message) {
  ({
    you() { myId = message.id; },
    lobby: showLobby,
    question: showQuestion,
    waiting: showWaiting,
    reveal: showAnswer,
    done: showResult,
  })[message.type]?.(message);
}

/* The checklist of categories, in groups that open and close: general knowledge, and each script of the languages */

const setGroups = () => [
  { id: 'general', name: t('general'), sets: data.trivia.map(({ id, name }) => ({ id, name: name[language] })) },
  ...scripts.map(script => ({
    id: script,
    name: script === 'chinese' ? t('chineseLong') : t('japaneseIn', scriptNames[script]),
    sets: inLearningOrder(data).filter(set => scriptOfSet(set) === script).map(({ id, name, part }) => ({ id, name: name[language], part: part?.[language] })),
  })),
];

function drawSetGroups() {
  $('setGroups').replaceChildren(...setGroups().map(({ id, name, sets }) => {
    const group = el('details');
    group.id = `group-${id}`;
    group.open = id === 'general';
    const title = el('summary');
    title.append(el('strong', name), el('em'), el('small'));
    const all = el('button', undefined, 'tickGroup');
    all.type = 'button';
    const ticks = el('div', undefined, 'ticks');
    ticks.append(...choices('set', sets));
    for (const box of ticks.querySelectorAll('input')) box.type = 'checkbox';
    all.addEventListener('click', () => {
      const boxes = [...ticks.querySelectorAll('input')];
      const isAll = boxes.every(box => box.checked);
      for (const box of boxes) box.checked = !isAll;
      $('setup').dispatchEvent(new Event('change'));
    });
    group.append(title, all, ticks);
    return group;
  }));
}

function tickTopics(sets) {
  for (const box of topicBoxes()) box.checked = sets.includes(box.value);
}

// What is chosen in each group, in short: every name, or that it's all of them.
const inGroups = chosenSets => setGroups()
  .map(({ id, name, sets }) => ({ id, name, total: sets.length, names: sets.filter(set => chosenSets.includes(set.id)).map(set => set.name) }))
  .map(group => ({ ...group, text: group.names.length === group.total ? t('allOfThem', group.total) : group.names.join(', ') }));

function drawChosen({ sets, direction, count }) {
  const best = store.get(bestKey({ sets, direction, count }));
  $('chosen').textContent = !sets.length ? t('pickCategory')
    : t(sets.length === 1 ? 'chosenOne' : 'chosenMany', sets.length, count) + (best === null ? '' : t('best', points(Number(best))));
  $('chosen').classList.toggle('problem', !sets.length);
  $('directions').hidden = !sets.some(isLanguage);
  for (const { id, total, names, text } of inGroups(sets)) {
    const group = $(`group-${id}`);
    group.classList.toggle('some', names.length > 0);
    group.querySelector('em').textContent = `${names.length}/${total}`;
    group.querySelector('small').textContent = text;
    group.querySelector('.tickGroup').textContent = t(names.length === total ? 'tickNone' : 'tickAll');
  }
}

function showLobby({ players, sets, direction, count, seconds, pause }) {
  for (const node of document.querySelectorAll('.hostOnly')) node.hidden = !hosting();
  $('guestSetup').hidden = hosting();
  $('summary').replaceChildren(...[
    ...(sets.length ? inGroups(sets).filter(({ names }) => names.length).map(({ name, text }) => [name, text, 'wide']) : [[t('category'), '–', 'wide']]),
    ...(sets.some(isLanguage) ? [[t('direction'), nameOf(directions, direction)]] : []),
    [t('questions'), count],
    [t('time'), seconds ? t('seconds', seconds) : t('noTimer')],
    [t('pause'), pause ? t('seconds', pause) : t('untilHost')],
  ].map(([term, value, className]) => {
    const item = el('div', undefined, className);
    item.append(el('dt', term), el('dd', value));
    return item;
  }));
  $('lobbyTitle').textContent = t(hosting() ? 'yourRoom' : 'youreIn');
  $('lobbyCount').textContent = players.length === 1 ? t('player') : t('players', players.length);
  drawPodiums($('lobbyPodiums'), players, player => t(player.id === HOST ? 'host' : player.ready ? 'ready' : 'notReady'));
  if (hosting()) drawChosen({ sets, direction, count });
  const ready = players.find(p => p.id === myId)?.ready;
  $('ready').hidden = hosting();
  $('ready').textContent = t(ready ? 'imNotReady' : 'imReady');
  $('ready').classList.toggle('main', !ready);
  $('ready').onclick = () => room.send({ type: 'ready', ready: !ready });
  const others = players.filter(p => !p.ready).map(p => p.name);
  $('start').textContent = t(players.length === 1 ? 'startAlone' : 'startGame');
  $('start').disabled = others.length > 0 || !sets.length;
  $('notReady').textContent = others.length ? t('waitingReady', others.join(', ')) : players.length > 1 ? t('everyoneReady') : '';
  show('lobby');
}

function drawLamps(total) {
  for (const list of document.querySelectorAll('.lamps')) {
    list.classList.toggle('many', total > 20);
    list.replaceChildren(...Array.from({ length: total }, (_, i) =>
      el('li', undefined, lamps[i] ?? (i === lamps.length ? 'now' : ''))));
  }
}

function drawBoard(players, waiting) {
  const me = players.find(p => p.id === myId);
  $('score').textContent = t('score', points(me?.score ?? 0));
  $('gained').textContent = me?.gained && !waiting ? `+${me.gained}` : '';
  $('board').hidden = players.length < 2;
  $('boardRows').replaceChildren(...players.map((player, i) => {
    const row = el('tr', undefined, player.id === myId ? 'me' : '');
    const [state, kind] = waiting
      ? (waiting.includes(player.id) ? [t('thinking'), ''] : [t('answered'), 'answered'])
      : [`+${player.gained}`, player.gained ? 'won' : ''];
    const status = el('td');
    status.append(el('span', state, `state ${kind}`));
    const name = el('th', player.name);
    name.scope = 'row';
    row.append(el('td', i + 1), name, status, el('td', points(player.score)));
    return row;
  }));
}

function showQuestion(message) {
  if (message.index === 0) { lamps = []; missed = []; }
  current = { ...message, pick: null };
  $('count').textContent = t('question', message.index + 1, message.total);
  $('ask').textContent = message.topic ? nameOf(data.trivia, message.topic)[language]
    : message.toRomaji ? t('askReading') : t(message.script === 'chinese' ? 'askChinese' : 'askHiragana', scriptNames[message.script]);
  $('prompt').textContent = inMyLanguage(message.prompt);
  $('play').classList.toggle('phrase', message.phrase);
  $('play').classList.toggle('kanji', message.toRomaji && ['kanji', 'chinese'].includes(message.script));
  $('play').classList.toggle('trivia', Boolean(message.topic));
  $('meaning').hidden = true;
  stopSound();
  const written = message.script === 'chinese' ? 'zh-Hans' : 'ja';
  $('prompt').lang = message.topic ? language : message.toRomaji ? written : 'en';
  $('options').lang = message.topic ? language : message.toRomaji ? 'en' : written;
  $('verdict').textContent = '';
  $('next').hidden = true;
  $('pause').hidden = true;
  $('options').replaceChildren(...message.options.map((option, i) => {
    const button = el('button');
    button.append(el('b', i + 1), el('span', inMyLanguage(option)));
    button.addEventListener('click', () => pick(i, button));
    return button;
  }));
  drawLamps(message.total);
  drawBoard(message.players, message.players.map(p => p.id));
  show('play', () => clearInterval(ticker));
  $('question').focus({ preventScroll: true });
  startClock(message.seconds);
}

function startClock(seconds) {
  clearInterval(ticker);
  $('clock').hidden = !seconds;
  if (!seconds) return;
  const ends = Date.now() + seconds * 1000;
  const tick = () => {
    const left = Math.max(0, ends - Date.now());
    $('clock').firstElementChild.style.transform = `scaleX(${left / (seconds * 1000)})`;
    $('clock').classList.toggle('low', left < 5000);
    if (left === 0) {
      clearInterval(ticker);
      for (const button of $('options').children) button.disabled = true;
    }
  };
  tick();
  ticker = setInterval(tick, 100);
}

// Counts down to the next question, so everyone knows how long they can read the answer.
function startPause(seconds, last) {
  $('pause').hidden = !seconds && hosting();
  if (!seconds) {
    $('pause').textContent = t('hostGoesOn');
    return;
  }
  const ends = Date.now() + seconds * 1000;
  const tick = () => {
    const left = Math.max(1, Math.ceil((ends - Date.now()) / 1000));
    $('pause').replaceChildren(t(last ? 'scoresIn' : 'nextIn'), el('strong', left));
  };
  tick();
  ticker = setInterval(tick, 200);
}

function pick(option, button) {
  current.pick = option;
  for (const other of $('options').children) other.disabled = true;
  button.classList.add('picked');
  if (hosting()) game.pick(HOST, current.index, option);
  else room.send({ type: 'pick', index: current.index, option });
}

function showWaiting({ waiting }) {
  drawBoard(current.players, waiting);
  if (waiting.includes(myId)) return;
  $('verdict').textContent = waiting.length === 1 ? t('waitingOne') : t('waitingMore', waiting.length);
  // Without a timer, the game waits until everyone has answered.
  if (hosting() && current.seconds) {
    $('next').textContent = t('showAnswer');
    $('next').hidden = false;
  }
}

function showAnswer({ answer, letter, why, picks, players, last, pause }) {
  clearInterval(ticker);
  const mine = picks[myId];
  const explained = () => [el('strong', inMyLanguage(current.options[answer])), ...(why ? [el('p', inMyLanguage(why))] : [])];
  const shown = letter ? card(letter) : [el('b', inMyLanguage(current.prompt)), ...explained()];
  if (mine !== answer && !missed.some(([first]) => first.textContent === shown[0].textContent)) missed.push(shown);
  lamps[current.index] = mine === answer ? 'hit' : 'miss';
  [...$('options').children].forEach((button, i) => {
    button.disabled = true;
    button.classList.remove('picked');
    if (i === answer) button.classList.add('right');
    else if (i === mine) button.classList.add('wrong');
    const others = players.filter(p => p.id !== myId && picks[p.id] === i).map(p => p.name);
    const names = i === mine ? [t('you'), ...others] : others;
    const label = players.length > 1 ? names.join(', ') : i === answer ? t('correct') : i === mine ? t('yourPick') : '';
    if (label) button.append(el('em', label));
  });
  const opening = t(mine === answer ? 'right' : mine === undefined ? 'timeUp' : 'wrong');
  $('verdict').textContent = opening;
  $('meaning').hidden = false;
  $('meaning').replaceChildren(...(letter ? [...card(letter), listenButton(letter)] : explained()));
  drawLamps(current.total);
  drawBoard(players);
  startPause(pause, last);
  // The host goes on by hand only when the pause is set to manual.
  $('next').hidden = Boolean(pause) || !hosting();
  if (!pause && hosting()) {
    $('next').textContent = t(last ? 'seeScores' : 'nextQuestion');
    $('next').focus({ preventScroll: true });
  }
  $('feedback').scrollIntoView({ block: 'nearest' });
}

function showResult({ players, total }) {
  const place = players.findIndex(p => p.id === myId);
  const { score, correct } = players[place];
  if (players.length === 1) {
    $('result').textContent = t('youScored', points(score));
    $('remark').textContent = t('correctOf', correct, total) + (correct === total ? t('perfect') : '');
  } else {
    $('result').textContent = place === 0 ? t('youWin') : t('wins', players[0].name);
    $('remark').textContent = t('youScoredOf', points(score), correct, total)
      + (players[0].score === players[1].score ? t('tie') : '');
  }
  if (hosting()) {
    const key = bestKey(game);
    if (score > Number(store.get(key) ?? -1)) store.set(key, score);
  }
  drawLamps(total);
  drawPodiums($('finalPodiums'), players, (player, i) => `${i + 1}. ${points(player.score)}`);
  $('practice').hidden = !missed.length;
  $('missed').classList.toggle('phrases', missed.some(parts => !parts[0].lang || parts.length > 2));
  $('missed').replaceChildren(...missed.map(parts => {
    const item = el('li');
    item.append(...parts);
    return item;
  }));
  $('again').hidden = !hosting();
  $('guestAgain').hidden = hosting();
  show('done');
  $('result').focus({ preventScroll: true });
}

// Reloads the page when a newer version is online, but never during a game or while someone is typing.
async function checkForUpdate() {
  if (VERSION === 'dev' || document.hidden) return;
  let latest;
  try {
    const response = await fetch(`version.txt?${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return;
    latest = (await response.text()).trim();
  } catch { return; } // offline: try again next time
  const typing = document.activeElement?.matches('input') && document.activeElement.value;
  if (!latest || latest === VERSION || room || game || typing || ['topic', 'lesson', 'talk', 'account', 'admin', 'myProgress', 'settings'].some(id => !$(id).hidden)) return;
  try {
    // Once per version, in case the browser is still given the old page.
    if (sessionStorage.getItem('quiz-updated-to') === latest) return;
    sessionStorage.setItem('quiz-updated-to', latest);
  } catch { return; }
  keepTyped();
  location.reload();
}

async function boot() {
  fillPage();
  const read = async response => {
    if (!response.ok) throw new Error(`${response.url} returned ${response.status}`);
    return response.json();
  };
  const [japanese, chinese, trivia, talks] = await Promise.all([
    fetch('japanese.json', { cache: 'no-cache' }).then(read),
    fetch('chinese.json', { cache: 'no-cache' }).then(read),
    fetch('trivia.json', { cache: 'no-cache' }).then(read),
    fetch('talks.json', { cache: 'no-cache' }).then(read),
  ]);
  data = { ...japanese, sets: [...japanese.sets, ...chinese.sets], trivia };
  document.title = data.title[language];
  for (const heading of document.querySelectorAll('.title')) heading.textContent = data.title[language];
  $('myPodium').append(podium(t('yourName')));
  myName = store.get('name') ?? '';
  try {
    $('joinCode').value = sessionStorage.getItem('quiz-code') ?? '';
    sessionStorage.removeItem('quiz-code');
  } catch { /* no storage: start empty */ }

  $('directions').append(...choices('direction', directions, directions[0].id));
  drawSetGroups();
  const general = data.trivia.map(({ id }) => id);
  const kept = (store.get('sets') ?? '').split(' ').filter(id => general.includes(id) || isLanguage(id));
  tickTopics(kept.length ? kept : general);
  $('counts').append(...choices('count', data.questionCounts.map(n => ({ id: n, name: n })), data.questionsPerRound));
  $('times').append(...choices('seconds', data.timeChoices.map(n => ({ id: n, name: n ? t('sec', n) : t('noTimer') })), data.secondsPerQuestion));
  $('pauses').append(...choices('pause', data.pauseChoices.map(n => ({ id: n, name: n ? t('sec', n) : t('manual') })), data.secondsBetweenQuestions));

  $('modes').append(...choices('mode', [{ id: 'quiz', name: t('modeQuiz') }, { id: 'learn', name: t('modeLearn') }, { id: 'talk', name: t('modeTalk') }], ['learn', 'talk'].includes(store.get('mode')) ? store.get('mode') : 'quiz'));
  $('learnLanguages').append(...choices('learning', Object.keys(languagesToLearn).map(id => ({ id, name: t(id) })), store.get('script') === 'chinese' ? 'chinese' : 'japanese'));
  setUpLearning(data, {
    onBack: () => showHome(),
    onQuiz: topic => { tickTopics(data.sets.filter(({ id, group }) => id === topic || `all-${group}` === topic).map(({ id }) => id)); host(); },
  });
  setUpTalking(talks, { onBack: backFromTalk, myName: () => myName });
  drawLanguage();
  setUpNews(() => showHome());
  setUpSettings(() => showHome(), { nickname: () => myName, userName, changeNickname: setMyName, changeUserName, changeLanguage });
  await setUpAccounts(data, {
    goHome: () => (myName ? showHome() : showName()),
    onSignIn(name) {
      // The username stands in until there is a nickname: of the account, or typed on this device.
      if (name && (!myName || store.get('nameFrom') === 'account')) { myName = name; store.set('name', name); }
      if (name) { takeNickname(); store.set('nameFrom', 'account'); }
      showHome();
    },
    onNickname: takeNickname,
  });
  for (const bar of document.querySelectorAll('.languages')) {
    bar.ariaLabel = t('language');
    bar.append(...Object.entries(languages).map(([id, name]) => {
      const button = el('button', name);
      button.type = 'button';
      button.lang = id;
      button.ariaPressed = String(id === language);
      button.addEventListener('click', () => changeLanguage(id));
      return button;
    }));
  }

  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  on('nameForm', 'submit', submitName);
  on('playerName', 'input', drawMyPlate);
  on('modes', 'change', drawScript);
  on('scripts', 'change', drawScript);
  on('learnLanguages', 'change', drawLanguage);
  on('buzzer', 'click', () => ({ learn: () => openTopic(chosen('topic')), talk: () => openTalk(chosen('topic')), quiz: () => host() })[chosen('mode')]());
  on('joinForm', 'submit', event => { event.preventDefault(); enterCode(); });
  on('joinCode', 'input', () => { $('joinCode').value = cleanCode($('joinCode').value).slice(0, CODE_LENGTH); });
  on('retry', 'click', () => host());
  on('copy', 'click', copyCode);
  const setUp = () => {
    const setup = chosenSetup();
    store.set('sets', setup.sets.join(' '));
    game.setup(setup);
  };
  on('setup', 'change', setUp);
  on('tickNone', 'click', () => { tickTopics([]); setUp(); });
  on('start', 'click', () => game.start());
  on('next', 'click', () => (game.phase === 'question' ? game.reveal() : game.next()));
  on('again', 'click', () => game.backToLobby());
  for (const button of document.querySelectorAll('.leave')) button.addEventListener('click', () => showHome());
  addEventListener('pagehide', () => room?.close());
  addEventListener('keydown', event => {
    if ($('play').hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    const button = $('options').children[Number(event.key) - 1];
    if (button && !button.disabled) button.click();
  });
  warmUp();
  setInterval(checkForUpdate, CHECK_UPDATE_EVERY);
  document.addEventListener('visibilitychange', checkForUpdate);
  let typedName = '';
  try {
    typedName = sessionStorage.getItem('quiz-typed-name') ?? '';
    sessionStorage.removeItem('quiz-typed-name');
  } catch { /* no storage: nothing was kept */ }
  if (myName && !typedName) {
    showHome();
    try {
      if (sessionStorage.getItem('quiz-in-settings') && !$('home').hidden) {
        $('settingsLink').click();
        $('settingsSaved').textContent = t('settingsSaved');
      }
      sessionStorage.removeItem('quiz-in-settings');
    } catch { /* no storage: nothing was kept */ }
    return;
  }
  showName();
  if (typedName) { $('playerName').value = typedName; drawMyPlate(); }
}

boot().catch(error => {
  console.error(error);
  $('error').hidden = false;
  $('error').textContent = t('loadFailed');
});
