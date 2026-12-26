// The daily goal: chosen when someone starts with an account, and changed afterwards on the settings page.
import { goals, load, setGoal } from './progress.js';
import { $, chosen, choices, show, volume, setVolume, tryVolume, listenButton } from './page.js';
import { t, language, languages } from './text.js';

let onChosen;
let names;

const goalChoices = (group, checked) => choices(group, goals.map(xp => ({ id: xp, name: `${t(`goal-${xp}`)}, ${xp} XP`, note: t(`goalNote-${xp}`) })), checked);

export function askGoal(done) {
  onChosen = done;
  $('firstGoals').replaceChildren($('firstGoals').firstElementChild, ...goalChoices('firstGoal', load().goal));
  show('goalScreen');
  $('goalTitle').focus({ preventScroll: true });
}

/* The settings page: nothing changes until it's saved, so everything can still be cancelled. */

function openSettings() {
  $('goals').replaceChildren($('goals').firstElementChild, ...goalChoices('goal', load().goal));
  $('languageChoice').replaceChildren($('languageChoice').firstElementChild,
    ...choices('language', Object.entries(languages).map(([id, name]) => ({ id, name })), language));
  $('nickname').value = $('nickname').defaultValue = names.nickname();
  $('newUserName').value = names.userName() ?? '';
  $('confirmPassword').value = '';
  drawConfirm();
  $('volume').value = volume();
  drawVolume();
  for (const id of ['settingsSaved', 'nicknameError', 'newUserNameError']) $(id).textContent = '';
  show('settings', () => tryVolume());
  $('settingsTitle').focus({ preventScroll: true });
}

function drawVolume() { $('volumeNow').textContent = `${$('volume').value}%`; }

// A new username needs the password.
const newUserName = () => { const name = $('newUserName').value.trim(); return names.userName() && name !== names.userName() ? name : undefined; };
function drawConfirm() { $('confirmPart').hidden = newUserName() === undefined; }

// The username goes first, as it's the only one that can be refused. The language is last, because it starts the page again.
async function saveSettings() {
  const nickname = $('nickname').value.trim();
  $('settingsSaved').textContent = $('newUserNameError').textContent = '';
  $('nicknameError').textContent = nickname ? '' : t('nameMissing');
  if (!nickname) { $('nickname').focus(); return; }
  const userName = newUserName();
  if (userName !== undefined) {
    const problem = await names.changeUserName(userName, $('confirmPassword').value);
    if (problem) {
      $('newUserNameError').textContent = t(problem);
      $(/password/i.test(problem) ? 'confirmPassword' : 'newUserName').focus();
      return;
    }
    $('confirmPassword').value = '';
    drawConfirm();
  }
  if (nickname !== $('nickname').defaultValue) { names.changeNickname(nickname); $('nickname').defaultValue = nickname; }
  if (Number(chosen('goal')) !== load().goal) setGoal(Number(chosen('goal')));
  setVolume(Number($('volume').value));
  if (chosen('language') !== language) names.changeLanguage(chosen('language'));
  $('settingsSaved').textContent = t('settingsSaved');
}

// names has what the other files know: nickname(), userName(), changeNickname(name), changeUserName(name, password), changeLanguage(id).
export function setUpSettings(onBack, others) {
  names = others;
  const example = listenButton(['こんにちは', 'konnichiwa']);
  $('volumeRow').append(example);
  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  for (const button of document.querySelectorAll('.openSettings')) button.addEventListener('click', openSettings);
  on('settingsBack', 'click', onBack);
  on('cancelSettings', 'click', onBack);
  on('volume', 'input', () => { tryVolume(Number($('volume').value)); drawVolume(); });
  on('volume', 'change', () => example.click());
  on('newUserName', 'input', drawConfirm);
  on('settingsForm', 'input', () => { $('settingsSaved').textContent = ''; });
  on('settingsForm', 'submit', async event => {
    event.preventDefault();
    $('saveSettings').disabled = true;
    try { await saveSettings(); } finally { $('saveSettings').disabled = false; }
  });
  on('goalForm', 'submit', event => {
    event.preventDefault();
    setGoal(Number(chosen('firstGoal')));
    onChosen();
  });
}
