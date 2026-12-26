// Accounts without a server of our own. This file has the rules and the locks; directory.js finds the accounts.
//
// accounts.json lists them: { at, admin, accounts, removed }. It's public, so it never holds a password. Every account has a
// random key, locked with a key made from its password (salt, locked): unlocking it is what signing in means. A second copy
// (forAdmin) can only be opened by the admin, who can then read that person's progress and set a new password.
// The admin also has a key to sign changes with, so that nobody else can change the list. Everyone else has one too
// (signKey, and signSecret locked with their own key), to change their own username.

const ROUNDS = 600000; // makes guessing passwords from the public file slow
const MOST = 200;      // accounts
export const SHORTEST_PASSWORD = 8;
export const goodName = name => /^[\p{L}\p{N}._-]{3,16}$/u.test(name);
export const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

const { subtle } = globalThis.crypto ?? {};
const toText = bytes => btoa(Array.from(new Uint8Array(bytes), byte => String.fromCharCode(byte)).join(''));
const toBytes = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
const random = length => crypto.getRandomValues(new Uint8Array(length));
const newKey = () => toText(random(32));
const newId = () => Array.from(random(12), byte => byte.toString(16).padStart(2, '0')).join('');

const aesKey = key => subtle.importKey('raw', toBytes(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
const aes = (iv, use) => ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(use) });
const CURVE = { namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };

// Keys are kept as text. What is locked can't be changed unnoticed, nor moved to another account or use.
export async function lock(key, text, use) {
  const iv = random(12);
  return `${toText(iv)}.${toText(await subtle.encrypt(aes(iv, use), await aesKey(key), new TextEncoder().encode(text)))}`;
}

// Throws when the key is wrong.
export async function unlock(key, sealed, use) {
  const [iv, data] = sealed.split('.').map(toBytes);
  return new TextDecoder().decode(await subtle.decrypt(aes(iv, use), await aesKey(key), data));
}

async function passwordKey(password, salt) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return toText(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: toBytes(salt), iterations: ROUNDS }, base, 256));
}

async function withPassword(account, key, password) {
  const salt = toText(random(16));
  return { ...account, salt, locked: await lock(await passwordKey(password, salt), key, `${account.id}/password`), version: toText(random(6)) };
}

/* Locking something so that only the owner of a private key can open it */

async function sharedKey(privateKey, publicText) {
  const publicKey = await subtle.importKey('spki', toBytes(publicText), { name: 'ECDH', ...CURVE }, false, []);
  const bits = await subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  return toText(await subtle.digest('SHA-256', bits));
}

async function lockFor(publicText, text, use) {
  const once = await subtle.generateKey({ name: 'ECDH', ...CURVE }, true, ['deriveBits']);
  return `${toText(await subtle.exportKey('spki', once.publicKey))}.${await lock(await sharedKey(once.privateKey, publicText), text, use)}`;
}

/* The admin */

async function withNewKeys(admin, password) {
  const key = newKey();
  const pairs = {
    sign: await subtle.generateKey({ name: 'ECDSA', ...CURVE }, true, ['sign', 'verify']),
    box: await subtle.generateKey({ name: 'ECDH', ...CURVE }, true, ['deriveBits']),
  };
  const secrets = {};
  const open = {};
  for (const [name, pair] of Object.entries(pairs)) {
    secrets[name] = toText(await subtle.exportKey('pkcs8', pair.privateKey));
    open[`${name}Key`] = toText(await subtle.exportKey('spki', pair.publicKey));
  }
  return { key, admin: await withPassword({ ...admin, ...open, secrets: await lock(key, JSON.stringify(secrets), `${admin.id}/secrets`) }, key, password) };
}

export const newAdmin = (name, password) => withNewKeys({ id: newId(), name }, password);

// The admin's private keys: { sign, box }.
export async function openSecrets(admin, key) {
  const { sign, box } = JSON.parse(await unlock(key, admin.secrets, `${admin.id}/secrets`));
  return {
    sign: await subtle.importKey('pkcs8', toBytes(sign), { name: 'ECDSA', ...CURVE }, false, ['sign']),
    box: await subtle.importKey('pkcs8', toBytes(box), { name: 'ECDH', ...CURVE }, false, ['deriveBits']),
  };
}

export async function keyForAdmin(account, secrets) {
  const [once, ...sealed] = account.forAdmin.split('.');
  return unlock(await sharedKey(secrets.box, once), sealed.join('.'), `${account.id}/admin`);
}

// A new password for the admin comes with new keys, because the old ones can still be opened with the old password from the
// file's history. Returns { key, list }.
export async function newAdminPassword(list, secrets, password) {
  const { key, admin } = await withNewKeys(list.admin, password);
  const accounts = await Promise.all(list.accounts.map(async account => ({
    ...account, forAdmin: await lockFor(admin.boxKey, await keyForAdmin(account, secrets), `${account.id}/admin`),
  })));
  return { key, list: { ...list, admin, accounts } };
}

/* Everyone else */

async function newSigning(id, key) {
  const pair = await subtle.generateKey({ name: 'ECDSA', ...CURVE }, true, ['sign', 'verify']);
  const secret = toText(await subtle.exportKey('pkcs8', pair.privateKey));
  return { signKey: toText(await subtle.exportKey('spki', pair.publicKey)), signSecret: await lock(key, secret, `${id}/sign`) };
}

// Returns { account, key }.
export async function newAccount(name, password, admin) {
  const key = newKey();
  const id = newId();
  const account = await withPassword({ id, name, at: Date.now(), forAdmin: await lockFor(admin.boxKey, key, `${id}/admin`), ...await newSigning(id, key) }, key, password);
  return { account, key };
}

export const newPassword = async (account, password, secrets) => withPassword(account, await keyForAdmin(account, secrets), password);

// Phones like to add a space after a pasted word, and a capital at the start.
const readings = password => {
  const tight = password.trim();
  return new Set([password, tight, tight.charAt(0).toLowerCase() + tight.slice(1)]);
};

// Returns { account, key, isAdmin }, or what is wrong: 'unknownName' or 'wrongPassword'.
export async function signIn(list, name, password) {
  const account = [list.admin, ...list.accounts].find(one => sameName(one.name, name));
  if (!account) return 'unknownName';
  for (const reading of readings(password)) {
    try {
      return { account, isAdmin: account === list.admin, key: await unlock(await passwordKey(reading, account.salt), account.locked, `${account.id}/password`) };
    } catch { /* not this one */ }
  }
  return 'wrongPassword';
}

/* Another username. It comes from the owner, not from the admin, so it's signed with the account's own key. */

export async function newRename(account, key, name) {
  // Accounts from before there were usernames to change get their signing key with the first change.
  const { signKey, signSecret } = account.signKey ? account : await newSigning(account.id, key);
  const secret = await subtle.importKey('pkcs8', toBytes(await unlock(key, signSecret, `${account.id}/sign`)), { name: 'ECDSA', ...CURVE }, false, ['sign']);
  const at = Math.max(Date.now(), (account.renamedAt ?? 0) + 1);
  return signList({ id: account.id, name, at, signKey, signSecret }, { sign: secret });
}

// The rename in a message, or nothing when it isn't signed with the key that it names. combine() checks whose key that is.
export async function readRename(message) {
  try {
    const { id, name, at, signKey, signSecret } = await readSigned(message, JSON.parse(JSON.parse(message).data));
    return isId(id) && typeof name === 'string' && goodName(name) && Number.isInteger(at) && [signKey, signSecret].every(isCode) ? { id, name, at, signKey, signSecret } : undefined;
  } catch { return undefined; }
}

const isId = id => /^[0-9a-f]{24}$/.test(id);
const isCode = text => typeof text === 'string' && text.length <= 400 && /^[A-Za-z0-9+/=.]+$/.test(text);

/* The list */

export async function signList(list, secrets) {
  const data = JSON.stringify(list);
  return JSON.stringify({ data, signature: toText(await subtle.sign(SIGN, secrets.sign, new TextEncoder().encode(data))) });
}

// The list in a message, or nothing when the admin didn't sign it.
export async function readSigned(message, admin) {
  try {
    const { data, signature } = JSON.parse(message);
    const key = await subtle.importKey('spki', toBytes(admin.signKey), { name: 'ECDSA', ...CURVE }, false, ['verify']);
    return await subtle.verify(SIGN, key, toBytes(signature), new TextEncoder().encode(data)) ? JSON.parse(data) : undefined;
  } catch { return undefined; }
}

// Anyone can send a new account, so only what looks like one gets through, and nothing else that came with it.
export function readNewAccount(message) {
  try {
    const { id, name, at, salt, locked, version, forAdmin, signKey, signSecret } = JSON.parse(message);
    if (!isId(id) || typeof name !== 'string' || !goodName(name) || !Number.isInteger(at) || ![salt, locked, version, forAdmin].every(isCode)) return undefined;
    return { id, name, at, salt, locked, version, forAdmin, ...(isCode(signKey) && isCode(signSecret) ? { signKey, signSecret } : {}) };
  } catch { return undefined; }
}

// The list as it is now: the file, the admin's newer change if there is one, new accounts that aren't in it yet, and new usernames.
export function combine(file, change, signUps, renames = []) {
  const base = change?.at > file.at ? change : file;
  const accounts = [...base.accounts];
  const inOrder = [...signUps].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  for (const account of [...file.accounts, ...inOrder]) {
    const isTaken = [base.admin, ...accounts].some(one => one.id === account.id || sameName(one.name, account.name));
    if (!isTaken && !base.removed.includes(account.id) && accounts.length < MOST) accounts.push(account);
  }
  // The admin's change can be from before a username that the file has already.
  const inFile = file.accounts.filter(one => one.renamedAt).map(({ renamedAt, ...one }) => ({ ...one, at: renamedAt }));
  for (const { id, name, at, signKey, signSecret } of [...inFile, ...renames].sort((a, b) => a.at - b.at)) {
    const index = accounts.findIndex(one => one.id === id);
    const account = accounts[index];
    if (!account || at <= (account.renamedAt ?? 0) || (account.signKey && account.signKey !== signKey)) continue;
    if ([base.admin, ...accounts].some(one => one.id !== id && sameName(one.name, name))) continue;
    accounts[index] = { ...account, name, renamedAt: at, signKey, signSecret };
  }
  return { ...base, accounts };
}
