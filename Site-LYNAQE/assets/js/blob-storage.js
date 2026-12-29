/* ═══════════════════════════════════════════════════════════════════════════
   LYNAQE — Module client unique de stockage de fichiers (Vercel Blob)
   Remplace Firebase Storage pour les huit points d'entrée du site. Aucun jeton Vercel permanent n'existe dans le navigateur :
     • envoi    : le navigateur demande à /api/blob/upload une adresse d'envoi limitée à CE chemin, CE type et CETTE taille (le serveur
                  vérifie le compte Firebase et son profil Firestore), puis envoie le fichier directement à Vercel Blob ;
     • lecture  : fichiers PUBLICS = adresse durable enregistrée telle quelle ; fichiers PRIVÉS (albums, médias ASCA, pièces des
                  exercices) = adresse signée temporaire demandée à /api/blob/sign à chaque affichage (jamais enregistrée) ;
     • suppression : /api/blob/delete (mêmes droits que l'envoi).
   Ce qui est enregistré dans Firestore reste un champ « url » et/ou « path » comme avant :
     public → l'adresse https renvoyée par Vercel Blob ; privé → une adresse stable https://…/api/blob/file?p=<chemin>
     (elle ne donne accès à rien par elle-même : l'accès est toujours revérifié par le serveur).
   Le module est aussi chargeable par Node (tests) : module.exports.
═══════════════════════════════════════════════════════════════════════════ */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LynBlob = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
  'use strict';

  var PRIVATE_AREAS = ['albums', 'asca-media', 'exercices'];                 // même liste que api/_lib/policy.js (testé)
  var CANON = 'https://www.lynaqekaffrine.com/api/blob/file?p=';             // adresse stable des fichiers privés (identifiant ; l'accès est revérifié)
  var MULTIPART_FROM = 8 * 1024 * 1024;
  var SIGN_BATCH = 30;
  var SAFETY_MS = 45 * 1000;                                                 // une adresse signée est renouvelée 45 s avant son expiration

  var state = { cache: {}, inflight: {}, transport: null };

  /* ── Noms et chemins ── */
  function safeName(name, max) {
    var s = String(name || 'fichier').normalize ? String(name || 'fichier').normalize('NFD').replace(/[\u0300-\u036f]/g, '') : String(name || 'fichier');
    s = s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(-(max || 80));
    return s || 'fichier';
  }
  function safeSegment(s) { return safeName(s, 60).replace(/^\.+$/, 'x'); }
  function areaOf(path) { return String(path || '').split('/')[0]; }
  function isPrivatePath(path) { return PRIVATE_AREAS.indexOf(areaOf(path)) >= 0; }
  function canonicalUrl(path) { return CANON + encodeURIComponent(path); }
  /** Chemin (pathname) d'une référence : chemin brut, adresse stable privée, ou adresse Vercel Blob. '' si aucune. */
  function pathOf(ref) {
    ref = String(ref || '');
    if (!ref) return '';
    if (ref.indexOf(CANON) === 0 || /\/api\/blob\/file\?p=/.test(ref)) { try { return decodeURIComponent(ref.split('?p=')[1].split('&')[0]); } catch (e) { return ''; } }
    if (/^https:\/\/[a-z0-9-]+\.(public|private)\.blob\.vercel-storage\.com\//i.test(ref)) { try { return decodeURIComponent(new URL(ref).pathname.replace(/^\//, '')); } catch (e) { return ''; } }
    if (/^(https?:|data:|blob:|javascript:|\/|\.)/i.test(ref)) return '';
    return ref;
  }
  function isPrivateRef(ref) { var p = pathOf(ref); return !!p && isPrivatePath(p) && (String(ref).indexOf('http') !== 0 || /\/api\/blob\/file\?p=/.test(ref)); }

  /* ── Retour arrière : le code Firebase Storage d'origine reste présent et se réactive explicitement (jamais par défaut) ── */
  function legacy() {
    try { return root.LYNAQE_STORAGE_BACKEND === 'firebase' || (typeof ASCA_EMULATOR !== 'undefined' && ASCA_EMULATOR && /[?&]storage=firebase/.test(root.location.search)); } catch (e) { return false; }
  }

  /* ── Erreurs lisibles ── */
  function err(code, message, status) { var e = new Error(message); e.code = code; e.status = status; return e; }
  function explain(status, body) {
    var c = body && body.error;
    if (status === 401) return err('blob/login', 'Votre session a expiré : reconnectez-vous puis réessayez.', status);
    if (status === 403) return err('blob/forbidden', 'Envoi refusé : droits insuffisants pour ce compte.', status);
    if (status === 400) return err('blob/refused', c === 'refused' && body.reason ? 'Fichier refusé : ' + body.reason + '.' : 'Fichier refusé (type, taille ou emplacement non autorisé).', status);
    if (status === 503) return err('blob/unavailable', c === 'store-not-configured' ? 'Le stockage de fichiers n’est pas encore configuré sur le serveur. Collez à la place l’adresse (https://…) du fichier.' : 'Le stockage de fichiers est momentanément indisponible. Réessayez dans un instant.', status);
    return err('blob/error', 'Le stockage de fichiers a répondu par une erreur (' + status + ').', status);
  }

  async function idToken() {
    try { var u = root.firebase && root.firebase.auth().currentUser; return u ? await u.getIdToken() : ''; } catch (e) { return ''; }
  }
  async function post(name, body, token) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    var res;
    try { res = await root.fetch('/api/blob/' + name, { method: 'POST', headers: headers, body: JSON.stringify(body), cache: 'no-store' }); }
    catch (e) { throw err('blob/network', 'Connexion impossible : vérifiez votre accès Internet puis réessayez.', 0); }
    var json = null; try { json = await res.json(); } catch (e) { json = null; }
    if (!res.ok) throw explain(res.status, json);
    return json;
  }

  /* ── Transport d'envoi (remplaçable dans les tests) : SDK officiel @vercel/blob/client, empaqueté dans vendor/vercel-blob-client.js ── */
  /* Flux « presigned » : le SDK demande lui-même à /api/blob/upload (handleUploadUrl, avec l'en-tête Authorization fourni) une adresse
     d'envoi limitée à ce chemin, ce type et cette taille, puis envoie le fichier directement au magasin. */
  state.transport = {
    upload: function (pathname, file, o) {
      if (!root.VercelBlobClient || !root.VercelBlobClient.uploadPresigned) return Promise.reject(err('blob/sdk', 'Le module d’envoi de fichiers n’est pas chargé.', 0));
      return root.VercelBlobClient.uploadPresigned(pathname, file, o);
    }
  };

  /**
   * Envoie un fichier. `pathname` suit le dossier de la zone (ex. militaire/photos/<id>/<nom>) ; le serveur ajoute un suffixe aléatoire.
   * Retourne { url, path, name, size, contentType, access } : `path` est le chemin FINAL à conserver (suppression, adresse signée).
   */
  async function upload(file, pathname, opts) {
    opts = opts || {};
    if (!file || !pathname) throw err('blob/bad-request', 'Fichier ou emplacement manquant.', 0);
    var token = await idToken();
    if (!token) throw err('blob/login', 'Connexion requise : reconnectez-vous puis réessayez.', 401);
    var ct = file.type || 'application/octet-stream', multipart = file.size > MULTIPART_FROM;
    var clientPayload = JSON.stringify({ contentType: ct, size: file.size });
    var priv = isPrivatePath(pathname), r;
    try {
      r = await state.transport.upload(pathname, file, {
        access: priv ? 'private' : 'public', contentType: ct, multipart: multipart, onUploadProgress: opts.onProgress,
        handleUploadUrl: '/api/blob/upload', clientPayload: clientPayload, headers: { Authorization: 'Bearer ' + token }
      });
    } catch (e) {
      // Le SDK ne transmet pas le code de réponse du serveur : on le retrouve par une demande d'autorisation (aucun fichier envoyé)
      // afin d'afficher le vrai motif (droits, fichier refusé, stockage non configuré…).
      var why = null;
      if (e && /presigned/i.test(String(e.message || ''))) {
        try { await post('upload', { type: 'blob.generate-presigned-url', payload: { pathname: pathname, clientPayload: clientPayload, multipart: multipart } }, token); }
        catch (e2) { why = e2; }
      }
      if (why) throw why;
      throw err((e && e.code) || 'blob/upload', 'L’envoi du fichier a échoué (' + ((e && e.message) || 'erreur réseau') + ').', 0);
    }
    // Un fichier d'une zone PUBLIQUE ne doit jamais se retrouver dans le magasin privé (son adresse enregistrée serait illisible pour les visiteurs).
    if (!priv && r && /^https:\/\/[a-z0-9-]+\.private\.blob\.vercel-storage\.com\//i.test(String(r.url || ''))) throw err('blob/store-mismatch', 'Le fichier a été envoyé dans le mauvais espace de stockage : envoi annulé, contactez l’administrateur.', 0);
    var finalPath = r.pathname || pathname;
    return { url: priv ? canonicalUrl(finalPath) : r.url, path: finalPath, name: file.name, size: file.size, contentType: ct, access: priv ? 'private' : 'public' };
  }

  /** Supprime des fichiers (chemins ou adresses). Ne lève jamais d'erreur : { ok: [chemins], failed: [chemins] }. */
  async function remove(refs) {
    var paths = [].concat(refs || []).map(pathOf).filter(Boolean), out = { ok: [], failed: [] };
    if (!paths.length) return out;
    var token = await idToken();
    if (!token) { out.failed = paths; return out; }
    for (var i = 0; i < paths.length; i += SIGN_BATCH) {
      var chunk = paths.slice(i, i + SIGN_BATCH);
      try {
        var r = await post('delete', { paths: chunk }, token);
        chunk.forEach(function (p) { ((r.results && r.results[p] && r.results[p].ok) ? out.ok : out.failed).push(p); });
      } catch (e) { out.failed = out.failed.concat(chunk); }
    }
    return out;
  }

  /* ── Lecture : adresses signées (privé) avec mémoire jusqu'à expiration ── */
  function fresh(path) { var c = state.cache[path]; return c && c.exp - SAFETY_MS > Date.now() ? c.url : ''; }
  function signChunk(chunk, token) {
    var key = chunk.join('|');
    if (!state.inflight[key]) state.inflight[key] = post('sign', { paths: chunk }, token).finally(function () { delete state.inflight[key]; });
    return state.inflight[key];
  }
  async function signMany(refs) {
    var paths = [], seen = {};
    [].concat(refs || []).forEach(function (r) { var p = pathOf(r); if (p && isPrivatePath(p) && !seen[p] && !fresh(p)) { seen[p] = 1; paths.push(p); } });
    if (paths.length) {
      var token = await idToken();
      for (var i = 0; i < paths.length; i += SIGN_BATCH) {
        var chunk = paths.slice(i, i + SIGN_BATCH);
        try {
          var r = await signChunk(chunk, token);
          chunk.forEach(function (p) { var x = r.results && r.results[p]; if (x && x.url) state.cache[p] = { url: x.url, exp: x.expiresAt || Date.now() + 60000 }; });
        } catch (e) { /* les adresses manquantes restent vides : l'appelant affiche un repli */ }
      }
    }
    var out = {};
    [].concat(refs || []).forEach(function (r) { var p = pathOf(r); out[r] = p && isPrivatePath(p) ? fresh(p) : (typeof r === 'string' && /^https?:|^assets\//i.test(r) ? r : ''); });
    return out;
  }
  /** Adresse utilisable pour afficher/ouvrir le fichier : signée si privé, inchangée si publique ; '' si refusée. */
  async function signed(ref) { var m = await signMany([ref]); return m[ref] || ''; }
  function forget() { state.cache = {}; }

  /** Gabarit : attribut d'image/média. Privé → data-blob-src (rempli par hydrate) ; sinon src normal. */
  function attr(ref, esc) {
    esc = esc || function (s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); };
    return isPrivateRef(ref) ? ' data-blob-src="' + esc(ref) + '"' : ' src="' + esc(ref) + '"';
  }
  function attrHref(ref, esc) {
    esc = esc || function (s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); };
    return isPrivateRef(ref) ? ' data-blob-href="' + esc(ref) + '"' : ' href="' + esc(ref) + '"';
  }
  /** Adresse d'AFFICHAGE d'un fichier privé destiné aux visiteurs (médias ASCA publiés) : l'adresse stable du site, sur la même origine
      que la page (y compris en préproduction). Tout autre fichier garde son adresse. Le serveur revérifie les trois conditions à chaque lecture. */
  function display(ref) { return isPrivateRef(ref) ? '/api/blob/file?p=' + encodeURIComponent(pathOf(ref)) : ref; }
  /** Renseigne src/href des éléments [data-blob-src] / [data-blob-href] sous `rootEl`. Un refus laisse l'élément vide (repli visuel). */
  async function hydrate(rootEl) {
    var doc = root.document; rootEl = rootEl || (doc && doc.body); if (!rootEl) return;
    var els = [].slice.call(rootEl.querySelectorAll('[data-blob-src],[data-blob-href]'));
    if (!els.length) return;
    var refs = els.map(function (e) { return e.getAttribute('data-blob-src') || e.getAttribute('data-blob-href'); });
    var m = await signMany(refs);
    els.forEach(function (e, i) {
      var u = m[refs[i]], isSrc = e.hasAttribute('data-blob-src');
      e.removeAttribute(isSrc ? 'data-blob-src' : 'data-blob-href');
      if (u) { e.setAttribute(isSrc ? 'src' : 'href', u); if (isSrc && e.load && /^(VIDEO|AUDIO)$/.test(e.tagName)) e.load(); }
      else { e.setAttribute('data-blob-denied', '1'); if (e.dispatchEvent && root.Event) e.dispatchEvent(new root.Event('error')); }
    });
  }

  return {
    PRIVATE_AREAS: PRIVATE_AREAS, CANON: CANON, state: state,
    safeName: safeName, safeSegment: safeSegment, isPrivatePath: isPrivatePath, canonicalUrl: canonicalUrl, pathOf: pathOf, isPrivateRef: isPrivateRef,
    legacy: legacy, upload: upload, remove: remove, signed: signed, signMany: signMany, forget: forget, attr: attr, attrHref: attrHref, display: display, hydrate: hydrate
  };
});
