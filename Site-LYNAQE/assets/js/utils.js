/* ═══════════════════════════════════════════
   UTILS — Fonctions utilitaires globales
═══════════════════════════════════════════ */

/* ── UI helpers ── */
function toast2(msg, col) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.style.borderLeftColor = col || 'var(--bll)';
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

async function fbSet(col, docId, data) {
  fbSaving(true);
  try {
    await db.collection(col).doc(docId).set(data);
    return true;
  } catch(e) {
    toast2('❌ Firebase : ' + e.message, 'var(--red)');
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
    toast2('❌ Firebase : ' + e.message, 'var(--red)');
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
    toast2('❌ Firebase : ' + e.message, 'var(--red)');
    return false;
  } finally {
    fbSaving(false);
  }
}
