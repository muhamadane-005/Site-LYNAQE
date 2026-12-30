/* ═══════════════════════════════════════════════════════════════════════════
   Page « Leçon de vie » (publique) + outils partagés avec le panneau « Gestion des Leçons de vie » (Super Admin).

   Données : collection Firestore `lecons` (inchangée). Champs historiques conservés : date, theme, titre, eleve (= présentateur),
   classe, extrait, video, videoUrl, createdAt. Champs ajoutés par la gestion Super Admin : contenu (HTML assaini), matricule,
   datePub (« AAAA-MM-JJ »), publishAt, updatedAt.
   COMPATIBILITÉ : une leçon sans `datePub` (ancienne leçon) est considérée comme publiée ; son export utilise `extrait`.
   PUBLICATION DIFFÉRÉE : une leçon dont `datePub` est dans le futur n'est pas affichée sur la page publique (filtre côté navigateur
   à chaque chargement de la page : voir la note de sécurité dans le rapport — ce n'est pas une barrière côté serveur).
═══════════════════════════════════════════════════════════════════════════ */
var lF = '';

function filterL(t, btn) {
  lF = t;
  document.querySelectorAll('#page-lecon .fbtn').forEach(function(b) { b.classList.remove('active'); });
  if (btn) btn.classList.add('active');
  renderLecons();
}

/* ── Dates ── */
function leconToday() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
/* « AAAA-MM-JJ » valide (jour réel du calendrier) ? */
function leconDateOk(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  var p = s.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]);
  return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
}
function leconDateFr(s) {
  if (!leconDateOk(s)) return s || '';
  var p = s.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
/* Une leçon est publique si elle n'a pas de date de publication (ancienne leçon) ou si cette date est atteinte. */
function leconPublished(l) {
  if (!l || !l.datePub || !leconDateOk(l.datePub)) return true;
  return l.datePub <= leconToday();
}
/* Clé de tri : date de publication, sinon date de création. */
function leconSortKey(l) {
  if (l.datePub && leconDateOk(l.datePub)) return l.datePub;
  var c = l.createdAt && typeof l.createdAt.toDate === 'function' ? l.createdAt.toDate() : null;
  if (!c) return '0000-00-00';
  return c.getFullYear() + '-' + ('0' + (c.getMonth() + 1)).slice(-2) + '-' + ('0' + c.getDate()).slice(-2);
}

/* ── Lien YouTube : renvoie l'adresse normalisée https://www.youtube.com/watch?v=ID, ou '' si ce n'est pas YouTube ── */
function leconYoutube(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  var u;
  try { u = new URL(s); } catch (e) { return ''; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
  var host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, ''), id = '';
  if (host === 'youtu.be') id = u.pathname.split('/')[1] || '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    var parts = u.pathname.split('/').filter(Boolean);
    if (parts[0] === 'watch') id = u.searchParams.get('v') || '';
    else if (['shorts', 'embed', 'live', 'v'].indexOf(parts[0]) !== -1) id = parts[1] || '';
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? 'https://www.youtube.com/watch?v=' + id : '';
}
/* Adresse à afficher sur la carte : YouTube normalisée ; pour une ancienne leçon, toute adresse http(s) valide. */
function leconVideoLink(l) {
  var raw = l && (l.videoUrl || '');
  if (!raw) return '';
  var yt = leconYoutube(raw);
  if (yt) return yt;
  if (l.datePub) return '';          // leçons créées par la nouvelle gestion : YouTube uniquement
  try { var u = new URL(String(raw).trim()); return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : ''; } catch (e) { return ''; }
}

/* ── Assainissement du texte riche : liste blanche de balises, AUCUN attribut, scripts/styles/iframes supprimés.
   Sortie normalisée : uniquement des blocs <p>, <h3>, <h4>, <ul>/<ol><li>, <blockquote> ; le texte « nu » et les <div> produits par les
   navigateurs dans un champ éditable sont regroupés en paragraphes. ── */
var LECON_INLINE = { strong: 'strong', b: 'strong', em: 'em', i: 'em', u: 'u' };
var LECON_DROP = { script: 1, style: 1, iframe: 1, object: 1, embed: 1, link: 1, meta: 1, svg: 1, math: 1, template: 1, noscript: 1, form: 1, input: 1, button: 1, textarea: 1, select: 1, head: 1, title: 1 };
var LECON_BLOCK = { p: 1, div: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, ul: 1, ol: 1, li: 1, blockquote: 1, pre: 1, table: 1, section: 1, article: 1 };
function leconSanitize(html) {
  var doc = new DOMParser().parseFromString('<!doctype html><body>' + String(html || ''), 'text/html');
  function txt(v) { return escHtml(String(v).replace(/\u00a0/g, ' ')); }
  function inline(node) {                       // contenu « en ligne » : texte, gras, italique, souligné, retours à la ligne
    var out = '';
    node.childNodes.forEach(function(c) {
      if (c.nodeType === 3) { out += txt(c.nodeValue); return; }
      if (c.nodeType !== 1) return;
      var t = c.tagName.toLowerCase();
      if (LECON_DROP[t]) return;
      if (t === 'br') { out += '<br>'; return; }
      var inner = inline(c);
      out += LECON_INLINE[t] ? (inner ? '<' + LECON_INLINE[t] + '>' + inner + '</' + LECON_INLINE[t] + '>' : '') : inner + (LECON_BLOCK[t] && inner ? ' ' : '');
    });
    return out;
  }
  function hasBlock(node) { return Array.prototype.some.call(node.childNodes, function(c) { return c.nodeType === 1 && LECON_BLOCK[c.tagName.toLowerCase()]; }); }
  function empty(h) { return !h.replace(/<br>|&nbsp;|\s/g, ''); }
  function blocks(node) {
    var out = '', pend = '';
    function flush() { if (!empty(pend)) out += '<p>' + pend.replace(/^(<br>)+|(<br>)+$/g, '') + '</p>'; pend = ''; }
    node.childNodes.forEach(function(c) {
      if (c.nodeType === 3) { pend += txt(c.nodeValue); return; }
      if (c.nodeType !== 1) return;
      var t = c.tagName.toLowerCase();
      if (LECON_DROP[t]) return;
      if (t === 'br') { pend += '<br>'; return; }
      if (LECON_INLINE[t]) { var k = LECON_INLINE[t], iv = inline(c); if (iv) pend += '<' + k + '>' + iv + '</' + k + '>'; return; }
      if (/^h[1-6]$/.test(t)) { flush(); var h = inline(c).replace(/<br>/g, ' ').trim(); if (h) out += '<' + (t === 'h4' || t === 'h5' || t === 'h6' ? 'h4' : 'h3') + '>' + h + '</' + (t === 'h4' || t === 'h5' || t === 'h6' ? 'h4' : 'h3') + '>'; return; }
      if (t === 'ul' || t === 'ol') {
        flush();
        var items = '';
        c.querySelectorAll(':scope > li').forEach(function(li) { var v = inline(li).replace(/^(<br>)+|(<br>)+$/g, ''); if (!empty(v)) items += '<li>' + v + '</li>'; });
        if (items) out += '<' + t + '>' + items + '</' + t + '>';
        return;
      }
      if (t === 'blockquote') { flush(); var q = inline(c).replace(/^(<br>)+|(<br>)+$/g, ''); if (!empty(q)) out += '<blockquote>' + q + '</blockquote>'; return; }
      if (LECON_BLOCK[t]) {                      // p, div, section… : conteneur de blocs, ou simple paragraphe
        flush();
        if (hasBlock(c)) out += blocks(c);
        else { pend = inline(c); flush(); }
        return;
      }
      pend += inline(c);                         // balise inconnue (a, span, font…) : on garde le texte seulement
    });
    flush();
    return out;
  }
  return blocks(doc.body);
}
/* HTML assaini → texte brut avec paragraphes et listes préservés. */
function leconToText(html) {
  var doc = new DOMParser().parseFromString('<!doctype html><body>' + leconSanitize(html), 'text/html'), lines = [];
  function inline(n) { return (n.textContent || '').replace(/\s+/g, ' ').trim(); }
  doc.body.childNodes.forEach(function(n) {
    if (n.nodeType === 3) { if (n.nodeValue.trim()) lines.push(n.nodeValue.trim(), ''); return; }
    var t = n.tagName.toLowerCase();
    if (t === 'ul' || t === 'ol') {
      var i = 0;
      n.querySelectorAll(':scope > li').forEach(function(li) { i++; lines.push((t === 'ol' ? i + '. ' : '• ') + inline(li)); });
      lines.push('');
    } else if (t === 'h3' || t === 'h4') {
      lines.push(inline(n).toUpperCase(), '');
    } else {
      // <p>, <blockquote> : <br> = saut de ligne simple
      var clone = n.cloneNode(true);
      clone.querySelectorAll('br').forEach(function(b) { b.replaceWith('\n'); });
      var txt = (clone.textContent || '').split('\n').map(function(x) { return x.replace(/\s+/g, ' ').trim(); }).join('\n').trim();
      if (txt) lines.push(t === 'blockquote' ? '« ' + txt + ' »' : txt, '');
    }
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function leconPlainExcerpt(html, max) {
  var t = leconToText(html).replace(/\s*\n+\s*/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t;
}

/* ── Export : fichier texte UTF-8 (avec BOM pour Word/Bloc-notes), paragraphes et listes préservés ── */
function leconExportString(l) {
  var body = l.contenu ? leconToText(l.contenu) : String(l.extrait || '').trim();
  var head = [String(l.titre || '').trim(), '='.repeat(Math.min(60, Math.max(8, String(l.titre || '').length))), '',
    'Thème : ' + (l.theme || ''), 'Présentateur : ' + (l.eleve || '') + (l.matricule ? ' (matricule ' + l.matricule + ')' : ''),
    'Classe : ' + (l.classe || '')];
  if (l.datePub && leconDateOk(l.datePub)) head.push('Date de publication : ' + leconDateFr(l.datePub));
  else if (l.date) head.push('Date : ' + l.date);
  return head.join('\r\n') + '\r\n\r\n' + body.replace(/\n/g, '\r\n') + '\r\n';
}
function leconFileName(l) {
  var base = String(l.titre || 'lecon').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'lecon';
  return 'Lecon-de-vie_' + base + '.txt';
}
function exportLecon(id) {
  var l = DB.lecons.filter(function(x) { return x._id === id; })[0];
  if (!l) { toast2('Leçon introuvable', 'var(--red)', 'fa-circle-xmark'); return; }
  var blob = new Blob(['﻿' + leconExportString(l)], { type: 'text/plain;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = leconFileName(l);
  document.body.appendChild(a); a.click();
  setTimeout(function() { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast2('Texte exporté', null, 'fa-file-export');
}

/* ── Page publique : cartes larges empilées verticalement ── */
function renderLecons() {
  var el = document.getElementById('lecon-pub');
  if (!el) return;
  var list = DB.lecons.filter(function(l) { return leconPublished(l) && (!lF || l.theme === lF); })
    .sort(function(a, b) { return leconSortKey(b) < leconSortKey(a) ? -1 : leconSortKey(b) > leconSortKey(a) ? 1 : 0; });

  if (!list.length) {
    el.innerHTML = '<div class="empty"><span><i class="fas fa-book-open" aria-hidden="true"></i></span><strong>Aucune leçon publiée' + (lF ? ' pour ce thème' : '') + ' pour le moment</strong><small>Les leçons apparaîtront ici dès leur publication.</small></div>';
    return;
  }

  el.innerHTML = list.map(function(l, i) {
    var img = DB.leconImgs[l.theme] || DB.leconImgs['Citoyenneté'], link = leconVideoLink(l);
    return '<article class="lvc reveal" data-lecon="' + escHtml(l._id) + '" style="animation-delay:' + Math.min(i, 8) * .06 + 's">' +
      '<div class="lvc-img" aria-hidden="true"><img src="' + escHtml(img) + '" alt="" loading="lazy"></div>' +
      '<div class="lvc-body">' +
        '<span class="lvc-theme">' + escHtml(l.theme || '') + '</span>' +
        '<h3 class="lvc-title">' + escHtml(l.titre || '') + '</h3>' +
        '<div class="lvc-meta">' +
          '<span class="lvc-who"><i class="fas fa-user-graduate" aria-hidden="true"></i> <b>' + escHtml(l.eleve || '') + '</b></span>' +
          (l.matricule ? '<span class="lvc-mat"><i class="fas fa-id-badge" aria-hidden="true"></i> Matricule : ' + escHtml(l.matricule) + '</span>' : '') +
          (l.classe ? '<span class="lvc-cls"><i class="fas fa-users" aria-hidden="true"></i> Classe : ' + escHtml(l.classe) + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="lvc-actions">' +
        (link ? '<a class="lvc-btn lvc-yt" href="' + escHtml(link) + '" target="_blank" rel="noopener noreferrer"><i class="fab fa-youtube" aria-hidden="true"></i> Voir la vidéo</a>' : '') +
        '<button type="button" class="lvc-btn lvc-exp" onclick="exportLecon(\'' + escHtml(l._id) + '\')"><i class="fas fa-file-arrow-down" aria-hidden="true"></i> Exporter le texte</button>' +
      '</div></article>';
  }).join('');

  setTimeout(initReveal, 50);
}

/* Une leçon programmée devient visible le jour venu, même si l'onglet est resté ouvert. */
document.addEventListener('visibilitychange', function() { if (!document.hidden && typeof renderLecons === 'function') renderLecons(); });
