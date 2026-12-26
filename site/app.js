import { Game, lettersIn } from './game.js';
import { openRoom, joinRoom, cleanCode, warmUp, CODE_LENGTH } from './net.js';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

// Storage can be blocked (private windows, embedded pages), so the game never depends on it.
const store = {
  get(key) { try { return localStorage.getItem('quiz-' + key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem('quiz-' + key, value); } catch { /* not saved */ } },
};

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
const chosen = name => document.querySelector(`[name=${name}]:checked`).value;
const chosenSetup = () => ({ set: chosen('set'), direction: chosen('direction'), count: Number(chosen('count')), timed: $('timed').checked });
const bestKey = ({ set, direction, count }) => `points-${set}-${direction}-${count}`;

const directions = [
  { id: 'read', name: 'Hiragana to romaji' },
  { id: 'write', name: 'Romaji to hiragana' },
  { id: 'both', name: 'Both ways' },
];
const setsIn = group => [...data.sets.filter(s => s.group === group), { id: `all-${group}`, name: `All ${group}` }];
const allSets = () => [...setsIn('phrases'), ...setsIn('letters')];
const points = number => number.toLocaleString('en');
const nameOf = (list, id) => list.find(item => item.id === id)?.name;

function show(id) {
  if (id !== 'play') clearInterval(ticker);
  if (!$(id).hidden) return;
  for (const section of document.querySelectorAll('main > section')) section.hidden = section.id !== id;
  scrollTo(0, 0);
}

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
  setPlate($('myPodium').firstElementChild, $('playerName').value.trim() || 'Your name');
}

function submitName(event) {
  event.preventDefault();
  const name = $('playerName').value.trim();
  $('nameError').textContent = name ? '' : 'Enter a name so others know who you are.';
  if (!name) { $('playerName').focus(); return; }
  myName = name;
  store.set('name', name);
  showHome();
}

/* Home screen */

function showHome(message = '') {
  leave();
  $('player').textContent = `Playing as ${myName}`;
  $('homeError').textContent = message;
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

// While looking for a room, nothing else on the front screen can be started.
function setJoining(joining) {
  $('joinSubmit').textContent = joining ? 'Joining…' : 'Join room';
  for (const id of ['joinSubmit', 'joinCode', 'buzzer', 'rename']) $(id).disabled = joining;
}

// Whoever enters a code first opens that room. Everyone who enters the same code after that joins it.
function enterCode() {
  const code = cleanCode($('joinCode').value);
  if (code.length !== CODE_LENGTH) {
    showHome(`A room code has ${CODE_LENGTH} letters and numbers.`);
    $('joinCode').focus();
    return;
  }
  showHome();
  setJoining(true);
  host(code);
}

// Opens a room: with the code someone entered, or with a new one.
function host(wanted) {
  leaveRoom();
  if (!wanted) {
    startHosting();
    $('code').textContent = '…';
    $('roomStatus').textContent = 'Connecting to get your room code…';
  }
  const failed = () => {
    if (gameCode) return;
    if (!game) { showHome("Couldn't connect. Check your internet connection and try again."); return; }
    $('codeLine').hidden = true;
    $('retry').hidden = false;
    $('roomStatus').textContent = "The room couldn't connect, so there is no room code yet. Check your internet connection and try again, or start alone.";
  };
  try {
    room = openRoom({
      wanted,
      onOpen(code) {
        if (gameCode === code) return;
        if (!game) startHosting();
        gameCode = code;
        $('code').textContent = code;
        $('codeLine').hidden = false;
        $('retry').hidden = true;
        $('roomStatus').textContent = wanted
          ? "You're the first one here. Anyone who enters this code on the front page joins you."
          : 'Friends enter this code on the front page to join. Keep this page open while you play.';
      },
      // If others opened the room again while I was away, for example in another app, I join them.
      onTaken(code) {
        if (!game || (game.phase === 'lobby' && game.players.length === 1)) join(code);
      },
      onMessage(id, message) {
        if (message.type === 'hello') {
          room.send(id, { type: 'you', id });
          const refusal = game.add(id, message.name);
          if (refusal) room.send(id, { type: 'refused', reason: refusal });
        } else if (message.type === 'pick') {
          game.pick(id, message.index, message.option);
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
  game.add(HOST, myName);
  game.setup(chosenSetup());
}

function join(code) {
  leaveRoom();
  const fail = reason => { room = undefined; showHome(reason); };
  try {
    room = joinRoom(code, {
      onOpen: () => room.send({ type: 'hello', name: myName }),
      onMessage: message => (message.type === 'refused' ? fail(message.reason, room.close()) : receive(message)),
      onClose: fail,
    });
  } catch { fail("This browser can't connect to other players."); }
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

function showLobby({ players, set, direction, count, timed }) {
  for (const node of document.querySelectorAll('.hostOnly')) node.hidden = !hosting();
  $('guestSetup').hidden = hosting();
  $('guestSetup').textContent = `${count} questions, ${nameOf(allSets(), set)}. ${nameOf(directions, direction)}. ${timed ? 'Against the clock' : 'No timer'}. The host starts the game.`;
  $('lobbyTitle').textContent = hosting() ? 'Your room' : "You're in";
  $('lobbyCount').textContent = players.length === 1 ? '1 player' : `${players.length} players`;
  drawPodiums($('lobbyPodiums'), players, player => (player.id === HOST ? 'Host' : 'Ready'));
  for (const input of document.querySelectorAll('[name=set]')) {
    const best = store.get(bestKey({ set: input.value, direction, count }));
    input.parentNode.querySelector('small').textContent = `${lettersIn(data, input.value).length} ${input.dataset.group}${best === null ? '' : `, best ${points(Number(best))}`}`;
  }
  $('start').textContent = players.length === 1 ? 'Start alone' : 'Start game';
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
  $('score').textContent = `Score ${points(me?.score ?? 0)}`;
  $('gained').textContent = me?.gained && !waiting ? `+${me.gained}` : '';
  $('board').hidden = players.length < 2;
  $('board').replaceChildren(...players.map(player => {
    const item = el('li', undefined, player.id === myId ? 'me' : '');
    item.append(el('span', player.name), el('strong', points(player.score)));
    if (!waiting) item.append(el('small', player.gained ? `+${player.gained}` : '+0'));
    if (waiting) item.append(el('small', waiting.includes(player.id) ? 'Thinking' : 'Answered'));
    return item;
  }));
}

function showQuestion(message) {
  if (message.index === 0) { lamps = []; missed = []; }
  current = { ...message, pick: null };
  $('count').textContent = `Question ${message.index + 1} of ${message.total}`;
  $('ask').textContent = message.toRomaji ? 'How do you read this?' : 'Which hiragana is this?';
  $('prompt').textContent = message.prompt;
  $('play').classList.toggle('phrase', message.phrase);
  $('meaning').hidden = true;
  $('prompt').lang = message.toRomaji ? 'ja' : 'en';
  $('options').lang = message.toRomaji ? 'en' : 'ja';
  $('verdict').textContent = '';
  $('next').hidden = true;
  $('options').replaceChildren(...message.options.map((option, i) => {
    const button = el('button');
    button.append(el('b', i + 1), el('span', option));
    button.addEventListener('click', () => pick(option, button));
    return button;
  }));
  drawLamps(message.total);
  drawBoard(message.players, message.players.map(p => p.id));
  show('play');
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

function pick(option, button) {
  current.pick = option;
  for (const other of $('options').children) other.disabled = true;
  button.classList.add('picked');
  if (hosting()) game.pick(HOST, current.index, option);
  else room.send({ type: 'pick', index: current.index, option });
}

// What to remember about a letter or phrase: how it's written, how it's read, and what it means.
function card([kana, romaji, indonesian, english]) {
  const written = el('b', kana);
  written.lang = 'ja';
  const parts = [written, el('span', romaji)];
  if (indonesian) {
    const meaning = el('strong', indonesian);
    meaning.lang = 'id';
    parts.push(meaning, el('em', english));
  }
  return parts;
}

function showWaiting({ waiting }) {
  drawBoard(current.players, waiting);
  if (waiting.includes(myId)) return;
  $('verdict').textContent = waiting.length === 1 ? 'Waiting for 1 more player.' : `Waiting for ${waiting.length} more players.`;
  if (hosting()) {
    $('next').textContent = 'Show the answer';
    $('next').hidden = false;
  }
}

function showAnswer({ answer, letter, picks, players, last, auto }) {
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
    const names = option === mine ? ['You', ...others] : others;
    const label = players.length > 1 ? names.join(', ') : option === answer ? 'Correct' : option === mine ? 'Your pick' : '';
    if (label) button.append(el('em', label));
  });
  const opening = mine === answer ? 'Correct!' : mine === undefined ? "Time's up." : 'Not this time.';
  $('verdict').textContent = `${opening}${letter.length > 2 ? '' : ` ${letter[0]} is ${letter[1]}.`}${hosting() || auto ? '' : ' The host goes on when ready.'}`;
  $('meaning').hidden = letter.length < 3;
  $('meaning').replaceChildren(...card(letter));
  drawLamps(current.total);
  drawBoard(players);
  $('next').hidden = !hosting();
  if (hosting()) {
    $('next').textContent = last ? 'See the scores' : 'Next question';
    $('next').focus({ preventScroll: true });
  }
  $('feedback').scrollIntoView({ block: 'nearest' });
}

function showResult({ players, total }) {
  const place = players.findIndex(p => p.id === myId);
  const { score, correct } = players[place];
  if (players.length === 1) {
    $('result').textContent = `You scored ${points(score)}`;
    $('remark').textContent = `${correct} of ${total} correct.${correct === total ? ' A perfect stage!' : ''}`;
  } else {
    $('result').textContent = place === 0 ? 'You win!' : `${players[0].name} wins`;
    $('remark').textContent = `You scored ${points(score)}, with ${correct} of ${total} correct.`
      + (players[0].score === players[1].score ? ' The tie at the top went to the quicker player.' : '');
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

function choices(group, list, checked) {
  return list.map(({ id, name }) => {
    const label = el('label');
    const input = el('input');
    Object.assign(input, { type: 'radio', name: group, value: id, id: `${group}-${id}`, checked: id === checked });
    const face = el('span', name);
    if (group === 'set') face.append(el('small'));
    label.append(input, face);
    return label;
  });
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
  if (!latest || latest === VERSION || room || game || typing || $('joinCode').value) return;
  try {
    // Once per version, in case the browser is still given the old page.
    if (sessionStorage.getItem('quiz-updated-to') === latest) return;
    sessionStorage.setItem('quiz-updated-to', latest);
  } catch { return; }
  location.reload();
}

async function boot() {
  const response = await fetch('hiragana.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`hiragana.json returned ${response.status}`);
  data = await response.json();
  for (const heading of document.querySelectorAll('.title')) heading.textContent = data.title;
  $('timedLabel').textContent = `${data.secondsPerQuestion} seconds per question`;
  $('myPodium').append(podium('Your name'));
  myName = store.get('name') ?? '';

  $('directions').append(...choices('direction', directions, directions[0].id));
  $('phraseSets').append(...choices('set', setsIn('phrases'), data.sets[0].id));
  $('letterSets').append(...choices('set', setsIn('letters')));
  for (const input of document.querySelectorAll('#letterSets input')) input.dataset.group = 'letters';
  for (const input of document.querySelectorAll('#phraseSets input')) input.dataset.group = 'phrases';
  $('counts').append(...choices('count', data.questionCounts.map(n => ({ id: n, name: n })), data.questionsPerRound));

  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  on('nameForm', 'submit', submitName);
  on('playerName', 'input', drawMyPlate);
  on('rename', 'click', showName);
  on('buzzer', 'click', () => host());
  on('joinForm', 'submit', event => { event.preventDefault(); enterCode(); });
  on('joinCode', 'input', () => { $('joinCode').value = cleanCode($('joinCode').value).slice(0, CODE_LENGTH); });
  on('retry', 'click', () => host());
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
  if (myName) showHome(); else showName();
}

boot().catch(error => {
  console.error(error);
  $('error').hidden = false;
  $('error').textContent = 'The letters could not be loaded. Check your connection and reload the page.';
});
