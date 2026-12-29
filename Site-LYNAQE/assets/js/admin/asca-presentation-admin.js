/* ═══════════════════════════════════════════════════════════════════════════
   SUPERADMINISTRATEUR ASCA — gestion de la page publique « Présentation »
   Panneau « Page « Présentation » » du rôle users.role = « asca_contenu » (créé par le Super Administrateur, voir accounts.js).
   Données (Firestore) :
     asca-presentation/brouillon  { contenu, updatedAt, updatedBy }              ← version en préparation (lue/écrite par ce rôle seul)
     asca-presentation/publie     { contenu, version, publieLe, publiePar }      ← version vue par les visiteurs (lecture publique)
   contenu = { titre, sections: [ { id, titre, blocs: [ { id, type, … } ] } ] }  (voir assets/js/asca/presentation-logic.js)
   Boutons : « Enregistrer les modifications » (brouillon seulement) · « Aperçu » (rendu public, rien n'est écrit) ·
   « Publier » (brouillon + version publiée, avec confirmation).
   Images : adresse (https://… ou assets/…) OU fichier téléversé dans Storage (asca-presentation/<id>/<fichier>).
   Les règles de sécurité font foi : ce fichier n'est qu'une interface.
═══════════════════════════════════════════════════════════════════════════ */

var APX = null;   // état du panneau (null = panneau fermé)
var APX_PANEL = 'asca-presentation';
var APX_COL = 'asca-presentation';

function apxP() { return window.ASCA && ASCA.Presentation; }
function apxEsc(s) { return escHtml(s); }
function apxUid() { var u = firebase.auth().currentUser; return u ? u.uid : ''; }
function apxCanEdit() { return !!(window.UAuth && UAuth.session && UAuth.session.role === 'asca_contenu'); }
function apxNew() {
  return { loading: true, error: '', draft: null, savedJson: '', pub: null, pubMeta: null, draftMeta: null, hasDraftDoc: false, busy: '', mode: 'edit', device: 'desktop',
    confirmSec: -1, confirmPub: false, confirmReset: '', open: {}, errors: [], flash: '' };
}

/* ───────── Aiguillage (appelé par panels.js) ───────── */
function buildAscaPresPanel(id) {
  if (id !== APX_PANEL) return null;
  if (!apxCanEdit()) return '<div class="p-title">Page « Présentation »</div><div class="p-alert pa-warn"><i class="fas fa-lock"></i> Ce panneau est réservé au Superadministrateur ASCA.</div>';
  return apxHtml();
}
function afterOpenAscaPresPanel(id) {
  if (id !== APX_PANEL) return;           // l'état du panneau est conservé quand on passe à « Paramètres de sécurité » : rien n'est perdu
  if (!apxCanEdit()) return;
  // Retour sur le panneau avec des modifications non enregistrées : on les garde (jamais de perte silencieuse)
  if (APX && APX.draft && !APX.loading && apxDirty()) { APX.mode = 'edit'; apxRender(); return; }
  APX = apxNew();
  apxRender();
  apxLoad();
}
/* Déconnexion ou changement de compte : l'état en mémoire est effacé. Fermeture de l'onglet avec des modifications non enregistrées : le navigateur prévient. */
document.addEventListener('uauth:session', function (e) { if (!e.detail || e.detail.role !== 'asca_contenu') APX = null; });
window.addEventListener('beforeunload', function (e) { if (APX && APX.draft && !APX.loading && apxDirty()) { e.preventDefault(); e.returnValue = ''; } });

async function apxLoad() {
  var st = APX, P = apxP();
  try {
    var snaps = await Promise.all([db.collection(APX_COL).doc('brouillon').get(), db.collection(APX_COL).doc('publie').get()]);
    if (APX !== st) return;                                    // panneau fermé ou rouvert pendant le chargement
    var b = snaps[0], p = snaps[1];
    st.pub = p.exists ? P.normalize(p.data().contenu) : null;
    st.pubMeta = p.exists ? { version: p.data().version || 0, publieLe: p.data().publieLe || null } : null;
    st.hasDraftDoc = b.exists;
    st.draftMeta = b.exists ? { updatedAt: b.data().updatedAt || null } : null;
    // Contenu de départ : le brouillon, à défaut la version publiée, à défaut le contenu d'origine du site (jamais une page vide)
    st.draft = (b.exists && P.normalize(b.data().contenu)) || (st.pub ? P.clone(st.pub) : P.origine());
    st.savedJson = JSON.stringify(P.normalize(st.draft));
    st.error = '';
  } catch (e) {
    if (APX !== st) return;
    console.error('[LYNAQE] Présentation ASCA : chargement impossible', e);
    st.error = await UAuth.explainAsync(e, 'chargement de la présentation');
    st.draft = null;
  }
  st.loading = false;
  apxRender();
}

/* ───────── État dérivé ───────── */
function apxDirty() { var P = apxP(); return !!APX.draft && JSON.stringify(P.normalize(APX.draft)) !== APX.savedJson; }
function apxEtat() { var P = apxP(); return P.etat({ brouillon: APX.draft, publie: APX.pub, dirty: apxDirty() }); }
var APX_ETATS = {
  modifie:    { cls: 'warn', icon: 'fa-pen',          txt: 'Modifications non enregistrées', sub: 'Cliquez sur « Enregistrer les modifications » pour les garder.' },
  enregistre: { cls: 'info', icon: 'fa-floppy-disk',  txt: 'Enregistré — pas encore publié',  sub: 'Les visiteurs voient toujours la version publiée précédente.' },
  publie:     { cls: 'ok',   icon: 'fa-circle-check', txt: 'Publié — à jour',                 sub: 'Les visiteurs voient exactement cette version.' },
  origine:    { cls: 'ok',   icon: 'fa-circle-check', txt: 'Contenu d’origine affiché',       sub: 'Rien n’a encore été publié depuis ce panneau : les visiteurs voient le texte d’origine du site.' }
};
function apxFmt(ts) { try { var d = ts && ts.toDate ? ts.toDate() : null; return d ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''; } catch (e) { return ''; } }
function apxStatusHtml() {
  var e = APX_ETATS[apxEtat()], meta = [];
  if (APX.pubMeta) meta.push('Version publiée n° ' + APX.pubMeta.version + (apxFmt(APX.pubMeta.publieLe) ? ' (' + apxFmt(APX.pubMeta.publieLe) + ')' : ''));
  if (APX.draftMeta && apxFmt(APX.draftMeta.updatedAt)) meta.push('dernier enregistrement : ' + apxFmt(APX.draftMeta.updatedAt));
  return '<span class="apx-state ' + e.cls + '"><i class="fas ' + e.icon + '"></i> <span id="apx-state-txt">' + apxEsc(e.txt) + '</span></span>' +
    '<span class="apx-state-sub">' + apxEsc(e.sub) + (meta.length ? ' · ' + apxEsc(meta.join(' · ')) : '') + '</span>';
}
/** Met à jour la seule pastille d'état (appelé à chaque frappe) : le formulaire n'est pas redessiné, le curseur reste en place. */
function apxStatus() {
  var box = document.getElementById('apx-status'); if (!box || !APX) return;
  box.innerHTML = apxStatusHtml();
  var save = document.getElementById('apx-save'); if (save) save.disabled = !!APX.busy || !apxDirty();
}

/* ───────── Rendu ───────── */
function apxRender() {
  if (!APX || currentPanelId !== APX_PANEL) return;
  var main = document.getElementById('adm-main'); if (!main) return;
  var y = window.scrollY, top = main.scrollTop;
  main.innerHTML = apxHtml();
  window.scrollTo(window.scrollX, y); main.scrollTop = top;
}

function apxHtml() {
  var head = '<div class="p-title">Page « Présentation » de l’ASCA</div><div class="p-sub">Contenu de la page publique <strong>ASCA → Présentation</strong> : modifiez-le ici, vérifiez l’aperçu, puis publiez.</div>';
  if (!APX || APX.loading) return head + '<div class="loading-msg"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>';
  if (APX.error || !APX.draft) return head + '<div class="p-alert pa-warn"><i class="fas fa-triangle-exclamation"></i> ' + apxEsc(APX.error || 'Chargement impossible.') + '</div><div class="btn-row"><button class="btn-s" onclick="afterOpenAscaPresPanel(\'' + APX_PANEL + '\')"><i class="fas fa-rotate"></i> Réessayer</button></div>';
  return '<div class="apx">' + head + apxBar() + (APX.flash ? '<div class="p-alert pa-ok apx-flash" role="status"><i class="fas fa-circle-check"></i> ' + apxEsc(APX.flash) + '</div>' : '') + apxErrors() +
    (APX.mode === 'preview' ? apxPreview() : apxEditor()) + '</div>';
}

function apxBar() {
  var preview = APX.mode === 'preview', busy = !!APX.busy, dirty = apxDirty();
  return '<div class="apx-bar" role="toolbar" aria-label="Actions sur la page Présentation">' +
    '<div class="apx-status" id="apx-status" role="status" aria-live="polite">' + apxStatusHtml() + '</div>' +
    '<div class="apx-actions">' +
    '<button type="button" class="btn-s" id="apx-save" onclick="apxSave()"' + (busy || !dirty ? ' disabled' : '') + '>' + (APX.busy === 'save' ? '<i class="fas fa-spinner fa-spin"></i> Enregistrement…' : '<i class="fas fa-floppy-disk"></i> Enregistrer les modifications') + '</button>' +
    '<button type="button" class="btn-s" id="apx-preview" onclick="apxSetMode(\'' + (preview ? 'edit' : 'preview') + '\')"' + (busy ? ' disabled' : '') + '>' + (preview ? '<i class="fas fa-pen-to-square"></i> Retour à l’édition' : '<i class="fas fa-eye"></i> Aperçu') + '</button>' +
    '<button type="button" class="btn-p" id="apx-publish" onclick="apxAskPublish()"' + (busy ? ' disabled' : '') + '>' + (APX.busy === 'publish' ? '<i class="fas fa-spinner fa-spin"></i> Publication…' : '<i class="fas fa-rocket"></i> Publier') + '</button>' +
    '</div>' +
    (APX.confirmPub ? '<div class="apx-confirm" role="alertdialog" aria-label="Confirmer la publication"><div><strong>Publier cette version ?</strong> Elle remplace immédiatement la version actuelle sur la page publique « Présentation » (' + (dirty ? 'vos modifications non enregistrées seront aussi enregistrées' : 'le brouillon est déjà enregistré') + ').</div>' +
      '<div class="apx-confirm-btns"><button type="button" class="btn-p" id="apx-publish-ok" onclick="apxPublish()"><i class="fas fa-rocket"></i> Oui, publier</button><button type="button" class="btn-s" onclick="APX.confirmPub=false;apxRender()">Annuler</button></div></div>' : '') +
    '</div>';
}

function apxErrors() {
  if (!APX.errors.length) return '';
  return '<div class="p-alert pa-warn apx-errors" role="alert"><i class="fas fa-triangle-exclamation"></i> <div><strong>Publication impossible tant que :</strong><ul>' + APX.errors.map(function (e) { return '<li>' + apxEsc(e.message) + '</li>'; }).join('') + '</ul></div></div>';
}

/* ───────── Aperçu (rendu public exact, rien n'est écrit) ───────── */
function apxPreview() {
  var P = apxP(), mobile = APX.device === 'mobile';
  return '<div class="apx-prev-head"><span class="apx-prev-tag"><i class="fas fa-eye"></i> Aperçu — version non publiée</span>' +
    '<span class="apx-seg" role="group" aria-label="Taille de l’aperçu"><button type="button" class="' + (mobile ? '' : 'on') + '" aria-pressed="' + (mobile ? 'false' : 'true') + '" onclick="apxDevice(\'desktop\')"><i class="fas fa-desktop"></i> Ordinateur</button>' +
    '<button type="button" class="' + (mobile ? 'on' : '') + '" aria-pressed="' + (mobile ? 'true' : 'false') + '" onclick="apxDevice(\'mobile\')"><i class="fas fa-mobile-screen"></i> Téléphone</button></span></div>' +
    '<div class="apx-prev-frame' + (mobile ? ' mobile' : '') + '" id="apx-prev-frame"><div class="asca-body" id="apx-prev-body">' + P.render(APX.draft, apxEsc) + '</div></div>' +
    '<p class="apx-hint">Ceci est le rendu exact de la page publique avec vos modifications actuelles. Les visiteurs ne le voient qu’après « Publier ».</p>';
}
function apxSetMode(m) { if (!APX || APX.busy) return; APX.mode = m; APX.confirmPub = false; apxRender(); if (m === 'preview') { var t = document.getElementById('apx-prev-frame'); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest' }); } }
function apxDevice(d) { APX.device = d; apxRender(); }

/* ───────── Éditeur ───────── */
function apxEditor() {
  var P = apxP(), c = APX.draft;
  return '<div class="apx-card apx-title-card"><div class="pf-fg"><label for="apx-titre"><i class="fas fa-heading"></i> Titre principal de la page</label>' +
    '<input id="apx-titre" type="text" maxlength="' + P.LIMITS.titre + '" value="' + apxEsc(c.titre) + '" placeholder="Ex : Le programme ASCA LYNAQE" data-f="titre" oninput="apxIn(this)">' +
    '<div class="apx-hint">Affiché en grand tout en haut de la page publique.</div></div></div>' +
    '<div class="apx-secs" id="apx-secs">' + (c.sections.length ? c.sections.map(apxSection).join('') : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucune section : ajoutez-en une ci-dessous.</div>') + '</div>' +
    '<div class="btn-row"><button type="button" class="btn-p" id="apx-add-sec" onclick="apxAddSection()"' + (c.sections.length >= P.LIMITS.sections ? ' disabled' : '') + '><i class="fas fa-plus"></i> Ajouter une section</button></div>' +
    '<div class="apx-tools"><div class="p-sec" style="font-size:12px">Outils</div><div class="btn-row">' +
    '<button type="button" class="btn-s" id="apx-revert" onclick="apxAskReset(\'publie\')"><i class="fas fa-rotate-left"></i> Revenir à la version publiée</button>' +
    '<button type="button" class="btn-s" id="apx-origin" onclick="apxAskReset(\'origine\')"><i class="fas fa-clock-rotate-left"></i> Reprendre le contenu d’origine du site</button></div>' +
    (APX.confirmReset ? '<div class="apx-confirm" role="alertdialog"><div><strong>' + (APX.confirmReset === 'publie' ? 'Abandonner vos modifications et reprendre la version publiée ?' : 'Remplacer le contenu en cours par le texte d’origine du site ?') + '</strong> Le brouillon enregistré ne change pas tant que vous n’avez pas cliqué sur « Enregistrer les modifications ».</div>' +
      '<div class="apx-confirm-btns"><button type="button" class="btn-p" id="apx-reset-ok" onclick="apxReset()">Oui, remplacer</button><button type="button" class="btn-s" onclick="APX.confirmReset=\'\';apxRender()">Annuler</button></div></div>' : '') +
    '</div>';
}

function apxSection(s, i) {
  var P = apxP(), n = APX.draft.sections.length, open = APX.open[s.id] !== false, del = APX.confirmSec === i;
  var head = '<header class="apx-sec-h"><span class="apx-num" aria-hidden="true">' + (i + 1) + '</span>' +
    '<input type="text" class="apx-sec-t" maxlength="' + P.LIMITS.sectionTitre + '" value="' + apxEsc(s.titre) + '" placeholder="Sous-titre de la section (facultatif)" aria-label="Sous-titre de la section ' + (i + 1) + '" data-s="' + i + '" data-f="stitre" oninput="apxIn(this)">' +
    '<div class="apx-ctl">' +
    '<button type="button" class="apx-ic" title="Monter la section" aria-label="Monter la section ' + (i + 1) + '" onclick="apxMoveSec(' + i + ',-1)"' + (i === 0 ? ' disabled' : '') + '><i class="fas fa-arrow-up"></i></button>' +
    '<button type="button" class="apx-ic" title="Descendre la section" aria-label="Descendre la section ' + (i + 1) + '" onclick="apxMoveSec(' + i + ',1)"' + (i === n - 1 ? ' disabled' : '') + '><i class="fas fa-arrow-down"></i></button>' +
    '<button type="button" class="apx-ic" title="' + (open ? 'Réduire' : 'Déplier') + '" aria-label="' + (open ? 'Réduire' : 'Déplier') + ' la section ' + (i + 1) + '" aria-expanded="' + (open ? 'true' : 'false') + '" onclick="apxToggleSec(' + i + ')"><i class="fas fa-chevron-' + (open ? 'up' : 'down') + '"></i></button>' +
    '<button type="button" class="apx-ic danger" title="Supprimer la section" aria-label="Supprimer la section ' + (i + 1) + '" onclick="apxAskDelSec(' + i + ')"><i class="fas fa-trash"></i></button>' +
    '</div></header>';
  var confirm = del ? '<div class="apx-confirm" role="alertdialog" aria-label="Confirmer la suppression de la section"><div><strong>Supprimer la section ' + (i + 1) + (s.titre ? ' (« ' + apxEsc(s.titre) + ' »)' : '') + ' et ses ' + s.blocs.length + ' bloc(s) ?</strong> Vous pourrez toujours « Revenir à la version publiée » tant que vous n’avez pas publié.</div>' +
    '<div class="apx-confirm-btns"><button type="button" class="btn-d" data-act="del-sec-ok" onclick="apxDelSec(' + i + ')"><i class="fas fa-trash"></i> Oui, supprimer</button><button type="button" class="btn-s" onclick="APX.confirmSec=-1;apxRender()">Annuler</button></div></div>' : '';
  var body = open ? '<div class="apx-sec-b">' + (s.blocs.length ? s.blocs.map(function (b, j) { return apxBloc(b, i, j, s.blocs.length); }).join('') : '<div class="apx-empty"><i class="fas fa-circle-info"></i> Cette section est vide : ajoutez un bloc ci-dessous.</div>') +
    '<div class="apx-add" role="group" aria-label="Ajouter un bloc à la section ' + (i + 1) + '"><span class="apx-add-l"><i class="fas fa-plus"></i> Ajouter :</span>' +
    P.TYPES.map(function (t) { return '<button type="button" class="apx-chip" data-add="' + t + '" title="' + apxEsc(P.TYPE_INFO[t].help) + '" onclick="apxAddBloc(' + i + ',\'' + t + '\')"' + (s.blocs.length >= P.LIMITS.blocs ? ' disabled' : '') + '><i class="fas ' + P.TYPE_INFO[t].icon + '"></i> ' + apxEsc(P.TYPE_INFO[t].label) + '</button>'; }).join('') + '</div></div>' : '';
  return '<section class="apx-card apx-sec" data-sec="' + i + '" id="apx-sec-' + i + '">' + head + confirm + body + '</section>';
}

function apxBloc(b, i, j, n) {
  var P = apxP(), info = P.TYPE_INFO[b.type], d = 'data-s="' + i + '" data-b="' + j + '"', fields = '';
  if (b.type === 'paragraphe' || b.type === 'accroche') {
    fields = '<textarea rows="' + (b.type === 'accroche' ? 2 : 4) + '" maxlength="' + P.LIMITS.texte + '" ' + d + ' data-f="texte" aria-label="' + apxEsc(info.label) + '" placeholder="' + (b.type === 'accroche' ? 'Ex : « La citoyenneté s’organise, l’excellence se construit. »' : 'Saisissez le texte du paragraphe…') + '" oninput="apxIn(this)">' + apxEsc(b.texte) + '</textarea>' +
      '<div class="apx-fmt"><button type="button" class="apx-chip sm" title="Mettre le texte sélectionné en gras" onclick="apxBold(this)" ' + d + '><i class="fas fa-bold"></i> Gras</button><span class="apx-hint">ou entourez un mot de <code>**</code> : <code>**important**</code></span></div>';
  } else if (b.type === 'soustitre') {
    fields = '<input type="text" maxlength="' + P.LIMITS.sectionTitre + '" value="' + apxEsc(b.texte) + '" ' + d + ' data-f="texte" aria-label="Sous-titre" placeholder="Texte du sous-titre" oninput="apxIn(this)">';
  } else if (b.type === 'liste') {
    fields = '<textarea rows="' + Math.max(3, Math.min(10, b.items.length + 1)) + '" ' + d + ' data-f="items" aria-label="Éléments de la liste" placeholder="Une ligne = une puce" oninput="apxIn(this)">' + apxEsc(b.items.join('\n')) + '</textarea><div class="apx-hint">Une ligne = une puce (' + P.LIMITS.items + ' puces au plus).</div>';
  } else if (b.type === 'image') {
    var ok = P.safeImage(b.url);
    fields = '<div class="apx-img">' + '<div class="apx-img-prev" ' + d + '>' + (ok ? '<img src="' + apxEsc(ok) + '" alt="Aperçu de l’image">' : '<span><i class="fas fa-image"></i> Aucune image</span>') + '</div>' +
      '<div class="apx-img-f"><div class="pf-fg"><label>Adresse de l’image</label><input type="text" maxlength="' + P.LIMITS.url + '" value="' + apxEsc(b.url) + '" ' + d + ' data-f="url" placeholder="https://… ou assets/img/mon-image.jpg" oninput="apxIn(this)"></div>' +
      '<div class="mila-file"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" ' + d + ' data-f="file" aria-label="Téléverser une image" onchange="apxUpload(this)"></div>' +
      '<div class="apx-hint" ' + d + ' data-role="up-msg">Saisissez une adresse, ou choisissez un fichier : il est envoyé tout de suite et son adresse remplace celle du champ.</div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Légende (sous l’image)</label><input type="text" maxlength="' + P.LIMITS.legende + '" value="' + apxEsc(b.legende) + '" ' + d + ' data-f="legende" placeholder="Ex : La classe ambassadrice de la semaine" oninput="apxIn(this)"></div>' +
      '<div class="pf-fg"><label>Texte alternatif (accessibilité)</label><input type="text" maxlength="' + P.LIMITS.alt + '" value="' + apxEsc(b.alt) + '" ' + d + ' data-f="alt" placeholder="Décrit l’image aux lecteurs d’écran" oninput="apxIn(this)"></div></div></div></div>';
  } else if (b.type === 'bouton') {
    fields = '<div class="pf-row"><div class="pf-fg"><label>Texte du bouton</label><input type="text" maxlength="' + P.LIMITS.libelle + '" value="' + apxEsc(b.libelle) + '" ' + d + ' data-f="libelle" placeholder="Ex : Voir les actualités" oninput="apxIn(this)"></div>' +
      '<div class="pf-fg"><label>Lien</label><input type="text" maxlength="' + P.LIMITS.url + '" value="' + apxEsc(b.lien) + '" ' + d + ' data-f="lien" placeholder="https://… ou #/espace/asca/public/actualites" oninput="apxIn(this)"></div></div>' +
      '<div class="apx-hint">Lien externe : https://… (s’ouvre dans un nouvel onglet). Page du site : #/espace/asca/public/actualites, #/espace/asca/public/galerie…</div>';
  }
  return '<div class="apx-bloc" data-bloc="' + j + '" data-type="' + b.type + '"><div class="apx-bloc-h"><span class="apx-bloc-t"><i class="fas ' + info.icon + '"></i> ' + apxEsc(info.label) + '</span><span class="apx-ctl">' +
    '<button type="button" class="apx-ic" title="Monter le bloc" aria-label="Monter le bloc ' + (j + 1) + '" onclick="apxMoveBloc(' + i + ',' + j + ',-1)"' + (j === 0 ? ' disabled' : '') + '><i class="fas fa-arrow-up"></i></button>' +
    '<button type="button" class="apx-ic" title="Descendre le bloc" aria-label="Descendre le bloc ' + (j + 1) + '" onclick="apxMoveBloc(' + i + ',' + j + ',1)"' + (j === n - 1 ? ' disabled' : '') + '><i class="fas fa-arrow-down"></i></button>' +
    '<button type="button" class="apx-ic danger" title="Supprimer le bloc" aria-label="Supprimer le bloc ' + (j + 1) + '" onclick="apxDelBloc(' + i + ',' + j + ')"><i class="fas fa-xmark"></i></button></span></div>' + fields + '</div>';
}

/* ───────── Saisie (sans redessiner : le curseur reste en place) ───────── */
function apxIn(el) {
  if (!APX || !APX.draft) return;
  var f = el.getAttribute('data-f'), s = el.getAttribute('data-s'), b = el.getAttribute('data-b'), c = APX.draft;
  if (f === 'titre') c.titre = el.value;
  else if (f === 'stitre') c.sections[+s].titre = el.value;
  else {
    var bloc = c.sections[+s] && c.sections[+s].blocs[+b]; if (!bloc) return;
    if (f === 'items') bloc.items = el.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    else bloc[f] = el.value;
    if (f === 'url') apxImgPrev(+s, +b);
  }
  APX.flash = ''; var fl = document.querySelector('.apx-flash'); if (fl) fl.remove();
  apxStatus();
}
function apxImgPrev(s, b) {
  var P = apxP(), box = document.querySelector('.apx-img-prev[data-s="' + s + '"][data-b="' + b + '"]'); if (!box) return;
  var ok = P.safeImage(APX.draft.sections[s].blocs[b].url);
  box.innerHTML = ok ? '<img src="' + apxEsc(ok) + '" alt="Aperçu de l’image">' : '<span><i class="fas fa-image"></i> Aucune image</span>';
}
/** Met en gras le texte sélectionné du champ voisin (ajoute ** de part et d'autre) ; sans sélection, insère un exemple. */
function apxBold(btn) {
  var ta = btn.closest('.apx-bloc').querySelector('textarea'); if (!ta) return;
  var a = ta.selectionStart, z = ta.selectionEnd, sel = ta.value.slice(a, z) || 'texte important';
  ta.value = ta.value.slice(0, a) + '**' + sel + '**' + ta.value.slice(z);
  ta.focus(); ta.setSelectionRange(a + 2, a + 2 + sel.length);
  apxIn(ta);
}

/* ───────── Sections et blocs ───────── */
function apxTouch() { APX.flash = ''; APX.errors = []; APX.confirmSec = -1; APX.confirmReset = ''; }
function apxFocus(sel) { var el = document.querySelector(sel); if (el) { el.focus(); if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
function apxAddSection() {
  var P = apxP(), c = APX.draft; if (c.sections.length >= P.LIMITS.sections) return;
  apxTouch(); var s = P.newSection(''); s.blocs.push(P.newBloc('paragraphe')); c.sections.push(s);
  apxRender(); apxFocus('#apx-sec-' + (c.sections.length - 1) + ' .apx-sec-t'); apxStatus();
}
function apxMoveSec(i, dir) { apxTouch(); var j = apxP().move(APX.draft.sections, i, dir); apxRender(); apxFocus('#apx-sec-' + j + ' .apx-ctl .apx-ic:' + (dir < 0 ? 'nth-child(1)' : 'nth-child(2)')); }
function apxToggleSec(i) { var s = APX.draft.sections[i]; APX.open[s.id] = APX.open[s.id] === false; apxRender(); }
function apxAskDelSec(i) { APX.confirmSec = i; APX.confirmReset = ''; apxRender(); apxFocus('#apx-sec-' + i + ' [data-act="del-sec-ok"]'); }
function apxDelSec(i) { apxTouch(); APX.draft.sections.splice(i, 1); apxRender(); apxStatus(); }
function apxAddBloc(i, type) {
  var P = apxP(), s = APX.draft.sections[i]; if (!s || s.blocs.length >= P.LIMITS.blocs) return;
  apxTouch(); s.blocs.push(P.newBloc(type)); APX.open[s.id] = true; apxRender();
  var blocs = document.querySelectorAll('#apx-sec-' + i + ' .apx-bloc'), last = blocs[blocs.length - 1], field = last && last.querySelector('input:not([type=file]), textarea');
  if (field) { field.focus(); if (field.scrollIntoView) field.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  apxStatus();
}
function apxMoveBloc(i, j, dir) { apxTouch(); apxP().move(APX.draft.sections[i].blocs, j, dir); apxRender(); apxStatus(); }
function apxDelBloc(i, j) { apxTouch(); APX.draft.sections[i].blocs.splice(j, 1); apxRender(); apxStatus(); }

/* ───────── Images : téléversement dans Storage (asca-presentation/<id>/<fichier>) ───────── */
async function apxUpload(input) {
  var f = input.files && input.files[0]; if (!f || !APX) return;
  var s = +input.getAttribute('data-s'), b = +input.getAttribute('data-b'), msg = document.querySelector('.apx-hint[data-s="' + s + '"][data-b="' + b + '"][data-role="up-msg"]');
  var say = function (t, bad) { if (msg) { msg.textContent = t; msg.style.color = bad ? 'var(--red)' : ''; } };
  if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { say('Choisissez une image (JPEG, PNG, WebP ou GIF).', true); input.value = ''; return; }
  say('Envoi de l’image…');
  try {
    var up = await apxStoreImage(f);
    var bloc = APX.draft.sections[s] && APX.draft.sections[s].blocs[b]; if (!bloc || bloc.type !== 'image') return;
    bloc.url = up.url; if (!bloc.alt && !bloc.legende) bloc.alt = '';
    var urlEl = document.querySelector('input[data-f="url"][data-s="' + s + '"][data-b="' + b + '"]'); if (urlEl) urlEl.value = up.url;
    apxImgPrev(s, b); say('Image envoyée : son adresse a été ajoutée au champ. N’oubliez pas d’enregistrer.'); apxStatus();
  } catch (e) { say((e && e.message) || 'Envoi impossible : saisissez plutôt l’adresse de l’image.', true); }
  input.value = '';
}
async function apxStoreImage(file) {
  var f = file;
  if (typeof milaCompress === 'function' && file.type !== 'image/gif') f = await milaCompress(file);   // réduit à 1600 px (même procédé que les autres champs photo)
  if (f.size >= 8 * 1024 * 1024) throw { message: 'Fichier trop volumineux (8 Mo au plus).' };
  var name = f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80) || 'image';
  var path = APX_COL + '/' + apxP().newId('img') + '/' + Date.now() + '-' + name;
  if (!LynBlob.legacy()) {   // Vercel Blob (magasin public) : réservé au rôle asca_contenu, vérifié côté serveur
    try { var up = await LynBlob.upload(f, path); return { url: up.url, path: up.path }; }
    catch (e) { throw { message: e.message || 'Envoi impossible : saisissez plutôt l’adresse de l’image.' }; }
  }
  try {   // ── Ancien code Firebase Storage (retour arrière) ──
    if (storage.setMaxUploadRetryTime) storage.setMaxUploadRetryTime(15000);   // échec rapide si le stockage n'est pas activé
    var ref = storage.ref(path);
    await ref.put(f, { contentType: f.type || 'image/jpeg' });
    return { url: await ref.getDownloadURL(), path: path };
  } catch (e) {
    var c = (e && e.code) || '';
    throw { message: c === 'storage/unauthorized' || c === 'storage/unauthenticated' ? 'Envoi refusé : droits insuffisants pour ce compte.' : 'Le stockage de fichiers n’est pas disponible pour le moment : saisissez plutôt l’adresse (https://…) de l’image.' };
  }
}

/* ───────── Enregistrer / publier ───────── */
async function apxSave() {
  if (!APX || APX.busy || !APX.draft) return;
  var P = apxP(), clean = P.normalize(APX.draft);
  APX.busy = 'save'; APX.flash = ''; apxRender();
  try {
    await db.collection(APX_COL).doc('brouillon').set({ contenu: clean, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedBy: apxUid() });
    APX.savedJson = JSON.stringify(clean); APX.hasDraftDoc = true; APX.draftMeta = { updatedAt: { toDate: function () { return new Date(); } } };
    APX.flash = 'Modifications enregistrées. Elles ne sont pas encore visibles du public : cliquez sur « Publier » quand vous êtes prêt.';
    APX.errors = [];
  } catch (e) { APX.errors = [{ message: await UAuth.explainAsync(e, 'enregistrement de la présentation') }]; }
  APX.busy = ''; apxRender();
}
function apxAskPublish() {
  if (!APX || APX.busy) return;
  var errs = apxP().validate(APX.draft);
  APX.errors = errs; APX.confirmPub = !errs.length; APX.flash = '';
  apxRender(); apxFocus(errs.length ? '.apx-errors' : '#apx-publish-ok');
}
async function apxPublish() {
  if (!APX || APX.busy || !APX.draft) return;
  var P = apxP(), clean = P.normalize(APX.draft), errs = P.validate(clean);
  if (errs.length) { APX.errors = errs; APX.confirmPub = false; apxRender(); return; }
  APX.busy = 'publish'; APX.confirmPub = false; APX.flash = ''; apxRender();
  try {
    var ts = firebase.firestore.FieldValue.serverTimestamp(), version = ((APX.pubMeta && APX.pubMeta.version) || 0) + 1, uid = apxUid(), batch = db.batch();
    batch.set(db.collection(APX_COL).doc('brouillon'), { contenu: clean, updatedAt: ts, updatedBy: uid });
    batch.set(db.collection(APX_COL).doc('publie'), { contenu: clean, version: version, publieLe: ts, publiePar: uid });
    await batch.commit();
    var now = { toDate: function () { return new Date(); } };
    APX.savedJson = JSON.stringify(clean); APX.pub = P.clone(clean); APX.pubMeta = { version: version, publieLe: now }; APX.draftMeta = { updatedAt: now }; APX.hasDraftDoc = true; APX.errors = [];
    APX.flash = 'Publié : la page publique « Présentation » affiche maintenant cette version (n° ' + version + ').';
  } catch (e) {
    // Échec possible si la version publiée a changé entre-temps (autre session) : on relit pour repartir d'un état exact
    APX.errors = [{ message: await UAuth.explainAsync(e, 'publication de la présentation') }];
    try { var p = await db.collection(APX_COL).doc('publie').get(); APX.pub = p.exists ? P.normalize(p.data().contenu) : null; APX.pubMeta = p.exists ? { version: p.data().version || 0, publieLe: p.data().publieLe || null } : null; } catch (e2) { /* état inchangé */ }
  }
  APX.busy = ''; apxRender();
}

/* ───────── Revenir en arrière (ne touche à rien d'enregistré tant qu'on n'enregistre pas) ───────── */
function apxAskReset(kind) { APX.confirmReset = kind; APX.confirmSec = -1; apxRender(); apxFocus('#apx-reset-ok'); }
function apxReset() {
  var P = apxP(); apxTouch();
  APX.draft = APX.confirmReset === 'origine' ? P.origine() : (APX.pub ? P.clone(APX.pub) : P.origine());
  APX.confirmReset = ''; APX.flash = 'Contenu remplacé dans l’éditeur. Enregistrez pour le garder, ou quittez sans enregistrer pour l’abandonner.';
  apxRender();
}
