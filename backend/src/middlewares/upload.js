'use strict';

const multer = require('multer');
const env = require('../config/env');
const { AppError } = require('../utils/errors');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxUploadBytes,
  },
});

function singleUpload(fieldName = 'file') {
  return (req, res, next) => {
    upload.single(fieldName)(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new AppError(`The file is larger than ${env.maxUploadMb} MB.`, 400));
        }
        return next(new AppError(err.message || 'File upload failed.', 400));
      }
      next();
    });
  };
}

module.exports = { singleUpload };
