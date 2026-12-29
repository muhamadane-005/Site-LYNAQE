/* LYNAQE — POST /api/blob/delete (voir api/_lib/handlers.js) */
'use strict';
module.exports = function handler(req, res) { return require('../_lib/runtime').get().remove(req, res); };
