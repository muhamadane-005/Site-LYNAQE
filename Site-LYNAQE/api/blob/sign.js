/* LYNAQE — POST /api/blob/sign (voir api/_lib/handlers.js) */
'use strict';
module.exports = function handler(req, res) { return require('../_lib/runtime').get().sign(req, res); };
