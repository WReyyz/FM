'use strict';

const { ENT, SECTION, VERIF_MODS, PIC_FIELD } = require('../config/constants');
const { AppError } = require('../utils/errors');

function baseRole(role) {
  return String(role || '').replace(/_MGR$/, '');
}

function can(user, ent, mode) {
  if (!user || !ENT[ent]) return false;
  if (user.role === 'ADMIN') return true;
  return (ENT[ent][mode] || []).includes(baseRole(user.role));
}

function isSectionMgr(user, modul) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (!SECTION[modul]) return false;
  return user.role === `${SECTION[modul]}_MGR`;
}

function canWork(user, modul, rec) {
  if (isSectionMgr(user, modul)) return true;
  if (VERIF_MODS[modul] && rec.verif_status === 'Submitted') return false;
  const pf = PIC_FIELD[modul];
  if (!pf) return true;
  return !rec[pf] || rec[pf] === user.nama;
}

function need(user, ent, mode) {
  if (!can(user, ent, mode)) {
    throw new AppError('You do not have permission to do this.', 403, 'FORBIDDEN');
  }
}

function needAdmin(user) {
  if (!user || user.role !== 'ADMIN') {
    throw new AppError('Only an administrator can do this.', 403, 'FORBIDDEN');
  }
}

function requirePerm(ent, mode) {
  return (req, res, next) => {
    try {
      need(req.user, ent, mode);
      next();
    } catch (err) {
      next(err);
    }
  };
}

function requireAdmin(req, res, next) {
  try {
    needAdmin(req.user);
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  baseRole,
  can,
  isSectionMgr,
  canWork,
  need,
  needAdmin,
  requirePerm,
  requireAdmin,
};
