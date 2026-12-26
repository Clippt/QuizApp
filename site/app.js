import { Game, lettersIn } from './game.js';
import { openRoom, joinRoom, cleanCode } from './net.js';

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

const SITE = 'https://clippt.github.io/QuizApp/';
const embedded = window.self !== window.top; // the preview inside Claude, where connections are blocked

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
const invited = () => /^#join-([a-z0-9]+)$/i.exec(location.hash)?.[1];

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
  $('nameLead').textContent = invited()
    ? 'You have been invited to a room. Put your name on a podium to join.'
    : 'Put your name on a podium to play.';
  $('nameSubmit').textContent = invited() ? 'Join the room' : 'Continue';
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
  if (invited()) join(invited()); else showHome();
}

/* Home screen */

function showHome(message = '') {
  leave();
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  $('player').textContent = `Playing as ${myName}`;
  $('homeError').textContent = message;
  show('home');
}

function leave() {
  game?.stop();
  room?.close();
  game = room = gameCode = current = undefined;
  $('joinSubmit').disabled = false;
  $('joinSubmit').textContent = 'Join room';
}

function host() {
  leave();
  myId = HOST;
  game = new Game(data, {
    send: (id, message) => (id === HOST ? receive(message) : room?.send(id, message)),
    broadcast: message => { room?.broadcast(message); receive(message); },
  });
  $('code').textContent = '…';
  $('codeLine').hidden = false;
  $('retry').hidden = true;
  $('invite').hidden = true;
  $('roomStatus').textContent = 'Connecting to get your room code…';
  game.add(HOST, myName);
  game.setup(chosenSetup());
  try {
    room = openRoom({
      onOpen(code) {
        if (gameCode === code) return;
        gameCode = code;
        $('code').textContent = code;
        $('invite').hidden = false;
        $('roomStatus').textContent = 'Share the code or the link. Keep this page open while you play.';
      },
      onMessage(id, message) {
        if (message.type === 'hello') {
          const refusal = game.add(id, message.name);
          if (refusal) room.send(id, { type: 'refused', reason: refusal });
          else room.send(id, { type: 'you', id });
        } else if (message.type === 'pick') {
          game.pick(id, message.index, message.option);
        }
      },
      onLeave: id => game?.remove(id),
      onError: noRoom,
    });
  } catch { noRoom(); }
}

function noRoom() {
  if (gameCode) return;
  $('codeLine').hidden = true;
  $('retry').hidden = embedded;
  $('roomStatus').textContent = embedded
    ? "This preview can't connect to other players, so there is no room code here. To play together, open "
    : "The room couldn't connect, so there is no room code yet. Check your internet connection and try again, or start alone.";
  if (embedded) {
    const link = el('a', SITE);
    link.href = SITE;
    $('roomStatus').append(link);
  }
}

function join(text) {
  const code = cleanCode(text);
  if (!code) { showHome('Enter the room code the host gave you.'); return; }
  leave();
  showHome();
  $('joinCode').value = code;
  $('joinSubmit').disabled = true;
  $('joinSubmit').textContent = 'Joining…';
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

async function copyInvite() {
  const link = `${location.origin}${location.pathname}#join-${gameCode}`;
  try {
    await navigator.clipboard.writeText(link);
    $('roomStatus').textContent = 'Link copied. Send it to anyone you want to play with.';
  } catch {
    $('roomStatus').textContent = `Copy this link: ${link}`;
  }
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
  on('buzzer', 'click', host);
  on('joinForm', 'submit', event => { event.preventDefault(); join($('joinCode').value); });
  on('invite', 'click', copyInvite);
  on('retry', 'click', host);
  on('setup', 'change', () => game.setup(chosenSetup()));
  on('start', 'click', () => game.start());
  on('next', 'click', () => (game.phase === 'question' ? game.reveal() : game.next()));
  on('again', 'click', () => game.backToLobby());
  for (const button of document.querySelectorAll('.leave')) button.addEventListener('click', () => showHome());
  addEventListener('hashchange', () => { if (invited()) { leave(); showName(); } });
  addEventListener('pagehide', () => room?.close());
  addEventListener('keydown', event => {
    if ($('play').hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    const button = $('options').children[Number(event.key) - 1];
    if (button && !button.disabled) button.click();
  });
  if (myName && !invited()) showHome(); else showName();
}

boot().catch(error => {
  console.error(error);
  $('error').hidden = false;
  $('error').textContent = 'The letters could not be loaded. Check your connection and reload the page.';
});
