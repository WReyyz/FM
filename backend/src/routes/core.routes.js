'use strict';

const express = require('express');
const { pool } = require('../config/db');
const { requireAuth } = require('../middlewares/auth');
const refsService = require('../services/refs.service');
const workflowService = require('../services/workflow.service');
const { nextNo } = require('../utils/numbering');

const router = express.Router();

router.get('/health', async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, data: { status: 'up' } });
  } catch (err) {
    next(err);
  }
});

router.get('/bootstrap', requireAuth, async (req, res, next) => {
  try {
    const data = await refsService.getBootstrap(req.user);
    if (req.query && req.query.dash === '1') {
      data.dash = await workflowService.getDashboard(req.user);
    }
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/refs', requireAuth, async (req, res, next) => {
  try {
    const data = await refsService.getRefs(req.user);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/next-number', requireAuth, async (req, res, next) => {
  try {
    const settings = await refsService.getSettings(pool);
    const code = String(req.query.code || settings.kode_tender || 'ENG');
    const withRev = req.query.rev !== '0';
    const data = await nextNo(pool, code, withRev, false);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
