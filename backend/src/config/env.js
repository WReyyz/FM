'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const maxMb = Number(process.env.MAX_UPLOAD_MB || 10);

module.exports = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'facility_management',
    connectionLimit: Number(process.env.DB_POOL_LIMIT || 10),
  },
  sessionTtlSec: Number(process.env.SESSION_TTL_SEC || 14400),
  loginMaxFails: Number(process.env.LOGIN_MAX_FAILS || 5),
  loginLockMin: Number(process.env.LOGIN_LOCK_MIN || 10),
  storageDir: path.resolve(__dirname, '../..', process.env.STORAGE_DIR || 'storage/docs'),
  maxUploadMb: maxMb,
  maxUploadBytes: maxMb * 1024 * 1024,
  tz: 'Asia/Jakarta',
};
