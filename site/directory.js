// Finds the accounts. accounts.json in the repository has them for good. New accounts and the admin's changes first go to
// the relays, which keep them, so they work at once; .github/workflows/accounts.yml then saves them in accounts.json.
import { combine, sameName, readNewAccount, readRename, readSigned, signList } from './accounts.js';
import { keep, watchKept } from './net.js';
import { store } from './page.js';

const CHANGES = 'admin/changes';
const SIGN_UP = 'signup/';
const RENAME = 'rename/';
const LISTEN = 3000; // how long the relays get to send what they keep

let file;
let change;        // the admin's newest signed list
let changeMessage;
let starting;
let settled;
let onUpdate = () => {};
const signUps = new Map();
const renames = new Map(); // by account and by the key they are signed with, so that a false one can't push out the real one
const waiting = new Set();

const saved = name => { try { return JSON.parse(store.get(name)); } catch { return null; } };
const mine = () => { const account = saved('signup'); return account ? [account] : []; };

export const list = () => combine(file, change, [...signUps.values(), ...mine()], [...renames.values()]);
export function onDirectory(handler) { onUpdate = handler; }

async function readFile() {
  const response = await fetch(`accounts.json?${Date.now()}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`accounts.json returned ${response.status}`);
  file = await response.json();
  await readChange();
}

async function readChange() {
  const read = changeMessage && await readSigned(changeMessage, file.admin);
  if (read && read.at > (change?.at ?? 0)) change = read;
}

async function begin() {
  await readFile();
  watchKept([`${SIGN_UP}+`, `${RENAME}+`, CHANGES], async (name, message) => {
    if (name === CHANGES) {
      const before = changeMessage;
      changeMessage = message;
      await readChange();
      if (!await readSigned(message, file.admin)) changeMessage = before; // not from the admin
    } else if (name.startsWith(RENAME)) {
      const rename = await readRename(message);
      if (rename && name === RENAME + rename.id) addRename(rename);
    } else {
      const account = readNewAccount(message);
      if (account && name === SIGN_UP + account.id) signUps.set(account.id, account);
    }
    onUpdate();
    for (const check of waiting) check();
  });
  settled = new Promise(resolve => { setTimeout(resolve, LISTEN); });
  settled.then(sendAgain);
}

// Throws when accounts.json can't be read.
export async function openDirectory() {
  starting ??= begin();
  try { await starting; } catch (error) { starting = undefined; throw error; }
}

// The list, once the relays had time to answer.
export async function wholeList() {
  await openDirectory();
  await settled;
  return list();
}

// The list as soon as it has this name, or else once the relays had time to answer.
export async function listWith(name) {
  await openDirectory();
  const has = () => [list().admin, ...list().accounts].some(account => sameName(account.name, name));
  if (!has()) await Promise.race([settled, new Promise(resolve => { waiting.add(() => { if (has()) resolve(); }); })]);
  waiting.clear();
  return list();
}

export async function refreshDirectory() {
  await wholeList();
  await readFile();
}

// The relays can forget. Until the file has it, whoever made a change sends it again.
function sendAgain() {
  const [account] = mine();
  if (account && (file.accounts.some(one => one.id === account.id) || file.removed.includes(account.id))) store.set('signup', 'null');
  else if (account && !signUps.has(account.id)) keep(SIGN_UP + account.id, JSON.stringify(account)).catch(() => {});
  const renamed = saved('rename');
  if (renamed && file.accounts.some(one => one.id === renamed.id && one.renamedAt >= renamed.at)) store.set('rename', 'null');
  else if (renamed && ![...renames.values()].some(one => one.id === renamed.id && one.at === renamed.at)) saveRename(renamed.message).then(onUpdate, () => {});
  const sent = saved('admin-changes');
  if (sent?.at > file.at && !(change?.at >= sent.at)) keep(CHANGES, sent.message).catch(() => {});
}

function addRename(rename) {
  const which = `${rename.id} ${rename.signKey}`;
  if (rename.at > (renames.get(which)?.at ?? 0)) renames.set(which, rename);
}

export async function saveRename(message) {
  const rename = await readRename(message);
  await keep(RENAME + rename.id, message);
  store.set('rename', JSON.stringify({ id: rename.id, at: rename.at, message }));
  addRename(rename);
}

export async function addSignUp(account) {
  await keep(SIGN_UP + account.id, JSON.stringify(account));
  store.set('signup', JSON.stringify(account));
}

// Right after the admin's keys changed, the next change has to wait until the file has the new ones.
export const canChange = () => list().admin.signKey === file.admin.signKey;

export async function saveChange(next, secrets) {
  const dated = { ...next, at: Math.max(Date.now(), list().at + 1) };
  const message = await signList(dated, secrets);
  await keep(CHANGES, message);
  store.set('admin-changes', JSON.stringify({ at: dated.at, message }));
  change = dated;
  changeMessage = message;
}
