/* ═══════════════════════════════════════════════════════════════════════════
   LYNAQE — Fonctions API de stockage : envoi, lecture signée, suppression
   Toutes les décisions passent par policy.js ; l'identité et les profils viennent de Firestore (auth.js) ; le magasin Blob est
   atteint par l'adaptateur. Chaque dépendance est injectable : les tests utilisent de faux Firestore et Blob.
   Réponses : JSON, jamais de jeton, jamais de détail interne. Refus : 400 (requête invalide), 401 (non identifié), 403 (interdit),
   405 (méthode), 503 (magasin non configuré / Firestore indisponible).
═══════════════════════════════════════════════════════════════════════════ */
'use strict';

var policy = require('./policy');
var auth = require('./auth');
var REASONS = require('./blob-config').REASONS;
var SEEN_NAME = /^BLOB[A-Z0-9_]{0,24}_(STORE_ID|WEBHOOK_PUBLIC_KEY)$/;

var UPLOAD_TOKEN_TTL_MS = 10 * 60 * 1000;     // le jeton d'envoi direct expire après 10 minutes
var SIGN_TTL_AUTH_MS = 10 * 60 * 1000;        // adresse signée d'un compte connecté : 10 minutes
var SIGN_TTL_ANON_MS = 5 * 60 * 1000;         // adresse signée délivrée par /file (visiteur : médias publiés seulement) : 5 minutes
var FILE_BROWSER_TTL_S = 120;                 // redirection /file gardée par le navigateur : 2 minutes
var FILE_CDN_TTL_S = 60;                      // redirection d'un média PUBLIÉ demandée sans compte : partagée 60 s par le cache du CDN Vercel
// (FILE_CDN_TTL_S + FILE_BROWSER_TTL_S) doit rester inférieur à SIGN_TTL_ANON_MS : une redirection en cache pointe toujours vers une adresse valide (testé).
var ORPHAN_WINDOW_MS = 15 * 60 * 1000;        // fichier orphelin supprimable par son auteur : téléversé depuis moins de 15 minutes
var MAX_PATHS = 30;

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return undefined; } }
    if (Buffer.isBuffer(req.body)) { try { return JSON.parse(req.body.toString('utf8')); } catch (e) { return undefined; } }
    return req.body;
  }
  var chunks = [], size = 0;
  for await (var c of req) { size += c.length; if (size > 64 * 1024) return undefined; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return undefined; }
}
function isStoreError(e) { return !!e && e.code === 'store-not-configured'; }
/** Corps du 503 « stockage non configuré » : motif et magasin issus de LISTES FERMÉES (jamais un message libre, jamais une valeur).
    `seen` (noms des variables Blob présentes, pour repérer un nom mal orthographié) n'est ajouté que pour un compte connecté. */
function storeErrorBody(e, who) {
  var body = { error: 'store-not-configured' };
  if (REASONS.indexOf(e.reason) < 0) return body;                               // erreur sans motif connu : réponse inchangée
  body.reason = e.reason;
  if (e.store === 'public' || e.store === 'private') body.store = e.store;
  if (who && !who.anonymous && Array.isArray(e.seen)) {
    body.seen = e.seen.filter(function (n) { return typeof n === 'string' && SEEN_NAME.test(n); }).slice(0, 12);
  }
  return body;
}
function fail(res, e, who) {
  if (isStoreError(e)) return send(res, 503, storeErrorBody(e, who));
  if (e && e.code === 'unavailable') return send(res, 503, { error: 'unavailable' });
  return send(res, 500, { error: 'internal' });
}

/** Faits nécessaires pour décider sur ce chemin (profils lus uniquement si la zone en a besoin). */
function wantsFor(parsed, op) {
  var w = {};
  if (parsed.name === 'albums' && op === 'read') w.student = true;
  if (parsed.name === 'asca-media') w.asca = true;
  if (parsed.name === 'vs') w.vsOrg = parsed.params.org;
  return w;
}

function createHandlers(deps) {
  var fs = deps.fs, blob = deps.blob, now = deps.now || Date.now, env = deps.env || process.env;

  async function identify(req, res, required) {
    var who = await auth.authenticate(req, fs, env, now());
    if (who.error === 'invalid-token') { send(res, 401, { error: 'invalid-token' }); return null; }
    if (who.error === 'unavailable') { send(res, 503, { error: 'unavailable' }); return null; }
    if (who.anonymous && required) { send(res, 401, { error: 'login-required' }); return null; }
    return who;
  }

  /* ── Envoi : délivre une adresse d'envoi direct « presigned », limitée à ce chemin, ce type et cette taille (10 minutes) ── */
  async function upload(req, res) {
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    var body = await readBody(req);
    if (!body || body.type !== 'blob.generate-presigned-url' || !body.payload || typeof body.payload.pathname !== 'string') return send(res, 400, { error: 'bad-request' });
    try {
      var who = await identify(req, res, true); if (!who) return;
      var parsed = policy.parsePath(body.payload.pathname);
      if (!parsed.ok) return send(res, 400, { error: 'bad-path' });
      var cp; try { cp = JSON.parse(body.payload.clientPayload || '{}'); } catch (e) { cp = null; }
      if (!cp || typeof cp.contentType !== 'string') return send(res, 400, { error: 'bad-request' });
      var chk = policy.checkUpload(parsed, cp.contentType, typeof cp.size === 'number' ? cp.size : null);
      if (!chk.ok) return send(res, 400, { error: 'refused', reason: chk.reason });
      var facts = await auth.loadFacts(fs, who, wantsFor(parsed, 'write'));
      if (!policy.can('write', parsed, facts)) return send(res, 403, { error: 'forbidden' });
      var wanted = body.payload.pathname;
      var out = await blob.handleUpload({
        store: parsed.store, request: req, body: body,
        onBeforeGenerateToken: async function (pathname) {
          if (pathname !== wanted) throw new Error('pathname-mismatch');
          return { allowedContentTypes: [chk.contentType], maximumSizeInBytes: chk.max, validUntil: now() + UPLOAD_TOKEN_TTL_MS, addRandomSuffix: true, allowOverwrite: false };
        }
      });
      return send(res, 200, out);
    } catch (e) { return fail(res, e, who); }
  }

  /* ── Lecture d'un fichier privé : false (refus), true (accès lié à CE compte) ou 'public' (média ASCA publié : la même décision
     vaut pour tout visiteur ; seule une réponse 'public' faite à un visiteur peut être partagée par le cache du CDN, voir file()). ── */
  async function authorizeRead(parsed, who) {
    var p = parsed.params, pathname = parsed.pathname;
    if (parsed.name === 'albums') {
      if (who.anonymous) return false;
      return policy.can('read', parsed, await auth.loadFacts(fs, who, { student: true }));
    }
    if (parsed.name === 'asca-media') {
      // Personnel ASCA (administrateur ASCA, Super Admin, surveillant du cycle) : autorisé d'après son profil, SANS lire chaque fiche
      // (storage.rules) — une lecture de profil par requête au lieu d'une lecture de fiche par média.
      if (!who.anonymous && policy.can('read', parsed, await auth.loadFacts(fs, who, { asca: true }))) return true;
      var doc;
      try { doc = await fs.getDoc('asca-media/' + p.mediaId, who.anonymous ? '' : who.token); }
      catch (e) { if (e && e.code === 'unavailable') throw e; return false; }          // refus des règles Firestore = refus
      if (!doc || doc.storagePath !== pathname || doc.cycle !== p.cycle) return false;
      var publicOk = doc.published === true && doc.consentVerified === true && doc.validated === true;   // les trois conditions, revérifiées ici
      if (publicOk) return 'public';
      return !who.anonymous;                                                              // sinon : seulement si les règles Firestore ont autorisé CE compte à lire la fiche
    }
    if (parsed.name === 'exercices') {
      if (who.anonymous) return false;
      // Rôle revérifié ICI (storage.rules) : la règle Firestore de la fiche laisse aussi lire le rôle « administration » (isManager),
      // qui n'a jamais eu accès aux pièces jointes. Autorisés : Super Admin, professeur propriétaire, élève actif (ciblage : règle Firestore).
      var ef = await auth.loadFacts(fs, who, { student: true });
      if (!ef.user || ef.user.actif === false) return false;
      var er = ef.user.role;
      if (!(er === 'superadmin' || (er === 'prof' && who.uid === p.profUid) || (er === 'eleve' && !!ef.student && ef.student.actif === true))) return false;
      var ex;
      try { ex = await fs.getDoc('exercices/' + p.exoId, who.token); }
      catch (e) { if (e && e.code === 'unavailable') throw e; return false; }
      if (!ex || ex.profUid !== p.profUid) return false;
      var docs = Array.isArray(ex.documents) ? ex.documents : [];
      return docs.some(function (d) { return d && d.path === pathname; });
    }
    return false;
  }

  async function sign(req, res) {
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    var body = await readBody(req);
    if (!body || !Array.isArray(body.paths) || !body.paths.length || body.paths.length > MAX_PATHS) return send(res, 400, { error: 'bad-request' });
    try {
      // Réservé aux comptes connectés : aucune page ne l'appelle sans compte (un visiteur passe par /file, un fichier par requête).
      // Sans cette règle, une seule requête anonyme de 30 chemins pouvait déclencher 30 lectures Firestore.
      var who = await identify(req, res, true); if (!who) return;
      var results = {}, seen = {};
      for (var i = 0; i < body.paths.length; i++) {
        var pathname = body.paths[i];
        if (typeof pathname !== 'string' || seen[pathname]) continue;
        seen[pathname] = true;
        var parsed = policy.parsePath(pathname);
        if (!parsed.ok) { results[pathname] = { error: 'invalid' }; continue; }
        if (parsed.store !== 'private') { results[pathname] = { error: 'not-private' }; continue; }      // un fichier public n'a pas besoin d'adresse signée
        parsed.pathname = pathname;
        if (!(await authorizeRead(parsed, who))) { results[pathname] = { error: 'forbidden' }; continue; }
        var exp = now() + SIGN_TTL_AUTH_MS;
        var s = await blob.sign({ store: parsed.store, pathname: pathname, validUntil: exp });
        results[pathname] = { url: s.url, expiresAt: exp };
      }
      return send(res, 200, { results: results });
    } catch (e) { return fail(res, e, who); }
  }

  /* ── Lecture par adresse stable : GET /api/blob/file?p=<chemin> → redirection vers une adresse signée de 5 minutes ──
     Sert aux balises <img>/<video> qui ne peuvent pas envoyer d'en-tête Authorization : seuls les médias ASCA PUBLIÉS (trois conditions)
     sont lisibles ainsi par un visiteur ; tout le reste exige la voie POST /api/blob/sign avec le jeton du compte. */
  async function file(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method' });
    var pathname = '';
    try { pathname = new URL(req.url || '', 'http://x').searchParams.get('p') || ''; } catch (e) { pathname = ''; }
    var parsed = policy.parsePath(pathname);
    if (!parsed.ok || parsed.store !== 'private') return send(res, 404, { error: 'not-found' });
    parsed.pathname = pathname;
    try {
      var who = await identify(req, res, false); if (!who) return;
      var grant = await authorizeRead(parsed, who);
      if (!grant) return send(res, 403, { error: 'forbidden' });
      var s = await blob.sign({ store: parsed.store, pathname: pathname, validUntil: now() + SIGN_TTL_ANON_MS });
      res.statusCode = 302; res.setHeader('Location', s.url);
      // Média publié demandé SANS compte : réponse identique pour tout visiteur → partagée FILE_CDN_TTL_S secondes par le cache du CDN
      // (une lecture Firestore par média et par minute au lieu d'une par visiteur). Toute autre réponse reste privée ; un refus n'est jamais mis en cache.
      res.setHeader('Cache-Control', who.anonymous && grant === 'public'
        ? 'public, max-age=' + FILE_BROWSER_TTL_S + ', s-maxage=' + FILE_CDN_TTL_S
        : 'private, max-age=' + FILE_BROWSER_TTL_S);
      res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
      res.end();
    } catch (e) { return fail(res, e, who); }
  }

  /* ── Suppression ── */
  async function remove(req, res) {
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    var body = await readBody(req);
    if (!body || !Array.isArray(body.paths) || !body.paths.length || body.paths.length > MAX_PATHS) return send(res, 400, { error: 'bad-request' });
    try {
      var who = await identify(req, res, true); if (!who) return;
      var results = {}, seen = {};
      for (var i = 0; i < body.paths.length; i++) {
        var pathname = body.paths[i];
        if (typeof pathname !== 'string' || seen[pathname]) continue;
        seen[pathname] = true;
        var parsed = policy.parsePath(pathname);
        if (!parsed.ok) { results[pathname] = { error: 'invalid' }; continue; }
        var facts = await auth.loadFacts(fs, who, wantsFor(parsed, 'delete'));
        var ctx = {};
        if (parsed.area.needsMediaDoc && !policy.can('delete', parsed, facts, {})) {
          // Surveillant : la suppression dépend de la fiche (jamais un média publié) ; fiche absente → nettoyage d'un fichier tout juste envoyé
          // (Firestore répond « refusé » aussi bien pour une fiche absente que pour une fiche d'un autre cycle : dans les deux cas
          //  seule la fenêtre de nettoyage ci-dessous peut autoriser la suppression, et le chemin impose déjà le cycle du surveillant.)
          var media = null;
          try { media = await fs.getDoc('asca-media/' + parsed.params.mediaId, who.token); } catch (e) { if (e && e.code === 'unavailable') throw e; }
          if (media) ctx.media = media;
          else {
            var h = await blob.head({ store: parsed.store, pathname: pathname });
            ctx.orphanOk = !!h && (now() - h.uploadedAt) < ORPHAN_WINDOW_MS;
          }
        }
        if (!policy.can('delete', parsed, facts, ctx)) { results[pathname] = { error: 'forbidden' }; continue; }
        await blob.del({ store: parsed.store, pathname: pathname });
        results[pathname] = { ok: true };
      }
      return send(res, 200, { results: results });
    } catch (e) { return fail(res, e, who); }
  }

  return { upload: upload, sign: sign, remove: remove, file: file };
}

module.exports = { createHandlers: createHandlers, send: send, _const: { UPLOAD_TOKEN_TTL_MS: UPLOAD_TOKEN_TTL_MS, SIGN_TTL_AUTH_MS: SIGN_TTL_AUTH_MS, SIGN_TTL_ANON_MS: SIGN_TTL_ANON_MS, FILE_BROWSER_TTL_S: FILE_BROWSER_TTL_S, FILE_CDN_TTL_S: FILE_CDN_TTL_S, ORPHAN_WINDOW_MS: ORPHAN_WINDOW_MS, MAX_PATHS: MAX_PATHS } };
