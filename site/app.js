import { Game } from './game.js';
import { openRoom, joinRoom, cleanCode, warmUp, CODE_LENGTH } from './net.js';
import { $, el, store, chosen, nameOf, setsIn, allSets, amountIn, show, choices, card, listenButton, stopSound } from './page.js';
import { setUpLearning, openTopic, drawToday } from './learn.js';
import { load, setNickname } from './progress.js';
import { setUpAccounts, needsGoal, isSignedIn } from './admin.js';
import { setUpSettings, askGoal } from './settings.js';
import { t, fillPage, language, languages, saveLanguage } from './text.js';

const VERSION = 'dev'; // filled in when the site is published
const CHECK_UPDATE_EVERY = 30000;

const HOST = 'host'; // the host's player id; guests use their connection id

let data;     // hiragana.json
let myName = '';
let myId;     // which player on the board is me
let game;     // set only while hosting
let room;     // network connection, when there is one
let gameCode; // set once a hosted game can be joined
let current;  // the question on screen
let lamps = [];
let missed = []; // letters I got wrong this round
let ticker;

const hosting = () => Boolean(game);
const chosenSetup = () => ({ set: chosen('set'), direction: chosen('direction'), count: Number(chosen('count')), seconds: Number(chosen('seconds')), pause: Number(chosen('pause')) });
const bestKey = ({ set, direction, count }) => `points-${set}-${direction}-${count}`;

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
  if (isSignedIn()) setNickname(name);
}

function takeNickname() {
  const { nickname } = load();
  if (!nickname || nickname === myName) return;
  myName = nickname;
  store.set('name', nickname);
  $('player').textContent = t('playingAs', myName);
}

function submitNickname(event) {
  event.preventDefault();
  const name = $('nickname').value.trim();
  $('nicknameError').textContent = name ? '' : t('nameMissing');
  $('nicknameDone').textContent = name ? t('nicknameChanged', name) : '';
  if (name) setMyName(name);
}

/* Home screen */

function showHome(message = '') {
  leave();
  $('player').textContent = t('playingAs', myName);
  $('homeError').textContent = message;
  if (needsGoal()) { askGoal(() => showHome()); return; }
  drawToday();
  show('home');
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
  const learning = chosen('mode') === 'learn';
  store.set('mode', chosen('mode'));
  $('modeLead').textContent = t(learning ? 'learnLead' : 'quizLead');
  $('joinForm').hidden = learning;
  $('topics').hidden = $('learnStatus').hidden = !learning;
  $('home').classList.toggle('learning', learning);
  $('homeTitle').textContent = learning ? t('learningTitle') : data.title[language];
  const label = learning ? 'startLearning' : 'createRoom';
  $('buzzer').ariaLabel = t(label);
  $('buzzer1').textContent = t(`${label}1`);
  $('buzzer2').textContent = t(`${label}2`);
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
  for (const id of ['joinSubmit', 'joinCode', 'buzzer', 'rename']) $(id).disabled = joining;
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

function showLobby({ players, set, direction, count, seconds, pause }) {
  for (const node of document.querySelectorAll('.hostOnly')) node.hidden = !hosting();
  $('guestSetup').hidden = hosting();
  $('summary').replaceChildren(...[
    [t('topic'), nameOf(allSets(data), set)],
    [t('direction'), nameOf(directions, direction)],
    [t('questions'), count],
    [t('time'), seconds ? t('seconds', seconds) : t('noTimer')],
    [t('pause'), pause ? t('seconds', pause) : t('untilHost')],
  ].map(([term, value]) => {
    const item = el('div');
    item.append(el('dt', term), el('dd', value));
    return item;
  }));
  $('lobbyTitle').textContent = t(hosting() ? 'yourRoom' : 'youreIn');
  $('lobbyCount').textContent = players.length === 1 ? t('player') : t('players', players.length);
  drawPodiums($('lobbyPodiums'), players, player => t(player.id === HOST ? 'host' : player.ready ? 'ready' : 'notReady'));
  for (const input of document.querySelectorAll('[name=set]')) {
    const best = store.get(bestKey({ set: input.value, direction, count }));
    input.parentNode.querySelector('small').textContent = amountIn(data, input.value) + (best === null ? '' : t('best', points(Number(best))));
  }
  const ready = players.find(p => p.id === myId)?.ready;
  $('ready').hidden = hosting();
  $('ready').textContent = t(ready ? 'imNotReady' : 'imReady');
  $('ready').classList.toggle('main', !ready);
  $('ready').onclick = () => room.send({ type: 'ready', ready: !ready });
  const others = players.filter(p => !p.ready).map(p => p.name);
  $('start').textContent = t(players.length === 1 ? 'startAlone' : 'startGame');
  $('start').disabled = others.length > 0;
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
  $('ask').textContent = t(message.toRomaji ? 'askReading' : 'askHiragana');
  $('prompt').textContent = message.prompt;
  $('play').classList.toggle('phrase', message.phrase);
  $('meaning').hidden = true;
  stopSound();
  $('prompt').lang = message.toRomaji ? 'ja' : 'en';
  $('options').lang = message.toRomaji ? 'en' : 'ja';
  $('verdict').textContent = '';
  $('next').hidden = true;
  $('pause').hidden = true;
  $('options').replaceChildren(...message.options.map((option, i) => {
    const button = el('button');
    button.append(el('b', i + 1), el('span', option));
    button.addEventListener('click', () => pick(option, button));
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

function showAnswer({ answer, letter, picks, players, last, pause }) {
  clearInterval(ticker);
  const mine = picks[myId];
  if (mine !== answer && !missed.some(m => m[0] === letter[0])) missed.push(letter);
  lamps[current.index] = mine === answer ? 'hit' : 'miss';
  [...$('options').children].forEach((button, i) => {
    const option = current.options[i];
    button.disabled = true;
    button.classList.remove('picked');
    if (option === answer) button.classList.add('right');
    else if (option === mine) button.classList.add('wrong');
    const others = players.filter(p => p.id !== myId && picks[p.id] === option).map(p => p.name);
    const names = option === mine ? [t('you'), ...others] : others;
    const label = players.length > 1 ? names.join(', ') : option === answer ? t('correct') : option === mine ? t('yourPick') : '';
    if (label) button.append(el('em', label));
  });
  const opening = t(mine === answer ? 'right' : mine === undefined ? 'timeUp' : 'wrong');
  $('verdict').textContent = opening;
  $('meaning').hidden = false;
  $('meaning').replaceChildren(...card(letter), listenButton(letter));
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
  $('missed').classList.toggle('phrases', missed.some(letter => letter.length > 2));
  $('missed').replaceChildren(...missed.map(letter => {
    const item = el('li');
    item.append(...card(letter));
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
  if (!latest || latest === VERSION || room || game || typing || ['topic', 'lesson', 'account', 'admin', 'myProgress'].some(id => !$(id).hidden)) return;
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
  const response = await fetch('hiragana.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`hiragana.json returned ${response.status}`);
  data = await response.json();
  document.title = data.title[language];
  for (const heading of document.querySelectorAll('.title')) heading.textContent = data.title[language];
  $('myPodium').append(podium(t('yourName')));
  myName = store.get('name') ?? '';
  try {
    $('joinCode').value = sessionStorage.getItem('quiz-code') ?? '';
    sessionStorage.removeItem('quiz-code');
  } catch { /* no storage: start empty */ }

  $('directions').append(...choices('direction', directions, directions[0].id));
  const topics = group => setsIn(data, group).map(set => ({ ...set, note: amountIn(data, set.id) }));
  $('wordSets').append(...choices('set', topics('words')));
  $('phraseSets').append(...choices('set', topics('phrases'), data.sets[0].id));
  $('letterSets').append(...choices('set', topics('letters')));
  $('counts').append(...choices('count', data.questionCounts.map(n => ({ id: n, name: n })), data.questionsPerRound));
  $('times').append(...choices('seconds', data.timeChoices.map(n => ({ id: n, name: n ? t('sec', n) : t('noTimer') })), data.secondsPerQuestion));
  $('pauses').append(...choices('pause', data.pauseChoices.map(n => ({ id: n, name: n ? t('sec', n) : t('manual') })), data.secondsBetweenQuestions));

  $('modes').append(...choices('mode', [{ id: 'quiz', name: t('modeQuiz') }, { id: 'learn', name: t('modeLearn') }], store.get('mode') === 'learn' ? 'learn' : 'quiz'));
  $('learnWords').append(...choices('topic', topics('words')));
  $('learnPhrases').append(...choices('topic', topics('phrases')));
  $('learnLetters').append(...choices('topic', topics('letters'), topics('letters')[0].id));
  setUpLearning(data, {
    onBack: () => showHome(),
    onQuiz: topic => { $(`set-${topic}`).checked = true; host(); },
  });
  drawMode();
  setUpSettings(() => showHome());
  await setUpAccounts(data, {
    goHome: () => (myName ? showHome() : showName()),
    onSignIn(name) {
      if (name) { myName = name; store.set('name', name); takeNickname(); }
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
  on('nicknameForm', 'submit', submitNickname);
  for (const button of document.querySelectorAll('.openSettings')) {
    button.addEventListener('click', () => { $('nickname').value = myName; $('nicknameError').textContent = $('nicknameDone').textContent = ''; });
  }
  on('playerName', 'input', drawMyPlate);
  on('rename', 'click', showName);
  on('modes', 'change', drawMode);
  on('buzzer', 'click', () => (chosen('mode') === 'learn' ? openTopic(chosen('topic')) : host()));
  on('joinForm', 'submit', event => { event.preventDefault(); enterCode(); });
  on('joinCode', 'input', () => { $('joinCode').value = cleanCode($('joinCode').value).slice(0, CODE_LENGTH); });
  on('retry', 'click', () => host());
  on('copy', 'click', copyCode);
  on('setup', 'change', () => game.setup(chosenSetup()));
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
      if (sessionStorage.getItem('quiz-in-settings') && !$('home').hidden) $('settingsLink').click();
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
