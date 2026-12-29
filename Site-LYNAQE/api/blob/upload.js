/* LYNAQE — POST /api/blob/upload (voir api/_lib/handlers.js) */
'use strict';
module.exports = function handler(req, res) { return require('../_lib/runtime').get().upload(req, res); };
