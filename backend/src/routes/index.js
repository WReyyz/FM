'use strict';

const express = require('express');
const authRoutes = require('./auth.routes');
const coreRoutes = require('./core.routes');
const ppcRoutes = require('./ppc.routes');
const docRoutes = require('./doc.routes');
const workflowRoutes = require('./workflow.routes');
const entityRoutes = require('./entity.routes');

const router = express.Router();

router.use(authRoutes);
router.use(coreRoutes);
router.use(ppcRoutes);
router.use(docRoutes);
router.use(workflowRoutes);
router.use(entityRoutes);

module.exports = router;
