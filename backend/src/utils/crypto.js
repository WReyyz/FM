'use strict';

const crypto = require('crypto');

/**
 * Generates a short prefixed ID fitting CHAR(16), e.g. "ppc_a1b2c3d4e5".
 */
function makeId(prefix) {
  const cleanPrefix = String(prefix || 'id').slice(0, 5);
  const hexLen = Math.max(6, 15 - cleanPrefix.length);
  const hex = crypto.randomBytes(Math.ceil(hexLen / 2)).toString('hex').slice(0, hexLen);
  return `${cleanPrefix}_${hex}`;
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashScrypt(salt, password) {
  const derived = crypto.scryptSync(String(password), String(salt), 64).toString('hex');
  return `scrypt:${derived}`;
}

function hashLegacySha256(salt, password) {
  return crypto.createHash('sha256').update(String(salt) + String(password), 'utf8').digest('hex');
}

function createPasswordHash(password) {
  const salt = crypto.randomUUID();
  return { salt, hash: hashScrypt(salt, password) };
}

/**
 * Verifies either scrypt:<hex> or legacy Apps Script SHA-256(salt + password).
 */
function verifyPassword(password, salt, storedHash) {
  if (!storedHash || !salt) return { valid: false, needsUpgrade: false };

  if (storedHash.startsWith('scrypt:')) {
    const expected = Buffer.from(storedHash.slice(7), 'hex');
    const actual = crypto.scryptSync(String(password), String(salt), 64);
    if (expected.length !== actual.length) return { valid: false, needsUpgrade: false };
    return { valid: crypto.timingSafeEqual(expected, actual), needsUpgrade: false };
  }

  const legacy = hashLegacySha256(salt, password);
  const a = Buffer.from(legacy, 'hex');
  const b = Buffer.from(String(storedHash), 'hex');
  if (a.length !== b.length) return { valid: false, needsUpgrade: false };
  const valid = crypto.timingSafeEqual(a, b);
  return { valid, needsUpgrade: valid };
}

module.exports = {
  makeId,
  generateToken,
  createPasswordHash,
  verifyPassword,
};
