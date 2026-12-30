// Page publique « Présentation » de l'ASCA, administrable par le Superadministrateur ASCA (rôle users.role = « asca_contenu »).
// Parcours : contenu d'origine inchangé tant que rien n'est publié · création du compte par le Super Administrateur (aucune fiche asca-users) ·
// connexion et menu restreint · édition (titre, sections, blocs, images par adresse ET par fichier, boutons) · réorganisation ·
// suppression avec confirmation · enregistrement sans publication (les visiteurs ne voient rien) · aperçu · validations · publication ·
// page publique mise à jour · autres rôles refusés (Firestore + interface) · compte désactivé · échappement (XSS) · mobile · non-régression.
// Émulateurs requis : auth, firestore, storage (ONLY=auth,firestore,storage). Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, createStudent, injectSession, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1&storage=firebase'
const PUB_HASH = '#/espace/asca/public/presentation'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db, auth } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

const SA = { email: 'superadmin@sim.test', pin: '4821' }
const saUid = await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
const admUid = await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
const profUid = await createAccount('prof@sim.test', PW, 'prof', { nom: 'Prof SIM', matieres: ['Mathématiques'], classes: [] })
const stuUid = await createStudent('eleve@sim.test', { prenom: 'Awa', nom: 'Diop', classe: 'Terminale S2', serie: 'S2', niveauScolaire: 'Terminale', matricule: 'SIM-1' })
const aAdmUid = await createAccount('adminasca@sim.test', PW, 'asca', { nom: 'Admin ASCA SIM' })
await db.collection('asca-users').doc(aAdmUid).set({ role: 'admin_asca', actif: true, nom: 'Admin ASCA SIM', email: 'adminasca@sim.test' })
await db.collection('asca-classes').doc('c1').set({ nom: 'Terminale S2', cycle: 'lycee', simulation: true })
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.Accounts && window.DB && window.ASCA && ASCA.Presentation, null, { timeout: 150000 }); await page.waitForTimeout(500)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important; animation: none !important; transition: none !important }' })
  return page
}
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const panel = async (page, label) => { await page.click(`.sb-link:has-text("${label}")`); await page.waitForTimeout(700) }
async function login(page, email, secret) { await page.evaluate(() => setMode('admin')); await page.fill('#al-user', email); await page.fill('#al-pass', secret); await hit(page, '#al-btn') }
const apxReady = (page) => until(page, () => !!window.APX && !APX.loading && !!document.getElementById('apx-titre'), null, 60000)
const state = (page) => page.evaluate(() => (document.getElementById('apx-state-txt') || {}).textContent || '')
const created = async (page, email) => { const o = await until(page, (m) => { const c = document.querySelector('.cpt-creds tbody tr:first-child .cpt-id'); return !!c && (!m || c.innerText === m) }, email, 60000); return o }
const fsGet = async (c, id) => { const s = await db.collection(c).doc(id).get(); return s.exists ? s.data() : null }
/** Page publique « Présentation » vue par un visiteur : recharge et attend le rendu. */
async function visit(page) {
  await page.evaluate((h) => { location.hash = h }, PUB_HASH)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.ASCA && ASCA.Presentation && window.DB, null, { timeout: 120000 })
  await page.evaluate((h) => { if (location.hash !== h) location.hash = h }, PUB_HASH)
  await until(page, () => !!document.querySelector('#asca-public-body[aria-busy="false"] .asca-prose'), null, 60000)
  return page.evaluate(() => (document.getElementById('asca-public-body') || {}).innerHTML || '')
}
const fsTry = (page, fn, arg) => page.evaluate(async ([src, a]) => { try { const r = await (new Function('db', 'firebase', 'a', 'return (' + src + ')(db, firebase, a)'))(db, firebase, a); return { ok: true, r } } catch (e) { return { ok: false, code: e.code || e.message } } }, [fn.toString(), arg])

const LEGACY = (await (async () => {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const O = ['Promouvoir le civisme.', 'Améliorer la propreté de l’établissement.', 'Développer la discipline.', 'Encourager la responsabilité collective.', 'Valoriser les initiatives des élèves.', 'Améliorer le cadre scolaire.', 'Développer l’engagement citoyen.', 'Encourager l’excellence comportementale.']
  return '<div class="asca-prose"><h2>Le programme ASCA LYNAQE</h2><p class="asca-lead">« La citoyenneté s’organise, l’excellence se construit. »</p><p><strong>ASCA</strong> — Classe Ambassadrice de la Semaine à la Citoyenneté Active — concerne les élèves du collège et du lycée du LYNAQE.</p><p>Chaque semaine, une classe est désignée comme <strong>classe ambassadrice</strong>. Elle reçoit des responsabilités particulières et participe activement à la promotion des valeurs citoyennes. Parallèlement, toutes les classes participent aux évaluations communes.</p><h3>Nos objectifs</h3><ul class="asca-checks">' + O.map((o) => '<li><i class="fas fa-check"></i> ' + esc(o) + '</li>').join('') + '</ul></div>'
})())
// Le script d'accessibilité (assets/js/icons-a11y.js) ajoute aria-hidden="true" aux icônes décoratives après le rendu :
// seul cet attribut des icônes Font Awesome est ignoré pour comparer la page à l'ancienne version écrite en dur.
const sansA11y = (h) => h.replace(/(<i class="[^"]*\bfa-[^"]*") aria-hidden="true"/g, '$1')

/* ═════════════ A. Première installation : la page publique garde son contenu d'origine ═════════════ */
console.log('[A] Page publique — aucun contenu dans Firestore : contenu d’origine, identique à l’ancienne page')
const vis = await open()
let html = await visit(vis)
ok(sansA11y(html).includes(LEGACY), 'rendu identique, au caractère près, à l’ancienne page écrite en dur', html.slice(0, 200))
ok(await vis.locator('#asca-public-body li:has(i.fa-check)').count() === 8 && (await vis.locator('#asca-public-body h2').innerText()) === 'Le programme ASCA LYNAQE', '8 objectifs et titre d’origine affichés')
const tabs = await vis.$$eval('.asca-tabs a', (a) => a.map((x) => x.textContent.trim()))
ok(tabs.length === 8 && tabs[0] === 'Présentation' && tabs[1] === 'Classe ambassadrice' && tabs[7] === 'Classements', 'navigation publique ASCA inchangée (8 onglets, « Présentation » en premier)', tabs.join('|'))
ok(await fsTry(vis, (db) => db.collection('asca-presentation').doc('publie').get().then((s) => s.exists)).then((r) => r.ok && r.r === false), 'lecture publique du document publié (absent) autorisée : aucune erreur')
const visBrouillon = await fsTry(vis, (db) => db.collection('asca-presentation').doc('brouillon').get().then((s) => s.exists))
ok(!visBrouillon.ok && /permission/i.test(visBrouillon.code), 'un visiteur ne peut pas lire le brouillon', JSON.stringify(visBrouillon))

/* ═════════════ B. Le Super Administrateur crée le compte « Superadministrateur ASCA » ═════════════ */
console.log('\n[B] Super Administrateur — création du compte Superadministrateur ASCA')
const sup = await open(); await login(sup, SA.email, SA.pin); ok(await dashReady(sup), 'connexion du Super Administrateur')
const saMenu = await sup.$$eval('#sb-nav .sb-link', (a) => a.map((x) => x.textContent.trim()))
ok(!saMenu.some((m) => /Présentation/.test(m)), 'le Super Administrateur général n’a PAS le panneau de la présentation dans son menu', saMenu.join('|'))
await panel(sup, 'Administration et ASCA'); await until(sup, () => window.CPT && CPT.loaded, null, 40000)
const types = await sup.$$eval('#c-type option', (o) => o.map((x) => x.value + '=' + x.textContent))
ok(types.some((t) => t.startsWith('ASCA_CONTENU=Superadministrateur ASCA')) && types.some((t) => t.startsWith('SUPER_ADMIN_ASCA=Administrateur ASCA')), 'type « Superadministrateur ASCA » proposé, distinct de « Administrateur ASCA »', types.join(' | '))
await sup.selectOption('#c-type', 'ASCA_CONTENU'); await sup.fill('#c-prenom', 'Fatou'); await sup.fill('#c-nom', 'Contenu ASCA'); await sup.fill('#c-email', 'contenu@sim.test'); await sup.fill('#c-pass', 'Contenu-Asca-2026'); await hit(sup, '#cpt-go')
ok(await created(sup, 'contenu@sim.test'), 'compte créé (identifiants affichés une fois)')
const cU = await auth.getUserByEmail('contenu@sim.test').catch(() => null)
const cUser = cU ? await fsGet('users', cU.uid) : null
ok(!!cUser && cUser.role === 'asca_contenu' && cUser.actif === true && cUser.creePar === saUid, 'users/{uid} : rôle « asca_contenu », actif, créé par le Super Administrateur', JSON.stringify(cUser))
ok(cU && !(await fsGet('asca-users', cU.uid)) && !(await fsGet('students', cU.uid)), 'aucune fiche asca-users ni students : aucun droit sur le reste d’ASCA')
const rowTxt = await sup.locator('tr[data-uid]').filter({ hasText: 'contenu@sim.test' }).innerText().catch(() => '')
ok(/Superadministrateur ASCA/.test(rowTxt) && /Actif/.test(rowTxt), 'le compte apparaît dans la liste avec son rôle', rowTxt)
// comptes existants inchangés
ok((await fsGet('users', aAdmUid)).role === 'asca' && (await fsGet('asca-users', aAdmUid)).role === 'admin_asca' && (await fsGet('users', admUid)).role === 'administration', 'comptes existants (Administrateur ASCA, administration) inchangés')

/* ═════════════ C. Connexion du Superadministrateur ASCA : panneau unique ═════════════ */
console.log('\n[C] Superadministrateur ASCA — connexion et accès restreint')
const ed = await open(); await login(ed, 'contenu@sim.test', 'Contenu-Asca-2026'); ok(await dashReady(ed), 'connexion normale (e-mail + mot de passe)', await ed.evaluate(() => (document.getElementById('al-err') || {}).innerText))
const menu = await ed.$$eval('#sb-nav .sb-link', (a) => a.map((x) => x.textContent.trim()))
ok(menu.length === 2 && /Présentation/.test(menu[0]) && /sécurité/.test(menu[1]), 'menu : « Page « Présentation » » et « Paramètres de sécurité » seulement', menu.join('|'))
ok(/Superadministrateur ASCA/.test(await ed.locator('#sb-name').innerText()) && /Superadmin ASCA/.test(await ed.locator('#adm-role-chip').innerText()), 'identité affichée : Superadministrateur ASCA')
ok(await apxReady(ed), 'le panneau de la présentation s’ouvre et charge le contenu')
ok(await ed.locator('#apx-titre').inputValue() === 'Le programme ASCA LYNAQE' && await ed.locator('.apx-sec').count() === 2, 'première installation : l’éditeur est pré-rempli avec le contenu d’origine (titre + 2 sections)')
ok(await ed.locator('#apx-sec-1 .apx-sec-t').inputValue() === 'Nos objectifs' && (await ed.locator('#apx-sec-1 textarea[data-f="items"]').inputValue()).split('\n').length === 8, 'la liste des 8 objectifs est éditable')
ok(/Contenu d’origine affiché/.test(await state(ed)), 'état : contenu d’origine affiché', await state(ed))
ok(await ed.locator('#apx-save').isDisabled(), '« Enregistrer » inactif tant que rien n’est modifié')
// refus côté serveur pour tout le reste
const denied = async (page, fn, arg) => { const r = await fsTry(page, fn, arg); return !r.ok && /permission|insufficient/i.test(r.code) }
ok(await denied(ed, (db) => db.collection('users').get()), 'lecture de la liste des comptes refusée')
ok(await denied(ed, (db) => db.collection('students').get()), 'lecture des élèves refusée')
ok(await denied(ed, (db) => db.collection('asca-classes').get()), 'lecture des classes ASCA refusée')
ok(await denied(ed, (db) => db.collection('config').doc('site').set({ nom: 'x' })), 'écriture des paramètres du site refusée')
ok(await denied(ed, (db) => db.collection('asca-news').doc('n').set({ title: 'x', published: true })), 'publication d’une actualité ASCA refusée')
ok(await denied(ed, (db, fb, uid) => db.collection('users').doc(uid).update({ role: 'superadmin' }), cU.uid), 'auto-promotion refusée')
await panel(ed, 'Paramètres de sécurité'); ok(await until(ed, () => !!document.querySelector('#sec-box .uauth-card'), null, 20000), 'Paramètres de sécurité (mon compte) accessible')
await panel(ed, 'Présentation'); ok(await apxReady(ed), 'retour sur la présentation')

/* ═════════════ D. Édition : textes, sections, blocs, images ═════════════ */
console.log('\n[D] Édition du contenu')
await ed.fill('#apx-titre', 'Le programme ASCA — édition 2026')
ok(/non enregistrées/.test(await state(ed)) && !(await ed.locator('#apx-save').isDisabled()), 'une modification change l’état en « non enregistrée » et active « Enregistrer »', await state(ed))
await ed.fill('#apx-sec-0 .apx-bloc[data-type="paragraphe"] >> nth=0 >> textarea', 'La **citoyenneté active** commence à l’école.')
// ajout d'une section avec sous-titre, paragraphe, liste, image (adresse), bouton
await hit(ed, '#apx-add-sec'); ok(await ed.locator('.apx-sec').count() === 3, 'section ajoutée (3 sections)')
await ed.fill('#apx-sec-2 .apx-sec-t', 'Nos temps forts')
await ed.fill('#apx-sec-2 .apx-bloc[data-type="paragraphe"] textarea', 'Chaque semaine, une classe est à l’honneur.')
await hit(ed, '#apx-sec-2 [data-add="liste"]'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="liste"] textarea', 'Lever des couleurs\nHygiène des locaux\n\nAccueil des visiteurs')
await hit(ed, '#apx-sec-2 [data-add="image"]')
await ed.fill('#apx-sec-2 .apx-bloc[data-type="image"] input[data-f="url"]', 'assets/img/campus.jpg'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="image"] input[data-f="legende"]', 'Le campus du LYNAQE'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="image"] input[data-f="alt"]', 'Vue du campus')
ok(await ed.locator('#apx-sec-2 .apx-img-prev img').count() === 1, 'l’image saisie par adresse est prévisualisée dans l’éditeur')
await hit(ed, '#apx-sec-2 [data-add="soustitre"]'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="soustitre"] input', 'Pour en savoir plus')
await hit(ed, '#apx-sec-2 [data-add="bouton"]'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="bouton"] input[data-f="libelle"]', 'Voir les actualités'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="bouton"] input[data-f="lien"]', '#/espace/asca/public/actualites')
await hit(ed, '#apx-sec-2 [data-add="accroche"]'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="accroche"] textarea', '« Ensemble, plus loin. »')
ok(await ed.locator('#apx-sec-2 .apx-bloc').count() === 6, 'six blocs dans la nouvelle section (paragraphe, liste, image, sous-titre, bouton, mise en avant)')
// gras par le bouton
await ed.locator('#apx-sec-0 .apx-bloc[data-type="paragraphe"] >> nth=1 >> textarea').evaluate((t) => { t.focus(); t.setSelectionRange(0, 5) })
await ed.locator('#apx-sec-0 .apx-bloc[data-type="paragraphe"] >> nth=1 >> .apx-chip').click()
ok(/^\*\*[^*]+\*\*/.test(await ed.locator('#apx-sec-0 .apx-bloc[data-type="paragraphe"] >> nth=1 >> textarea').inputValue()), 'bouton « Gras » : le texte sélectionné est entouré de **')
// réorganisation : monter la section 3 en 2e position, puis redescendre
await hit(ed, '#apx-sec-2 .apx-sec-h .apx-ctl .apx-ic:nth-child(1)')
ok(await ed.locator('#apx-sec-1 .apx-sec-t').inputValue() === 'Nos temps forts' && await ed.locator('#apx-sec-2 .apx-sec-t').inputValue() === 'Nos objectifs', 'section montée : « Nos temps forts » passe en 2e position')
await hit(ed, '#apx-sec-1 .apx-sec-h .apx-ctl .apx-ic:nth-child(2)')
ok(await ed.locator('#apx-sec-2 .apx-sec-t').inputValue() === 'Nos temps forts', 'section redescendue : retour en 3e position')
// réorganisation des blocs d'une section
await hit(ed, '#apx-sec-2 .apx-bloc[data-type="liste"] .apx-ctl .apx-ic:nth-child(1)')
ok((await ed.$$eval('#apx-sec-2 .apx-bloc', (b) => b.map((x) => x.dataset.type)))[0] === 'liste', 'bloc monté : la liste passe en tête de section')
await hit(ed, '#apx-sec-2 .apx-bloc[data-type="liste"] .apx-ctl .apx-ic:nth-child(2)')
// suppression d'une section : confirmation obligatoire
await hit(ed, '#apx-add-sec'); await ed.fill('#apx-sec-3 .apx-sec-t', 'Section à supprimer')
await hit(ed, '#apx-sec-3 .apx-ic.danger')
ok(await ed.locator('#apx-sec-3 .apx-confirm').count() === 1 && await ed.locator('.apx-sec').count() === 4, 'suppression : une confirmation est demandée, rien n’est encore supprimé')
await ed.locator('#apx-sec-3 .apx-confirm .btn-s').click(); ok(await ed.locator('.apx-sec').count() === 4 && await ed.locator('#apx-sec-3 .apx-confirm').count() === 0, 'annuler la suppression : la section est conservée')
await hit(ed, '#apx-sec-3 .apx-ic.danger'); await hit(ed, '#apx-sec-3 [data-act="del-sec-ok"]')
ok(await ed.locator('.apx-sec').count() === 3 && !(await ed.$$eval('.apx-sec-t', (a) => a.map((x) => x.value))).includes('Section à supprimer'), 'confirmer : la section est supprimée')
// un bloc se retire sans confirmation (annulable en revenant à la version enregistrée/publiée)
await hit(ed, '#apx-sec-2 .apx-bloc[data-type="accroche"] .apx-ic.danger'); ok(await ed.locator('#apx-sec-2 .apx-bloc').count() === 5, 'bloc supprimé')
await hit(ed, '#apx-sec-2 [data-add="accroche"]'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="accroche"] textarea', '« Ensemble, plus loin. »')

/* ═════════════ E. Enregistrer sans publier ═════════════ */
console.log('\n[E] Enregistrer sans publier')
ok(await fsGet('asca-presentation', 'brouillon') === null, 'avant l’enregistrement : aucun brouillon dans Firestore')
await hit(ed, '#apx-save')
ok(await until(ed, () => /pas encore publié/.test((document.getElementById('apx-state-txt') || {}).textContent || ''), null, 30000), 'état : « Enregistré — pas encore publié »', await state(ed))
const br = await fsGet('asca-presentation', 'brouillon')
ok(!!br && br.contenu.titre === 'Le programme ASCA — édition 2026' && br.contenu.sections.length === 3 && br.updatedBy === cU.uid, 'brouillon enregistré dans asca-presentation/brouillon (titre, 3 sections, auteur)', JSON.stringify(br).slice(0, 200))
ok(await fsGet('asca-presentation', 'publie') === null, 'rien n’est publié')
html = await visit(vis)
ok(sansA11y(html).includes(LEGACY), 'les visiteurs voient toujours la version d’origine (brouillon invisible)')
// changements non enregistrés conservés en changeant de panneau
await ed.fill('#apx-titre', 'Titre en cours de frappe'); await panel(ed, 'Paramètres de sécurité'); await panel(ed, 'Présentation')
ok(await ed.locator('#apx-titre').inputValue() === 'Titre en cours de frappe' && /non enregistrées/.test(await state(ed)), 'modifications non enregistrées conservées en changeant de panneau (aucune perte silencieuse)')
await ed.fill('#apx-titre', 'Le programme ASCA — édition 2026')
ok(/pas encore publié/.test(await state(ed)), 'revenir au texte enregistré remet l’état « enregistré »', await state(ed))

/* ═════════════ F. Aperçu ═════════════ */
console.log('\n[F] Aperçu avant publication')
await hit(ed, '#apx-preview')
ok(await ed.locator('#apx-prev-body .asca-prose h2').innerText() === 'Le programme ASCA — édition 2026', 'l’aperçu affiche le nouveau titre')
const prev = await ed.locator('#apx-prev-body').innerHTML()
ok(prev.includes('<strong>citoyenneté active</strong>') && prev.includes('<h3>Nos temps forts</h3>') && prev.includes('<figcaption>Le campus du LYNAQE</figcaption>') && prev.includes('asca-pres-btn') && prev.includes('class="asca-lead"'), 'aperçu : gras, sous-titre de section, image + légende, bouton, phrase mise en avant')
ok(await ed.locator('#apx-prev-body ul.asca-checks li').count() === 11 && await ed.locator('#apx-prev-body li').filter({ hasText: 'Hygiène des locaux' }).count() === 1, 'aperçu : listes à puces (8 objectifs + 3 puces ; ligne vide ignorée)')
await hit(ed, '.apx-seg button:has-text("Téléphone")')
ok((await ed.locator('#apx-prev-frame').boundingBox()).width <= 392, 'aperçu en largeur « téléphone » (390 px)')
ok(await fsGet('asca-presentation', 'publie') === null, 'l’aperçu n’écrit rien')
await hit(ed, '#apx-preview'); ok(await ed.locator('#apx-titre').count() === 1, 'retour à l’édition')

/* ═════════════ G. Validations avant publication ═════════════ */
console.log('\n[G] Validations')
await hit(ed, '#apx-sec-2 [data-add="image"]')
await hit(ed, '#apx-publish')
ok(await until(ed, () => !!document.querySelector('.apx-errors'), null, 10000) && /choisissez une image/.test(await ed.locator('.apx-errors').innerText()) && await ed.locator('.apx-confirm').count() === 0, 'image sans adresse : publication refusée avec un message précis', await ed.locator('.apx-errors').innerText().catch(() => ''))
await ed.fill('#apx-sec-2 .apx-bloc[data-type="image"] >> nth=1 >> input[data-f="url"]', 'javascript:alert(1)')
await hit(ed, '#apx-publish'); ok(/commencer par https/.test(await ed.locator('.apx-errors').innerText().catch(() => '')), 'adresse d’image dangereuse (javascript:) refusée')
await hit(ed, '#apx-sec-2 .apx-bloc[data-type="image"] >> nth=1 >> .apx-ic.danger')
await hit(ed, '#apx-sec-2 [data-add="bouton"]'); await hit(ed, '#apx-publish')
ok(/texte du bouton/.test(await ed.locator('.apx-errors').innerText().catch(() => '')) && /lien du bouton/.test(await ed.locator('.apx-errors').innerText().catch(() => '')), 'bouton sans texte ni lien : refusé')
await ed.fill('#apx-sec-2 .apx-bloc[data-type="bouton"] >> nth=1 >> input[data-f="libelle"]', 'Site'); await ed.fill('#apx-sec-2 .apx-bloc[data-type="bouton"] >> nth=1 >> input[data-f="lien"]', 'ftp://exemple.sn')
await hit(ed, '#apx-publish'); ok(/le lien doit commencer/.test(await ed.locator('.apx-errors').innerText().catch(() => '')), 'lien de bouton non autorisé (ftp:) refusé')
await ed.fill('#apx-sec-2 .apx-bloc[data-type="bouton"] >> nth=1 >> input[data-f="lien"]', 'https://www.lynaqekaffrine.com')

/* ═════════════ H. Image par fichier (Storage) ═════════════ */
console.log('\n[H] Image téléversée dans Storage')
await hit(ed, '#apx-sec-2 [data-add="image"]')
const lastImg = '#apx-sec-2 .apx-bloc[data-type="image"] >> nth=1'
await ed.locator(lastImg + ' >> input[type=file]').setInputFiles({ name: 'illustration.png', mimeType: 'image/png', buffer: PNG })
ok(await until(ed, () => { const i = document.querySelectorAll('#apx-sec-2 .apx-bloc[data-type="image"]')[1]; return !!i && /asca-presentation/.test(i.querySelector('input[data-f="url"]').value) }, null, 60000), 'fichier envoyé : son adresse Storage (asca-presentation/…) remplace le champ', await ed.locator(lastImg + ' >> input[data-f="url"]').inputValue())
ok(await ed.locator(lastImg + ' >> .apx-img-prev img').count() === 1, 'miniature affichée')
await ed.fill(lastImg + ' >> input[data-f="legende"]', 'Image téléversée')
await ed.locator(lastImg + ' >> input[type=file]').setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
ok(/image/i.test(await ed.locator(lastImg + ' >> .apx-hint[data-role="up-msg"]').innerText()) && /Choisissez une image/.test(await ed.locator(lastImg + ' >> .apx-hint[data-role="up-msg"]').innerText()), 'un fichier qui n’est pas une image est refusé par l’interface')

/* ═════════════ I. Publication ═════════════ */
console.log('\n[I] Publication')
await hit(ed, '#apx-publish')
ok(await ed.locator('.apx-confirm').count() === 1 && await fsGet('asca-presentation', 'publie') === null, 'la publication demande une confirmation, rien n’est encore publié')
await ed.locator('.apx-confirm .btn-s').click(); ok(await ed.locator('.apx-confirm').count() === 0, 'annuler la publication')
await hit(ed, '#apx-publish'); await hit(ed, '#apx-publish-ok')
ok(await until(ed, () => /Publié — à jour/.test((document.getElementById('apx-state-txt') || {}).textContent || ''), null, 30000), 'état : « Publié — à jour »', await state(ed))
const pb = await fsGet('asca-presentation', 'publie')
ok(!!pb && pb.version === 1 && pb.publiePar === cU.uid && pb.contenu.titre === 'Le programme ASCA — édition 2026' && pb.contenu.sections.length === 3, 'asca-presentation/publie : version 1, auteur, contenu', JSON.stringify(pb).slice(0, 160))
const br2 = await fsGet('asca-presentation', 'brouillon'); ok(JSON.stringify(br2.contenu) === JSON.stringify(pb.contenu), 'le brouillon est aligné sur la version publiée')
html = await visit(vis)
ok(!html.includes('Le programme ASCA LYNAQE</h2>') && html.includes('<h2>Le programme ASCA — édition 2026</h2>'), 'page publique : nouveau titre')
ok(html.includes('<strong>citoyenneté active</strong>') && html.includes('<h3>Nos temps forts</h3>') && html.includes('<h3>Nos objectifs</h3>'), 'page publique : texte modifié, nouvelle section, section d’origine conservée')
ok(html.includes('<figcaption>Le campus du LYNAQE</figcaption>') && html.includes('<figcaption>Image téléversée</figcaption>') && await vis.locator('#asca-public-body figure').count() === 2, 'page publique : images et légendes')
const upImg = vis.locator('#asca-public-body figure img').nth(1)
ok(await upImg.evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false) || await until(vis, () => { const i = document.querySelectorAll('#asca-public-body figure img')[1]; return !!i && i.complete && i.naturalWidth > 0 }, null, 20000), 'l’image téléversée s’affiche pour un visiteur (lecture publique Storage)')
const btn = vis.locator('#asca-public-body a.asca-pres-btn'); ok(await btn.count() === 2 && (await btn.nth(0).getAttribute('href')) === '#/espace/asca/public/actualites' && !(await btn.nth(0).getAttribute('target')) && (await btn.nth(1).getAttribute('target')) === '_blank' && /noopener/.test(await btn.nth(1).getAttribute('rel')), 'boutons : lien interne dans le même onglet, lien externe dans un nouvel onglet sécurisé')
ok(await vis.locator('#asca-public-body ul.asca-checks li').count() === 11 && await vis.locator('#asca-public-body p.asca-lead').count() === 2, 'page publique : listes et phrases mises en avant (2)')
const tabs2 = await vis.$$eval('.asca-tabs a', (a) => a.map((x) => x.textContent.trim())); ok(tabs2.join('|') === tabs.join('|'), 'navigation publique ASCA toujours identique')
await vis.click('.asca-tabs a:has-text("Actualités")'); ok(await until(vis, () => /Actualités ASCA/.test((document.getElementById('asca-public-body') || {}).innerText || ''), null, 20000), 'les autres sections publiques fonctionnent')

/* ═════════════ J. Modifier de nouveau : enregistré ≠ publié ═════════════ */
console.log('\n[J] Nouvelle modification : enregistrée mais pas publiée')
await panel(ed, 'Paramètres de sécurité'); await panel(ed, 'Présentation'); ok(await apxReady(ed) && /Publié — à jour/.test(await state(ed)), 'à la réouverture, l’état est « Publié — à jour »', await state(ed))
await ed.fill('#apx-titre', 'Titre brouillon seulement'); await hit(ed, '#apx-save')
ok(await until(ed, () => /pas encore publié/.test((document.getElementById('apx-state-txt') || {}).textContent || ''), null, 30000), 'enregistré, pas publié')
html = await visit(vis); ok(html.includes('<h2>Le programme ASCA — édition 2026</h2>') && !html.includes('Titre brouillon seulement'), 'les visiteurs voient toujours la dernière version PUBLIÉE')
await hit(ed, '#apx-revert'); await hit(ed, '#apx-reset-ok')
ok(await ed.locator('#apx-titre').inputValue() === 'Le programme ASCA — édition 2026', '« Revenir à la version publiée » restaure le titre publié dans l’éditeur')
await hit(ed, '#apx-save'); await until(ed, () => /Publié — à jour/.test((document.getElementById('apx-state-txt') || {}).textContent || ''), null, 20000)
// XSS : HTML saisi = texte, jamais interprété
await ed.fill('#apx-sec-0 .apx-bloc[data-type="paragraphe"] >> nth=0 >> textarea', '<img src=x onerror="window.__xss=1"> <script>window.__xss=2</script> **sûr**')
await hit(ed, '#apx-publish'); await hit(ed, '#apx-publish-ok'); await until(ed, () => /Publié — à jour/.test((document.getElementById('apx-state-txt') || {}).textContent || ''), null, 30000)
ok((await fsGet('asca-presentation', 'publie')).version === 2, 'deuxième publication : version 2')
html = await visit(vis)
ok(await vis.evaluate(() => window.__xss === undefined) && !html.includes('<img src=x') && html.includes('&lt;img src=x onerror=') && html.includes('<strong>sûr</strong>'), 'HTML saisi affiché comme texte (aucun script exécuté, gras conservé)')

/* ═════════════ K. Les autres rôles ne peuvent ni modifier ni publier ═════════════ */
console.log('\n[K] Autres rôles refusés')
const MALICIOUS = { contenu: { titre: 'Piraté', sections: [{ id: 's', titre: '', blocs: [] }] }, version: 3, publieLe: null, publiePar: 'x' }
const attack = (page) => fsTry(page, async (db, fb) => {
  const out = {}
  for (const [k, f] of Object.entries({
    publier: () => db.collection('asca-presentation').doc('publie').set({ contenu: { titre: 'Piraté', sections: [{}] }, version: 3, publieLe: fb.firestore.FieldValue.serverTimestamp(), publiePar: fb.auth().currentUser.uid }),
    brouillon: () => db.collection('asca-presentation').doc('brouillon').set({ contenu: { titre: 'Piraté', sections: [] }, updatedAt: fb.firestore.FieldValue.serverTimestamp(), updatedBy: fb.auth().currentUser.uid }),
    lireBrouillon: () => db.collection('asca-presentation').doc('brouillon').get(),
    supprimer: () => db.collection('asca-presentation').doc('publie').delete()
  })) { try { await f(); out[k] = 'OK' } catch (e) { out[k] = e.code || 'ERR' } }
  return out
})
const roles = [['Super Administrateur', saUid], ['administration', admUid], ['Administrateur ASCA', aAdmUid], ['élève', stuUid], ['professeur', profUid]]
for (const [nom, uid] of roles) {
  const p = await open(); await injectSession(p, uid); await p.waitForTimeout(1500)
  const r = await attack(p)
  ok(r.ok && r.r.publier === 'permission-denied' && r.r.brouillon === 'permission-denied' && r.r.lireBrouillon === 'permission-denied' && r.r.supprimer === 'permission-denied', `${nom} : publication, brouillon (écriture + lecture) et suppression refusés par Firestore`, JSON.stringify(r))
  const lect = await fsTry(p, (db) => db.collection('asca-presentation').doc('publie').get().then((s) => s.data().version))
  ok(lect.ok && lect.r === 2, `${nom} : lit la version publiée comme un visiteur`, JSON.stringify(lect))
  await p.context().close()
}
// Storage : le Super Administrateur général ne peut pas téléverser dans le dossier de la présentation
{
  const p = await open(); await injectSession(p, saUid); await p.waitForTimeout(1500)
  const r = await p.evaluate(async () => { try { await storage.ref('asca-presentation/zz/a.png').put(new Blob([new Uint8Array(8)], { type: 'image/png' }), { contentType: 'image/png' }); return 'OK' } catch (e) { return e.code } })
  ok(/unauthorized/.test(r), 'Storage : le Super Administrateur général ne peut pas téléverser dans asca-presentation/', r)
  await p.context().close()
}
// Interface : le panneau n'est pas utilisable par un autre rôle, même ouvert à la main
await sup.evaluate(() => openPanel('asca-presentation', null)); await sup.waitForTimeout(600)
ok(/réservé au Superadministrateur ASCA/.test(await sup.locator('#adm-main').innerText()) && await sup.locator('#apx-titre').count() === 0, 'ouvrir le panneau à la main avec un autre rôle : message de refus, aucun éditeur')
const spy = await visit(await open())
ok(spy.includes('Le programme ASCA — édition 2026') || spy.includes('<h2>'), 'un visiteur voit la page publiée')

/* ═════════════ L. Compte désactivé ═════════════ */
console.log('\n[L] Désactivation du compte')
await panel(sup, 'Administration et ASCA'); await until(sup, () => window.CPT && CPT.loaded, null, 40000)
await sup.locator('tr[data-uid]').filter({ hasText: 'contenu@sim.test' }).locator('button[title="Désactiver"]').click()
ok(await until(sup, () => !!document.querySelector('.cpt-badge.off'), null, 30000), 'désactivation sans erreur (aucune fiche asca-users à mettre à jour)')
const off = await fsGet('users', cU.uid); ok(off.actif === false && (await fsGet('asca-users', cU.uid)) === null, 'users/{uid}.actif = false ; aucune fiche asca-users créée par erreur')
ok(await until(ed, () => document.getElementById('adm-dash').style.display !== 'block', null, 40000), 'la session ouverte du compte désactivé est fermée')
const ed2 = await open(); await login(ed2, 'contenu@sim.test', 'Contenu-Asca-2026')
ok(await until(ed2, () => /désactivé/i.test((document.getElementById('al-err') || {}).innerText || ''), null, 30000), 'connexion refusée : compte désactivé')
const offAttack = await fsTry(ed2, (db, fb) => db.collection('asca-presentation').doc('brouillon').set({ contenu: { titre: 'x', sections: [] }, updatedAt: fb.firestore.FieldValue.serverTimestamp(), updatedBy: 'x' }))
ok(!offAttack.ok, 'écriture impossible une fois désactivé')
await sup.locator('tr[data-uid]').filter({ hasText: 'contenu@sim.test' }).locator('button[title="Réactiver"]').click()
ok(await until(sup, () => !document.querySelector('.cpt-badge.off'), null, 30000) && (await fsGet('users', cU.uid)).actif === true, 'réactivation')

/* ═════════════ M. Mobile et non-régression ═════════════ */
console.log('\n[M] Téléphone et non-régression')
const mob = await open({ width: 390, height: 800 }); await login(mob, 'contenu@sim.test', 'Contenu-Asca-2026'); ok(await dashReady(mob), 'connexion sur téléphone')
await until(mob, () => !!window.APX, null, 5000).catch(() => {})
await mob.evaluate(() => openPanel('asca-presentation', null)); ok(await apxReady(mob), 'panneau chargé sur téléphone')
ok(await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'éditeur : aucun défilement horizontal à 390 px', await mob.evaluate(() => document.documentElement.scrollWidth + '>' + window.innerWidth))
const small = await mob.$$eval('.apx-sec-h .apx-ic, .apx-actions button, .apx-chip', (b) => b.filter((x) => x.getBoundingClientRect().width > 0).map((x) => Math.min(x.getBoundingClientRect().width, x.getBoundingClientRect().height)))
ok(small.length > 10 && Math.min(...small) >= 36, 'zones tactiles ≥ 36 px', String(Math.min(...small)))
await hit(mob, '#apx-preview'); ok(await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'aperçu sans défilement horizontal')
const mv = await open({ width: 390, height: 800 }); const mh = await visit(mv)
ok(await mv.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'page publique « Présentation » sans défilement horizontal sur téléphone')
ok(await mv.locator('#asca-public-body figure img').first().evaluate((i) => i.getBoundingClientRect().width <= window.innerWidth).catch(() => false), 'image publique contenue dans l’écran')
const sa2 = await open(); await login(sa2, SA.email, SA.pin); await dashReady(sa2)
const saMenu2 = await sa2.$$eval('#sb-nav .sb-link', (a) => a.length); ok(saMenu2 === saMenu.length && saMenu2 === 24, 'menu du Super Administrateur inchangé (' + saMenu2 + ' entrées)', saMenu2 + ' / ' + saMenu.length)
await panel(sa2, 'Paramètres du site'); ok(await sa2.locator('#f-site-sign').count() === 1, 'autres panneaux du Super Administrateur intacts')
const ad = await open(); await login(ad, 'administration@sim.test', PW); await dashReady(ad)
ok((await ad.$$eval('#sb-nav .sb-link', (a) => a.length)) === 18 && !(await ad.$$eval('#sb-nav .sb-link', (a) => a.map((x) => x.textContent))).some((t) => /Présentation/.test(t)), 'menu du rôle administration inchangé (18 entrées, aucune présentation)')
ok(errors.length === 0, 'aucune erreur JavaScript', errors.slice(0, 5).join(' || '))
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
await browser.close()
process.exit(fail ? 1 : 0)
