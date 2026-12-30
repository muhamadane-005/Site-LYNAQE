/* ═══════════════════════════════════════════════════════════════════════════
   ADMINISTRATION — Champs « photo » harmonisés (adresse + fichier)
   Même présentation et même fonctionnement que les champs photo de la page Militaire (militaire-admin.js) :
     ligne 1 : adresse de l'image (https://… ou assets/img/…) ;
     ligne 2 : bouton « Choisir un fichier » + nom du fichier choisi.
   Les deux méthodes coexistent : si un fichier est choisi, il est téléversé dans Vercel Blob (magasin public, via LynBlob) et l'adresse
   obtenue est enregistrée dans le champ habituel (aucune donnée ni structure nouvelle) ; sinon l'adresse saisie est utilisée telle quelle.
   Le téléversement réutilise milaUpload() (militaire-admin.js : réduction de l'image, limites, message clair si le stockage est
   indisponible). Les fichiers vont dans militaire/photos/<id>/ (Super Admin et Administration, comme les règles Storage d'origine).
═══════════════════════════════════════════════════════════════════════════ */

var PF = { busy: false };

/** Champ photo : l'id de l'entrée d'adresse reste celui du formulaire d'origine ; le fichier se nomme <id>-file. */
function pfPhotoField(id, label, placeholder, hint) {
  return '<div class="pf-fg"><label for="' + id + '">' + label + '</label>' +
    '<input id="' + id + '" type="text" maxlength="1000" placeholder="' + escHtml(placeholder || 'https://… ou assets/img/…') + '">' +
    '<div class="mila-file"><input id="' + id + '-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="Téléverser une image"></div>' +
    '<div class="mila-hint">' + (hint ? hint + ' ' : '') + 'Collez une adresse (https://…) ou un chemin du site (assets/img/…), ou choisissez un fichier : le fichier choisi remplace l’adresse saisie. ' +
    'Le fichier est envoyé au stockage du site (images JPEG, PNG, WebP ou GIF).</div></div>';
}

/** Adresse acceptée : https://, http://, assets/ ou /assets/ (même règle que la page Militaire, jamais javascript: ni data:). */
function pfUrlOk(u) {
  u = String(u || '').trim();
  return /^(https:\/\/|http:\/\/|assets\/|\.\/assets\/|\/assets\/)/i.test(u);
}

function pfFile(id) { var e = document.getElementById(id + '-file'); return e && e.files && e.files[0] ? e.files[0] : null; }
function pfHasPhoto(id) { return !!(gv(id) || pfFile(id)); }

/**
 * Résout la valeur du champ photo : { ok, url, path }.
 *  - fichier choisi → téléversé (url = adresse de téléchargement, path = chemin Storage à supprimer en cas d'échec ultérieur) ;
 *  - sinon l'adresse saisie (contrôlée) ou '' si le champ est vide.
 * En cas d'erreur, un message est affiché et ok vaut false : rien n'est enregistré.
 */
async function pfPhotoResolve(id, prefix) {
  var f = pfFile(id), typed = gv(id);
  if (!f) {
    if (typed && !pfUrlOk(typed)) { toast2('L’adresse de l’image doit commencer par https:// ou assets/', 'var(--red)', 'fa-circle-xmark'); return { ok: false, url: '', path: '' }; }
    return { ok: true, url: typed, path: '' };
  }
  if (typeof milaUpload !== 'function') { toast2('Téléversement indisponible : saisissez une adresse', 'var(--red)', 'fa-circle-xmark'); return { ok: false, url: '', path: '' }; }
  try {
    toast2('Envoi de l’image…', null, 'fa-hourglass-half');
    var docId = (prefix || 'site') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var up = await milaUpload(f, 'photos', docId);
    return { ok: true, url: up.url, path: up.path };
  } catch (e) {
    toast2(((e && e.message) || 'Téléversement impossible'), 'var(--red)', 'fa-circle-xmark');
    return { ok: false, url: '', path: '' };
  }
}

/** Supprime de Storage un fichier téléversé mais finalement non enregistré (échec Firestore). */
function pfDiscard(path) { if (path && typeof milaDropFiles === 'function') milaDropFiles([path]); }
