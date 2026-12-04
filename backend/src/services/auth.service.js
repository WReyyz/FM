'use strict';

const { pool, withTransaction } = require('../config/db');
const env = require('../config/env');
const { AppError } = require('../utils/errors');
const { generateToken, createPasswordHash, verifyPassword } = require('../utils/crypto');
const { logActivity } = require('../utils/audit');

// In-memory tracker for non-existent usernames so lockout behaves like CacheService
const unknownUserFails = new Map();

function checkUnknownLock(username) {
  const rec = unknownUserFails.get(username);
  if (!rec) return;
  if (Date.now() > rec.expiresAt) {
    unknownUserFails.delete(username);
    return;
  }
  if (rec.count >= env.loginMaxFails) {
    throw new AppError('Too many failed attempts. Please try again in 10 minutes.', 429);
  }
}

function recordUnknownFail(username) {
  const cur = unknownUserFails.get(username);
  const windowMs = env.loginLockMin * 60 * 1000;
  if (!cur || Date.now() > cur.expiresAt) {
    unknownUserFails.set(username, { count: 1, expiresAt: Date.now() + windowMs });
  } else {
    cur.count += 1;
    cur.expiresAt = Date.now() + windowMs;
  }
}

async function login(usernameRaw, passwordRaw) {
  const username = String(usernameRaw || '').trim().toLowerCase();
  const password = String(passwordRaw || '');

  checkUnknownLock(username);

  const [rows] = await pool.query(
    'SELECT id, username, nama, role, salt, hash, aktif, failed_attempts, locked_until FROM users WHERE username = ? LIMIT 1',
    [username]
  );

  if (!rows.length) {
    recordUnknownFail(username);
    throw new AppError('Incorrect username or password.', 401);
  }

  const user = rows[0];

  if (user.locked_until) {
    const [lockCheck] = await pool.query('SELECT (? > NOW()) AS is_locked', [user.locked_until]);
    if (lockCheck[0] && Number(lockCheck[0].is_locked) === 1) {
      throw new AppError('Too many failed attempts. Please try again in 10 minutes.', 429);
    }
  }

  const check = verifyPassword(password, user.salt, user.hash);
  if (user.aktif !== 'Y' || !check.valid) {
    const nextFails = Number(user.failed_attempts || 0) + 1;
    if (nextFails >= env.loginMaxFails) {
      await pool.query(
        'UPDATE users SET failed_attempts = ?, locked_until = DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE id = ?',
        [nextFails, env.loginLockMin, user.id]
      );
    } else {
      await pool.query(
        'UPDATE users SET failed_attempts = ?, locked_until = NULL WHERE id = ?',
        [nextFails, user.id]
      );
    }
    throw new AppError('Incorrect username or password.', 401);
  }

  // Valid login: reset lockout counters & upgrade legacy SHA-256 hash if needed
  unknownUserFails.delete(username);
  if (check.needsUpgrade) {
    const upgraded = createPasswordHash(password);
    await pool.query(
      'UPDATE users SET failed_attempts = 0, locked_until = NULL, salt = ?, hash = ? WHERE id = ?',
      [upgraded.salt, upgraded.hash, user.id]
    );
  } else {
    await pool.query(
      'UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?',
      [user.id]
    );
  }

  const token = generateToken();
  const sessUser = {
    id: user.id,
    username: user.username,
    nama: user.nama,
    role: user.role,
  };

  await pool.query(
    'INSERT INTO sessions (token, user_id, payload, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))',
    [token, user.id, JSON.stringify(sessUser), env.sessionTtlSec]
  );

  await logActivity(pool, sessUser, 'login', 'auth', user.id);
  return { token, user: sessUser };
}

async function logout(token, user) {
  if (token) {
    await pool.query('DELETE FROM sessions WHERE token = ?', [token]);
    if (user) await logActivity(pool, user, 'logout', 'auth', user.id);
  }
  return true;
}

async function changePassword(user, oldPw, newPw) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query(
      'SELECT id, salt, hash FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
      [user.id]
    );
    const me = rows[0];
    const check = me ? verifyPassword(String(oldPw || ''), me.salt, me.hash) : { valid: false };
    if (!me || !check.valid) {
      throw new AppError('The current password is wrong.', 400);
    }
    if (!newPw || String(newPw).length < 6) {
      throw new AppError('The new password must be at least 6 characters.', 400);
    }
    const nextCreds = createPasswordHash(String(newPw));
    await conn.query('UPDATE users SET salt = ?, hash = ? WHERE id = ?', [
      nextCreds.salt,
      nextCreds.hash,
      me.id,
    ]);
    await logActivity(conn, user, 'ganti-password', 'users', me.id);
    return true;
  });
}

module.exports = { login, logout, changePassword };
