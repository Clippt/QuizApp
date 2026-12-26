// Signing in and up, and the admin's page: everyone's progress, new accounts and resets.
import { lettersIn } from './game.js';
import { lessonsIn } from './lessons.js';
import { signIn, sameName, goodName, SHORTEST_PASSWORD, lock, unlock, openSecrets, newAdminPassword, newAccount, newPassword, keyForAdmin, newRename } from './accounts.js';
import { list, onDirectory, openDirectory, wholeList, listWith, refreshDirectory, addSignUp, saveRename, canChange, saveChange } from './directory.js';
import { keep, watchKept } from './net.js';
import { $, el, store, show } from './page.js';
import { load, useAccount, onProgress, takeIn, merge, sameProgress, afterReset, streakOf, xpToday, xpInAll, learned, dayOf } from './progress.js';
import { openProgress, drawArrived } from './learn.js';
import { t, language } from './text.js';

const SEND_AFTER = 300; // waits for more changes before progress is sent
const TRY_AGAIN = 5000;
const GOAL_WAIT = 6000;
const SIGN_UP_WAIT = 4000; // gives a new account time to arrive from the relays

let data;
let me;       // { account, key, isAdmin } while signed in, and for the admin also { secrets }
let onSignIn; // (name) when someone signed in or out
let goHome;
let onNickname; // the account has a nickname, maybe from another device
let stopWatching;
let stopSending;
let synced; // resolves when progress from other devices had time to arrive
const seen = new Map(); // account id → progress, on the admin's page

const topicOf = id => `progress/${id}`;
const seal = (key, id, progress) => lock(key, JSON.stringify(progress), `${id}/progress`);
const open = async (key, id, sealed) => JSON.parse(await unlock(key, sealed, `${id}/progress`));

/* Who is signed in. The admin's key is forgotten when the browser closes, as it opens everyone's account. */

function remember() {
  try {
    localStorage.removeItem('quiz-account');
    sessionStorage.removeItem('quiz-account');
    if (!me) return;
    const { account: { id, version, name }, key, isAdmin } = me;
    (isAdmin ? sessionStorage : localStorage).setItem('quiz-account', JSON.stringify({ id, version, name, key, isAdmin }));
  } catch { /* signed in until the page closes */ }
}

function remembered() {
  try { return JSON.parse(sessionStorage.getItem('quiz-account') ?? localStorage.getItem('quiz-account')); } catch { return null; }
}

async function signInAgain() {
  const saved = remembered();
  if (!saved) return;
  const { key, isAdmin, ...account } = saved;
  await begin({ account, key, isAdmin });
  openDirectory().then(checkAccount, () => { /* offline: checked next time */ });
}

async function begin(signedIn) {
  me = signedIn;
  remember();
  useAccount(me.account);
  startSending();
  drawWho();
}

// Whenever the accounts change: was this one removed, or its password or progress reset?
function checkAccount() {
  if (!me) return;
  const { admin, accounts } = list();
  const now = me.isAdmin ? admin : accounts.find(account => account.id === me.account.id);
  if (now?.version !== me.account.version) {
    if (me.isAdmin || now || Date.now() - openedAt > SIGN_UP_WAIT) signOut();
    else setTimeout(checkAccount, SIGN_UP_WAIT); // a new account may still have to come from the relays
    return;
  }
  me.account = now;
  remember();
  if (!me.isAdmin && (now.resetAt ?? 0) > (load().resetAt ?? 0)) { useAccount(now); if (!$('home').hidden) goHome(); }
  if (me.isAdmin && !$('admin').hidden) watchEveryone();
}
const openedAt = Date.now();

function signOut() {
  stopWatching?.();
  stopWatching = undefined;
  stopSending?.();
  stopSending = undefined;
  const wasHome = !$('home').hidden || !$('admin').hidden || !$('myProgress').hidden;
  me = undefined;
  seen.clear();
  remember();
  useAccount();
  drawWho();
  if (wasHome) onSignIn();
}

function drawWho() {
  $('signIn').hidden = Boolean(me);
  $('signOut').hidden = $('goals').hidden = $('settingsSaved').hidden = $('userNameForm').hidden = !me;
  $('openAdmin').hidden = !me?.isAdmin;
  // Progress and the daily assessment are only for who is signed in.
  $('today').hidden = !me;
  $('todayLocked').hidden = Boolean(me);
}

/* The progress of whoever is signed in goes, locked, to the relays, which keep the last message for the admin and for other devices. */

function startSending() {
  stopSending?.();
  const { account, key } = me;
  let timer;
  let isListening = false; // before that, sending could replace newer progress from another device
  let isWaiting = false;   // there is something to send
  const later = wait => { isWaiting = true; clearTimeout(timer); if (isListening) timer = setTimeout(send, wait); };
  const send = async () => {
    clearTimeout(timer);
    isWaiting = false;
    const sending = load();
    if (!sending.at) { drawSync('synced'); return; } // nothing learned yet
    drawSync('saving');
    try {
      await keep(topicOf(account.id), await seal(key, account.id, sending));
      if (me?.key === key && !isWaiting) drawSync('synced');
    } catch {
      if (me?.key !== key) return;
      drawSync('notSaved');
      later(TRY_AGAIN);
    }
  };
  drawSync('syncing');
  let ready;
  synced = new Promise(resolve => { ready = resolve; });
  const stop = watchKept([topicOf(account.id)], async (_, sealed) => {
    let arrived;
    try { arrived = await open(key, account.id, sealed); } catch { return; } // not ours
    if (me?.key !== key) return;
    const before = load();
    takeIn(arrived);
    if (!needsGoal()) ready();
    if (!sameProgress(before, load())) {
      onNickname();
      if (!$('goalScreen').hidden && !needsGoal()) goHome(); // chosen on another device
      else drawArrived();
    }
    if (!sameProgress(load(), arrived)) later(SEND_AFTER);
  }, () => {
    isListening = true;
    ready();
    later(0); // also puts it on a relay that lost it
  });
  onProgress(() => { drawSync('saving'); later(SEND_AFTER); });
  const now = () => { if (document.hidden && isWaiting) send(); };
  document.addEventListener('visibilitychange', now);
  stopSending = () => {
    if (isWaiting && isListening) send();
    clearTimeout(timer);
    onProgress();
    stop();
    document.removeEventListener('visibilitychange', now);
  };
}

function drawSync(state) { for (const note of document.querySelectorAll('.sync')) note.textContent = t(state); }

// Someone with an account chooses a daily goal first.
export const isSignedIn = () => Boolean(me);
export const needsGoal = () => Boolean(me) && !me.isAdmin && !load().goalAt;

/* Signing in and up */

function problem(id, key, ...values) { $(id).textContent = key ? t(key, ...values) : ''; }

// Turns the buttons of a form off while it's busy, and shows what went wrong.
async function busy(form, errorId, work) {
  const buttons = [...form.querySelectorAll('button')].filter(button => !button.disabled);
  problem(errorId);
  for (const button of buttons) button.disabled = true;
  form.ariaBusy = 'true';
  try { await work(); } catch { problem(errorId, 'saveFailed'); }
  for (const button of buttons) button.disabled = false;
  form.ariaBusy = 'false';
}

function openAccount(isNew) {
  for (const form of [$('signInForm'), $('signUpForm')]) {
    form.reset();
    for (const box of form.querySelectorAll('.show')) showPassword(box);
  }
  problem('signInError');
  problem('signUpError');
  $('signInPart').hidden = isNew;
  $('signUpPart').hidden = !isNew;
  show('account');
  $(isNew ? 'signUpName' : 'userName').focus();
  openDirectory().catch(() => {}); // ahead of time; the forms say so when it fails
}

function showPassword(box) { box.closest('form').querySelector('.password').type = box.checked ? 'text' : 'password'; }

async function enter(signedIn, isNew) {
  stopWatching?.();
  stopWatching = undefined;
  await begin(signedIn);
  // An account that is new to this device may have a goal already.
  if (needsGoal() && !isNew) await Promise.race([synced, new Promise(resolve => { setTimeout(resolve, GOAL_WAIT); })]);
  onSignIn(signedIn.account.name);
}

function submitSignIn(event) {
  event.preventDefault();
  busy($('signInForm'), 'signInError', async () => {
    const [name, password] = [$('userName').value.trim(), $('password').value];
    let signedIn = await signIn(await listWith(name), name, password);
    if (typeof signedIn === 'string') signedIn = await signIn(await wholeList(), name, password); // the password may just have changed
    if (typeof signedIn === 'string') { problem('signInError', signedIn); return; }
    await enter(signedIn);
    if (signedIn.isAdmin) await openAdmin();
  });
}

function whatIsWrong(name, password) {
  if (!goodName(name)) return 'nameRule';
  if (password.length < SHORTEST_PASSWORD) return 'passwordRule';
  const { admin, accounts } = list();
  return [admin, ...accounts].some(account => sameName(account.name, name)) ? 'nameTaken' : undefined;
}

function submitUserName(event) {
  event.preventDefault();
  $('newUserNameDone').textContent = '';
  busy($('userNameForm'), 'newUserNameError', async () => {
    const name = $('newUserName').value.trim();
    if (!goodName(name)) { problem('newUserNameError', 'nameRule'); return; }
    const { admin, accounts } = await wholeList();
    const { id, isAdmin, key } = { ...me, id: me.account.id };
    if ([admin, ...accounts].some(account => account.id !== id && sameName(account.name, name))) { problem('newUserNameError', 'nameTaken'); return; }
    if (isAdmin) {
      me.secrets ??= await openSecrets(admin, key);
      if (!await change('newUserNameError', now => ({ ...now, admin: { ...now.admin, name } }))) return;
    } else await saveRename(await newRename(accounts.find(account => account.id === id), key, name));
    checkAccount();
    $('newUserNameDone').textContent = t('userNameChanged', name);
  });
}

function submitSignUp(event) {
  event.preventDefault();
  busy($('signUpForm'), 'signUpError', async () => {
    const { admin } = await wholeList();
    const [name, password] = [$('signUpName').value.trim(), $('signUpPassword').value.trim()];
    const wrong = whatIsWrong(name, password);
    if (wrong) { problem('signUpError', wrong, SHORTEST_PASSWORD); return; }
    const { account, key } = await newAccount(name, password, admin);
    await addSignUp(account);
    await enter({ account, key, isAdmin: false }, true);
  });
}

/* The admin's page */

async function openAdmin() {
  show('admin');
  $('adminTitle').focus({ preventScroll: true });
  await refresh();
}

async function refresh() {
  problem('adminError');
  try {
    await refreshDirectory();
    if (!me) return;
    me.secrets = await openSecrets(list().admin, me.key);
  } catch { problem('adminError', 'saveFailed'); return; }
  await watchEveryone();
}

// Lets edit(list) return the new list, and sends that. Shows why when it can't.
async function change(errorId, edit) {
  if (!canChange()) { problem(errorId, 'waitForFile'); return false; }
  await saveChange(await edit(list()), me.secrets);
  return true;
}

let watching = ''; // whose progress is being watched

async function watchEveryone() {
  const { secrets } = me;
  if (!secrets) return;
  const { accounts } = list();
  const keys = new Map();
  for (const account of accounts) {
    // One that was made with something else than the admin's key can't be read.
    try { keys.set(topicOf(account.id), { account, key: await keyForAdmin(account, secrets) }); } catch { continue; }
    if (!seen.has(account.id)) {
      try { seen.set(account.id, JSON.parse(store.get(`seen-${account.id}`))); } catch { /* nothing yet */ }
    }
  }
  if (!me) return; // signed out meanwhile
  drawAccounts();
  const names = [...keys.keys()].sort().join();
  if (stopWatching && names === watching) return;
  stopWatching?.();
  watching = names;
  stopWatching = keys.size ? watchKept([...keys.keys()], async (topic, sealed) => {
    const { account, key } = keys.get(topic);
    let arrived;
    try { arrived = await open(key, account.id, sealed); } catch { return; }
    const before = seen.get(account.id);
    const progress = before ? merge(before, arrived) : arrived;
    seen.set(account.id, progress);
    store.set(`seen-${account.id}`, JSON.stringify(progress)); // the relays may forget it
    if (!$('admin').hidden) drawAccounts();
  }) : undefined;
}

const progressOf = account => afterReset(seen.get(account.id), account.resetAt);

function drawAccounts() {
  const lessons = data.sets.reduce((sum, set) => sum + lessonsIn(set.letters).length, 0);
  const { accounts } = list();
  $('noAccounts').hidden = accounts.length > 0;
  $('accountTable').hidden = !accounts.length;
  $('accountRows').replaceChildren(...accounts.map(account => {
    const progress = progressOf(account);
    const known = new Set(learned(data, progress).map(item => item.letter[0]));
    const done = data.sets.flatMap(set => lessonsIn(lettersIn(data, set.id))).filter(letters => letters.every(([kana]) => known.has(kana))).length;
    const test = progress.days[dayOf(new Date())]?.test;
    const row = el('tr');
    const name = el('th');
    name.scope = 'row';
    const view = el('button', account.name, 'plain');
    view.type = 'button';
    view.addEventListener('click', () => openMember(account));
    name.append(view);
    const cells = [
      progress.at ? new Date(progress.at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) : t('never'),
      streakOf(progress), xpToday(progress), xpInAll(progress), `${done}/${lessons}`, test ? `${test.right}/${test.asked}` : '–',
    ];
    row.append(name, ...cells.map((text, i) => {
      const cell = el('td', text.toLocaleString(language));
      cell.dataset.name = t(['lastActive', 'streak', 'xpToday', 'xpTotal', 'view-lessons', 'assessmentShort'][i]);
      return cell;
    }));
    return row;
  }));
}

function submitNewAccount(event) {
  event.preventDefault();
  $('created').textContent = '';
  busy($('newAccountForm'), 'newAccountError', async () => {
    const [name, password] = [$('newName').value.trim(), $('newPassword').value.trim()];
    const wrong = whatIsWrong(name, password);
    if (wrong) { problem('newAccountError', wrong, SHORTEST_PASSWORD); return; }
    const { account } = await newAccount(name, password, list().admin);
    if (!await change('newAccountError', now => ({ ...now, accounts: [...now.accounts, account] }))) return;
    $('newAccountForm').reset();
    $('created').textContent = t('accountCreated', name);
    await watchEveryone();
  });
}

function submitOwnPassword(event) {
  event.preventDefault();
  $('ownPasswordDone').textContent = '';
  busy($('ownPasswordForm'), 'ownPasswordError', async () => {
    const password = $('ownPassword').value.trim();
    if (password.length < SHORTEST_PASSWORD) { problem('ownPasswordError', 'passwordRule', SHORTEST_PASSWORD); return; }
    let key;
    const isSaved = await change('ownPasswordError', async now => {
      const changed = await newAdminPassword(now, me.secrets, password);
      ({ key } = changed);
      return changed.list;
    });
    if (!isSaved) return;
    const { admin } = list();
    me = { account: admin, key, isAdmin: true, secrets: await openSecrets(admin, key) };
    remember();
    startSending(); // locked with the new key
    $('ownPasswordForm').reset();
    $('ownPasswordDone').textContent = t('ownPasswordChanged');
  });
}

/* One learner, as the admin sees them */

function openMember(account) {
  openProgress({ name: account.name, progress: progressOf(account), onBack: () => { show('admin'); drawAccounts(); } });
  $('manageForm').reset();
  problem('manageError');
  $('managed').textContent = '';
  $('manage').hidden = false;
  const manage = (edit, after) => busy($('manageForm'), 'manageError', async () => { if (await change('manageError', edit)) await after(); });
  const editOne = edit => async now => ({ ...now, accounts: await Promise.all(now.accounts.map(one => (one.id === account.id ? edit(one) : one))) });
  $('manageForm').onsubmit = event => {
    event.preventDefault();
    const password = $('resetPassword').value.trim();
    if (password.length < SHORTEST_PASSWORD) { problem('manageError', 'passwordRule', SHORTEST_PASSWORD); return; }
    manage(editOne(one => newPassword(one, password, me.secrets)), () => {
      $('manageForm').reset();
      $('managed').textContent = t('passwordReset', account.name);
    });
  };
  twice($('resetProgress'), 'resetProgress', () => manage(editOne(one => ({ ...one, resetAt: Date.now() })), () => {
    openMember(list().accounts.find(one => one.id === account.id));
    $('managed').textContent = t('progressReset', account.name);
  }));
  twice($('removeAccount'), 'removeAccount', () => manage(now => ({
    ...now, accounts: now.accounts.filter(one => one.id !== account.id), removed: [...now.removed, account.id],
  }), async () => {
    keep(topicOf(account.id), '').catch(() => {}); // clears what the relays keep
    seen.delete(account.id);
    store.set(`seen-${account.id}`, 'null');
    show('admin');
    await watchEveryone();
  }));
}

// What can't be undone needs a second press.
function twice(button, key, action) {
  button.textContent = t(key);
  let sure = false;
  button.onclick = () => {
    if (sure) { sure = false; button.textContent = t(key); action(); return; }
    sure = true;
    button.textContent = t(`${key}Sure`);
  };
  button.onblur = () => { sure = false; button.textContent = t(key); };
}

export async function setUpAccounts(quizData, handlers) {
  data = quizData;
  ({ onSignIn, goHome, onNickname } = handlers);
  onDirectory(checkAccount);
  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  for (const button of document.querySelectorAll('.signIn')) button.addEventListener('click', () => openAccount(false));
  for (const box of document.querySelectorAll('.show')) box.addEventListener('change', () => showPassword(box));
  on('toSignUp', 'click', () => openAccount(true));
  on('toSignIn', 'click', () => openAccount(false));
  on('signOut', 'click', signOut);
  on('openAdmin', 'click', openAdmin);
  on('accountBack', 'click', goHome);
  on('adminBack', 'click', goHome);
  on('refresh', 'click', refresh);
  on('signInForm', 'submit', submitSignIn);
  on('signUpForm', 'submit', submitSignUp);
  on('userNameForm', 'submit', submitUserName);
  for (const button of document.querySelectorAll('.openSettings')) {
    button.addEventListener('click', () => { $('newUserName').value = me?.account.name ?? ''; problem('newUserNameError'); $('newUserNameDone').textContent = ''; });
  }
  on('ownPasswordForm', 'submit', submitOwnPassword);
  on('newAccountForm', 'submit', submitNewAccount);
  drawWho();
  if (!globalThis.crypto?.subtle) { for (const button of document.querySelectorAll('.signIn')) button.hidden = true; return; }
  await signInAgain();
}
