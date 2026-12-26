// Makes site/accounts.json with an admin account and no others.
// Usage: node scripts/make-admin.mjs <username> <password file>
// The password file has a line "Password: …". If it isn't there yet, it's made with a random password. Keep it out of this repository.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { newAdmin, goodName } from '../site/accounts.js';

const FILE = new URL('../site/accounts.json', import.meta.url);
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const [name, passwordFile] = process.argv.slice(2);
if (!goodName(name ?? '') || !passwordFile) throw new Error('Usage: node scripts/make-admin.mjs <username> <password file>');
if (JSON.parse(readFileSync(FILE, 'utf8')).accounts.some(account => !account.admin)) throw new Error('There are accounts already. A new admin could not open them.');

if (!existsSync(passwordFile)) {
  const password = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-');
  writeFileSync(passwordFile, `Username: ${name}\nPassword: ${password}\n`, { mode: 0o600 });
}
const password = readFileSync(passwordFile, 'utf8').match(/^Password: (.+)$/m)[1].trim();
const { admin } = await newAdmin(name, password);
writeFileSync(FILE, `${JSON.stringify({ at: Date.now(), admin, accounts: [], removed: [] }, null, 1)}\n`);
