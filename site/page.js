// What the screens share: finding and making elements, storage, topics, and the cards with their sound.
import { lettersIn } from './game.js';
import { scripts } from './kana.js';
import { isChinese, tonesOf, spokenOf, syllablesOf, withTones } from './pinyin.js';
import { t, language } from './text.js';

export const $ = id => document.getElementById(id);
export const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

// Storage can be blocked (private windows, embedded pages), so the game never depends on it.
export const store = {
  get(key) { try { return localStorage.getItem('quiz-' + key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem('quiz-' + key, value); } catch { /* not saved */ } },
};

export const chosen = name => document.querySelector(`[name=${name}]:checked`).value;
export const nameOf = (list, id) => list.find(item => item.id === id)?.name;

// The topics of the languages, in the order to learn them.
const groups = {
  letters: { script: 'hiragana', title: 'letterSets', all: 'allLetters', amount: 'amountLetters' },
  words: { script: 'hiragana', title: 'wordSets', all: 'allWords', amount: 'amountWords' },
  phrases: { script: 'hiragana', title: 'phraseSets', all: 'allPhrases', amount: 'amountPhrases' },
  katakana: { script: 'katakana', title: 'letterSets', all: 'allLetters', amount: 'amountLetters' },
  loanwords: { script: 'katakana', title: 'wordSets', all: 'allWords', amount: 'amountWords' },
  kanji: { script: 'kanji', title: 'kanji', all: 'allKanji', amount: 'amountKanji' },
  tones: { script: 'chinese', title: 'toneSets', all: 'allTones', amount: 'amountWords' },
  chinese: { script: 'chinese', title: 'wordSets', all: 'allWords', amount: 'amountWords' },
};
export const groupsOf = script => Object.entries(groups).filter(([, group]) => group.script === script).map(([id, { title }]) => ({ id, title: t(title) }));
export const scriptOfSet = set => groups[set.group].script;
export const scriptNames = Object.fromEntries(scripts.map(script => [script, t(script)]));

export const setsIn = (data, group) => [
  ...data.sets.filter(s => s.group === group).map(({ id, name, part }) => ({ id, name: name[language], part: part?.[language] })),
  { id: `all-${group}`, name: t(groups[group].all) },
];
export const allSets = data => Object.keys(groups).flatMap(group => setsIn(data, group));
export const inLearningOrder = data => Object.keys(groups).flatMap(group => data.sets.filter(set => set.group === group));
export function amountIn(data, set) {
  const group = data.sets.find(s => s.id === set)?.group ?? set.slice('all-'.length);
  return t(groups[group].amount, lettersIn(data, set).length);
}

// Shows one screen. onLeave is called when another one takes its place.
let leaving;
export function show(id, onLeave) {
  if (!$(id).hidden) return;
  stopSound();
  leaving?.();
  leaving = onLeave;
  for (const section of document.querySelectorAll('main > section')) section.hidden = section.id !== id;
  scrollTo(0, 0);
}

export function choices(group, list, checked) {
  return list.flatMap(({ id, name, note, part }) => {
    const label = el('label');
    const input = el('input');
    Object.assign(input, { type: 'radio', name: group, value: id, id: `${group}-${id}`, checked: id === checked });
    const face = el('span', name);
    if (note !== undefined) face.append(el('small', note));
    label.append(input, face);
    return part ? [el('strong', part, 'part'), label] : [label];
  });
}

// What to remember about a letter or phrase: how it's written, how it's read, and what it means.
// The meaning in the player's language comes first.
export const langOf = letter => (isChinese(letter) ? 'zh-Hans' : 'ja');

// How the voice moves in each tone, from left to right, with 5 as high and 1 as low. 5 is the light tone, which is only a dot.
const TONE_LINES = { 1: '4,6 32,6', 2: '4,20 32,6', 3: '4,23 15,30 32,13', 4: '4,6 32,30' };
export function toneLines(tones) {
  const lines = el('i', undefined, 'tones');
  lines.ariaHidden = 'true';
  lines.innerHTML = tones.map(tone => `<svg viewBox="0 0 36 36"><path d="M0 1h36M0 35h36"/>${tone < 5 ? `<polyline points="${TONE_LINES[tone]}"/>` : '<circle cx="18" cy="19" r="4"/>'}</svg>`).join('');
  return lines;
}

export function card(letter) {
  const [kana, romaji, indonesian, english, reading] = letter;
  const written = el('b', kana, reading && 'kanji');
  written.lang = langOf(letter);
  const parts = [written, el('span', reading && !isChinese(letter) ? `${reading} (${romaji})` : romaji)]; // a kanji's reading is in hiragana too
  if (isChinese(letter) && spokenOf(letter).join() !== syllablesOf(letter).join()) parts[1].append(el('small', t('spokenAs', withTones(letter, tonesOf(letter)))));
  if (indonesian) {
    const meanings = [['id', indonesian], ['en', english]].sort(([a]) => (a === language ? -1 : 1));
    parts.push(...meanings.map(([lang, text], i) => {
      const meaning = el(i ? 'em' : 'strong', text);
      meaning.lang = lang;
      return meaning;
    }));
  }
  return parts;
}

const USUAL_VOLUME = 50; // percent
export const volume = () => { const kept = Number(store.get('volume') ?? USUAL_VOLUME); return kept >= 0 && kept <= 100 ? kept : USUAL_VOLUME; };

let tried; // on the settings page, before it's saved
const volumeNow = () => (tried ?? volume()) / 100;

export function setVolume(percent) {
  store.set('volume', percent);
  tryVolume();
}

export function tryVolume(percent) {
  tried = percent;
  if (sound) applyVolume(sound);
}

// iPhones don't let a page change the volume of a sound, so there it goes through a volume control of our own.
let context;
const controls = new WeakMap();
function applyVolume(audio) {
  audio.volume = volumeNow();
  if (Math.abs(audio.volume - volumeNow()) < 0.01 || !globalThis.AudioContext) return;
  context ??= new AudioContext();
  if (context.state !== 'running') context.resume();
  if (!controls.has(audio)) {
    const control = context.createGain();
    context.createMediaElementSource(audio).connect(control).connect(context.destination);
    controls.set(audio, control);
  }
  controls.get(audio).gain.value = volumeNow();
}

let sound; // the answer being read aloud
export const stopSound = () => sound?.pause();

// For a conversation: plays a file, and is done when it has ended or was stopped. It is always the same player, because an iPhone
// only lets that one play later which someone has started. With isReadying, it is only made ready for that, without a sound.
const speaker = new Audio();
export function playSound(file, isReadying = false) {
  stopSound();
  sound = speaker;
  speaker.muted = isReadying;
  speaker.src = `${file}${new URL(import.meta.url).search}`;
  applyVolume(speaker);
  return new Promise(done => {
    speaker.onended = speaker.onerror = done;
    speaker.onpause = () => { if (speaker.paused) done(); }; // and not when the sound before this one was stopped
    speaker.play().then(() => { if (isReadying) speaker.pause(); }).catch(done);
  });
}

// The same rules as file_name in scripts/make-audio.py and scripts/chinese-audio.py.
const soundOf = letter => `audio/${isChinese(letter) ? `zh/${letter[4].replaceAll(' ', '-')}` : letter[1].toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')}.mp3${new URL(import.meta.url).search}`; // with the version, so a changed sound isn't taken from the browser's cache

// A button that reads the right answer aloud, as often as the player likes.
// A small one shows only the icon, for long lists, and loads its sound once it's on the screen, so that it's ready when pressed.
const onScreen = new IntersectionObserver(entries => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    onScreen.unobserve(target);
    target.dispatchEvent(new Event('seen'));
  }
}, { rootMargin: '300px' });

export const listenIcon = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
export function listenButton(letter, small) {
  const mine = new Audio();
  mine.preload = small ? 'none' : 'auto';
  mine.src = soundOf(letter);
  if (!small) sound = mine;
  const button = el('button', undefined, 'listen');
  if (small) {
    button.addEventListener('seen', () => { mine.preload = 'auto'; });
    onScreen.observe(button);
  }
  button.type = 'button';
  const label = el('span', t('listen'), small ? 'sr' : '');
  button.innerHTML = listenIcon;
  button.append(label);
  mine.onplaying = () => { label.textContent = t('playing'); };
  mine.onended = mine.onpause = () => { label.textContent = t('listen'); };
  button.addEventListener('click', async () => {
    if (sound !== mine) stopSound();
    sound = mine;
    if (mine.currentTime) mine.currentTime = 0;
    applyVolume(mine);
    try { await mine.play(); } catch (error) {
      if (error.name !== 'AbortError') label.textContent = t('noSound');
    }
  });
  return button;
}
