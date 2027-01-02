// A conversation with someone, in Japanese or Chinese: they talk, you answer with your voice, and what you say decides how it goes on.
// talks.json has what they say and the many answers that they understand. pronounce.js tells on this device which one was said.
// The answers aren't shown unless someone asks for help.
import { $, el, store, show, langOf, playSound, stopSound, listenIcon } from './page.js';
import { personOf } from './people.js';
import { load, saveTalk } from './progress.js';
import { checkWays, warmUpCheck } from './pronounce.js';
import { canRecord, startRecording, stopRecording, dropRecording } from './record.js';
import { t, language } from './text.js';

const LONGEST = 12000;  // milliseconds, for one answer
const MOST_TRIES = 2;   // after that, the microphone waits until it is pressed
const BREATH = 350;     // before the microphone goes on or the other one answers

let talks;
let nickname;
let talk;
let line;    // where the conversation is, with its name as line.key
let turn;    // one for each thing that happens, so that what was started before doesn't go on after it
let tries;
let score;   // { asked, right, spoken }

const scenes = () => Object.values(talks).flat();
const meaningOf = say => say[language === 'id' ? 2 : 3];
const withName = text => text.replace('{name}', nickname());
const hasName = say => say[0].includes('{name}'); // any voice will do, as nobody can know how a name sounds
const soundOf = name => `audio/talk/${name}.mp3`;
const isMandarin = () => langOf(talk.again) !== 'ja';
const withMeaning = () => store.get('talkMeaning') === 'yes';
const wait = time => new Promise(done => { setTimeout(done, time); });

export const talksIn = lang => talks[lang].map(({ id, name, who }) => ({ id, name: name[language], note: `${who[1]}${load().talks[id] === undefined ? '' : ' ✓'}` }));

function button(text, className, onClick) {
  const node = el('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export function openTalk(id) {
  talk = scenes().find(one => one.id === id);
  $('talkTitle').textContent = talk.name[language];
  $('talkAbout').textContent = talk.about[language];
  $('person').innerHTML = personOf(id);
  $('personName').textContent = talk.who[0] === talk.who[1] ? talk.who[0] : `${talk.who[0]} (${talk.who[1]})`;
  $('personName').lang = langOf(talk.again);
  $('talkLog').lang = langOf(talk.again);
  $('talkVoice').textContent = t(isMandarin() ? 'talkVoiceChinese' : 'talkVoiceJapanese');
  show('talk', () => { turn = undefined; dropRecording(); });
  begin();
}

function begin() {
  score = { asked: 0, right: 0, spoken: 0 };
  $('talkLog').replaceChildren();
  $('talkEnd').hidden = true;
  $('talkTurn').hidden = false;
  if (canRecord()) warmUpCheck(talk.again);
  drawMeaning();
  goTo('a');
}

async function goTo(key) {
  line = { ...talk.lines[key], key };
  tries = 0;
  const mine = turn = {};
  drawExamples();
  for (const next of new Set(line.answers.map(answer => answer.next))) if (talk.lines[next]?.say) fetch(soundOf(`${talk.id}-${next}`)).catch(() => {}); // ready when it's needed
  if (line.say) await theySay(line.say, `${talk.id}-${key}`);
  else await playSound(soundOf(`${talk.id}-again`), true);
  if (turn === mine) listen();
}

async function theySay(say, name) {
  addBubble(say, 'them', name);
  setState('talking');
  await playSound(soundOf(name));
  $('talk').classList.remove('talking');
}

// What was said so far, as in a chat. It can be heard again.
function addBubble(say, who, name) {
  const item = el('li', undefined, who);
  const text = el('div');
  text.append(el('b', withName(say[0])), el('span', withName(say[1])), Object.assign(el('em', withName(meaningOf(say))), { lang: language }));
  item.append(text);
  if (name) item.append(listenButton(name, say));
  $('talkLog').append(item);
  $('talkLog').scrollTop = $('talkLog').scrollHeight;
}

// Listening to something again stops the microphone, and then it's still your turn.
function listenButton(name, say) {
  const node = button('', 'listen', async () => {
    const isTheirs = $('talk').classList.contains('talking');
    if (isTheirs || $('talkTurn').hidden) { if (!isTheirs) playSound(soundOf(name)); return; }
    const mine = turn = {};
    dropRecording();
    setState('example');
    await playSound(soundOf(name));
    if (turn === mine) listen();
  });
  node.innerHTML = listenIcon;
  node.append(el('span', `${t('listen')}: ${meaningOf(say)}`, 'sr'));
  return node;
}

// Some answers, for someone who doesn't know what to say, or can't talk.
function drawExamples() {
  showExamples(false);
  $('replies').replaceChildren(...line.answers.flatMap(({ say }, i) => {
    if (say[0].includes('…')) return [];
    const item = el('li');
    const pick = button(undefined, 'pick', () => answerWith(i, false));
    pick.append(Object.assign(el('b', withName(say[0])), { lang: langOf(talk.again) }), el('span', withName(say[1])), el('em', withName(meaningOf(say))));
    item.append(pick);
    if (!hasName(say)) item.append(listenButton(`${talk.id}-${line.key}-${i}`, say));
    return [item];
  }));
}

function showExamples(isOpen) {
  $('examples').hidden = !isOpen;
  $('help').ariaExpanded = String(isOpen);
  $('help').textContent = t(isOpen ? 'hideHelp' : 'needHelp');
  $('talkLog').scrollTop = $('talkLog').scrollHeight;
}

// What they say is only translated for those who want that.
function drawMeaning() {
  $('meaningToggle').ariaChecked = String(withMeaning());
  $('talk').classList.toggle('noMeaning', !withMeaning());
  $('talkLog').scrollTop = $('talkLog').scrollHeight;
}

const states = { talking: 'theyTalk', example: 'playing', listening: 'yourTurn', thinking: 'theyThink', nothing: 'heardNothing', unclear: 'heardUnclear', blocked: 'noMicrophoneTalk', failed: 'checkFailedTalk' };
function setState(state) {
  for (const name of ['talking', 'listening', 'thinking']) $('talk').classList.toggle(name, name === state);
  $('talkState').textContent = t(states[state], talk.who[1]);
  $('mic').disabled = ['talking', 'thinking'].includes(state);
  $('mic').ariaLabel = t(state === 'listening' ? 'micStop' : 'micStart');
  $('mic').style.setProperty('--level', 0);
  allowReplies();
  if (state === 'blocked') showExamples(true); // the only way to answer
}

// Not while the other one is talking or listening.
function allowReplies() {
  const isBusy = ['talking', 'thinking'].some(name => $('talk').classList.contains(name));
  for (const pick of document.querySelectorAll('#replies button')) pick.disabled = isBusy;
}

async function listen() {
  const mine = turn = {};
  const isOpen = () => turn === mine;
  if (!canRecord()) { setState('blocked'); return; }
  try {
    await startRecording((url, blob) => { if (isOpen()) check(blob); }, {
      longest: LONGEST,
      onLevel: level => { if (isOpen()) $('mic').style.setProperty('--level', level.toFixed(2)); },
    });
  } catch { if (isOpen()) setState('blocked'); return; }
  if (isOpen()) setState('listening'); else if (!turn) dropRecording();
}

async function check(blob) {
  if (!blob) { setState('nothing'); return; }
  const mine = turn = {};
  setState('thinking');
  // Where each way to answer leads: to the next line, or to the same one again when someone didn't understand it.
  const ways = [...line.answers.flatMap(({ say, also = [], next }, i) => [...(say[4] ? [say[isMandarin() ? 4 : 1]] : []), ...also].map(text => ({ text, to: next ?? 'end', answer: i }))),
    ...talk.repeat.map(text => ({ text, to: 'repeat' }))];
  const free = line.answers.findIndex(({ say }) => hasName(say));
  let result;
  try { result = await checkWays(blob, ways, isMandarin()); } catch (error) { console.error(error); }
  if (turn !== mine) return;
  if (!result) { setState('failed'); return; }
  if (result.isQuiet) { setState('nothing'); return; }
  const way = ways[result.index];
  if (way?.to === 'repeat') { askAgain(); return; }
  const said = way?.answer ?? free;
  if (said >= 0) { answerWith(said, true); return; }
  tries++;
  if (tries > MOST_TRIES) { setState('unclear'); return; }
  await theySay(talk.again, `${talk.id}-again`);
  if (turn === mine) listen();
}

// You didn't understand them, so they say it once more.
async function askAgain() {
  const mine = turn;
  addBubble(talk.again, 'me');
  if (line.say) await theySay(line.say, `${talk.id}-${line.key}`);
  if (turn === mine) listen();
}

async function answerWith(i, isSpoken) {
  dropRecording();
  stopSound();
  const mine = turn = {};
  const { say, next } = line.answers[i];
  score.asked++;
  if (isSpoken) score.spoken++;
  if (isSpoken && !tries) score.right++;
  addBubble(say, 'me', !say[4] ? undefined : `${talk.id}-${line.key}-${i}`);
  setState('thinking');
  showExamples(false);
  if (!isSpoken && !hasName(say)) await playSound(soundOf(`${talk.id}-${line.key}-${i}`));
  await wait(BREATH);
  if (turn !== mine) return;
  if (next) goTo(next); else finish();
}

function finish() {
  const { asked, right, spoken } = score;
  const xp = spoken ? saveTalk(talk.id, right, asked) : 0;
  $('talk').classList.remove('thinking');
  $('talkTurn').hidden = true;
  $('talkEnd').hidden = false;
  $('talkScore').textContent = spoken ? t('understood', talk.who[1], right, asked) : t('talkedByHand');
  $('talkXp').hidden = !xp;
  $('talkXp').textContent = t('earned', xp);
  $('talkDone').focus({ preventScroll: true });
}

export function setUpTalking(all, { onBack, myName }) {
  talks = all;
  nickname = myName;
  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  on('talkBack', 'click', onBack);
  on('otherTalk', 'click', onBack);
  on('talkAgain', 'click', begin);
  on('mic', 'click', () => {
    if ($('talk').classList.contains('listening')) { stopRecording(); return; }
    stopSound();
    listen();
  });
  on('help', 'click', () => showExamples($('examples').hidden));
  on('meaningToggle', 'click', () => { store.set('talkMeaning', withMeaning() ? 'no' : 'yes'); drawMeaning(); });
}
