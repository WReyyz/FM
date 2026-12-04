'use strict';

const fs = require('fs');
const env = require('./config/env');
const { pool } = require('./config/db');
const app = require('./app');

async function start() {
  fs.mkdirSync(env.storageDir, { recursive: true });
  await pool.query('SELECT 1');
  app.listen(env.port, () => {
    console.log(`Facility Management API + SPA running at http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
