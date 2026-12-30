/* ── Page Contacts ── */

/* ── Config du site (identité, coordonnées, réseaux) — source unique : config/site ── */
function renderSiteConfig() {
  var c = DB.siteConfig;
  setTxt2('site-title-txt',    'LYNAQE — Kaffrine');
  setTxt2('site-subtitle-txt', c.signification);
  setTxt2('footer-adresse',    c.adresse);
  setTxt2('footer-tel',        c.telephone);
  setTxt2('footer-email',      c.email);
  setTxt2('contact-tel',       c.telephone);
  setTxt2('contact-email',     c.email);
  setTxt2('contact-adresse',   c.adresse);

  var r = c.reseaux || {};
  setHref('soc-instagram', r.instagram);
  setHref('soc-tiktok',    r.tiktok);
  setHref('soc-youtube',   r.youtube);
  setHref('soc-facebook',  r.facebook);
}
function setTxt2(id, val) { var el = document.getElementById(id); if (el && val) el.textContent = val; }
function setHref(id, val) { var el = document.getElementById(id); if (el && val) el.href = val; }

function renderFAQ() {
  document.getElementById('faq-pub').innerHTML = DB.faq.map(function(f) {
    return '<div class="faq-item">' +
      '<div class="faq-q" onclick="tFaq(this)">' +
      '<span><i class="fas fa-circle-question" style="color:var(--blue);margin-right:9px"></i>' + f.q + '</span>' +
      '<span class="fchev"><i class="fas fa-chevron-down" aria-hidden="true"></i></span></div>' +
      '<div class="faq-a">' + f.r + '</div>' +
      '</div>';
  }).join('');
}

function tFaq(el) {
  var a = el.nextElementSibling;
  a.classList.toggle('open');
  el.querySelector('.fchev').style.transform = a.classList.contains('open') ? 'rotate(180deg)' : 'rotate(0)';
}

/* ── Formulaire de contact — envoi réel vers Firestore (lecture réservée au Super Admin) ── */
async function submitContact() {
  var nom     = gv('ct-nom');
  var qualite = gv('ct-qualite');
  var msg     = gv('ct-msg');
  var err     = document.getElementById('ct-err');
  var btn     = document.getElementById('ct-submit-btn');

  if (err) err.style.display = 'none';
  if (!nom || !msg) {
    if (err) {
      err.style.display = 'block';
      err.innerHTML = '<i class="fas fa-circle-exclamation"></i> Nom et message sont obligatoires.';
    }
    return;
  }

  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi…'; }

  var data = {
    nom: nom, qualite: qualite || 'Visiteur', message: msg,
    date: new Date().toLocaleDateString('fr-FR'),
    lu: false,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  var id = await fbAdd('contacts', data);

  if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Envoyer'; }

  if (!id) return; // fbAdd affiche déjà un toast d'erreur en cas d'échec

  document.getElementById('ct-nom').value = '';
  document.getElementById('ct-msg').value = '';
  toast2('Message envoyé ! La direction vous répondra si nécessaire.', null, 'fa-circle-check');
}
