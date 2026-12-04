'use strict';

const express = require('express');
const { requireAuth } = require('../middlewares/auth');
const authService = require('../services/auth.service');

const router = express.Router();

router.post('/auth/login', async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    const data = await authService.login(username, password);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/logout', requireAuth, async (req, res, next) => {
  try {
    await authService.logout(req.token, req.user);
    res.json({ ok: true, data: true });
  } catch (err) {
    next(err);
  }
});

router.post('/account/password', requireAuth, async (req, res, next) => {
  try {
    const { old, neu } = req.body || {};
    await authService.changePassword(req.user, old, neu);
    res.json({ ok: true, data: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
