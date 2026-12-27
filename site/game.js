// The rules of the game. This runs only in the host's browser and knows nothing about the page
// or the network: it is told what players do, and sends out messages through send(playerId, message)
// and broadcast(message).

import { scriptOf } from './kana.js';

const MAX_PLAYERS = 12;
const POINTS = 100; // for a correct answer
const SPEED_BONUS = 50; // extra for an instant answer, shrinking to 0 as the clock runs out
const TIMER_GRACE = 500; // ms, so an answer sent at the last moment still arrives in time

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Takes from each chosen topic in turn, so a long one doesn't crowd out a short one. Nothing comes back before everything
// has been asked, and never twice in a row. topics: lists of anything; gives [thing, its topic].
function draw(topics, count) {
  const drawn = [];
  while (drawn.length < count) {
    let decks = shuffle(topics).map(topic => ({ topic, left: shuffle(topic) }));
    const [first] = decks;
    if (first.left.length > 1 && first.left[0] === drawn.at(-1)?.[0]) first.left.push(first.left.shift());
    while (decks.length && drawn.length < count) {
      for (const { topic, left } of decks) drawn.push([left.shift(), topic]);
      decks = shuffle(decks.filter(({ left }) => left.length));
    }
  }
  return drawn.slice(0, count);
}

// "all-phrases" and "all-letters" stand for every set in that group.
export const lettersIn = (data, set) => data.sets
  .filter(s => s.id === set || `all-${s.group}` === set)
  .flatMap(s => s.letters);

// Wrong options for a phrase are phrases that look alike: about as long, and sharing words.
function similarPhrases([, romaji], others) {
  const words = romaji.split(' ');
  const distance = ([, other]) => Math.abs(other.length - romaji.length)
    - 3 * other.split(' ').filter(word => words.includes(word)).length + Math.random() * 4;
  return others.map(other => [distance(other), other]).sort((a, b) => a[0] - b[0]).map(pair => pair[1]);
}

// Whether one doesn't stand out next to the other, as a single i would between ta, yu and se.
const isSingle = ([, romaji]) => /^[aiueon]$/.test(romaji);
export const isLikeIt = (a, b) => isSingle(a) === isSingle(b) && a[0].length === b[0].length && Math.abs(a[1].length - b[1].length) < 2;

// A letter is a [hiragana, romaji] pair. A phrase also has its meanings after those two.
// Wrong options for a letter come from the same set, with up to two that are easy to confuse with it.
function makeQuestion(letter, letters, toRomaji, lookAlikes) {
  const [kana, romaji] = letter;
  const similar = lookAlikes.filter(group => group.includes(kana)).join('');
  // じ and ぢ are both "ji", and ず and づ are both "zu", so they are never offered against each other.
  const others = shuffle(letters).filter(other => other[1] !== romaji);
  const confusing = others.filter(other => similar.includes(other[0]) && isLikeIt(other, letter)).slice(0, 2);
  const wrong = [];
  for (const other of letter.length > 2 ? similarPhrases(letter, others) : [...confusing, ...others.filter(other => isLikeIt(other, letter)), ...others]) {
    if (wrong.length < 3 && !wrong.some(w => w[1] === other[1])) wrong.push(other);
  }
  const side = toRomaji ? 1 : 0;
  const options = shuffle([letter, ...wrong]);
  return { letter, toRomaji, prompt: letter[1 - side], answer: options.indexOf(letter), options: options.map(l => l[side]) };
}

// A question of general knowledge: [question, right answer, three wrong ones, and what there is to know about it]. Each text is [Indonesian, English], or one text for both.
function makeTrivia([prompt, right, wrong1, wrong2, wrong3, why], topic) {
  const options = shuffle([right, wrong1, wrong2, wrong3]);
  return { topic, why, prompt, answer: options.indexOf(right), options };
}

export class Game {
  constructor(data, { send, broadcast }) {
    this.data = data;
    this.send = send;
    this.broadcast = broadcast;
    this.players = [];
    this.phase = 'lobby'; // lobby, question, reveal, done
    this.sets = [data.trivia[0].id]; // the chosen topics, of general knowledge and languages
    this.direction = 'read'; // for languages: read (characters to romaji or pinyin), write (the other way) or both
    this.count = data.questionsPerRound;
    this.seconds = data.secondsPerQuestion; // 0 is no timer
    this.pause = data.secondsBetweenQuestions; // 0 is until the host goes on
  }

  // Returns a reason if the player can't come in, as a key in text.js. The host is always ready; the others say so themselves.
  add(id, rawName, isHost = false) {
    if (this.phase === 'question' || this.phase === 'reveal') return 'started';
    if (this.players.length >= MAX_PLAYERS) return 'full';
    const base = String(rawName ?? '').trim().slice(0, 16) || 'Player';
    let name = base;
    for (let n = 2; this.players.some(p => p.name === name); n++) name = `${base} ${n}`;
    this.players.push({ id, name, isHost, ready: isHost, score: 0, gained: 0, correct: 0, time: 0 });
    if (this.phase === 'lobby') this.sendLobby();
    else this.send(id, this.lobbyMessage());
    return null;
  }

  remove(id) {
    if (!this.players.some(p => p.id === id)) return;
    this.players = this.players.filter(p => p.id !== id);
    if (this.phase === 'lobby') this.sendLobby();
    if (this.phase === 'question') this.checkAnswers();
  }

  lobbyMessage() {
    return { type: 'lobby', players: this.standings(), sets: this.sets, direction: this.direction, count: this.count, seconds: this.seconds, pause: this.pause };
  }

  sendLobby() { this.broadcast(this.lobbyMessage()); }

  setup({ sets, direction, count, seconds, pause }) {
    Object.assign(this, { sets, direction, count, seconds, pause });
    this.sendLobby();
  }

  setReady(id, ready) {
    const player = this.players.find(p => p.id === id);
    if (!player || player.isHost || this.phase !== 'lobby') return;
    player.ready = Boolean(ready);
    this.sendLobby();
  }

  backToLobby() {
    this.phase = 'lobby';
    for (const player of this.players) player.ready = player.isHost;
    this.sendLobby();
  }

  start() {
    if (this.phase !== 'lobby' || !this.sets.length || this.players.some(p => !p.ready)) return;
    const trivia = new Map(this.data.trivia.map(({ id, questions }) => [questions, id]));
    const topics = [...trivia].filter(([, id]) => this.sets.includes(id)).map(([questions]) => questions)
      .concat(this.data.sets.filter(({ id }) => this.sets.includes(id)).map(({ letters }) => letters));
    this.questions = draw(topics, this.count).map(([item, topic]) => {
      if (trivia.has(topic)) return makeTrivia(item, trivia.get(topic));
      const toRomaji = this.direction === 'both' ? Math.random() < 0.5 : this.direction === 'read';
      return makeQuestion(item, topic, toRomaji, this.data.lookAlikes);
    });
    this.index = -1;
    for (const player of this.players) Object.assign(player, { score: 0, gained: 0, correct: 0, time: 0 });
    this.next();
  }

  next() {
    clearTimeout(this.timer);
    this.index++;
    if (this.index >= this.questions.length) {
      this.phase = 'done';
      this.broadcast({ type: 'done', players: this.standings(), total: this.questions.length });
      return;
    }
    this.phase = 'question';
    this.picks = {};
    for (const player of this.players) player.gained = 0;
    this.askedAt = Date.now();
    const { letter, topic, prompt, toRomaji, options } = this.questions[this.index];
    const { seconds } = this;
    this.broadcast({ type: 'question', index: this.index, total: this.questions.length, topic, prompt, toRomaji, phrase: letter?.length > 2, script: letter && scriptOf(letter), options, seconds, players: this.standings() });
    if (seconds) this.timer = setTimeout(() => this.reveal(), seconds * 1000 + TIMER_GRACE);
  }

  // option is the place of the picked answer among the options.
  pick(id, index, option) {
    const player = this.players.find(p => p.id === id);
    if (!player || this.phase !== 'question' || index !== this.index || id in this.picks) return;
    const item = this.questions[index];
    if (!(option in item.options)) return;
    this.picks[id] = option;
    if (option === item.answer) {
      const took = Date.now() - this.askedAt;
      const left = this.seconds ? Math.max(0, 1 - took / (this.seconds * 1000)) : 0;
      player.gained = POINTS + Math.round(SPEED_BONUS * left);
      player.score += player.gained;
      player.correct++;
      player.time += took;
    }
    this.checkAnswers();
  }

  checkAnswers() {
    const waiting = this.players.filter(p => !(p.id in this.picks)).map(p => p.id);
    if (waiting.length) this.broadcast({ type: 'waiting', waiting });
    else this.reveal();
  }

  reveal() {
    if (this.phase !== 'question') return;
    clearTimeout(this.timer);
    this.phase = 'reveal';
    const { answer, letter, why } = this.questions[this.index];
    const { pause } = this;
    this.broadcast({ type: 'reveal', answer, letter, why, picks: this.picks, players: this.standings(), last: this.index === this.questions.length - 1, pause });
    if (pause) this.timer = setTimeout(() => this.next(), pause * 1000);
  }

  // Most points first. A tie goes to whoever was quicker on the ones they got right.
  standings() {
    return [...this.players].sort((a, b) => b.score - a.score || a.time - b.time)
      .map(({ id, name, ready, score, gained, correct }) => ({ id, name, ready, score, gained, correct }));
  }

  stop() { clearTimeout(this.timer); }
}
