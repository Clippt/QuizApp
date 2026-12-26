// The daily goal: chosen when someone starts with an account, and changed afterwards on the settings page.
import { goals, load, setGoal } from './progress.js';
import { $, chosen, choices, show } from './page.js';
import { t } from './text.js';

let onChosen;

const goalChoices = (group, checked) => choices(group, goals.map(xp => ({ id: xp, name: `${t(`goal-${xp}`)}, ${xp} XP`, note: t(`goalNote-${xp}`) })), checked);

export function askGoal(done) {
  onChosen = done;
  $('firstGoals').replaceChildren($('firstGoals').firstElementChild, ...goalChoices('firstGoal', load().goal));
  show('goalScreen');
  $('goalTitle').focus({ preventScroll: true });
}

function openSettings() {
  $('goals').replaceChildren($('goals').firstElementChild, ...goalChoices('goal', load().goal));
  $('settingsSaved').textContent = '';
  show('settings');
  $('settingsTitle').focus({ preventScroll: true });
}

export function setUpSettings(onBack) {
  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  for (const button of document.querySelectorAll('.openSettings')) button.addEventListener('click', openSettings);
  on('settingsBack', 'click', onBack);
  on('goals', 'change', () => {
    setGoal(Number(chosen('goal')));
    $('settingsSaved').textContent = t('settingsSaved');
  });
  on('goalForm', 'submit', event => {
    event.preventDefault();
    setGoal(Number(chosen('firstGoal')));
    onChosen();
  });
}
