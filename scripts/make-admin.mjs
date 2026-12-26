// Adds the admin account to site/accounts.json, with a random password that is written to a file outside this repository.
// Usage: node scripts/make-admin.mjs <username> <file for the password>
import { readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { newAdmin, goodName } from '../site/accounts.js';

const FILE = new URL('../site/accounts.json', import.meta.url);
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const [name, passwordFile] = process.argv.slice(2);
if (!goodName(name ?? '') || !passwordFile) throw new Error('Usage: node scripts/make-admin.mjs <username> <file for the password>');

const { accounts } = JSON.parse(readFileSync(FILE, 'utf8'));
if (accounts.some(account => account.admin)) throw new Error('There is an admin already.');
const password = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-');
const { account } = await newAdmin(name, password);
writeFileSync(passwordFile, `Username: ${name}\nPassword: ${password}\n`, { mode: 0o600 });
writeFileSync(FILE, `${JSON.stringify({ accounts: [account, ...accounts] }, null, 1)}\n`);
