import test from 'node:test';
import assert from 'node:assert/strict';
import { validNewPassword, allowedDriveUrl, authoritativeGoogleEmail } from '../security.js';
test('password policy rejects bcrypt truncation including multibyte strings', () => {
  assert.equal(validNewPassword('short'), false);
  assert.equal(validNewPassword('a'.repeat(12)), true);
  assert.equal(validNewPassword('a'.repeat(72)), true);
  assert.equal(validNewPassword('a'.repeat(73)), false);
  assert.equal(validNewPassword('🔑'.repeat(19)), false);
  assert.equal(validNewPassword(null), false);
});
test('Drive links allow only HTTPS official hosts and no userinfo or nonstandard port', () => {
  for (const url of ['https://drive.google.com/file/d/1/view','https://docs.google.com/document/d/1/edit']) assert.equal(allowedDriveUrl(url), true);
  for (const url of ['http://drive.google.com','https://drive.google.com.evil.test','https://drive.google.com@evil.test','https://evil@drive.google.com','https://drive.google.com:8443','javascript:alert(1)','not a url']) assert.equal(allowedDriveUrl(url), false);
});
test('Google email must be verified and authoritative for email-based linking', () => {
  assert.equal(authoritativeGoogleEmail({email:'a@gmail.com',email_verified:true}),true);
  assert.equal(authoritativeGoogleEmail({email:'a@dmi.example',email_verified:true,hd:'dmi.example'}),true);
  assert.equal(authoritativeGoogleEmail({email:'a@other.example',email_verified:true}),false);
  assert.equal(authoritativeGoogleEmail({email:'a@gmail.com',email_verified:false}),false);
});
