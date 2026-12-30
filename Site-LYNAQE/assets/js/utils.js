/* ═══════════════════════════════════════════
   UTILS — Fonctions utilitaires globales
═══════════════════════════════════════════ */

/* ── UI helpers ── */
/* Notification brève. icon (facultatif) : icône Font Awesome placée avant le message, ex. 'fa-circle-check'.
   Le message est inséré en texte brut (aucune interprétation HTML). */
function toast2(msg, col, icon) {
  var t = document.getElementById('toast');
  var accent = col || 'var(--bll)';
  t.textContent = '';
  if (icon) {
    var ic = document.createElement('i');
    ic.className = 'fas ' + icon + ' toast-ic';
    ic.setAttribute('aria-hidden', 'true');
    ic.style.color = accent;
    t.appendChild(ic);
  }
  t.appendChild(document.createTextNode(msg == null ? '' : String(msg)));
  t.style.borderLeftColor = accent;
  t.classList.add('show');
  setTimeout(function() { t.classList.remove('show'); }, 3200);
}

function gv(id) {
  var e = document.getElementById(id);
  return e ? e.value.trim() : '';
}

function confirmDel(msg) {
  return window.confirm(msg || 'Confirmer la suppression ?');
}

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ── Animations d'apparition au scroll ── */
function initReveal() {
  document.querySelectorAll('.reveal, .rl, .rr').forEach(function(el) {
    var obs = new IntersectionObserver(function(en) {
      en.forEach(function(e) {
        if (e.isIntersecting) { e.target.classList.add('on'); obs.unobserve(e.target); }
      });
    }, { threshold: .1 });
    obs.observe(el);
  });
}

/* ── Compteur animé (accueil) ── */
function cnt(id, end) {
  var el = document.getElementById(id), v = 0;
  if (!end) { el.textContent = '—'; return; }
  var step = Math.max(1, end / 80);
  var t = setInterval(function() {
    v = Math.min(v + step, end);
    el.textContent = Math.round(v);
    if (v >= end) clearInterval(t);
  }, 16);
}

/* ── Compteur animé (militaire) ── */
function cnt2(id, end) {
  var el = document.getElementById(id);
  if (!el) return;
  var v = 0, step = Math.max(1, end / 60);
  var t = setInterval(function() {
    v = Math.min(v + step, end);
    el.textContent = Math.round(v);
    if (v >= end) clearInterval(t);
  }, 20);
}

/* ── Firebase helpers ── */
function fbSaving(show) {
  var el = document.getElementById('fb-saving');
  if (el) {
    if (show) el.classList.add('show');
    else el.classList.remove('show');
  }
}

/** Message d'échec d'une écriture : lisible, avec la cause réelle d'un refus (voir UAuth.diagnose) ; le détail technique va dans la console. */
async function fbFail(e, op) {
  var msg;
  if (window.UAuth && UAuth.explainAsync) msg = await UAuth.explainAsync(e, op);
  else { console.error('[LYNAQE] Erreur Firebase (' + op + ') :', e); msg = e && e.message ? e.message : 'Erreur inconnue'; }
  toast2(msg, 'var(--red)', 'fa-circle-xmark');
}

async function fbSet(col, docId, data) {
  fbSaving(true);
  try {
    await db.collection(col).doc(docId).set(data);
    return true;
  } catch(e) {
    await fbFail(e, 'écriture ' + col + '/' + docId);
    return false;
  } finally {
    fbSaving(false);
  }
}

async function fbAdd(col, data) {
  fbSaving(true);
  try {
    var r = await db.collection(col).add(data);
    return r.id;
  } catch(e) {
    await fbFail(e, 'ajout dans ' + col);
    return null;
  } finally {
    fbSaving(false);
  }
}

async function fbDel(col, docId) {
  fbSaving(true);
  try {
    await db.collection(col).doc(docId).delete();
    return true;
  } catch(e) {
    await fbFail(e, 'suppression ' + col + '/' + docId);
    return false;
  } finally {
    fbSaving(false);
  }
}
