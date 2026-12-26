// Accounts without a server of our own. accounts.json in the GitHub repository lists them, and only the admin's
// GitHub token can change it. The file is public, so it never holds a password: every account has a random key,
// locked with a key made from its password. Unlocking it is what signing in means. A second copy is locked with
// the admin's key, so that the admin can read everyone's progress and set a new password.
//
// { accounts: [{ id, name, admin, salt, locked, forAdmin, version, resetAt }] }

const REPO = 'Clippt/QuizApp';
const FILE = `https://api.github.com/repos/${REPO}/contents/site/accounts.json`;
const ROUNDS = 600000; // makes guessing passwords from the public file slow
export const SHORTEST_PASSWORD = 8;
export const goodName = name => /^[\p{L}\p{N}._-]{3,16}$/u.test(name);

const toText = bytes => btoa(Array.from(new Uint8Array(bytes), byte => String.fromCharCode(byte)).join(''));
const toBytes = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
const random = length => crypto.getRandomValues(new Uint8Array(length));
const aesKey = bytes => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

// Keys are kept as text. What is locked can't be changed unnoticed, nor moved to another account or use.
export async function lock(key, text, use) {
  const iv = random(12);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(use) },
    await aesKey(toBytes(key)), new TextEncoder().encode(text));
  return `${toText(iv)}.${toText(sealed)}`;
}

// Throws when the key is wrong.
export async function unlock(key, sealed, use) {
  const [iv, data] = sealed.split('.').map(toBytes);
  return new TextDecoder().decode(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(use) }, await aesKey(toBytes(key)), data));
}

async function passwordKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return toText(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: toBytes(salt), iterations: ROUNDS }, base, 256));
}

async function withPassword(account, key, password) {
  const salt = toText(random(16));
  return { ...account, salt, locked: await lock(await passwordKey(password, salt), key, `${account.id}/password`), version: toText(random(6)) };
}

const newKey = () => toText(random(32));
const newId = () => Array.from(random(12), byte => byte.toString(16).padStart(2, '0')).join('');
export const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

// Used by scripts/make-admin.mjs.
export async function newAdmin(name, password) {
  const key = newKey();
  return { key, account: await withPassword({ id: newId(), name, admin: true }, key, password) };
}

export async function newAccount(name, password, adminKey) {
  const key = newKey();
  const account = await withPassword({ id: newId(), name }, key, password);
  return { ...account, forAdmin: await lock(adminKey, key, `${account.id}/admin`) };
}

// Gives the admin a new password and key, and locks everyone's second copy with that key.
export async function newAdminPassword(accounts, oldKey, password) {
  const key = newKey();
  return { key, accounts: await Promise.all(accounts.map(async account => (account.admin ? withPassword(account, key, password)
    : { ...account, forAdmin: await lock(key, await keyForAdmin(account, oldKey), `${account.id}/admin`) }))) };
}

export const keyForAdmin = (account, adminKey) => unlock(adminKey, account.forAdmin, `${account.id}/admin`);
export const newPassword = async (account, password, adminKey) => withPassword(account, await keyForAdmin(account, adminKey), password);

// The accounts as they are published with the site.
export async function published() {
  const response = await fetch(`accounts.json?${Date.now()}`, { cache: 'no-store' });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`accounts.json returned ${response.status}`);
  return (await response.json()).accounts;
}

// Returns { account, key }, or nothing when the name or password is wrong.
export async function signIn(accounts, name, password) {
  const account = accounts.find(one => sameName(one.name, name));
  if (!account) return undefined;
  try { return { account, key: await unlock(await passwordKey(password, account.salt), account.locked, `${account.id}/password`) }; } catch { return undefined; }
}

/* Only for the admin: the file in the repository */

async function github(token, options) {
  const response = await fetch(options ? FILE : `${FILE}?ref=main&t=${Date.now()}`, {
    cache: 'no-store',
    ...options,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
  });
  if (!response.ok) throw Object.assign(new Error(`GitHub returned ${response.status}`), { status: response.status });
  return response.json();
}

export async function readFile(token) {
  try {
    const { content, sha } = await github(token);
    return { accounts: JSON.parse(new TextDecoder().decode(toBytes(content.replace(/\s/g, '')))).accounts, sha };
  } catch (error) {
    if (error.status === 404) return { accounts: [] }; // not there yet
    throw error;
  }
}

// Reads the newest file, lets edit(accounts) return the new list, and saves that.
export async function changeFile(token, message, edit) {
  for (let attempt = 1; ; attempt++) {
    const { accounts, sha } = await readFile(token);
    const changed = await edit(accounts);
    const content = toText(new TextEncoder().encode(`${JSON.stringify({ accounts: changed }, null, 1)}\n`));
    try {
      await github(token, { method: 'PUT', body: JSON.stringify({ message, content, sha, branch: 'main' }) });
      return changed;
    } catch (error) {
      if (error.status !== 409 || attempt === 3) throw error; // someone else saved in between: again, on top of that
    }
  }
}
