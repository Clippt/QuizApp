// Saves new accounts and the admin's changes from the relays in site/accounts.json. Run by .github/workflows/accounts.yml.
import { readFileSync, writeFileSync } from 'node:fs';
import { combine, readNewAccount, readRename, readSigned } from '../site/accounts.js';

const FILE = new URL('../site/accounts.json', import.meta.url);
const LISTEN = 12000;

globalThis.mqtt ??= new Function(`${readFileSync(new URL('../site/mqtt.min.js', import.meta.url), 'utf8')}; return mqtt;`)();
const { keep, watchKept } = await import('../site/net.js');

const before = readFileSync(FILE, 'utf8');
const file = JSON.parse(before);
const signUps = new Map();
const renames = new Map();
let change;
let heard = 0;
const stamp = String(Date.now());
let works = false; // whether a message comes back
watchKept(['signup/+', 'rename/+', 'admin/changes', 'saver/last'], async (name, message) => {
  if (name === 'saver/last') { works ||= message === stamp; return; }
  heard++;
  if (name === 'admin/changes') {
    const read = await readSigned(message, file.admin);
    if (read && read.at > (change?.at ?? 0)) change = read;
    return;
  }
  if (name.startsWith('rename/')) {
    const rename = await readRename(message);
    if (rename && name === `rename/${rename.id}` ) renames.set(`${rename.id} ${rename.signKey} ${rename.at}`, rename);
    return;
  }
  const account = readNewAccount(message);
  if (account && name === `signup/${account.id}`) signUps.set(account.id, account);
});
await keep('saver/last', stamp);
await new Promise(resolve => { setTimeout(resolve, LISTEN); });

if (!works) throw new Error('The relays do not pass messages on');

const list = combine(file, change, signUps.values(), renames.values());
const text = `${JSON.stringify({ at: list.at, admin: list.admin, accounts: list.accounts, removed: list.removed }, null, 1)}\n`;
if (text !== before) writeFileSync(FILE, text);
// What was in the file already is published by now, so the relays don't need to keep it. The same for what was refused.
const done = [...signUps.keys()].filter(id => file.accounts.some(one => one.id === id) || !list.accounts.some(one => one.id === id));
const same = (accounts, { id, at }) => accounts.some(one => one.id === id && one.renamedAt >= at);
const renamed = [...renames.values()].filter(one => same(file.accounts, one) || !same(list.accounts, one));
await Promise.allSettled([...done.map(id => `signup/${id}`), ...renamed.map(({ id }) => `rename/${id}`)].map(name => keep(name, '')));
console.log(`${heard} messages, ${list.accounts.length} accounts, ${text === before ? 'nothing new' : 'saved'}`);
process.exit(0);
