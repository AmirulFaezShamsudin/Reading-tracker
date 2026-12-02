// Talks to the owner's own Supabase project with plain fetch. Every function returns
// { ok: true, ... } or { ok: false, error } and never throws, so a cloud problem can
// never break the app.
const KEY = 'readingTracker.cloud.v1';
const TIMEOUT_MS = 15000;
const EMPTY = { config: null, session: null, lastSavedAt: null, lastError: null, syncedWith: null };

export function cleanConfig({ url, anonKey } = {}) {
  const u = String(url ?? '').trim().replace(/\/+$/, '');
  const k = String(anonKey ?? '').trim();
  if (!k || /\s/.test(k)) return null;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== 'https:' || !parsed.hostname.includes('.')) return null;
    return { url: parsed.origin, anonKey: k };
  } catch {
    return null;
  }
}

export function loadCloud(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(KEY));
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY };
    return {
      config: parsed.config ?? null,
      session: parsed.session ?? null,
      lastSavedAt: typeof parsed.lastSavedAt === 'number' ? parsed.lastSavedAt : null,
      lastError: parsed.lastError ?? null,
      syncedWith: parsed.syncedWith && typeof parsed.syncedWith.key === 'string' ? parsed.syncedWith : null,
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveCloud(storage, cloud) {
  try {
    storage.setItem(KEY, JSON.stringify(cloud));
    return true;
  } catch {
    return false;
  }
}

async function call(url, options, fetchFn) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
  let response;
  let text;
  try {
    response = await fetchFn(url, { ...options, signal: controller?.signal });
    text = await response.text();
  } catch {
    return { ok: false, error: 'offline' };
  } finally {
    if (timer) clearTimeout(timer);
  }
  let body = null;
  let parsedOk = true;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      parsedOk = false;
    }
  }
  return { status: response.status, body, parsedOk, http: response.ok };
}

const failFor = (res, fallback = 'server') => {
  if (res.status === 429) return 'rate-limited';
  if (res.status === 404) return 'not-set-up';
  if (res.status === 401 || res.status === 403) return 'unauthorized';
  return res.status >= 500 ? 'server' : fallback;
};

const headers = (config, session) => ({
  apikey: config.anonKey,
  'Content-Type': 'application/json',
  ...(session ? { Authorization: `Bearer ${session.accessToken}` } : {}),
});


function toSession(body, now) {
  if (!body || typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string'
    || typeof body.expires_in !== 'number' || typeof body.user?.id !== 'string') return null;
  return { accessToken: body.access_token, refreshToken: body.refresh_token, expiresAt: now + body.expires_in * 1000, userId: body.user.id };
}

const failForLogin = (res) => {
  const code = String(res.body?.error_code ?? res.body?.code ?? '');
  const text = String(res.body?.msg ?? res.body?.message ?? res.body?.error_description ?? '');
  if (res.status === 429) return 'rate-limited';
  if (res.status >= 500) return 'server';
  if (res.status === 404) return 'not-set-up';
  if (res.status === 401 || res.status === 403) return 'unauthorized';
  if (code === 'email_not_confirmed') return 'not-confirmed';
  if (code === 'user_already_exists' || /already (been )?registered/i.test(text)) return 'already-registered';
  if (code === 'weak_password' || /password/i.test(text) && /(least|weak|short|characters)/i.test(text)) return 'weak-password';
  return 'bad-login';
};

// Email + password sign-in. The password is only ever sent to Supabase; it is not stored.
export async function signIn(config, email, password, fetchFn, now) {
  const res = await call(`${config.url}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: headers(config), body: JSON.stringify({ email, password }),
  }, fetchFn);
  if (res.ok === false) return res;
  if (!res.http) {
    const error = failForLogin(res);
    return { ok: false, error: error === 'already-registered' || error === 'weak-password' ? 'bad-login' : error };
  }
  const session = toSession(res.body, now);
  return session ? { ok: true, session } : { ok: false, error: 'bad-response' };
}

// Creates the account. With "Confirm email" turned off in Supabase it signs in at once.
export async function signUp(config, email, password, fetchFn, now) {
  const res = await call(`${config.url}/auth/v1/signup`, {
    method: 'POST', headers: headers(config), body: JSON.stringify({ email, password }),
  }, fetchFn);
  if (res.ok === false) return res;
  if (!res.http) return { ok: false, error: failForLogin(res) };
  const session = toSession(res.body, now);
  if (session) return { ok: true, session };
  return res.body && (res.body.id || res.body.user) ? { ok: false, error: 'confirm-email' } : { ok: false, error: 'bad-response' };
}

export async function refreshSession(config, session, fetchFn, now) {
  const res = await call(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST', headers: headers(config), body: JSON.stringify({ refresh_token: session.refreshToken }),
  }, fetchFn);
  if (res.ok === false) return res;
  if (!res.http) return { ok: false, error: res.status >= 500 ? 'server' : 'unauthorized' };
  const fresh = toSession(res.body, now);
  return fresh ? { ok: true, session: fresh } : { ok: false, error: 'bad-response' };
}

export async function fetchBackup(config, session, fetchFn) {
  const res = await call(
    `${config.url}/rest/v1/backups?select=data,updated_at&user_id=eq.${encodeURIComponent(session.userId)}`,
    { method: 'GET', headers: headers(config, session) },
    fetchFn,
  );
  if (res.ok === false) return res;
  if (!res.http) return { ok: false, error: failFor(res) };
  if (!res.parsedOk || !Array.isArray(res.body)) return { ok: false, error: 'bad-response' };
  if (res.body.length === 0) return { ok: true, backup: null };
  const row = res.body[0];
  if (!row || typeof row.data !== 'object' || row.data === null) return { ok: false, error: 'bad-response' };
  return { ok: true, backup: { data: row.data, updatedAt: row.updated_at ?? null } };
}

export async function uploadBackup(config, session, data, now, fetchFn) {
  const res = await call(`${config.url}/rest/v1/backups`, {
    method: 'POST',
    headers: { ...headers(config, session), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ user_id: session.userId, data, updated_at: new Date(now).toISOString() }),
  }, fetchFn);
  if (res.ok === false) return res;
  return res.http ? { ok: true } : { ok: false, error: failFor(res) };
}
