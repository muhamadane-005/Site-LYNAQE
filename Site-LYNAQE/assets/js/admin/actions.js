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
  toast2('✅ Paramètres du site mis à jour !');
}

/* ── Diapositives du slider d'accueil (config/site.slides) ── */
async function addSlide() {
  var img = gv('f-sl-img'), label = gv('f-sl-label'), icon = gv('f-sl-icon') || 'fas fa-star',
      title = gv('f-sl-title'), sub = gv('f-sl-sub');
  if (!img || !title) { toast2('❌ Image et titre obligatoires', 'var(--red)'); return; }

  var slides = (DB.siteConfig.slides || []).slice();
  slides.push({ img: img, icon: icon, label: label, title: title, sub: sub });

  var data = Object.assign({}, DB.siteConfig, { slides: slides });
  delete data.nom; // "nom" n'est pas un champ Firestore (valeur de secours locale uniquement)
  var ok = await fbSet('config', 'site', data); if (!ok) return;

  DB.siteConfig.slides = slides;
  renderSlider();
  toast2('✅ Diapositive ajoutée !');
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
  var name = gv('f-pt-name'), logo = gv('f-pt-logo'), url = gv('f-pt-url'), desc = gv('f-pt-desc');
  if (!name || !logo) { toast2('❌ Nom et logo obligatoires', 'var(--red)'); return; }

  var partners = (DB.siteConfig.partners || []).slice();
  partners.push({ name: name, logo: logo, url: url, description: desc, actif: true });

  var data = Object.assign({}, DB.siteConfig, { partners: partners });
  delete data.nom;
  var ok = await fbSet('config', 'site', data); if (!ok) return;

  DB.siteConfig.partners = partners;
  renderPartners();
  toast2('✅ Partenaire ajouté !');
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
  toast2('✅ Chiffres clés mis à jour !');
}

/* ── Corps militaire (organigramme) ── */
window.__militaireCorpsSeedAvailable = true; // À retirer une fois l'import effectué et vérifié
/** Création ou, si un membre est en cours de modification, mise à jour. Sans photo renseignée, aucune photo n'est inventée :
 *  le site affiche les initiales (l'ancienne valeur par défaut « Colonel.jpg » faisait apparaître le visage du Colonel sur tous les profils). */
window.__mcEditId = null;
async function addMilitaireCorps() {
  var nom = gv('f-mc-nom'), grade = gv('f-mc-grade'), tier = gv('f-mc-tier'), photo = gv('f-mc-photo');
  if (!nom || !tier) { toast2('❌ Nom et groupe obligatoires', 'var(--red)'); return; }
  if (photo && !/^(https:\/\/[^\s<>"]+|assets\/[^<>"]+)$/.test(photo)) { toast2('❌ Photo : lien https://… ou chemin assets/… uniquement', 'var(--red)'); return; }
  var data = {
    nom: nom, grade: grade, role: gv('f-mc-role'), description: gv('f-mc-desc'),
    tier: tier, badgeLabel: gv('f-mc-badge') || grade, badgeClass: gv('f-mc-badgeclass') || 'badge-navy',
    ordre: parseInt(gv('f-mc-ordre'), 10) || (DB.militaireCorps.length + 1),
    photo: photo
  };
  var editId = window.__mcEditId;
  if (editId) {
    fbSaving(true);
    try { await db.collection('militaire-corps').doc(editId).update(Object.assign({ updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, data)); }
    catch (e) { toast2('❌ Firebase : ' + e.message, 'var(--red)'); return; }
    finally { fbSaving(false); }
    DB.militaireCorps = DB.militaireCorps.map(function(p) { return p._id === editId ? Object.assign({}, p, data) : p; });
    window.__mcEditId = null;
    renderMilitaireCorps(); toast2('✅ Membre modifié'); openPanel('militaire-corps-admin', document.querySelector('.sb-link.active'));
    return;
  }
  data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
  var id = await fbAdd('militaire-corps', data); if (!id) return;
  data._id = id; DB.militaireCorps.push(data);
  renderMilitaireCorps(); toast2('🛡️ Membre ajouté !'); openPanel('militaire-corps-admin', document.querySelector('.sb-link.active'));
}
function editMilitaireCorps(id) {
  var p = DB.militaireCorps.filter(function(x) { return x._id === id; })[0]; if (!p) return;
  var set = function(f, v) { var e = document.getElementById(f); if (e) e.value = v == null ? '' : v; };
  window.__mcEditId = id;
  set('f-mc-nom', p.nom); set('f-mc-grade', p.grade); set('f-mc-role', p.role); set('f-mc-desc', p.description);
  set('f-mc-tier', p.tier); set('f-mc-badge', p.badgeLabel); set('f-mc-badgeclass', p.badgeClass || 'badge-navy');
  set('f-mc-ordre', p.ordre); set('f-mc-photo', p.photo);
  var t = document.getElementById('mc-form-title'); if (t) t.textContent = 'Modifier « ' + (p.nom || 'ce membre') + ' »';
  var b = document.getElementById('mc-save'); if (b) b.innerHTML = '<i class="fas fa-floppy-disk"></i> Enregistrer les modifications';
  var c = document.getElementById('mc-cancel'); if (c) c.style.display = '';
  var f = document.getElementById('mc-form'); if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'start' }); var n = document.getElementById('f-mc-nom'); if (n) setTimeout(function() { n.focus({ preventScroll: true }); }, 250); }
}
async function delMilitaireCorps(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('militaire-corps', id); if (!ok) return;
  DB.militaireCorps = DB.militaireCorps.filter(function(p) { return p._id !== id; });
  renderMilitaireCorps(); openPanel('militaire-corps-admin', document.querySelector('.sb-link.active'));
}
async function seedMilitaireCorps() {
  if (DB.militaireCorps.length) { toast2('❌ Déjà des membres publiés — import annulé', 'var(--red)'); return; }
  var seed = [
    { nom:'Colonel Cheikhna Dieng', grade:'Colonel', role:"Autorité Suprême de l'Encadrement Militaire", description:"Il a autorité sur l'ensemble du personnel militaire. Il supervise toutes les opérations, la discipline générale et la stratégie d'encadrement du LYNAQE Kaffrine.", tier:'autorite-supreme', badgeLabel:'MILITAIRE', badgeClass:'badge-gold', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Commandant Bachir Ndao', grade:'Commandant', role:'Responsable des Forces', description:'Bras droit du Colonel et manager opérationnel de toutes les forces militaires du lycée. Il planifie et coordonne les actions sur le terrain.', tier:'responsable-forces', badgeLabel:'MILITAIRE', badgeClass:'badge-silver', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Poste à pourvoir', grade:'Intendant', role:'Corps Militaire', description:'Ce responsable gère la logistique, les équipements et l\'administration interne du corps militaire.', tier:'intendance', badgeLabel:'Intendance', badgeClass:'badge-navy', vacant:true, ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Capitaine Sakho Lo', grade:'Capitaine', role:'Responsable des Commandants de Brigade', description:'Supervise directement l\'ensemble des commandants de brigade et assure la liaison entre le Commandant des Forces et les brigades.', tier:'supervision', badgeLabel:'Supervision', badgeClass:'badge-teal', ordre:2, photo:'assets/img/Colonel.jpg' },
    { nom:'Capitaine William Diatta', grade:'Capitaine', role:'Commandant de Brigade — 1er Cycle', description:'Gère les affaires militaires de tous les élèves du premier cycle.', tier:'brigade-1er-cycle', badgeLabel:'1er Cycle', badgeClass:'badge-navy', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Capitaine Mansour Mbaye', grade:'Capitaine', role:'Commandant de Brigade — 2nd Cycle', description:'Gère les affaires militaires de tous les élèves du second cycle.', tier:'brigade-2nd-cycle', badgeLabel:'2nd Cycle', badgeClass:'badge-navy', ordre:2, photo:'assets/img/Colonel.jpg' },
    { nom:'Chef Oumar Camara',      tier:'chef-retraite', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Major Pathé Sarr',       tier:'chef-retraite', ordre:2, photo:'assets/img/Colonel.jpg' },
    { nom:'Chef Moustapha Ngirane', tier:'chef-retraite', ordre:3, photo:'assets/img/Colonel.jpg' },
    { nom:'Major Secka Ndiour',     tier:'chef-retraite', ordre:4, photo:'assets/img/Colonel.jpg' },
    { nom:'Major Seck',             tier:'chef-retraite', ordre:5, photo:'assets/img/Colonel.jpg' },
    { nom:'Yacine Mbodj',           tier:'chef-gendarme', ordre:1, photo:'assets/img/Colonel.jpg' },
    { nom:'Gnaling Takky',          tier:'chef-gendarme', ordre:2, photo:'assets/img/Colonel.jpg' },
    { nom:'Anna Codou Ndiaye',      tier:'chef-gendarme', ordre:3, photo:'assets/img/Colonel.jpg' },
    { nom:'Ramatoulaye Mané',       tier:'chef-gendarme', ordre:4, photo:'assets/img/Colonel.jpg' },
    { nom:'Marième Gningue',        tier:'chef-gendarme', ordre:5, photo:'assets/img/Colonel.jpg' },
    { nom:'Khady Mademba Dieye',    tier:'chef-gendarme', ordre:6, photo:'assets/img/Colonel.jpg' }
  ];
  var batch = db.batch();
  seed.forEach(function(p) {
    var ref = db.collection('militaire-corps').doc();
    batch.set(ref, Object.assign({}, p, { createdAt: firebase.firestore.FieldValue.serverTimestamp() }));
  });
  try {
    await batch.commit();
    toast2('✅ Import terminé — ' + seed.length + ' membres importés');
    await loadFromFirestore();
    openPanel('militaire-corps-admin', document.querySelector('.sb-link.active'));
    renderMilitaireCorps();
  } catch (e) {
    toast2('❌ Erreur import : ' + e.message, 'var(--red)');
  }
}

/* ── Photos galerie (grille "moderne") ── */
window.__galeriePhotosSeedAvailable = true; // À retirer une fois l'import effectué et vérifié
async function addGaleriePhoto() {
  var title = gv('f-gp-title'), cat = gv('f-gp-cat'), img = gv('f-gp-img');
  if (!title || !img) { toast2('❌ Titre et image obligatoires', 'var(--red)'); return; }
  var badgeMap = { solidarite:'badge-solidarite', apercu:'badge-apercu', remises:'badge-remises', sport:'badge-sport', culture:'badge-culture', vie:'badge-vie' };
  var labelMap = { solidarite:'🤝 Solidarité & Dons', apercu:'✦ Aperçu LYNAQE', remises:'🏆 Remises de Prix', sport:'⚽ Sport', culture:'🎭 Culture', vie:'📚 Vie Scolaire' };
  var data = {
    title: title, sub: gv('f-gp-sub'), cat: cat, img: img,
    badge: badgeMap[cat] || '', label: labelMap[cat] || '',
    ordre: parseInt(gv('f-gp-ordre'), 10) || (DB.galeriePhotos.length + 1),
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  var id = await fbAdd('galerie-photos', data); if (!id) return;
  data._id = id; DB.galeriePhotos.push(data);
  renderGallery('all'); toast2('📸 Photo ajoutée !'); openPanel('photos-manage', document.querySelector('.sb-link.active'));
}
async function delGaleriePhoto(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('galerie-photos', id); if (!ok) return;
  DB.galeriePhotos = DB.galeriePhotos.filter(function(p) { return p._id !== id; });
  renderGallery('all'); openPanel('photos-manage', document.querySelector('.sb-link.active'));
}
async function seedGaleriePhotos() {
  if (DB.galeriePhotos.length) { toast2('❌ Déjà des photos publiées — import annulé', 'var(--red)'); return; }
  var seed = [
    { cat:'solidarite', badge:'badge-solidarite', label:'🤝 Solidarité & Dons', title:'On apprend aussi la tendresse', sub:'Action sociale · LYNAQE Kaffrine 2024/2025', img:'assets/img/dons 1.jpg' },
    { cat:'solidarite', badge:'badge-solidarite', label:'🤝 Solidarité & Dons', title:'Distribution de fournitures scolaires', sub:'Don aux élèves défavorisés · 2024', img:'assets/img/dons.jpg' },
    { cat:'solidarite', badge:'badge-solidarite', label:'🤝 Solidarité & Dons', title:'Collecte solidaire inter-classes', sub:'Vie associative · LYNAQE Kaffrine 2025', img:'assets/img/visite des mamans.jpeg' },
    { cat:'apercu', badge:'badge-apercu', label:'✦ Aperçu LYNAQE', title:"Le Lycée d'Excellence de Kaffrine", sub:"Vue d'ensemble · Campus 2024", img:'assets/img/campus.jpg' },
    { cat:'apercu', badge:'badge-apercu', label:'✦ Aperçu LYNAQE', title:'Nos salles de classe modernes', sub:'Infrastructure · LYNAQE Kaffrine', img:'assets/img/apercu.jpg' },
    { cat:'apercu', badge:'badge-apercu', label:'✦ Aperçu LYNAQE', title:'Bibliothèque et espace de lecture', sub:'Ressources éducatives · 2024', img:'assets/img/terrain de sport.jpg' },
    { cat:'apercu', badge:'badge-apercu', label:'✦ Aperçu LYNAQE', title:'Salle informatique équipée', sub:'Technologies · LYNAQE Kaffrine 2025', img:'assets/img/equipe robotique.png' },
    { cat:'remises', badge:'badge-remises', label:'🏆 Remises de Prix', title:'Cérémonie de remise des prix 2024', sub:'Excellence académique · LYNAQE Kaffrine', img:'assets/img/4 avril.jpeg' },
    { cat:'remises', badge:'badge-remises', label:'🏆 Remises de Prix', title:'Palmarès annuel des meilleurs élèves', sub:'Distinction · 2024/2025', img:'assets/img/lecon de vie.jpg' },
    { cat:'remises', badge:'badge-remises', label:'🏆 Remises de Prix', title:'Les lauréats du concours national', sub:'Fierté · LYNAQE Kaffrine 2025', img:'assets/img/encardrants.jpeg' },
    { cat:'sport', badge:'badge-sport', label:'⚽ Sport', title:'Finale inter-lycées de football', sub:'Tournoi régional · Kaffrine 2024', img:'assets/img/interclasse equipe 1.jpg' },
    { cat:'sport', badge:'badge-sport', label:'⚽ Sport', title:'Équipe féminine de basketball', sub:'USSU · LYNAQE Kaffrine 2024', img:'assets/img/equipe filles.jpg' },
    { cat:'sport', badge:'badge-sport', label:'⚽ Sport', title:'Cross-country scolaire annuel', sub:'Athlétisme · 2025', img:'assets/img/interclasse 2025.jpg' },
    { cat:'culture', badge:'badge-culture', label:'🎭 Culture', title:'Soirée culturelle et artistique', sub:'Arts & traditions · LYNAQE Kaffrine 2024', img:'assets/img/culture peulhs.jpg' },
    { cat:'culture', badge:'badge-culture', label:'🎭 Culture', title:'Concours de poésie et déclamation', sub:'Lettres · 2024/2025', img:'assets/img/Civisme et citoyenneté 2.jpg' },
    { cat:'culture', badge:'badge-culture', label:'🎭 Culture', title:'Exposition arts plastiques', sub:'Créativité · LYNAQE Kaffrine', img:'assets/img/les wolofs.jpg' },
    { cat:'vie', badge:'badge-vie', label:'📚 Vie Scolaire', title:'Rentrée scolaire 2024/2025', sub:'Accueil des nouveaux élèves · Kaffrine', img:"assets/img/l'arrivée des secondes.jpeg" },
    { cat:'vie', badge:'badge-vie', label:'📚 Vie Scolaire', title:'Séance de révision collective', sub:'Travail en groupe · 2025', img:'assets/img/S1A+S1B.jpeg' },
    { cat:'vie', badge:'badge-vie', label:'📚 Vie Scolaire', title:'Cours de sciences en laboratoire', sub:'SVT / Physique · LYNAQE Kaffrine', img:'assets/img/science.jpg' }
  ];
  var batch = db.batch();
  seed.forEach(function(p, i) {
    var ref = db.collection('galerie-photos').doc();
    batch.set(ref, Object.assign({}, p, { ordre: i + 1, createdAt: firebase.firestore.FieldValue.serverTimestamp() }));
  });
  try {
    await batch.commit();
    toast2('✅ Import terminé — ' + seed.length + ' photos importées');
    await loadFromFirestore();
    openPanel('photos-manage', document.querySelector('.sb-link.active'));
    renderGallery('all');
  } catch (e) {
    toast2('❌ Erreur import : ' + e.message, 'var(--red)');
  }
}

/* ── GOSCO — membres ── */
window.__goscoMembresSeedAvailable = true; // À retirer une fois l'import effectué et vérifié
async function addGoscoMembre() {
  var nom = gv('f-gm-nom'), role = gv('f-gm-role'), classe = gv('f-gm-classe'), uid = gv('f-gm-uid');
  if (!nom || !role) { toast2('❌ Nom et rôle obligatoires', 'var(--red)'); return; }
  var membre = { nom: nom, role: role, classe: classe || '', img: '' };
  if (uid) membre.uid = uid;
  DB.gosco.membres.push(membre);
  var ok = await fbSet('config', 'gosco', { membres: DB.gosco.membres, projets: DB.gosco.projets, actus: DB.gosco.actus });
  if (!ok) { DB.gosco.membres.pop(); return; }
  if (uid) {
    var okM = await fbSet('memberships', uid + '__gosco', {
      uid: uid, type: 'gosco', nom: nom, role: role, addedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (!okM) { toast2('⚠️ Membre publié, mais le lien vers le compte élève a échoué.', 'var(--red)'); }
    // Si une demande d'adhésion existait, la marquer comme traitée
    try { await db.collection('join-requests').doc(uid + '__gosco').set({ status: 'approved' }, { merge: true }); } catch (e) {}
  }
  renderGOSCO(); toast2('🏛️ Membre ajouté !'); openPanel('gosco-admin', null);
}
async function delGoscoMembre(i) {
  if (!confirmDel()) return;
  var rem = DB.gosco.membres.splice(i, 1);
  var ok = await fbSet('config', 'gosco', { membres: DB.gosco.membres, projets: DB.gosco.projets, actus: DB.gosco.actus });
  if (!ok) { DB.gosco.membres.splice(i, 0, rem[0]); return; }
  if (rem[0] && rem[0].uid) {
    try { await db.collection('memberships').doc(rem[0].uid + '__gosco').delete(); } catch (e) { console.error(e); }
  }
  renderGOSCO(); openPanel('gosco-admin', null);
}
async function seedGoscoMembres() {
  if (DB.gosco.membres.length) { toast2('❌ Déjà des membres publiés — import annulé', 'var(--red)'); return; }
  var seed = [
    { nom:'Baye Alé WADE', role:'Président', classe:'5M1 A', img:'assets/img/Baye alé.jpg' },
    { nom:'Sada Kane SAO', role:'Vice Président', classe:'Première S1C', img:'assets/img/nos élèves.jpeg' },
    { nom:'Sacoura DIAKHITÉ', role:'Membre élu', classe:'Première S1A', img:'' },
    { nom:'Samasso BA', role:'Membre élu', classe:'', img:'' },
    { nom:'Abdoul Rahim Amadou Sall', role:'Membre élu', classe:'', img:'' },
    { nom:'Marième Soumaré', role:'Membre élu', classe:'', img:'' },
    { nom:'Aminata Sarr', role:'Ministre de la communication', classe:'', img:'' }
  ];
  DB.gosco.membres = seed;
  var ok = await fbSet('config', 'gosco', { membres: DB.gosco.membres, projets: DB.gosco.projets, actus: DB.gosco.actus });
  if (!ok) { DB.gosco.membres = []; return; }
  renderGOSCO(); toast2('✅ Import terminé — ' + seed.length + ' membres importés'); openPanel('gosco-admin', null);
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
  toast2('✅ Messages mis à jour !');
}

/* ── Palmarès ── */
async function addPalmares() {
  var nom  = gv('f-pnom');
  var cls  = gv('f-pcls');
  var conc = gv('f-pconc');
  var mat  = gv('f-pmat');
  var dist = gv('f-pdist');
  var niv  = gv('f-pniv');
  var ann  = gv('f-pannee');
  var img  = gv('f-pimg');

  if (!nom) { toast2('❌ Le nom de l\'élève est obligatoire', 'var(--red)'); return; }
  if (!conc){ toast2('❌ Le concours est obligatoire',        'var(--red)'); return; }
  if (!dist){ toast2('❌ La distinction est obligatoire',     'var(--red)'); return; }

  var data = {
    nom:        nom,
    classe:     cls   || '',
    concours:   conc,
    matiere:    mat   || '',
    distinction:dist,
    niveau:     niv   || '',
    annee:      ann   || '',
    img:        img   || null,
    createdAt:  firebase.firestore.FieldValue.serverTimestamp()
  };

  var id = await fbAdd('palmares', data);
  if (!id) return;

  data._id = id;
  DB.palmares.unshift(data);
  renderPalmares();
  toast2('🏆 Distinction publiée sur la page Palmarès !');
  openPanel('palmares-admin', null);
}
async function delPalmares(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('palmares', id); if (!ok) return;
  DB.palmares = DB.palmares.filter(function(p) { return p._id !== id; });
  renderPalmares(); openPanel('palmares-admin', null);
}

async function exportPalmaresPDF() {
  if (!DB.palmares.length) { toast2('❌ Rien à exporter', 'var(--red)'); return; }

  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    // Header
    doc.setFontSize(20);
    doc.setTextColor(40);
    doc.text('LYNAQE — Kaffrine', 105, 20, { align: 'center' });

    doc.setFontSize(14);
    doc.setTextColor(100);
    doc.text('PALMARÈS DES DISTINCTIONS', 105, 30, { align: 'center' });

    doc.setDrawColor(200);
    doc.line(20, 35, 190, 35);

    // Table Data
    const tableData = DB.palmares.map(p => [
      p.nom + (p.classe ? ' (' + p.classe + ')' : ''),
      p.concours || '—',
      p.matiere || '—',
      p.distinction || '—',
      p.niveau || '—',
      p.annee || '—'
    ]);

    doc.autoTable({
      startY: 40,
      head: [['Élève', 'Concours', 'Matière', 'Distinction', 'Niveau', 'Année']],
      body: tableData,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [26, 86, 219], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 245, 245] },
    });

    // Footer
    const pageCount = doc.internal.getNumberOfPages();
    for(let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text('Document officiel généré par l\'administration LYNAQE', 105, 285, { align: 'center' });
      doc.text('Page ' + i + ' sur ' + pageCount, 105, 290, { align: 'center' });
    }

    doc.save('Palmares_LYNAQE_Kaffrine.pdf');
    toast2('✅ PDF généré avec succès !');
  } catch (e) {
    console.error(e);
    toast2('❌ Erreur lors de la génération du PDF', 'var(--red)');
  }
}

/* ── Journal ── */

async function addJournalNumero() {
  var num = gv('f-jnum'), tit = gv('f-jtit'), dat = gv('f-jdate'), desc = gv('f-jdesc'), pdf = gv('f-jpdf'), img = gv('f-jimg');
  if (!tit) { toast2('❌ Titre obligatoire', 'var(--red)'); return; }
  var data = { numero: num, titre: tit, date: dat, desc, pdfUrl: pdf || null, img: img || null, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
  var id = await fbAdd('journal-numeros', data); if (!id) return;
  data._id = id; DB.journal.numeros.unshift(data);
  renderJournal(); toast2('📰 Numéro publié !'); openPanel('journal-admin', null);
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
  renderJournal(); toast2('📣 Actualité ajoutée !'); openPanel('journal-admin', null);
}
async function delJournalActu(i) {
  if (!confirmDel()) return;
  var removed = DB.journal.actus.splice(i, 1);
  var ok = await fbSet('config', 'journal', { actus: DB.journal.actus });
  if (!ok) { DB.journal.actus.splice(i, 0, removed[0]); return; }
  renderJournal(); openPanel('journal-admin', null);
}

/* ── Leçons ── */
async function addLecon() {
  var dt = gv('f-ldate'), th = gv('f-ltheme'), ti = gv('f-ltit'), el = gv('f-lelv'), cl = gv('f-lcls'), ex = gv('f-lexc');
  var vi = gv('f-lvid') === '1', vu = gv('f-vurl');
  if (!ti || !el) { toast2('❌ Titre et élève obligatoires', 'var(--red)'); return; }
  if (vi && !vu)  { toast2('❌ URL de la vidéo manquante', 'var(--red)'); return; }
  var data = { date: dt || new Date().toLocaleDateString('fr-FR'), theme: th, titre: ti, eleve: el, classe: cl, extrait: ex || ti, video: vi, videoUrl: vi ? vu : '', createdAt: firebase.firestore.FieldValue.serverTimestamp() };
  var id = await fbAdd('lecons', data); if (!id) return;
  data._id = id; DB.lecons.unshift(data);
  renderLecons(); toast2('📖 Leçon publiée !'); openPanel('lecons-list', null);
}
async function delLecon(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('lecons', id); if (!ok) return;
  DB.lecons = DB.lecons.filter(function(l) { return l._id !== id; });
  renderLecons(); openPanel('lecons-list', null);
}

/* ── Albums ── */
async function addAlbum() {
  var n = gv('f-anom'), d = gv('f-adate');
  if (!n) { toast2('❌ Nom obligatoire', 'var(--red)'); return; }
  if (!galFiles.length) { toast2('❌ Sélectionnez au moins une image', 'var(--red)'); return; }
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
      var path = 'albums/' + n.replace(/[^a-zA-Z0-9]/g, '_') + '/' + Date.now() + '_' + file.name;
      if (progTxt) progTxt.textContent = 'Envoi image ' + (i + 1) + ' / ' + total + ' : ' + file.name;
      if (progBar) progBar.style.width = Math.round((i / total) * 100) + '%';
      urls.push(await uploadImage(file, path));
    }
    if (progBar) progBar.style.width = '100%';
    if (progTxt) progTxt.textContent = 'Finalisation…';
    var data = { nom: n, date: d || '2025', nb: urls.length, img: urls[0], images: urls, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
    var id = await fbAdd('albums', data); if (!id) throw new Error('Échec Firestore');
    data._id = id; DB.albums.unshift(data); galFiles = [];
    renderAlbums(); toast2('📸 Album publié (' + urls.length + ' photo' + (urls.length > 1 ? 's' : '') + ') !'); openPanel('albums-list', null);
  } catch(e) {
    toast2('❌ Erreur upload : ' + e.message, 'var(--red)');
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-rocket"></i> Publier l\'album'; }
    if (progWrap) progWrap.style.display = 'none';
  }
}
async function delAlbum(id) {
  if (!confirmDel()) return;
  var ok = await fbDel('albums', id); if (!ok) return;
  DB.albums = DB.albums.filter(function(a) { return a._id !== id; });
  renderAlbums(); openPanel('albums-list', null);
}

/* ── GTD ── */
async function addGTDGroupe() {
  var nom = gv('f-gnom'), rg = gv('f-respg'), rf = gv('f-respf');
  if (!nom || !rg || !rf) { toast2('❌ Nom et responsables obligatoires', 'var(--red)'); return; }
  var edt = [];
  for (var i = 0; i < edtCount; i++) { var j = gv('edt-jour-' + i), m = gv('edt-mat-' + i); if (j && m) edt.push({ jour: j, mat: m }); }
  if (!edt.length) { toast2('❌ Ajoutez au moins un créneau', 'var(--red)'); return; }
  var membres = [], membreUids = [];
  for (var k = 0; k < 6; k++) {
    var mb = gv('mbr-' + k); if (mb) membres.push(mb);
    var mbUid = gv('mbr-uid-' + k); if (mbUid) membreUids.push(mbUid);
  }
  var data = { nom, edt, respG: rg, respF: rf, membres, membreUids, rapports: [] };
  var id = await fbAdd('gtd', data); if (!id) return;
  data.id = id; DB.gtdGroupes.push(data);
  toast2('🔬 Groupe "' + nom + '" créé !'); openPanel('gtd-manage', document.querySelector('.sb-link.active'));
}
async function delGTD(gid) {
  if (!confirmDel('Supprimer ce groupe et tous ses rapports ?')) return;
  var ok = await fbDel('gtd', gid); if (!ok) return;
  DB.gtdGroupes = DB.gtdGroupes.filter(function(g) { return g.id !== gid; });
  toast2('🗑️ Groupe supprimé'); openPanel('gtd-manage', document.querySelector('.sb-link.active'));
}
async function addRapportGTD() {
  var g = DB.gtdGroupes.find(function(x) { return x.id === cGtdId; }); if (!g) return;
  var dt = gv('f-rdate'), mt = gv('f-rmat'), tr = gv('f-rtrav'), ab = gv('f-rabs');
  if (!dt || !tr) { toast2('❌ Date et travail obligatoires', 'var(--red)'); return; }
  var rp = { date: new Date(dt).toLocaleDateString('fr-FR'), mat: mt, trav: tr, abs: ab || '0' };
  g.rapports.unshift(rp);
  var ok = await fbSet('gtd', g.id, g); if (!ok) { g.rapports.shift(); return; }
  toast2('📋 Rapport soumis !'); openPanel('gtd-rapports-list', document.querySelector('.sb-link.active'));
}

/* ── GOSCO ── */
async function addProjet() {
  var t = gv('f-ptit'), d = gv('f-pdesc'); if (!t) return;
  DB.gosco.projets.unshift({ titre: t, desc: d || t, icon: '🌿' });
  var ok = await fbSet('config', 'gosco', { membres: DB.gosco.membres, projets: DB.gosco.projets, actus: DB.gosco.actus });
  if (!ok) { DB.gosco.projets.shift(); return; }
  renderGOSCO(); toast2('🚀 Projet publié !'); openPanel('gosco-admin', null);
}
async function delProjet(i) {
  if (!confirmDel()) return;
  var rem = DB.gosco.projets.splice(i, 1);
  var ok = await fbSet('config', 'gosco', { membres: DB.gosco.membres, projets: DB.gosco.projets, actus: DB.gosco.actus });
  if (!ok) { DB.gosco.projets.splice(i, 0, rem[0]); return; }
  renderGOSCO(); openPanel('gosco-admin', null);
}
async function addActu() {
  var d = gv('f-adt'), t = gv('f-atxt'); if (!d || !t) return;
  DB.gosco.actus.unshift({ date: d, texte: t });
  var ok = await fbSet('config', 'gosco', { membres: DB.gosco.membres, projets: DB.gosco.projets, actus: DB.gosco.actus });
  if (!ok) { DB.gosco.actus.shift(); return; }
  renderGOSCO(); toast2('📣 Actualité publiée !'); openPanel('gosco-admin', null);
}
async function delActu(i) {
  if (!confirmDel()) return;
  var rem = DB.gosco.actus.splice(i, 1);
  var ok = await fbSet('config', 'gosco', { membres: DB.gosco.membres, projets: DB.gosco.projets, actus: DB.gosco.actus });
  if (!ok) { DB.gosco.actus.splice(i, 0, rem[0]); return; }
  renderGOSCO(); openPanel('gosco-admin', null);
}

/* ── FAQ ── */
async function addFaq() {
  var q = gv('f-fq'), r = gv('f-fr'); if (!q || !r) return;
  var data = { q, r, createdAt: firebase.firestore.FieldValue.serverTimestamp() };
  var id = await fbAdd('faq', data); if (!id) return;
  data._id = id; DB.faq.push(data);
  renderFAQ(); toast2('❓ Question ajoutée !'); openPanel('faq-admin', null);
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
  renderMilitaire(); toast2('⚔️ Chiffres mis à jour !'); openPanel('militaire-admin', null);
}
async function addMilAgenda() {
  var d = gv('f-mdate'), t = gv('f-mtit'), desc = gv('f-mdesc'); if (!d || !t) return;
  DB.militaire.agenda.push({ date: d, tit: t, desc: desc || '' });
  var ok = await fbSet('config', 'militaire', { stats: DB.militaire.stats, agenda: DB.militaire.agenda });
  if (!ok) { DB.militaire.agenda.pop(); return; }
  renderMilitaire(); toast2('📅 Événement ajouté !'); openPanel('militaire-admin', null);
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
  renderBanner(); toast2(DB.boiteIdees.ouverte ? '💡 Boîte ouverte !' : '🔒 Boîte fermée.'); openPanel('boite-admin', null);
}

/* ── Demandes d'adhésion (GOSCO) ── */
async function loadJoinRequestsAdmin() {
  try {
    var snap = await db.collection('join-requests').orderBy('createdAt', 'desc').get();
    DB.joinRequests = snap.docs.map(function(d) { return Object.assign({ _id: d.id }, d.data()); });
  } catch (e) {
    console.error('Erreur chargement demandes d\'adhésion :', e);
  }
}

async function approveJoinRequest(reqId) {
  var r = DB.joinRequests.find(function(x) { return x._id === reqId; });
  if (!r) return;
  var roleInput = document.getElementById('f-jr-role-' + reqId);
  var role = (roleInput && roleInput.value.trim()) || 'Membre';

  if (r.type === 'gosco') {
    DB.gosco.membres.push({ nom: r.nom, role: role, classe: '', img: '', uid: r.uid });
    var okG = await fbSet('config', 'gosco', { membres: DB.gosco.membres, projets: DB.gosco.projets, actus: DB.gosco.actus });
    if (!okG) { DB.gosco.membres.pop(); return; }
    await fbSet('memberships', r.uid + '__gosco', { uid: r.uid, type: 'gosco', nom: r.nom, role: role, addedAt: firebase.firestore.FieldValue.serverTimestamp() });
    renderGOSCO();
  } else {
    toast2('❌ Demande invalide (type inconnu)', 'var(--red)'); return;
  }

  var data = Object.assign({}, r); delete data._id; data.status = 'approved';
  var okR = await fbSet('join-requests', reqId, data);
  if (okR) r.status = 'approved';
  toast2('✅ Demande approuvée — ' + r.nom); openPanel('join-requests-admin', document.querySelector('.sb-link.active'));
}

async function rejectJoinRequest(reqId) {
  var r = DB.joinRequests.find(function(x) { return x._id === reqId; });
  if (!r) return;
  if (!confirmDel('Refuser la demande de ' + r.nom + ' ?')) return;
  var data = Object.assign({}, r); delete data._id; data.status = 'rejected';
  var ok = await fbSet('join-requests', reqId, data);
  if (!ok) return;
  r.status = 'rejected';
  toast2('Demande refusée.'); openPanel('join-requests-admin', document.querySelector('.sb-link.active'));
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
  return new Promise(function(resolve, reject) {
    var ref  = storage.ref(path);
    var task = ref.put(file);
    task.on('state_changed', null, reject, function() {
      task.snapshot.ref.getDownloadURL().then(resolve).catch(reject);
    });
  });
}
