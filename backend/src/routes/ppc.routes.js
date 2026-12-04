'use strict';

const express = require('express');
const { requireAuth } = require('../middlewares/auth');
const ppcService = require('../services/ppc.service');
const { AppError } = require('../utils/errors');

const router = express.Router();

// PPC CRUD
router.get('/ppc', requireAuth, async (req, res, next) => {
  try {
    const filter = req.query && typeof req.query.filter === 'object' ? req.query.filter : {};
    const data = await ppcService.listPpc(req.user, filter);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/ppc/:id', requireAuth, async (req, res, next) => {
  try {
    const data = await ppcService.getPpcById(req.user, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/ppc', requireAuth, async (req, res, next) => {
  try {
    const data = await ppcService.savePpc(req.user, req.body || {}, null);
    res.status(201).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.put('/ppc/:id', requireAuth, async (req, res, next) => {
  try {
    const data = await ppcService.savePpc(req.user, req.body || {}, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.delete('/ppc/:id', requireAuth, async (req, res, next) => {
  try {
    await ppcService.removePpc(req.user, req.params.id);
    res.json({ ok: true, data: true });
  } catch (err) {
    next(err);
  }
});

// Routing & Incoming
router.post('/route/:ppcId', requireAuth, async (req, res, next) => {
  try {
    const data = await ppcService.routePpc(req.user, req.params.ppcId, req.body || {});
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/route/:ppcId/history', requireAuth, async (req, res, next) => {
  try {
    const data = await ppcService.routeHistory(req.user, req.params.ppcId);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/incoming', requireAuth, async (req, res, next) => {
  try {
    const data = await ppcService.incomingFor(req.user);
    if (!data) throw new AppError('No access.', 403, 'FORBIDDEN');
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// Dispositions (Assign)
router.post('/assign/:modul/:refId', requireAuth, async (req, res, next) => {
  try {
    const data = await ppcService.assignWork(
      req.user,
      req.params.modul,
      req.params.refId,
      req.body || {}
    );
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/dispositions/:modul/:refId', requireAuth, async (req, res, next) => {
  try {
    const data = await ppcService.listDispositions(req.user, req.params.modul, req.params.refId);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
