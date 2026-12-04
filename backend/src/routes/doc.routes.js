'use strict';

const express = require('express');
const { requireAuth } = require('../middlewares/auth');
const { singleUpload } = require('../middlewares/upload');
const docService = require('../services/doc.service');

const router = express.Router();

router.get('/docs/:id/file', requireAuth, async (req, res, next) => {
  try {
    const file = await docService.getDocFile(req.user, req.params.id);
    res.setHeader('Content-Type', file.mime || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`
    );
    res.sendFile(file.absPath);
  } catch (err) {
    next(err);
  }
});

router.get('/docs/:modul/:refId', requireAuth, async (req, res, next) => {
  try {
    const data = await docService.listDocs(req.user, req.params.modul, req.params.refId);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/docs/:modul/:refId', requireAuth, singleUpload('file'), async (req, res, next) => {
  try {
    let file = req.file;
    // Support JSON base64 fallback as well as multipart/form-data
    if (!file && req.body && req.body.b64 && req.body.name) {
      const buf = Buffer.from(String(req.body.b64), 'base64');
      file = {
        originalname: req.body.name,
        mimetype: req.body.mime || 'application/octet-stream',
        size: buf.length,
        buffer: buf,
      };
    }

    const kategori = req.body && req.body.kategori ? String(req.body.kategori) : '';
    const data = await docService.uploadDoc(
      req.user,
      req.params.modul,
      req.params.refId,
      kategori,
      file
    );
    res.status(201).json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.delete('/docs/:id', requireAuth, async (req, res, next) => {
  try {
    await docService.deleteDoc(req.user, req.params.id);
    res.json({ ok: true, data: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
