'use strict';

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

let data;       // questions.json
let round;      // the round being played
let challenge;  // { category, seed, score } when opened from a challenge link
let ticker;

// The same seed always gives the same round, which is what makes challenge links fair.
function randomFrom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const questionsIn = id => id === 'mixed'
  ? data.categories.flatMap(c => c.questions)
  : data.categories.find(c => c.id === id).questions;

const chosenCategory = () => document.querySelector('[name=category]:checked').value;

function show(id) {
  for (const section of ['home', 'play', 'done']) $(section).hidden = section !== id;
  scrollTo(0, 0);
}

// Challenge links look like #science-48213-7: category, seed, score to beat.
function readChallenge() {
  const match = /^#([a-z0-9]+)-(\d{1,9})-(\d{1,3})$/.exec(location.hash);
  if (!match) return null;
  const [, category, seed, score] = match;
  if (category !== 'mixed' && !data.categories.some(c => c.id === category)) return null;
  const length = Math.min(data.questionsPerRound, questionsIn(category).length);
  return Number(score) <= length ? { category, seed: Number(seed), score: Number(score) } : null;
}

function clearChallenge() {
  challenge = null;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

function showHome() {
  clearInterval(ticker);
  const id = chosenCategory();
  const length = Math.min(data.questionsPerRound, questionsIn(id).length);
  $('dare').textContent = challenge
    ? `You've been challenged: beat ${challenge.score} out of ${length} on the same questions.`
    : `${length} questions. Pick a category and hit the buzzer.`;
  const best = store.get('best-' + id);
  $('best').textContent = best === null ? '' : `Your best here: ${best} out of ${length}`;
  show('home');
}

function startRound() {
  const category = chosenCategory();
  const seed = challenge ? challenge.seed : Math.floor(Math.random() * 1e9);
  const random = randomFrom(seed);
  round = {
    category,
    seed,
    target: challenge ? challenge.score : null,
    timed: $('timed').checked,
    questions: shuffle(questionsIn(category), random)
      .slice(0, data.questionsPerRound)
      .map(item => ({ ...item, options: shuffle(item.options, random) })),
    picks: [],
  };
  clearChallenge();
  show('play');
  showQuestion();
}

const isRight = i => round.picks[i] === round.questions[i].answer;
const score = () => round.picks.filter((_, i) => isRight(i)).length;

function drawLamps() {
  for (const list of document.querySelectorAll('.lamps')) {
    list.replaceChildren(...round.questions.map((_, i) => el('li', undefined,
      i < round.picks.length ? (isRight(i) ? 'hit' : 'miss') : i === round.picks.length ? 'now' : '')));
  }
}

function showQuestion() {
  const index = round.picks.length;
  const item = round.questions[index];
  $('count').textContent = `Question ${index + 1} of ${round.questions.length}`;
  $('score').textContent = `Score ${score()}`;
  $('question').textContent = item.q;
  $('verdict').textContent = '';
  $('next').hidden = true;
  $('options').replaceChildren(...item.options.map((option, i) => {
    const button = el('button');
    button.append(el('b', i + 1), el('span', option));
    button.addEventListener('click', () => answer(option));
    return button;
  }));
  drawLamps();
  $('question').focus({ preventScroll: true });
  startClock();
}

function startClock() {
  clearInterval(ticker);
  $('clock').hidden = !round.timed;
  if (!round.timed) return;
  const total = data.secondsPerQuestion * 1000;
  const ends = Date.now() + total;
  const tick = () => {
    const left = Math.max(0, ends - Date.now());
    $('clock').firstElementChild.style.transform = `scaleX(${left / total})`;
    $('clock').classList.toggle('low', left < 5000);
    if (left === 0) answer(null);
  };
  tick();
  ticker = setInterval(tick, 100);
}

// pick is the option's text, or null when time ran out.
function answer(pick) {
  clearInterval(ticker);
  const index = round.picks.length;
  const item = round.questions[index];
  round.picks.push(pick);
  [...$('options').children].forEach((button, i) => {
    const option = item.options[i];
    button.disabled = true;
    if (option === item.answer) {
      button.classList.add('right');
      button.append(el('em', 'Correct'));
    } else if (option === pick) {
      button.classList.add('wrong');
      button.append(el('em', 'Your pick'));
    }
  });
  const opening = pick === null ? `Time's up. The answer is ${item.answer}.`
    : isRight(index) ? 'Correct!' : `Not this time. The answer is ${item.answer}.`;
  $('verdict').textContent = `${opening} ${item.why || ''}`;
  $('score').textContent = `Score ${score()}`;
  drawLamps();
  $('next').textContent = round.picks.length < round.questions.length ? 'Next question' : 'See your score';
  $('next').hidden = false;
  $('next').focus({ preventScroll: true });
  $('feedback').scrollIntoView({ block: 'nearest' });
}

function showResult() {
  const total = round.questions.length;
  const got = score();
  const previous = store.get('best-' + round.category);
  const isBest = previous === null || got > Number(previous);
  if (isBest) store.set('best-' + round.category, got);

  $('result').textContent = `You got ${got} out of ${total}`;
  $('remark').textContent = round.target !== null
    ? got > round.target ? `You beat the challenge score of ${round.target}.`
      : got === round.target ? `You tied the challenge score of ${round.target}.`
        : `The score to beat was ${round.target}.`
    : got === total ? 'A perfect round.'
      : isBest && previous !== null ? `A new best. Your old one was ${previous}.`
        : previous !== null ? `Your best here is ${Math.max(got, Number(previous))}.`
          : 'That is your first score in this category.';
  $('shared').textContent = '';
  $('review').replaceChildren(...round.questions.map((item, i) => {
    const row = el('li');
    row.append(el('strong', item.q), el('span', item.answer));
    if (!isRight(i)) {
      row.append(el('br'), el('span', round.picks[i] === null ? 'You ran out of time' : `You said ${round.picks[i]}`, 'bad'));
    }
    return row;
  }));
  drawLamps();
  show('done');
  $('result').focus({ preventScroll: true });
}

async function shareChallenge() {
  const link = `${location.origin}${location.pathname}#${round.category}-${round.seed}-${score()}`;
  try {
    await navigator.clipboard.writeText(link);
    $('shared').textContent = 'Link copied. Whoever opens it gets these same questions.';
  } catch {
    $('shared').textContent = `Copy this link: ${link}`;
  }
}

function openLink() {
  challenge = readChallenge();
  if (challenge) document.querySelector(`[name=category][value="${challenge.category}"]`).checked = true;
  showHome();
}

async function boot() {
  const response = await fetch('questions.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`questions.json returned ${response.status}`);
  data = await response.json();
  $('title').textContent = data.title;
  $('timedLabel').textContent = `${data.secondsPerQuestion} seconds per question`;
  $('timed').checked = store.get('timed') !== 'off';

  const choices = [{ id: 'mixed', name: 'Mixed' }, ...data.categories];
  $('cats').append(...choices.map(({ id, name }, i) => {
    const label = el('label');
    const input = el('input');
    Object.assign(input, { type: 'radio', name: 'category', value: id, id: 'cat-' + id, checked: i === 0 });
    label.append(input, el('span', name));
    return label;
  }));

  $('cats').addEventListener('change', () => { clearChallenge(); showHome(); });
  $('timed').addEventListener('change', () => store.set('timed', $('timed').checked ? 'on' : 'off'));
  $('start').addEventListener('click', startRound);
  $('next').addEventListener('click', () =>
    round.picks.length < round.questions.length ? showQuestion() : showResult());
  $('quit').addEventListener('click', showHome);
  $('change').addEventListener('click', showHome);
  $('again').addEventListener('click', startRound);
  $('share').addEventListener('click', shareChallenge);
  $('share').hidden = window.self !== window.top; // an embedded copy has no link of its own to share
  addEventListener('hashchange', openLink);
  addEventListener('keydown', event => {
    if ($('play').hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    const button = $('options').children[Number(event.key) - 1];
    if (button && !button.disabled) button.click();
  });
  $('start').disabled = false;
  openLink();
}

boot().catch(error => {
  console.error(error);
  $('home').hidden = true;
  $('error').hidden = false;
  $('error').textContent = 'The questions could not be loaded. Check your connection and reload the page.';
});
