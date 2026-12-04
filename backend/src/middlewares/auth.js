'use strict';

const { pool } = require('../config/db');
const { AppError } = require('../utils/errors');

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return '';
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new AppError('Your session has expired. Please sign in again.', 401, 'AUTH');
    }

    const [rows] = await pool.query(
      'SELECT token, user_id, payload, expires_at FROM sessions WHERE token = ? AND expires_at > NOW() LIMIT 1',
      [token]
    );

    if (!rows.length) {
      throw new AppError('Your session has expired. Please sign in again.', 401, 'AUTH');
    }

    const sess = rows[0];
    const payload = typeof sess.payload === 'string' ? JSON.parse(sess.payload) : sess.payload;

    // Verify user is still active in DB
    const [uRows] = await pool.query(
      'SELECT id, username, nama, role, aktif FROM users WHERE id = ? LIMIT 1',
      [sess.user_id]
    );
    if (!uRows.length || uRows[0].aktif !== 'Y') {
      await pool.query('DELETE FROM sessions WHERE token = ?', [token]);
      throw new AppError('Your session has expired. Please sign in again.', 401, 'AUTH');
    }

    req.token = token;
    req.user = {
      id: uRows[0].id,
      username: uRows[0].username,
      nama: uRows[0].nama,
      role: uRows[0].role,
    };
    // Keep payload synchronized if needed
    req.sessionPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { requireAuth, extractToken };
