// Pure policy helpers shared by validation, bootstrap and API handlers.
export const validNewPassword = value => typeof value === 'string' && value.length >= 12 && Buffer.byteLength(value, 'utf8') <= 72;
export function allowedDriveUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && ['drive.google.com', 'docs.google.com'].includes(url.hostname.toLowerCase());
  } catch { return false; }
}
export function authoritativeGoogleEmail(claims) {
  return claims?.email_verified === true && typeof claims.email === 'string' && (claims.email.toLowerCase().endsWith('@gmail.com') || (typeof claims.hd === 'string' && claims.hd.length > 0));
}
