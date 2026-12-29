/* LYNAQE — Assemblage de production : vrai Firestore (REST), vrai Vercel Blob. Les fichiers api/blob/*.js ne font que l'exposer. */
'use strict';
var firestore = require('./firestore-rest');
var adapter = require('./blob-adapter');
var handlers = require('./handlers');

var cached = null;
function get() {
  if (!cached) cached = handlers.createHandlers({ fs: firestore.createFirestore(), blob: adapter.createBlobAdapter() });
  return cached;
}
module.exports = { get: get };
