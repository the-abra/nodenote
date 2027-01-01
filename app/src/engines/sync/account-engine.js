import { t } from '../../kernel/i18n.js';
import {
  clearSessionKeys, decryptPrivateJwk, deriveAuthSecret,
  deriveMasterKey, encryptPrivateJwk, generateUserKeyPair,
  importPrivateJwk, randomSalt, storeSessionKeys
} from '../../kernel/crypto.js';

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;
export const emptyMeta = () => ({ vaultVersion: 0, lastSyncAt: 0, dirty: false, dirtyAt: 0, nextSyncAt: 0, dirtySharedIds: [], sharedCache: {} });

function mergeChoice(engine, local, username) {
  if (!local.nodes.length || engine.session) return false;
  return engine.ask(t('sync.guestMergeTitle'),
    t('sync.guestMergeBody', { count: local.nodes.length, user: username }),
    t('sync.guestMergeYes'), false, t('app.cancel'), t('sync.guestMergeNo'));
}

function validateCreds(username, password) {
  const clean = String(username ?? '').trim().toLowerCase();
  if (!USERNAME_RE.test(clean)) throw new Error(t('sync.errInvalidUsername'));
  if (String(password ?? '').length < 4) throw new Error(t('sync.errShortPassword'));
  return clean;
}

export async function register(engine, usernameInput, password) {
  const username = validateCreds(usernameInput, password);
  const encSalt = randomSalt(16);
  const authSecret = await deriveAuthSecret(password, username);
  const masterKey = await deriveMasterKey(password, encSalt);
  const pair = await generateUserKeyPair();
  const encPriv = await encryptPrivateJwk(masterKey, pair.privateJwk);
  const local = await engine.workspace.personalGraph();
  const syncLocal = await mergeChoice(engine, local, username);
  if (syncLocal === null) return false;
  const res = await engine.client.post('register', {
    username, auth_secret: authSecret, enc_salt: encSalt, public_key: pair.publicJwk, encrypted_private_key: encPriv
  });
  engine.session = { token: res.token, userId: res.user.id, username: res.user.username, encSalt, publicKey: pair.publicJwk, encryptedPrivateKey: encPriv };
  engine.masterKey = masterKey;
  engine.privateKey = await importPrivateJwk(pair.privateJwk, false);
  engine.sharedKeys.clear();
  engine.meta = { ...emptyMeta(), dirty: syncLocal, dirtyAt: syncLocal ? Date.now() : 0 };
  engine.persistSession(); engine.persistMeta();
  await storeSessionKeys(engine.masterKey, engine.privateKey);
  if (!syncLocal && local.nodes.length && !await engine.workspace.replacePersonal({ nodes: [], connections: [] })) {
    await logout(engine);
    throw new Error(t('storage.writeError'));
  }
  engine.clearError(); engine.notify(t('sync.registered')); engine.emitStatus();
  if (syncLocal) await engine.syncNow({ silent: true, mergeLocal: local });
}

export async function login(engine, usernameInput, password) {
  const username = validateCreds(usernameInput, password);
  const local = await engine.workspace.personalGraph();
  const { enc_salt: encSalt } = await engine.client.post('salt', { username });
  const authSecret = await deriveAuthSecret(password, username);
  const masterKey = await deriveMasterKey(password, encSalt);
  const res = await engine.client.post('login', { username, auth_secret: authSecret });
  let privateKey;
  try { privateKey = await decryptPrivateJwk(masterKey, res.user.encrypted_private_key); }
  catch { throw new Error(t('sync.errWrongPassword')); }
  const mergeGuest = await mergeChoice(engine, local, res.user.username);
  if (mergeGuest === null) {
    await engine.client.post('logout', {}, res.token).catch(() => {});
    return false;
  }
  engine.session = { token: res.token, userId: res.user.id, username: res.user.username, encSalt, publicKey: res.user.public_key, encryptedPrivateKey: res.user.encrypted_private_key };
  engine.masterKey = masterKey; engine.privateKey = privateKey; engine.sharedKeys.clear();
  engine.meta = { ...emptyMeta(), dirty: mergeGuest, dirtyAt: mergeGuest ? Date.now() : 0 };
  engine.persistSession(); engine.persistMeta();
  await storeSessionKeys(engine.masterKey, engine.privateKey);
  engine.clearError(); engine.notify(t('sync.loggedIn')); engine.emitStatus();
  const replaceIfDeclined = local.nodes.length > 0 && !mergeGuest;
  const ok = await engine.syncNow({ silent: true, mergeLocal: mergeGuest ? local : null, replaceIfDeclined });
  if (!ok && replaceIfDeclined) {
    // Never publish a guest's declined attachments on a later retry.
    const error = engine.lastError || t('sync.errNetwork');
    await logout(engine);
    throw new Error(error);
  }
}

export async function unlock(engine, password) {
  if (!engine.session) return false;
  const masterKey = await deriveMasterKey(password, engine.session.encSalt);
  const privateKey = await decryptPrivateJwk(masterKey, engine.session.encryptedPrivateKey).catch(() => { throw new Error(t('sync.errWrongPassword')); });
  engine.masterKey = masterKey; engine.privateKey = privateKey;
  await storeSessionKeys(masterKey, privateKey);
  engine.emitStatus();
  if (navigator.onLine) await engine.syncNow({ silent: true });
  return true;
}

export async function logout(engine) {
  clearTimeout(engine.debounceTimer); clearInterval(engine.tickTimer);
  if (engine.hasBackend && engine.session?.token && navigator.onLine) {
    try { await engine.client.post('logout', {}, engine.session.token); } catch { /* ignore */ }
  }
  engine.session = engine.masterKey = engine.privateKey = null;
  engine.sharedKeys.clear(); engine.clearError();
  engine.meta = emptyMeta();
  engine.persistSession(); engine.persistMeta();
  await clearSessionKeys();
  engine.notify(t('sync.loggedOut')); engine.emitStatus();
}
