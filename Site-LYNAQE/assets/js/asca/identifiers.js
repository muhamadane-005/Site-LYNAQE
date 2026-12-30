/* ═══════════════════════════════════════════
   ASCA — Identifiants scolaires, e-mails techniques, mots de passe, import CSV (module pur, testable sous Node)

   CONVENTION D'E-MAIL TECHNIQUE
   Firebase Authentication identifie par e-mail. Un identifiant scolaire (ex. matricule « LYN-2026-0001 »)
   est transformé en e-mail technique : « lyn-2026-0001@asca.lynaqe.sn ».
   - Un identifiant contenant « @ » est pris tel quel (adresse réelle).
   - Le domaine est configurable (EMAIL_DOMAIN). ATTENTION : ces adresses ne reçoivent pas de courrier : la
     réinitialisation de mot de passe par e-mail est donc impossible pour les comptes techniques ; elle se
     fait par un administrateur (voir docs/asca/ARCHITECTURE.md).
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./permissions.js'));
  else { root.ASCA = root.ASCA || {}; root.ASCA.Identifiers = factory(root.ASCA.Permissions); }
}(typeof self !== 'undefined' ? self : this, function (Perm) {

  var EMAIL_DOMAIN = 'asca.lynaqe.sn';
  var CYCLES = ['college', 'lycee'];
  var CYCLE_LABEL = { college: 'Collège', lycee: 'Lycée' };

  /** Identifiant normalisé : minuscules, sans accents, [a-z0-9._-], 40 caractères max. Vide si inutilisable. */
  function normalizeId(s) {
    var t = String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    t = t.replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').replace(/\.{2,}/g, '.').replace(/^[._-]+|[._-]+$/g, '');
    return t.slice(0, 40);
  }

  var EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

  /** Identifiant scolaire OU e-mail → e-mail de connexion ; null si inutilisable. */
  function identifierToEmail(input, domain) {
    var raw = String(input == null ? '' : input).trim().toLowerCase();
    if (!raw) return null;
    if (raw.indexOf('@') >= 0) return EMAIL_RE.test(raw) ? raw : null;
    var id = normalizeId(raw);
    return id ? id + '@' + (domain || EMAIL_DOMAIN) : null;
  }

  function isTechnicalEmail(email, domain) {
    return String(email || '').toLowerCase().slice(-(('@' + (domain || EMAIL_DOMAIN)).length)) === '@' + (domain || EMAIL_DOMAIN);
  }

  /** Mot de passe initial aléatoire (crypto), sans caractères ambigus ; garantit majuscule, minuscule, chiffre. */
  function generatePassword(len) {
    len = Math.max(10, len || 12);
    var U = 'ABCDEFGHJKMNPQRSTUVWXYZ', L = 'abcdefghijkmnpqrstuvwxyz', D = '23456789', ALL = U + L + D;
    var buf = new Uint32Array(len); globalThis.crypto.getRandomValues(buf);
    var pick = function (set, i) { return set.charAt(buf[i] % set.length); };
    var out = [pick(U, 0), pick(L, 1), pick(D, 2)];
    for (var i = 3; i < len; i++) out.push(pick(ALL, i));
    // mélange déterministe à partir de valeurs aléatoires indépendantes
    var sh = new Uint32Array(len); globalThis.crypto.getRandomValues(sh);
    for (var j = len - 1; j > 0; j--) { var k = sh[j] % (j + 1); var t = out[j]; out[j] = out[k]; out[k] = t; }
    return out.join('');
  }

  /* ───────── CSV ───────── */
  function splitLine(line, delim) {
    var cells = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === delim) { cells.push(cur); cur = ''; }
      else cur += ch;
    }
    cells.push(cur);
    return cells.map(function (c) { return c.trim(); });
  }

  var HEADER_ALIASES = {
    identifiant: ['identifiant', 'matricule', 'id', 'login'], nom: ['nom', 'nom complet', 'name'],
    role: ['role', 'rôle'], cycle: ['cycle'], classe: ['classe', 'class']
  };
  var ROLE_ALIASES = {
    'admin_asca': 'admin_asca', 'administrateur asca': 'admin_asca', 'surveillant': 'surveillant',
    'admin_classe': 'admin_classe', 'administrateur de classe': 'admin_classe', 'eleve': 'eleve', 'élève': 'eleve',
    'directeur_etudes': 'directeur_etudes', 'directeur des études': 'directeur_etudes', 'colonel': 'colonel',
    'encadrement': 'encadrement', 'encadrement militaire': 'encadrement'
  };
  var CYCLE_ALIASES = { college: 'college', 'collège': 'college', lycee: 'lycee', 'lycée': 'lycee' };

  /**
   * Analyse un CSV d'utilisateurs (séparateur « , » ou « ; », première ligne = en-têtes).
   * Colonnes : identifiant, nom, role (obligatoires) ; cycle, classe (optionnelles).
   * Retourne { rows: [{ line, id, email, nom, role, cycle, classe }], errors: [{ line, message }] }.
   * Un doublon DANS le fichier est signalé ; les doublons avec l'existant se vérifient via findDuplicates().
   */
  function parseUsersCsv(text, domain) {
    var out = { rows: [], errors: [] };
    var lines = String(text == null ? '' : text).replace(/^﻿/, '').split(/\r?\n/).filter(function (l) { return l.trim().length; });
    if (lines.length < 2) { out.errors.push({ line: 0, message: 'Le fichier doit contenir une ligne d’en-têtes et au moins un utilisateur.' }); return out; }
    var delim = (lines[0].split(';').length > lines[0].split(',').length) ? ';' : ',';
    var head = splitLine(lines[0], delim).map(function (h) { return h.toLowerCase(); });
    var idx = {};
    Object.keys(HEADER_ALIASES).forEach(function (k) {
      for (var i = 0; i < head.length; i++) if (HEADER_ALIASES[k].indexOf(head[i]) >= 0) { idx[k] = i; break; }
    });
    ['identifiant', 'nom', 'role'].forEach(function (k) { if (idx[k] === undefined) out.errors.push({ line: 1, message: 'Colonne obligatoire manquante : « ' + k + ' ».' }); });
    if (out.errors.length) return out;

    var seen = {};
    for (var n = 1; n < lines.length; n++) {
      var c = splitLine(lines[n], delim), line = n + 1;
      var rawId = c[idx.identifiant] || '', nom = c[idx.nom] || '', roleRaw = (c[idx.role] || '').toLowerCase();
      var cycleRaw = idx.cycle !== undefined ? (c[idx.cycle] || '').toLowerCase() : '';
      var email = identifierToEmail(rawId, domain), role = ROLE_ALIASES[roleRaw];
      var cycle = cycleRaw ? CYCLE_ALIASES[cycleRaw] : '';
      var err = null;
      if (!email) err = 'Identifiant invalide ou vide.';
      else if (!nom) err = 'Nom manquant.';
      else if (!role || !Perm.isKnownRole(role)) err = 'Rôle inconnu : « ' + (c[idx.role] || '') + ' ».';
      else if (cycleRaw && !cycle) err = 'Cycle inconnu : « ' + c[idx.cycle] + ' » (collège ou lycée).';
      else if ((role === 'surveillant' || role === 'admin_classe' || role === 'eleve') && !cycle) err = 'Le cycle est obligatoire pour ce rôle.';
      else if (seen[email]) err = 'Doublon dans le fichier (ligne ' + seen[email] + ').';
      if (err) { out.errors.push({ line: line, message: err }); continue; }
      seen[email] = line;
      out.rows.push({ line: line, id: normalizeId(rawId) || email, email: email, nom: nom, role: role, cycle: cycle || null, classe: idx.classe !== undefined ? (c[idx.classe] || '') : '' });
    }
    return out;
  }

  /** Sépare les lignes en { nouveaux, doublons } selon les e-mails déjà existants. */
  function findDuplicates(rows, existingEmails) {
    var have = {}; (existingEmails || []).forEach(function (e) { have[String(e).toLowerCase()] = true; });
    var res = { nouveaux: [], doublons: [] };
    rows.forEach(function (r) { (have[r.email] ? res.doublons : res.nouveaux).push(r); });
    return res;
  }

  return {
    EMAIL_DOMAIN: EMAIL_DOMAIN, CYCLES: CYCLES, CYCLE_LABEL: CYCLE_LABEL, normalizeId: normalizeId,
    identifierToEmail: identifierToEmail, isTechnicalEmail: isTechnicalEmail, generatePassword: generatePassword,
    parseUsersCsv: parseUsersCsv, findDuplicates: findDuplicates
  };
}));
