/* ── Boîte à idées ── */

function renderBanner() {
  document.getElementById('boite-idees-banner').style.display = DB.boiteIdees.ouverte ? 'block' : 'none';
}

function openBiModal()  { document.getElementById('bi-modal').classList.add('show'); }
function closeBiModal() { document.getElementById('bi-modal').classList.remove('show'); }

async function submitIdee() {
  var txt  = gv('bi-txt');
  var cat  = gv('bi-cat');
  var cls  = gv('bi-cls');
  var anon = document.getElementById('bi-anon').checked;

  if (!txt) { toast2('Écrivez votre idée avant d\'envoyer.', 'var(--red)', 'fa-circle-xmark'); return; }

  var idea = {
    txt: txt, cat: cat,
    cls: anon ? 'Anonyme' : cls || 'Anonyme',
    date: new Date().toLocaleDateString('fr-FR'),
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  var id = await fbAdd('idees', idea);
  if (!id) return;

  idea._id = id;
  DB.boiteIdees.idees.unshift(idea);
  closeBiModal();
  document.getElementById('bi-txt').value = '';
  toast2('Votre idée a été envoyée !', null, 'fa-lightbulb');
}
