'use strict';

const express = require('express');
const { requireAuth } = require('../middlewares/auth');
const { can } = require('../middlewares/rbac');
const { AppError } = require('../utils/errors');
const workflowService = require('../services/workflow.service');
const { computeVendorPerf } = require('../services/vendor.service');
const { pool } = require('../config/db');

const router = express.Router();

// Dashboard, Search, Chain, Report
router.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.getDashboard(req.user);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/search', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.searchProjects(req.query.q || '');
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/chain/:ppcId', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.getChain(req.params.ppcId);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/report/:ppcId', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.getReport(req.user, req.params.ppcId);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// Engineering revision
router.post('/eng/:id/revise', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.newRevision(req.user, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// Progress tracking
router.get('/progress/:modul/:refId', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.progressList(req.user, req.params.modul, req.params.refId);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/progress/:modul/:refId', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.progressAdd(
      req.user,
      req.params.modul,
      req.params.refId,
      req.body || {}
    );
    res.status(201).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.delete('/progress/:id', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.progressDelete(req.user, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// Verification & Manager Inbox
router.get('/inbox', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.getInbox(req.user);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/verify/:modul/:refId', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.verifyAction(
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

router.get('/verify/:modul/:refId/history', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.verifList(req.user, req.params.modul, req.params.refId);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// Payments
router.get('/pay/:procId', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.payList(req.user, req.params.procId);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/pay/:procId/default', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.payDefault(req.user, req.params.procId);
    res.status(201).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// Vendor performance (must be mounted before /:ent)
router.get('/vendors/performance', requireAuth, async (req, res, next) => {
  try {
    if (!can(req.user, 'vendors', 'read') && !can(req.user, 'evals', 'read')) {
      throw new AppError('No access.', 403, 'FORBIDDEN');
    }
    const data = await computeVendorPerf(pool);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// Admin: Master Seed & Settings (must be mounted before /:ent)
router.post('/master/seed', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.seedMaster(req.user);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/settings', requireAuth, async (req, res, next) => {
  try {
    const values = req.body && req.body.values ? req.body.values : req.body || {};
    const data = await workflowService.saveSettings(req.user, values);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// Admin Purge
router.get('/purge/:modul/:id/preview', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.purgePreview(req.user, req.params.modul, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.delete('/purge/:modul/:id', requireAuth, async (req, res, next) => {
  try {
    const data = await workflowService.purgeRecord(req.user, req.params.modul, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
