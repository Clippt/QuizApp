// Signing in, and the admin's page: everyone's progress, new accounts and resets.
import { lettersIn } from './game.js';
import { lessonsIn } from './lessons.js';
import { published, signIn, sameName, goodName, SHORTEST_PASSWORD, lock, unlock, newAdmin, newAccount, newPassword, keyForAdmin, readFile, changeFile } from './accounts.js';
import { keep, watchKept } from './net.js';
import { $, el, store, show } from './page.js';
import { load, useAccount, onProgress, takeIn, merge, sameProgress, afterReset, streakOf, xpToday, xpInAll, learned, dayOf } from './progress.js';
import { openProgress } from './learn.js';
import { t, language } from './text.js';

const SEND_AFTER = 1500; // waits for more changes before progress is sent
const LISTEN_FIRST = 4000; // gives progress from another device time to arrive

let data;
let me;       // { account, key } while signed in
let onSignIn; // (name) when someone signed in or out
let goHome;
let stopWatching;
let accounts = []; // the admin's list
let token;
const seen = new Map(); // account id → progress, on the admin's page

const topicOf = id => `progress/${id}`;
const seal = (key, id, progress) => lock(key, JSON.stringify(progress), `${id}/progress`);
const open = async (key, id, sealed) => JSON.parse(await unlock(key, sealed, `${id}/progress`));

/* Who is signed in. The admin's key is forgotten when the browser closes, as it opens everyone's account. */

function remember() {
  const text = me && JSON.stringify({ id: me.account.id, admin: me.account.admin, version: me.account.version, key: me.key });
  try {
    localStorage.removeItem('quiz-account');
    sessionStorage.removeItem('quiz-account');
    if (me) (me.account.admin ? sessionStorage : localStorage).setItem('quiz-account', text);
  } catch { /* signed in until the page closes */ }
}

function remembered() {
  try { return JSON.parse(sessionStorage.getItem('quiz-account') ?? localStorage.getItem('quiz-account')); } catch { return null; }
}

export async function signInAgain() {
  const saved = remembered();
  if (!saved) return;
  let account;
  try {
    account = (await published()).find(one => one.id === saved.id);
  } catch { account = { ...saved, name: store.get('name') ?? '' }; } // offline: check next time
  if (account?.version === saved.version) begin({ account, key: saved.key });
  else remember(); // removed, or the password was reset
}

function begin(signedIn) {
  me = signedIn;
  remember();
  if (!me.account.admin) {
    useAccount(me.account);
    startSending();
  }
  drawWho();
}

function signOut() {
  stopWatching?.();
  me = token = undefined;
  accounts = [];
  seen.clear();
  remember();
  useAccount();
  drawWho();
  onSignIn();
}

function drawWho() {
  $('signIn').hidden = Boolean(me);
  $('signOut').hidden = !me;
  $('openAdmin').hidden = !me?.account.admin;
}

/* A learner's progress goes, locked, to the relays, which keep the last message for the admin and for other devices. */

function startSending() {
  const { account, key } = me;
  let timer;
  const later = wait => { clearTimeout(timer); timer = setTimeout(send, wait); };
  const send = async () => { clearTimeout(timer); timer = undefined; keep(topicOf(account.id), await seal(key, account.id, load())); };
  const stop = watchKept([topicOf(account.id)], async (_, sealed) => {
    let arrived;
    try { arrived = await open(key, account.id, sealed); } catch { return; } // not ours
    takeIn(arrived);
    if (!sameProgress(load(), arrived)) later(SEND_AFTER);
  });
  onProgress(() => later(SEND_AFTER));
  later(LISTEN_FIRST);
  const now = () => { if (document.hidden && timer) send(); };
  document.addEventListener('visibilitychange', now);
  stopWatching = () => {
    if (timer) send();
    onProgress();
    stop();
    document.removeEventListener('visibilitychange', now);
  };
}

/* The sign-in screen */

function problem(id, key, ...values) { $(id).textContent = key ? t(key, ...values) : ''; }

// Turns the buttons of a form off while it's busy, and shows what went wrong.
async function busy(form, errorId, work) {
  const buttons = [...form.querySelectorAll('button')].filter(button => !button.disabled);
  problem(errorId);
  for (const button of buttons) button.disabled = true;
  form.ariaBusy = 'true';
  try { await work(); } catch (error) {
    problem(errorId, { 401: 'tokenWrong', 403: 'tokenNoAccess', 404: 'tokenNoAccess' }[error.status] ?? 'saveFailed');
  }
  for (const button of buttons) button.disabled = false;
  form.ariaBusy = 'false';
}

async function openSignIn() {
  $('signInForm').reset();
  $('setupAdminForm').reset();
  problem('signInError');
  problem('setupError');
  $('setupAdmin').hidden = true;
  show('account');
  $('userName').focus();
  try { $('setupAdmin').hidden = (await published()).some(account => account.admin); } catch { /* signing in says so */ }
}

function submitSignIn(event) {
  event.preventDefault();
  busy($('signInForm'), 'signInError', async () => {
    const name = $('userName').value.trim();
    const signedIn = await signIn(await published(), name, $('password').value);
    if (!signedIn) { problem('signInError', 'signInWrong'); $('password').select(); return; }
    stopWatching?.();
    begin(signedIn);
    onSignIn(signedIn.account.name);
    if (signedIn.account.admin) openAdmin();
  });
}

const checkNew = (name, password, taken) => (!goodName(name) ? 'nameRule'
  : password.length < SHORTEST_PASSWORD ? 'passwordRule'
    : taken.some(account => sameName(account.name, name)) ? 'nameTaken' : undefined);

function submitSetup(event) {
  event.preventDefault();
  busy($('setupAdminForm'), 'setupError', async () => {
    const [name, password] = [$('adminName').value.trim(), $('adminPassword').value];
    const wrong = checkNew(name, password, []);
    if (wrong) { problem('setupError', wrong, SHORTEST_PASSWORD); return; }
    const newToken = $('setupToken').value.trim();
    const { account, key } = await newAdmin(name, password);
    let taken = false;
    await changeFile(newToken, 'Set up the admin account', list => {
      taken = list.some(one => one.admin);
      if (taken) throw new Error('there is an admin already');
      return [account, ...list];
    }).catch(error => { if (!taken) throw error; });
    if (taken) { problem('setupError', 'adminExists'); return; }
    begin({ account, key });
    onSignIn(name);
    await saveToken(newToken);
    openAdmin();
  });
}

/* The admin's page */

const tokenUse = () => `${me.account.id}/token`;

// The token stays in this browser, locked with the admin's key.
async function saveToken(text) {
  token = text;
  store.set('github', await lock(me.key, text, tokenUse()));
}

async function openAdmin() {
  show('admin');
  $('adminTitle').focus({ preventScroll: true });
  if (!token) {
    try { token = await unlock(me.key, store.get('github'), tokenUse()); } catch { /* asks for it */ }
  }
  await refresh();
}

async function refresh() {
  problem('adminError');
  try {
    accounts = token ? (await readFile(token)).accounts : await published();
  } catch (error) {
    if ([401, 403].includes(error.status)) token = undefined;
    problem('adminError', token ? 'saveFailed' : 'tokenWrong');
  }
  $('tokenForm').hidden = Boolean(token);
  $('newAccountForm').hidden = !token;
  await watchEveryone();
}

const learners = () => accounts.filter(account => !account.admin);

async function watchEveryone() {
  stopWatching?.();
  const { key: adminKey } = me;
  const keys = new Map();
  for (const account of learners()) {
    keys.set(topicOf(account.id), { account, key: await keyForAdmin(account, adminKey) });
    if (!seen.has(account.id)) {
      try { seen.set(account.id, JSON.parse(store.get(`seen-${account.id}`))); } catch { /* nothing yet */ }
    }
  }
  if (me?.key !== adminKey) return; // signed out meanwhile
  drawAccounts();
  if (!keys.size) { stopWatching = undefined; return; }
  stopWatching = watchKept([...keys.keys()], async (topic, sealed) => {
    const { account, key } = keys.get(topic);
    let arrived;
    try { arrived = await open(key, account.id, sealed); } catch { return; }
    const before = seen.get(account.id);
    const progress = before ? merge(before, arrived) : arrived;
    seen.set(account.id, progress);
    store.set(`seen-${account.id}`, JSON.stringify(progress)); // the relays may forget it
    if (!$('admin').hidden) drawAccounts();
  });
}

const progressOf = account => afterReset(seen.get(account.id), account.resetAt);

function drawAccounts() {
  const lessons = data.sets.reduce((sum, set) => sum + lessonsIn(set.letters).length, 0);
  $('noAccounts').hidden = learners().length > 0;
  $('accountTable').hidden = !learners().length;
  $('accountRows').replaceChildren(...learners().map(account => {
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

function submitToken(event) {
  event.preventDefault();
  busy($('tokenForm'), 'tokenError', async () => {
    const text = $('token').value.trim();
    await readFile(text);
    await saveToken(text);
    $('tokenForm').reset();
    await refresh();
  });
}

function submitNewAccount(event) {
  event.preventDefault();
  $('created').textContent = '';
  busy($('newAccountForm'), 'newAccountError', async () => {
    const [name, password] = [$('newName').value.trim(), $('newPassword').value];
    let wrong = checkNew(name, password, accounts);
    if (!wrong) {
      const account = await newAccount(name, password, me.key);
      accounts = await changeFile(token, 'Add an account', list => {
        if (list.some(one => sameName(one.name, name))) { wrong = 'nameTaken'; return list; }
        return [...list, account];
      });
    }
    if (wrong) { problem('newAccountError', wrong, SHORTEST_PASSWORD); return; }
    $('newAccountForm').reset();
    $('created').textContent = t('accountCreated', name);
    await watchEveryone();
  });
}

/* One learner, as the admin sees them */

function openMember(account) {
  openProgress({ name: account.name, progress: progressOf(account), onBack: () => { show('admin'); drawAccounts(); } });
  $('manageForm').reset();
  problem('manageError');
  $('managed').textContent = '';
  $('manage').hidden = !token;
  const change = (message, edit, after) => busy($('manageForm'), 'manageError', async () => {
    accounts = await changeFile(token, message, list => Promise.all(list.map(one => (one.id === account.id ? edit(one) : one))).then(all => all.filter(Boolean)));
    await after();
  });
  $('manageForm').onsubmit = event => {
    event.preventDefault();
    const password = $('resetPassword').value;
    if (password.length < SHORTEST_PASSWORD) { problem('manageError', 'passwordRule', SHORTEST_PASSWORD); return; }
    change('Reset a password', one => newPassword(one, password, me.key), () => {
      $('manageForm').reset();
      $('managed').textContent = t('passwordReset', account.name);
    });
  };
  twice($('resetProgress'), 'resetProgress', () => change('Reset progress', one => ({ ...one, resetAt: Date.now() }), () => {
    openMember(accounts.find(one => one.id === account.id));
    $('managed').textContent = t('progressReset', account.name);
  }));
  twice($('removeAccount'), 'removeAccount', () => change('Remove an account', () => undefined, async () => {
    keep(topicOf(account.id), ''); // also clears what the relays keep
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
  ({ onSignIn, goHome } = handlers);
  const on = (id, type, handler) => $(id).addEventListener(type, handler);
  for (const button of document.querySelectorAll('.signIn')) button.addEventListener('click', openSignIn);
  on('signOut', 'click', signOut);
  on('openAdmin', 'click', openAdmin);
  on('accountBack', 'click', goHome);
  on('adminBack', 'click', goHome);
  on('refresh', 'click', refresh);
  on('signInForm', 'submit', submitSignIn);
  on('setupAdminForm', 'submit', submitSetup);
  on('tokenForm', 'submit', submitToken);
  on('newAccountForm', 'submit', submitNewAccount);
  drawWho();
  if (!globalThis.crypto?.subtle) { for (const button of document.querySelectorAll('.signIn')) button.hidden = true; return; }
  await signInAgain();
}
