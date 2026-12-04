'use strict';

class AppError extends Error {
  constructor(message, statusCode = 400, code = 'ERR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

module.exports = { AppError };
