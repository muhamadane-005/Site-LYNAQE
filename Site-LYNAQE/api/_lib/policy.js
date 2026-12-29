/* ═══════════════════════════════════════════════════════════════════════════
   LYNAQE — Table de politiques de stockage (Vercel Blob)
   Module PUR (aucune entrée/sortie, aucune dépendance) : il décrit, pour chaque zone de fichiers, le magasin concerné, la forme
   du chemin, les types et tailles acceptés, et QUI peut écrire / supprimer / lire. Il reproduit fidèlement `storage.rules`
   (Firebase Storage) afin qu'aucun droit ne soit étendu ni retiré par la migration. Chaque décision est testée
   (tests/blob/policy.test.js).

   Les « faits » (facts) décrivent la personne connectée ; ils sont lus dans Firestore par le serveur (auth.js), jamais envoyés
   par le navigateur :
     facts.uid                        identifiant du compte Firebase
     facts.user                       users/{uid}                  ({ role, actif, orgs })   | null
     facts.student                    students/{uid}               ({ actif })                | null
     facts.asca                       asca-users/{uid}             ({ role, actif, cycle })   | null
     facts.vsMembre(org)              vs-membres/{org}__{uid}      ({ niveau, statut })       | null   (fonction)
═══════════════════════════════════════════════════════════════════════════ */
'use strict';

var MB = 1024 * 1024;

var IMG4 = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
var IMG3 = ['image/jpeg', 'image/png', 'image/webp'];
var AUDIO = ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'];
var DOCS_MIL = ['application/pdf', 'text/plain'];
var VIDEO = ['video/mp4', 'video/webm', 'video/quicktime'];
var DOCS_EXO = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].concat(IMG4);

/** Forme d'un segment de chemin : lettres, chiffres, point, tiret, tiret bas. Jamais « . » ni « .. », jamais de / ni d'espace. */
var SEGMENT = /^[A-Za-z0-9._-]{1,160}$/;
var PATH_MAX = 260;   // la fiche Firestore limite storagePath à 300 caractères ; le suffixe aléatoire ajouté par Blob en consomme une partie

function sessionOk(f) { return !!(f && f.user && f.user.actif !== false); }
function roleIs(f, r) { return sessionOk(f) && f.user.role === r; }
function roleIn(f, rs) { return sessionOk(f) && rs.indexOf(f.user.role) >= 0; }
function arr(v) { return Array.isArray(v) ? v : []; }

/* ── Décisions par zone (reprennent storage.rules ligne à ligne) ── */
function ascaProfileOk(f) { return sessionOk(f) && !!f.asca && f.asca.actif === true; }
function ascaAdminOk(f) { return (ascaProfileOk(f) && f.asca.role === 'admin_asca') || roleIs(f, 'superadmin'); }
function ascaSurveillantOf(f, cycle) { return ascaProfileOk(f) && f.asca.role === 'surveillant' && f.asca.cycle === cycle; }
function vsWriter(f, org) {
  if (!sessionOk(f)) return false;
  if (f.user.role === 'vie_scolaire') return arr(f.user.orgs).indexOf(org) >= 0;
  if (f.user.role === 'eleve') { var m = typeof f.vsMembre === 'function' ? f.vsMembre(org) : null; return !!m && m.niveau === 'president' && m.statut === 'actif'; }
  return false;
}

/**
 * Zones. `shape` = noms des segments du chemin (le dernier est toujours le fichier).
 * `types(params, contentType)` → { max } si le type est accepté pour cette zone, sinon null (taille maximale en octets, EXCLUE).
 */
var AREAS = {
  militaire: {
    store: 'public', shape: ['rubrique', 'docId', 'file'],
    valid: function (p) { return ['chants', 'valeurs', 'evenements', 'photos', 'corps'].indexOf(p.rubrique) >= 0; },
    types: function (p, ct) {
      if (IMG4.indexOf(ct) >= 0) return { max: 8 * MB };
      if (p.rubrique === 'chants' && AUDIO.indexOf(ct) >= 0) return { max: 20 * MB };
      if (p.rubrique === 'chants' && DOCS_MIL.indexOf(ct) >= 0) return { max: 10 * MB };
      return null;
    },
    allTypes: function (p) { return IMG4.concat(p.rubrique === 'chants' ? AUDIO.concat(DOCS_MIL) : []); },
    write: function (f) { return roleIn(f, ['superadmin', 'administration']); },
    del: function (f) { return roleIn(f, ['superadmin', 'administration']); }
  },
  'asca-presentation': {
    store: 'public', shape: ['imageId', 'file'],
    valid: function () { return true; },
    types: function (p, ct) { return IMG4.indexOf(ct) >= 0 ? { max: 8 * MB } : null; },
    allTypes: function () { return IMG4; },
    write: function (f) { return roleIs(f, 'asca_contenu'); },
    del: function (f) { return roleIs(f, 'asca_contenu'); }
  },
  vs: {
    store: 'public', shape: ['org', 'docId', 'file'],
    valid: function (p) { return p.org === 'gosco' || p.org === 'asco'; },
    types: function (p, ct) { return IMG3.indexOf(ct) >= 0 ? { max: 5 * MB } : null; },
    allTypes: function () { return IMG3; },
    write: function (f, p) { return vsWriter(f, p.org); },
    del: function (f, p) { return vsWriter(f, p.org); }
  },
  albums: {
    store: 'private', shape: ['album', 'file'],
    valid: function () { return true; },
    types: function (p, ct) { return IMG4.indexOf(ct) >= 0 ? { max: 12 * MB } : null; },
    allTypes: function () { return IMG4; },
    write: function (f) { return roleIn(f, ['superadmin', 'galerie']); },
    del: function (f) { return roleIn(f, ['superadmin', 'galerie']); },
    // Lecture : administrateurs (superadmin, galerie, lecon — liste de storage.rules) ou élève actif (users.role « eleve » ET students.actif)
    read: function (f) {
      if (roleIn(f, ['superadmin', 'galerie', 'lecon'])) return true;
      return roleIs(f, 'eleve') && !!f.student && f.student.actif === true;
    }
  },
  'asca-media': {
    store: 'private', shape: ['cycle', 'mediaId', 'file'],
    valid: function (p) { return ['college', 'lycee', 'all'].indexOf(p.cycle) >= 0; },
    types: function (p, ct) { return (IMG4.indexOf(ct) >= 0 || VIDEO.indexOf(ct) >= 0) ? { max: 25 * MB } : null; },
    allTypes: function () { return IMG4.concat(VIDEO); },
    write: function (f, p) { return ascaAdminOk(f) || ascaSurveillantOf(f, p.cycle); },
    // Lecture SANS fiche : personnel ASCA seulement (administrateur ASCA, Super Admin, surveillant du cycle), comme storage.rules qui leur
    // ouvre tout le dossier du cycle. Membres et visiteurs : la fiche Firestore décide (validée / publiée), voir handlers.authorizeRead.
    read: function (f, p) { return ascaAdminOk(f) || ascaSurveillantOf(f, p.cycle); },
    // Suppression : administrateur ASCA toujours ; surveillant du cycle tant que la fiche n'est pas publiée (ou si elle n'existe pas : voir `orphan`)
    del: function (f, p, ctx) {
      if (ascaAdminOk(f)) return true;
      if (!ascaSurveillantOf(f, p.cycle)) return false;
      if (ctx && ctx.media) return ctx.media.published === false;                 // fiche lisible : jamais un média publié
      return !!(ctx && ctx.orphanOk);                                             // fiche absente : seulement un fichier venant d'être téléversé (nettoyage)
    },
    needsMediaDoc: true
  },
  exercices: {
    store: 'private', shape: ['profUid', 'exoId', 'file'],
    valid: function () { return true; },
    types: function (p, ct) { return DOCS_EXO.indexOf(ct) >= 0 ? { max: 15 * MB } : null; },
    allTypes: function () { return DOCS_EXO; },
    write: function (f, p) { return roleIs(f, 'prof') && f.uid === p.profUid; },
    del: function (f, p) { return roleIs(f, 'superadmin') || (roleIs(f, 'prof') && f.uid === p.profUid); }
  }
};

/**
 * Analyse un chemin (pathname Blob) : { ok, area, store, params } ou { ok:false, reason }.
 * La zone est le premier segment ; la forme est imposée ; aucun segment ne peut sortir de la zone.
 */
function parsePath(pathname) {
  if (typeof pathname !== 'string' || !pathname || pathname.length > PATH_MAX) return { ok: false, reason: 'chemin invalide' };
  if (pathname.charAt(0) === '/' || pathname.charAt(pathname.length - 1) === '/') return { ok: false, reason: 'chemin invalide' };
  var segs = pathname.split('/');
  var area = AREAS[segs[0]];
  if (!area || !Object.prototype.hasOwnProperty.call(AREAS, segs[0])) return { ok: false, reason: 'zone inconnue' };
  if (segs.length - 1 !== area.shape.length) return { ok: false, reason: 'forme de chemin invalide' };
  var params = {}, i;
  for (i = 0; i < area.shape.length; i++) {
    var s = segs[i + 1];
    if (!SEGMENT.test(s) || s === '.' || s === '..') return { ok: false, reason: 'segment invalide' };
    params[area.shape[i]] = s;
  }
  if (!area.valid(params)) return { ok: false, reason: 'chemin refusé' };
  return { ok: true, name: segs[0], area: area, store: area.store, params: params };
}

/** Type et taille acceptés pour un envoi : { ok, max } ou { ok:false, reason }. */
function checkUpload(parsed, contentType, size) {
  var ct = String(contentType || '').toLowerCase().split(';')[0].trim();
  var t = parsed.area.types(parsed.params, ct);
  if (!t) return { ok: false, reason: 'type de fichier refusé' };
  if (size != null) {
    if (typeof size !== 'number' || !isFinite(size) || size <= 0) return { ok: false, reason: 'taille invalide' };
    if (size >= t.max) return { ok: false, reason: 'fichier trop volumineux' };
  }
  return { ok: true, contentType: ct, max: t.max - 1 };
}

function can(op, parsed, facts, ctx) {
  var a = parsed.area, fn = op === 'write' ? a.write : op === 'delete' ? a.del : op === 'read' ? a.read : null;
  if (!fn) return false;
  return !!fn(facts, parsed.params, ctx || {});
}

module.exports = {
  AREAS: AREAS, parsePath: parsePath, checkUpload: checkUpload, can: can,
  MB: MB, PATH_MAX: PATH_MAX, SEGMENT: SEGMENT,
  _lists: { IMG4: IMG4, IMG3: IMG3, AUDIO: AUDIO, DOCS_MIL: DOCS_MIL, VIDEO: VIDEO, DOCS_EXO: DOCS_EXO }
};
