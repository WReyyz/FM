'use strict';

const express = require('express');
const { requireAuth } = require('../middlewares/auth');
const entityService = require('../services/entity.service');

const router = express.Router();

router.get('/:ent', requireAuth, async (req, res, next) => {
  try {
    const filter = req.query && typeof req.query.filter === 'object' ? req.query.filter : {};
    const data = await entityService.listEntity(req.user, req.params.ent, filter);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/:ent', requireAuth, async (req, res, next) => {
  try {
    const data = await entityService.saveEntity(req.user, req.params.ent, req.body || {}, null);
    res.status(201).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.put('/:ent/:id', requireAuth, async (req, res, next) => {
  try {
    const data = await entityService.saveEntity(req.user, req.params.ent, req.body || {}, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.delete('/:ent/:id', requireAuth, async (req, res, next) => {
  try {
    const data = await entityService.removeEntity(req.user, req.params.ent, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
