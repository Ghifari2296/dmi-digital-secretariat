// Google OIDC is optional. Pending authorization requests live only in this single-instance process.
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from './validation.js';
import { authoritativeGoogleEmail } from './security.js';
const random = () => randomBytes(32).toString('base64url');
const cookie = 'dmi_oauth_state';
const ttl = 5 * 60 * 1000;
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function oauthConfig(env = process.env) {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_REDIRECT_URI: redirectUri } = env;
  if (!clientId && !clientSecret && !redirectUri) return null;
  if (!clientId || !clientSecret || !redirectUri) throw new Error('Konfigurasi Google OAuth belum lengkap.');
  const url = new URL(redirectUri);
  if (url.pathname !== '/api/auth/google/callback' || url.search || url.hash || url.username || url.password || (url.protocol !== 'https:' && !(env.NODE_ENV !== 'production' && url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) throw new Error('GOOGLE_REDIRECT_URI tidak valid.');
  return { clientId, clientSecret, redirectUri };
}
export function mountGoogleAuth(app, { db, createSession, limiter, config }) {
  const pending = new Map();
  const options = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/auth/google' };
  app.get('/api/auth/providers', (_req, res) => res.json({ data: { google: Boolean(config) } }));
  app.get('/api/auth/google/start', limiter, (_req, res, next) => {
    if (!config) return next(new HttpError(404, 'OAUTH_DISABLED', 'Login Google belum dikonfigurasi.'));
    const now = Date.now();
    for (const [key, value] of pending) if (value.expires <= now) pending.delete(key);
    if (pending.size >= 1000) return next(new HttpError(503, 'OAUTH_BUSY', 'Login Google sedang sibuk. Coba lagi.'));
    const state = random(), nonce = random(), verifier = random();
    pending.set(state, { nonce, verifier, expires: now + ttl });
    const params = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code', scope: 'openid email', state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account' });
    res.cookie(cookie, state, { ...options, maxAge: ttl });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  });
  app.get('/api/auth/google/callback', async (req, res) => {
    const { state, code } = req.query;
    const browserState = req.cookies?.[cookie];
    res.clearCookie(cookie, options);
    try {
      if (!config || !same(state, browserState)) throw new Error('state');
      const flow = pending.get(state); pending.delete(state);
      if (!flow || flow.expires <= Date.now() || typeof code !== 'string' || !code || code.length > 4096) throw new Error('expired');
      const result = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: 'authorization_code', code_verifier: flow.verifier }), signal: AbortSignal.timeout(10000), redirect: 'error' });
      if (!result.ok) throw new Error('exchange');
      const tokens = await result.json();
      // Google SDK verifies signature, issuer, expiry and audience. Nonce is verified separately.
      const { OAuth2Client } = await import('google-auth-library');
      const ticket = await new OAuth2Client(config.clientId).verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
      const claims = ticket.getPayload();
      if (!claims || !same(claims.nonce, flow.nonce) || !authoritativeGoogleEmail(claims) || typeof claims.sub !== 'string' || (claims.azp && claims.azp !== config.clientId)) throw new Error('claims');
      // Never auto-provision accounts or silently transfer an existing identity.
      db.transaction(() => {
        const user = db.prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE AND status = 'Active'").get(claims.email.trim().toLowerCase());
        if (!user) throw new Error('account');
        const bySubject = db.prepare("SELECT * FROM oauth_identities WHERE provider='google' AND provider_subject=?").get(claims.sub);
        const byUser = db.prepare("SELECT * FROM oauth_identities WHERE provider='google' AND user_id=?").get(user.user_id);
        if ((bySubject && bySubject.user_id !== user.user_id) || (byUser && byUser.provider_subject !== claims.sub)) throw new Error('identity');
        if (!byUser) db.prepare('INSERT INTO oauth_identities (identity_id,user_id,provider,provider_subject,email_at_link,linked_at) VALUES (?,?,?,?,?,?)').run(random(),user.user_id,'google',claims.sub,claims.email,new Date().toISOString());
        createSession(req, res, user.user_id);
      })();
      res.redirect(303, '/');
    } catch { res.redirect(303, '/login?oauth=failed'); }
  });
}
