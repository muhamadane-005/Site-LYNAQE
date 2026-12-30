/* ═══════════════════════════════════════════
   ADMIN — Actions CRUD (Firebase)
═══════════════════════════════════════════ */

/* ── Paramètres du site (config/site) ── */
async function saveSiteConfig() {
  var data = {
    signification: gv('f-site-sign'),
    devise:        gv('f-site-devise'),
    telephone:     gv('f-site-tel'),
    email:         gv('f-site-email'),
    adresse:       gv('f-site-adresse'),
    anneeCreation: gv('f-site-anneec'),
    anneeScolaire: gv('f-site-anneesc'),
    reseaux: {
      instagram: gv('f-site-instagram'),
      tiktok:    gv('f-site-tiktok'),
      youtube:   gv('f-site-youtube'),
      facebook:  gv('f-site-facebook')
    },
    // fbSet() remplace tout le document : il faut réécrire les diapositives et les partenaires
    // existants pour ne pas les effacer en enregistrant juste les coordonnées/l'identité.
    slides: DB.siteConfig.slides || [],
    partners: DB.siteConfig.partners || []
  };
  var ok = await fbSet('config', 'site', data); if (!ok) return;
  DB.siteConfig = Object.assign({}, DB.siteConfig, data);
  renderSiteConfig();
  toast2('Paramètres du site mis à jour !', null, 'fa-circle-check');
}

/* ── Diapositives du slider d'accueil (config/site.slides) ── */
async function addSlide() {
  var label = gv('f-sl-label'), icon = gv('f-sl-icon') || 'fas fa-star',
      title = gv('f-sl-title'), sub = gv('f-sl-sub');
  if (!pfHasPhoto('f-sl-img') || !title) { toast2('Image et titre obligatoires', 'var(--red)', 'fa-circle-xmark'); return; }
  if (PF.busy) return; PF.busy = true;
  var ph = await pfPhotoResolve('f-sl-img', 'slide');   // adresse saisie OU fichier téléversé (Storage)
  if (!ph.ok) { PF.busy = false; return; }
  var img = ph.url;

  var slides = (DB.siteConfig.slides || []).slice();
  slides.push({ img: img, icon: icon, label: label, title: title, sub: sub });

  var data = Object.assign({}, DB.siteConfig, { slides: slides });
  delete data.nom; // "nom" n'est pas un champ Firestore (valeur de secours locale uniquement)
  var ok = await fbSet('config', 'site', data); PF.busy = false;
  if (!ok) { pfDiscard(ph.path); return; }

  DB.siteConfig.slides = slides;
  renderSlider();
  toast2('Diapositive ajoutée !', null, 'fa-circle-check');
  openPanel('site-config', document.querySelector('.sb-link.active'));
}

async function delSlide(i) {
  if (!confirmDel('Supprimer cette diapositive ?')) return;
  var slides = (DB.siteConfig.slides || []).slice();
  var removed = slides.splice(i, 1);

  var data = Object.assign({}, DB.siteConfig, { slides: slides });
  delete data.nom;
  var ok = await fbSet('config', 'site', data);
  if (!ok) { slides.splice(i, 0, removed[0]); return; }

  DB.siteConfig.slides = slides;
  renderSlider();
  openPanel('site-config', document.querySelector('.sb-link.active'));
}

/* ── Partenaires (bandeau au-dessus du pied de page, config/site.partners) ── */
async function addPartner() {
  var name = gv('f-pt-name'), url = gv('f-pt-url'), desc = gv('f-pt-desc');
  if (!name || !pfHasPhoto('f-pt-logo')) { toast2('Nom et logo obligatoires', 'var(--red)', 'fa-circle-xmark'); return; }
  if (PF.busy) return; PF.busy = true;
  var ph = await pfPhotoResolve('f-pt-logo', 'partenaire');   // adresse saisie OU fichier téléversé (Storage)
  if (!ph.ok) { PF.busy = false; return; }
  var logo = ph.url;

  var partners = (DB.siteConfig.partners || []).slice();
  partners.push({ name: name, logo: logo, url: url, description: desc, actif: true });

  var data = Object.assign({}, DB.siteConfig, { partners: partners });
  delete data.nom;
  var ok = await fbSet('config', 'site', data); PF.busy = false;
  if (!ok) { pfDiscard(ph.path); return; }

  DB.siteConfig.partners = partners;
  renderPartners();
  toast2('Partenaire ajouté !', null, 'fa-circle-check');
  openPanel('site-config', document.querySelector('.sb-link.active'));
}

async function delPartner(i) {
  if (!confirmDel('Supprimer ce partenaire ?')) return;
  var partners = (DB.siteConfig.partners || []).slice();
  var removed = partners.splice(i, 1);

  var data = Object.assign({}, DB.siteConfig, { partners: partners });
  delete data.nom;
  var ok = await fbSet('config', 'site', data);
  if (!ok) { partners.splice(i, 0, removed[0]); return; }

  DB.siteConfig.partners = partners;
  renderPartners();
  openPanel('site-config', document.querySelector('.sb-link.active'));
}

async function togglePartnerActif(i) {
  var partners = (DB.siteConfig.partners || []).slice();
  if (!partners[i]) return;
  partners[i] = Object.assign({}, partners[i], { actif: partners[i].actif === false });

  var data = Object.assign({}, DB.siteConfig, { partners: partners });
  delete data.nom;
  var ok = await fbSet('config', 'site', data); if (!ok) return;

  DB.siteConfig.partners = partners;
  renderPartners();
  openPanel('site-config', document.querySelector('.sb-link.active'));
}

async function movePartner(i, dir) {
  var partners = (DB.siteConfig.partners || []).slice();
  var j = i + dir;
  if (j < 0 || j >= partners.length) return;
  var tmp = partners[i]; partners[i] = partners[j]; partners[j] = tmp;

  var data = Object.assign({}, DB.siteConfig, { partners: partners });
  delete data.nom;
  var ok = await fbSet('config', 'site', data); if (!ok) return;

  DB.siteConfig.partners = partners;
  renderPartners();
  openPanel('site-config', document.querySelector('.sb-link.active'));
}

/* ── Chiffres clés (page d'accueil) ── */
async function saveStats() {
  var data = { bac: gv('f-st-bac'), elv: gv('f-st-elv'), brs: gv('f-st-brs') };
  var ok = await fbSet('config', 'stats', data); if (!ok) return;
  DB.stats = data;
  renderAccueil();
  toast2('Chiffres clés mis à jour !', null, 'fa-circle-check');
}

/* ── Corps militaire (organigramme) ── */
window.__militaireCorpsSeedAvailable = true; // À retirer une fois l'import effectué et vérifié
async function addMilitaireCorps() {
  var nom = gv('f-mc-nom'), grade = gv('f-mc-grade'), tier = gv('f-mc-tier');
  if (!nom || !tier) { toast2('Nom et groupe obligatoires', 'var(--red)', 'fa-circle-xmark'); return; }
  var data = {
    nom: nom, grade: grade, role: gv('f-mc-role'), description: gv('f-mc-desc'),
    tier: tier, badgeLabel: gv('f-mc-badge') || grade, badgeClass: gv('f-mc-badgeclass') || 'badge-navy',
    ordre: parseInt(gv('f-mc-ordre'), 10) || (DB.militaireCorps.length + 1),
    photo: gv('f-mc-photo') || 'assets/img/Colonel.jpg',
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  var id = await fbAdd('militaire-corps', data); if (!id) return;
  data._id = id; DB.militaireCorps.push(data);
  renderMilitaireCorps(); toast2('Membre ajouté !', null, 'fa-shield-halved'); openPanel('militaire-corps-admin', document.querySelector('.sb-link.active'));
}
async function delMilitaireCorps(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('militaire-corps', id); if (!ok) return;
  DB.militaireCorps = DB.militaireCorps.filter(function(p) { return p._id !== id; });
  renderMilitaireCorps(); openPanel('militaire-corps-admin', document.querySelector('.sb-link.active'));
}
async function seedMilitaireCorps() {
  if (DB.militaireCorps.length) { toast2('Déjà des membres publiés — import annulé', 'var(--red)', 'fa-circle-xmark'); return; }
  var seed = [
    { nom:'Colonel Cheikhna Dieng', grade:'Colonel', role:"Autorité Suprême de l'Encadrement Militaire", description:"Il a autorité sur l'ensemble du personnel militaire. Il supervise toutes les opérations, la discipline générale et la stratégie d'encadrement du LYNAQE Kaffrine.", tier:'autorite-supreme', badgeLabel:'MILITAIRE', badgeClass:'badge-gold', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Commandant Mamadou Bassirou Ndao', grade:'Commandant', role:'Responsable des Forces', description:'Bras droit du Colonel et manager opérationnel de toutes les forces militaires du lycée. Il planifie et coordonne les actions sur le terrain.', tier:'responsable-forces', badgeLabel:'MILITAIRE', badgeClass:'badge-silver', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Poste à pourvoir', grade:'Intendant', role:'Corps Militaire', description:'Ce responsable gère la logistique, les équipements et l\'administration interne du corps militaire.', tier:'intendance', badgeLabel:'Intendance', badgeClass:'badge-navy', vacant:true, ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Capitaine Sakho Lo', grade:'Capitaine', role:'Surveillant des internats', tier:'surveillant-internats', badgeLabel:'Internats', badgeClass:'badge-teal', ordre:2, photo:'assets/img/Colonel.jpg' },
    { nom:'Capitaine William Diatta', grade:'Capitaine', role:'Commandant de Brigade — 1er Cycle', description:'Gère les affaires militaires de tous les élèves du premier cycle.', tier:'brigade-1er-cycle', badgeLabel:'1er Cycle', badgeClass:'badge-navy', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Capitaine Mansour Mbaye', grade:'Capitaine', role:'Commandant de Brigade — 2nd Cycle', description:'Gère les affaires militaires de tous les élèves du second cycle.', tier:'brigade-2nd-cycle', badgeLabel:'2nd Cycle', badgeClass:'badge-navy', ordre:2, photo:'assets/img/Colonel.jpg' },
    { nom:'Chef Oumar Camara',      tier:'chef-retraite', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Major Pathé Sarr',       tier:'chef-retraite', ordre:2, photo:'assets/img/Colonel.jpg' },
    { nom:'Chef Moustapha Ngirane', tier:'chef-retraite', ordre:3, photo:'assets/img/Colonel.jpg' },
    { nom:'Major Secka Ndiour',     tier:'chef-retraite', ordre:4, photo:'assets/img/Colonel.jpg' },
    { nom:'Major Seck',             tier:'chef-retraite', ordre:5, photo:'assets/img/Colonel.jpg' },
    { nom:'Adjudant Chef El Hadj Dièye', grade:'Adjudant Chef', role:"Secrétaire du commandant d'établissement", tier:'chef-retraite', ordre:6 },
    { nom:'Adjudant Major Babacar Ndiaye', grade:'Adjudant Major', role:'Infirmier', tier:'chef-retraite', ordre:7 },
    { nom:'Yacine Mbodj',           tier:'chef-gendarme', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Gnaling Takky',          tier:'chef-gendarme', ordre:2, photo:'assets/img/Colonel.jpg' },
    { nom:'Anna Codou Ndiaye',      tier:'chef-gendarme', ordre:3, photo:'assets/img/Colonel.jpg' },
    { nom:'Ramatoulaye Mané',       tier:'chef-gendarme', ordre:4, photo:'assets/img/Colonel.jpg' },
    { nom:'Agnès Marième Gning',     tier:'chef-gendarme', ordre:5, photo:'assets/img/Colonel.jpg' },
    { nom:'Khady Mademba Dieye',    tier:'chef-gendarme', ordre:6, photo:'assets/img/Colonel.jpg' }
  ];
  var batch = db.batch();
  seed.forEach(function(p) {
    var ref = db.collection('militaire-corps').doc();
    batch.set(ref, Object.assign({}, p, { createdAt: firebase.firestore.FieldValue.serverTimestamp() }));
  });
  try {
    await batch.commit();
    toast2('Import terminé — ' + seed.length + ' membres importés', null, 'fa-circle-check');
    await loadFromFirestore();
    openPanel('militaire-corps-admin', document.querySelector('.sb-link.active'));
    renderMilitaireCorps();
  } catch (e) {
    await fbFail(e, 'import');
  }
}

/* ── Photos galerie (grille "moderne") ── */
window.__galeriePhotosSeedAvailable = true; // À retirer une fois l'import effectué et vérifié
async function addGaleriePhoto() {
  var title = gv('f-gp-title'), cat = gv('f-gp-cat'), img = gv('f-gp-img');
  if (!title || !img) { toast2('Titre et image obligatoires', 'var(--red)', 'fa-circle-xmark'); return; }
  var badgeMap = { solidarite:'badge-solidarite', apercu:'badge-apercu', remises:'badge-remises', sport:'badge-sport', culture:'badge-culture', vie:'badge-vie' };
  var labelMap = { solidarite:'Solidarité & Dons', apercu:'Aperçu LYNAQE', remises:'Remises de Prix', sport:'Sport', culture:'Culture', vie:'Vie Scolaire' };
  var data = {
    title: title, sub: gv('f-gp-sub'), cat: cat, img: img,
    badge: badgeMap[cat] || '', label: labelMap[cat] || '',
    ordre: parseInt(gv('f-gp-ordre'), 10) || (DB.galeriePhotos.length + 1),
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  var id = await fbAdd('galerie-photos', data); if (!id) return;
  data._id = id; DB.galeriePhotos.push(data);
  renderGallery('all'); toast2('Photo ajoutée !', null, 'fa-camera'); openPanel('photos-manage', document.querySelector('.sb-link.active'));
}
async function delGaleriePhoto(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('galerie-photos', id); if (!ok) return;
  DB.galeriePhotos = DB.galeriePhotos.filter(function(p) { return p._id !== id; });
  renderGallery('all'); openPanel('photos-manage', document.querySelector('.sb-link.active'));
}
async function seedGaleriePhotos() {
  if (DB.galeriePhotos.length) { toast2('Déjà des photos publiées — import annulé', 'var(--red)', 'fa-circle-xmark'); return; }
  var seed = [
    { cat:'solidarite', badge:'badge-solidarite', label:'Solidarité & Dons', title:'On apprend aussi la tendresse', sub:'Action sociale · LYNAQE Kaffrine 2024/2025', img:'assets/img/dons 1.jpg' },
    { cat:'solidarite', badge:'badge-solidarite', label:'Solidarité & Dons', title:'Distribution de fournitures scolaires', sub:'Don aux élèves défavorisés · 2024', img:'assets/img/dons.jpg' },
    { cat:'solidarite', badge:'badge-solidarite', label:'Solidarité & Dons', title:'Collecte solidaire inter-classes', sub:'Vie associative · LYNAQE Kaffrine 2025', img:'assets/img/visite des mamans.jpeg' },
    { cat:'apercu', badge:'badge-apercu', label:'Aperçu LYNAQE', title:"Le Lycée d'Excellence de Kaffrine", sub:"Vue d'ensemble · Campus 2024", img:'assets/img/campus.jpg' },
    { cat:'apercu', badge:'badge-apercu', label:'Aperçu LYNAQE', title:'Nos salles de classe modernes', sub:'Infrastructure · LYNAQE Kaffrine', img:'assets/img/apercu.jpg' },
    { cat:'apercu', badge:'badge-apercu', label:'Aperçu LYNAQE', title:'Bibliothèque et espace de lecture', sub:'Ressources éducatives · 2024', img:'assets/img/terrain de sport.jpg' },
    { cat:'apercu', badge:'badge-apercu', label:'Aperçu LYNAQE', title:'Salle informatique équipée', sub:'Technologies · LYNAQE Kaffrine 2025', img:'assets/img/equipe robotique.png' },
    { cat:'remises', badge:'badge-remises', label:'Remises de Prix', title:'Cérémonie de remise des prix 2024', sub:'Excellence académique · LYNAQE Kaffrine', img:'assets/img/4 avril.jpeg' },
    { cat:'remises', badge:'badge-remises', label:'Remises de Prix', title:'Palmarès annuel des meilleurs élèves', sub:'Distinction · 2024/2025', img:'assets/img/lecon de vie.jpg' },
    { cat:'remises', badge:'badge-remises', label:'Remises de Prix', title:'Les lauréats du concours national', sub:'Fierté · LYNAQE Kaffrine 2025', img:'assets/img/encardrants.jpeg' },
    { cat:'sport', badge:'badge-sport', label:'Sport', title:'Finale inter-lycées de football', sub:'Tournoi régional · Kaffrine 2024', img:'assets/img/interclasse equipe 1.jpg' },
    { cat:'sport', badge:'badge-sport', label:'Sport', title:'Équipe féminine de basketball', sub:'USSU · LYNAQE Kaffrine 2024', img:'assets/img/equipe filles.jpg' },
    { cat:'sport', badge:'badge-sport', label:'Sport', title:'Cross-country scolaire annuel', sub:'Athlétisme · 2025', img:'assets/img/interclasse 2025.jpg' },
    { cat:'culture', badge:'badge-culture', label:'Culture', title:'Soirée culturelle et artistique', sub:'Arts & traditions · LYNAQE Kaffrine 2024', img:'assets/img/culture peulhs.jpg' },
    { cat:'culture', badge:'badge-culture', label:'Culture', title:'Concours de poésie et déclamation', sub:'Lettres · 2024/2025', img:'assets/img/Civisme et citoyenneté 2.jpg' },
    { cat:'culture', badge:'badge-culture', label:'Culture', title:'Exposition arts plastiques', sub:'Créativité · LYNAQE Kaffrine', img:'assets/img/les wolofs.jpg' },
    { cat:'vie', badge:'badge-vie', label:'Vie Scolaire', title:'Rentrée scolaire 2024/2025', sub:'Accueil des nouveaux élèves · Kaffrine', img:"assets/img/l'arrivée des secondes.jpeg" },
    { cat:'vie', badge:'badge-vie', label:'Vie Scolaire', title:'Séance de révision collective', sub:'Travail en groupe · 2025', img:'assets/img/S1A+S1B.jpeg' },
    { cat:'vie', badge:'badge-vie', label:'Vie Scolaire', title:'Cours de sciences en laboratoire', sub:'SVT / Physique · LYNAQE Kaffrine', img:'assets/img/science.jpg' }
  ];
  var batch = db.batch();
  seed.forEach(function(p, i) {
    var ref = db.collection('galerie-photos').doc();
    batch.set(ref, Object.assign({}, p, { ordre: i + 1, createdAt: firebase.firestore.FieldValue.serverTimestamp() }));
  });
  try {
    await batch.commit();
    toast2('Import terminé — ' + seed.length + ' photos importées', null, 'fa-circle-check');
    await loadFromFirestore();
    openPanel('photos-manage', document.querySelector('.sb-link.active'));
    renderGallery('all');
  } catch (e) {
    await fbFail(e, 'import');
  }
}

/* ── Messages ── */
async function saveMessages() {
  var pn = gv('f-pnom'), pm = gv('f-pmsg'), cn = gv('f-cnom'), cm = gv('f-cmsg');
  if (!pn) return;
  var ok = await fbSet('config', 'messages', { pNom: pn, pMsg: pm, cNom: cn, cMsg: cm });
  if (!ok) return;
  DB.proviseur  = { nom: pn, msg: pm };
  DB.commandant = { nom: cn, msg: cm };
  renderAccueil();
  toast2('Messages mis à jour !', null, 'fa-circle-check');
}

/* ── Palmarès : voir palmares-admin.js (addPalmares, delPalmares, delPalmDistinction, exportPalmaresPDF…) ── */

/* ── Journal ── */

async function addJournalNumero() {
  var num = gv('f-jnum'), tit = gv('f-jtit'), dat = gv('f-jdate'), desc = gv('f-jdesc'), pdf = gv('f-jpdf');
  if (!tit) { toast2('Titre obligatoire', 'var(--red)', 'fa-circle-xmark'); return; }
  if (PF.busy) return; PF.busy = true;
  var ph = await pfPhotoResolve('f-jimg', 'journal');   // couverture facultative : adresse saisie OU fichier téléversé (Storage)
  if (!ph.ok) { PF.busy = false; return; }
  var img = ph.url;
  var data = { numero: num, titre: tit, date: dat, desc, pdfUrl: pdf || null, img: img || null, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
  var id = await fbAdd('journal-numeros', data); PF.busy = false;
  if (!id) { pfDiscard(ph.path); return; }
  data._id = id; DB.journal.numeros.unshift(data);
  renderJournal(); toast2('Numéro publié !', null, 'fa-newspaper'); openPanel('journal-admin', null);
}
async function delJournalNumero(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('journal-numeros', id); if (!ok) return;
  DB.journal.numeros = DB.journal.numeros.filter(function(n) { return n._id !== id; });
  renderJournal(); openPanel('journal-admin', null);
}
async function addJournalActu() {
  var tit = gv('f-jatit'), tag = gv('f-jatag'), desc = gv('f-jadesc');
  if (!tit) return;
  DB.journal.actus.unshift({ titre: tit, tag: tag || 'Actu', desc });
  var ok = await fbSet('config', 'journal', { actus: DB.journal.actus });
  if (!ok) { DB.journal.actus.shift(); return; }
  renderJournal(); toast2('Actualité ajoutée !', null, 'fa-bullhorn'); openPanel('journal-admin', null);
}
async function delJournalActu(i) {
  if (!confirmDel()) return;
  var removed = DB.journal.actus.splice(i, 1);
  var ok = await fbSet('config', 'journal', { actus: DB.journal.actus });
  if (!ok) { DB.journal.actus.splice(i, 0, removed[0]); return; }
  renderJournal(); openPanel('journal-admin', null);
}

/* ── Leçons de vie : voir assets/js/admin/lecons-admin.js (Gestion des Leçons de vie) ── */

/* ── Albums ── */
async function addAlbum() {
  var n = gv('f-anom'), d = gv('f-adate');
  if (!n) { toast2('Nom obligatoire', 'var(--red)', 'fa-circle-xmark'); return; }
  if (!galFiles.length) { toast2('Sélectionnez au moins une image', 'var(--red)', 'fa-circle-xmark'); return; }
  var btn = document.getElementById('btn-publish-album');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi…'; }
  var progWrap = document.getElementById('gal-progress-wrap');
  var progBar  = document.getElementById('gal-progress-bar');
  var progTxt  = document.getElementById('gal-progress-txt');
  if (progWrap) progWrap.style.display = 'block';
  try {
    var urls = [], total = galFiles.length;
    for (var i = 0; i < total; i++) {
      var file = galFiles[i];
      var path = 'albums/' + n.replace(/[^a-zA-Z0-9]/g, '_') + '/' + Date.now() + '_' + (LynBlob.legacy() ? file.name : LynBlob.safeName(file.name));
      if (progTxt) progTxt.textContent = 'Envoi image ' + (i + 1) + ' / ' + total + ' : ' + file.name;
      if (progBar) progBar.style.width = Math.round((i / total) * 100) + '%';
      urls.push(await uploadImage(file, path));
    }
    if (progBar) progBar.style.width = '100%';
    if (progTxt) progTxt.textContent = 'Finalisation…';
    var data = { nom: n, date: d || '2025', nb: urls.length, img: urls[0], images: urls, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
    var id = await fbAdd('albums', data); if (!id) throw new Error('Échec Firestore');
    data._id = id; DB.albums.unshift(data); galFiles = [];
    renderAlbums(); toast2('Album publié (' + urls.length + ' photo' + (urls.length > 1 ? 's' : '') + ') !', null, 'fa-camera'); openPanel('albums-list', null);
  } catch(e) {
    if (!LynBlob.legacy() && urls && urls.length) LynBlob.remove(urls);   // photos déjà envoyées d'un album non enregistré : nettoyage (orphelins)
    if (e && /^blob\//.test(e.code || '')) toast2(e.message, 'var(--red)', 'fa-circle-xmark'); else await fbFail(e, 'envoi des photos');
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-rocket"></i> Publier l\'album'; }
    if (progWrap) progWrap.style.display = 'none';
  }
}
async function delAlbum(id) {
  if (!confirmDel()) return;
  var alb = DB.albums.filter(function(a) { return a._id === id; })[0];
  var ok = await fbDel('albums', id); if (!ok) return;
  if (alb && !LynBlob.legacy()) LynBlob.remove([].concat(alb.images || [], alb.img || []));   // nettoyage des fichiers Blob de l'album (adresses d'autre origine ignorées)
  DB.albums = DB.albums.filter(function(a) { return a._id !== id; });
  renderAlbums(); openPanel('albums-list', null);
}

/* ── GTD ── */
async function addGTDGroupe() {
  var nom = gv('f-gnom'), rg = gv('f-respg'), rf = gv('f-respf');
  if (!nom || !rg || !rf) { toast2('Nom et responsables obligatoires', 'var(--red)', 'fa-circle-xmark'); return; }
  var edt = [];
  for (var i = 0; i < edtCount; i++) { var j = gv('edt-jour-' + i), m = gv('edt-mat-' + i); if (j && m) edt.push({ jour: j, mat: m }); }
  if (!edt.length) { toast2('Ajoutez au moins un créneau', 'var(--red)', 'fa-circle-xmark'); return; }
  var membres = [], membreUids = [];
  for (var k = 0; k < 6; k++) {
    var mb = gv('mbr-' + k); if (mb) membres.push(mb);
    var mbUid = gv('mbr-uid-' + k); if (mbUid) membreUids.push(mbUid);
  }
  var data = { nom, edt, respG: rg, respF: rf, membres, membreUids, rapports: [] };
  var id = await fbAdd('gtd', data); if (!id) return;
  data.id = id; DB.gtdGroupes.push(data);
  toast2('Groupe "' + nom + '" créé !', null, 'fa-microscope'); openPanel('gtd-manage', document.querySelector('.sb-link.active'));
}
async function delGTD(gid) {
  if (!confirmDel('Supprimer ce groupe et tous ses rapports ?')) return;
  var ok = await fbDel('gtd', gid); if (!ok) return;
  DB.gtdGroupes = DB.gtdGroupes.filter(function(g) { return g.id !== gid; });
  toast2('Groupe supprimé', null, 'fa-trash-can'); openPanel('gtd-manage', document.querySelector('.sb-link.active'));
}
async function addRapportGTD() {
  var g = DB.gtdGroupes.find(function(x) { return x.id === cGtdId; }); if (!g) return;
  var dt = gv('f-rdate'), mt = gv('f-rmat'), tr = gv('f-rtrav'), ab = gv('f-rabs');
  if (!dt || !tr) { toast2('Date et travail obligatoires', 'var(--red)', 'fa-circle-xmark'); return; }
  var rp = { date: new Date(dt).toLocaleDateString('fr-FR'), mat: mt, trav: tr, abs: ab || '0' };
  g.rapports.unshift(rp);
  var ok = await fbSet('gtd', g.id, g); if (!ok) { g.rapports.shift(); return; }
  toast2('Rapport soumis !', null, 'fa-clipboard-check'); openPanel('gtd-rapports-list', document.querySelector('.sb-link.active'));
}

/* ── FAQ ── */
async function addFaq() {
  var q = gv('f-fq'), r = gv('f-fr'); if (!q || !r) return;
  var data = { q, r, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
  var id = await fbAdd('faq', data); if (!id) return;
  data._id = id; DB.faq.push(data);
  renderFAQ(); toast2('Question ajoutée !', null, 'fa-circle-question'); openPanel('faq-admin', null);
}
async function delFaq(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('faq', id); if (!ok) return;
  DB.faq = DB.faq.filter(function(f) { return f._id !== id; });
  renderFAQ(); openPanel('faq-admin', null);
}

/* ── Militaire ── */
async function saveMilStats() {
  var s1 = parseInt(gv('f-ms1')) || 0, s2 = parseInt(gv('f-ms2')) || 0, s3 = parseInt(gv('f-ms3')) || 0;
  DB.militaire.stats = { exercices: s1, heures: s2, ceremonies: s3 };
  var ok = await fbSet('config', 'militaire', { stats: DB.militaire.stats, agenda: DB.militaire.agenda }); if (!ok) return;
  renderMilitaire(); toast2('Chiffres mis à jour !', null, 'fa-shield-halved'); openPanel('militaire-admin', null);
}
async function addMilAgenda() {
  var d = gv('f-mdate'), t = gv('f-mtit'), desc = gv('f-mdesc'); if (!d || !t) return;
  DB.militaire.agenda.push({ date: d, tit: t, desc: desc || '' });
  var ok = await fbSet('config', 'militaire', { stats: DB.militaire.stats, agenda: DB.militaire.agenda });
  if (!ok) { DB.militaire.agenda.pop(); return; }
  renderMilitaire(); toast2('Événement ajouté !', null, 'fa-calendar-plus'); openPanel('militaire-admin', null);
}
async function delMilAgenda(i) {
  if (!confirmDel()) return;
  var rem = DB.militaire.agenda.splice(i, 1);
  var ok = await fbSet('config', 'militaire', { stats: DB.militaire.stats, agenda: DB.militaire.agenda });
  if (!ok) { DB.militaire.agenda.splice(i, 0, rem[0]); return; }
  renderMilitaire(); openPanel('militaire-admin', null);
}

/* ── Messages de contact (formulaire public) ── */
async function loadContactsAdmin() {
  try {
    var snap = await db.collection('contacts').orderBy('createdAt', 'desc').get();
    DB.contacts = snap.docs.map(function(d) { return Object.assign({ _id: d.id }, d.data()); });
  } catch (e) {
    console.error('Erreur chargement messages de contact :', e);
  }
}
async function toggleContactLu(id) {
  var c = DB.contacts.find(function(x) { return x._id === id; });
  if (!c) return;
  var data = Object.assign({}, c, { lu: !c.lu });
  delete data._id;
  var ok = await fbSet('contacts', id, data);
  if (!ok) return;
  c.lu = !c.lu;
  openPanel('contacts-list', document.querySelector('.sb-link.active'));
}
async function delContactMsg(id) {
  if (!confirmDel('Supprimer ce message ?')) return;
  var ok = await fbDel('contacts', id); if (!ok) return;
  DB.contacts = DB.contacts.filter(function(c) { return c._id !== id; });
  openPanel('contacts-list', document.querySelector('.sb-link.active'));
}

/* ── Boîte à idées ── */
async function toggleBoite() {
  DB.boiteIdees.ouverte = !DB.boiteIdees.ouverte;
  var ok = await fbSet('config', 'boite', { ouverte: DB.boiteIdees.ouverte });
  if (!ok) { DB.boiteIdees.ouverte = !DB.boiteIdees.ouverte; return; }
  renderBanner(); toast2(DB.boiteIdees.ouverte ? 'Boîte ouverte !' : 'Boîte fermée.', null, DB.boiteIdees.ouverte ? 'fa-lightbulb' : 'fa-lock'); openPanel('boite-admin', null);
}

/* ── Élèves (students/{uid} + users/{uid}.role='eleve') ── */
async function loadElevesAdmin() {
  try {
    var snap = await db.collection('students').get();
    DB.students = snap.docs.map(function(d) { return Object.assign({ uid: d.id }, d.data()); });
  } catch (e) {
    console.error('Erreur chargement élèves :', e);
  }
}

/* La création, la modification et l'activation des élèves passent par les Cloud Functions : voir admin/comptes.js. */

/* ── Galerie upload ── */
var galFiles = [];

function handleGalFiles(files) {
  if (!files || !files.length) return;
  Array.from(files).forEach(function(f) { if (f.type.startsWith('image/')) galFiles.push(f); });
  renderGalPreviews();
}

function renderGalPreviews() {
  var wrap = document.getElementById('gal-preview-wrap');
  var grid = document.getElementById('gal-previews');
  var cnt  = document.getElementById('gal-preview-count');
  if (!wrap || !grid || !cnt) return;
  if (!galFiles.length) { wrap.style.display = 'none'; grid.innerHTML = ''; return; }
  wrap.style.display = 'block'; cnt.textContent = galFiles.length; grid.innerHTML = '';
  galFiles.forEach(function(file, i) {
    var item = document.createElement('div');
    item.className = 'gal-prev-item';
    item.innerHTML = '<img src="" alt="' + file.name + '"><button class="gal-prev-del" onclick="removeGalFile(' + i + ')" title="Supprimer"><i class="fas fa-xmark"></i></button><div class="gal-prev-name">' + file.name + '</div>';
    grid.appendChild(item);
    var r = new FileReader();
    r.onload = function(e) { item.querySelector('img').src = e.target.result; };
    r.readAsDataURL(file);
  });
}

function removeGalFile(i) { galFiles.splice(i, 1); renderGalPreviews(); }

function clearGalFiles() {
  galFiles = [];
  var inp = document.getElementById('gal-input');
  if (inp) inp.value = '';
  renderGalPreviews();
}

function uploadImage(file, path) {
  if (!LynBlob.legacy()) return LynBlob.upload(file, path).then(function(u) { return u.url; });   // Vercel Blob (magasin privé : albums)
  return new Promise(function(resolve, reject) {   // ── Ancien code Firebase Storage (retour arrière) ──
    var ref  = storage.ref(path);
    var task = ref.put(file);
    task.on('state_changed', null, reject, function() {
      task.snapshot.ref.getDownloadURL().then(resolve).catch(reject);
    });
  });
}
