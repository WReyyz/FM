'use strict';

const path = require('path');
const express = require('express');
const cors = require('cors');
const apiRouter = require('./routes');
const { AppError } = require('./utils/errors');

const app = express();

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true }));

// REST API endpoints
app.use('/api', apiRouter);

// Serve static frontend SPA from ../frontend
const frontendDir = path.resolve(__dirname, '../../frontend');
app.use(express.static(frontendDir));

app.use('/api', (req, res) => {
  res.status(404).json({ ok: false, error: 'Unknown API endpoint.' });
});

// Fallback for SPA navigation
app.get('*', (req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

// Centralized error handler matching Code.gs response envelope { ok: false, code?, error }
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err instanceof AppError ? err.statusCode : 500;
  const payload = {
    ok: false,
    error: err && err.message ? err.message : 'Something went wrong.',
  };
  if (err && err.code && err.code !== 'ERR') {
    payload.code = err.code;
  }
  if (status >= 500) {
    console.error('[API ERROR]', err);
  }
  res.status(status).json(payload);
});

module.exports = app;
