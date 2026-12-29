/* LYNAQE — GET /api/blob/file?p=<chemin> (voir api/_lib/handlers.js) */
'use strict';
module.exports = function handler(req, res) { return require('../_lib/runtime').get().file(req, res); };
