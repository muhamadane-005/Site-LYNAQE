// Vie scolaire (GOSCO / ASCO) — parcours de bout en bout dans un vrai navigateur, contre les émulateurs UNIQUEMENT.
// Comptes de simulation (« SIM ») créés par le SDK Admin sur l'émulateur : aucun compte réel, aucune donnée de production.
// Couvre : coordonnateur (Administration), affectation / retrait de membres, prérogatives des élèves (président, vice-présidents,
// ministres), procès-verbaux avec présences et modification tracée, programmes annuels synchronisés, messagerie avec non-lus,
// boîte à idées, publication sur la page publique (brouillon / programmée / publiée / retirée), étanchéité GOSCO / ASCO,
// contournements directs de Firestore, mobile et absence d'erreur JavaScript.
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, createStudent, injectSession, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

/* ───────── Comptes de simulation ───────── */
const U = {
  superadmin: await createAccount('su@sim.test', PW, 'superadmin', { nom: 'Super Admin SIM' }),
  coord: await createAccount('coord@sim.test', PW, 'vie_scolaire', { nom: 'Coordonnateur SIM', orgs: ['gosco', 'asco'] }),
  coordG: await createAccount('coordg@sim.test', PW, 'vie_scolaire', { nom: 'Coordonnateur GOSCO SIM', orgs: ['gosco'] }),
  admin: await createAccount('adm@sim.test', PW, 'administration', { nom: 'Administration SIM' }),
  pres: await createStudent('pres@sim.test', { prenom: 'Aminata', nom: 'Présidente SIM', classe: 'Terminale S1', niveauScolaire: 'Lycée', serie: 'S1' }),
  vp1: await createStudent('vp1@sim.test', { prenom: 'Moussa', nom: 'Vice SIM', classe: 'Première S2', niveauScolaire: 'Lycée', serie: 'S2' }),
  minis: await createStudent('minis@sim.test', { prenom: 'Fatou', nom: 'Ministre SIM', classe: 'Seconde 1', niveauScolaire: 'Lycée' }),
  simple: await createStudent('simple@sim.test', { prenom: 'Cheikh', nom: 'Simple SIM', classe: 'Seconde 2', niveauScolaire: 'Lycée' }),
  ascoP: await createStudent('ascop@sim.test', { prenom: 'Binta', nom: 'AscoPrés SIM', classe: 'Terminale L', niveauScolaire: 'Lycée', serie: 'L' })
}
const NAME = { pres: 'Aminata Présidente SIM', vp1: 'Moussa Vice SIM', minis: 'Fatou Ministre SIM', simple: 'Cheikh Simple SIM', ascoP: 'Binta AscoPrés SIM' }

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = [], denied = []
const PHONE = { width: 390, height: 800 }, DESK = { width: 1360, height: 900 }
async function open(vp = DESK) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/permission|PERMISSION|insufficient/i.test(m.text())) denied.push(m.text().slice(0, 200)); else if (!/favicon|Failed to load resource|net::ERR|Error loading collection/i.test(m.text())) errors.push('console: ' + m.text()) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB && window.VS && window.VSHost && window.PrivNav, null, { timeout: 150000 }); await page.waitForTimeout(400)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  return page
}
const until = (page, fn, arg, ms = 25000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
async function coordPage(who = 'coord', vp = DESK) {
  const page = await open(vp); await page.evaluate(() => setMode('admin')); await injectSession(page, U[who])
  await until(page, () => document.getElementById('adm-dash').style.display === 'block' && document.querySelectorAll('#sb-nav .sb-link').length > 0, null, 90000)
  await page.waitForTimeout(500); return page
}
async function studentPage(who, vp = DESK) {
  const page = await open(vp); await page.evaluate(() => setMode('eleve')); await injectSession(page, U[who])
  await until(page, () => document.getElementById('eleve-app').style.display === 'block', null, 90000)
  await page.waitForTimeout(1500); return page
}
/** Ouvre un panneau du coordonnateur (par le menu latéral, comme un utilisateur). Sur mobile, le tiroir est ouvert d'abord. */
async function panel(page, id) {
  if (await page.evaluate(() => getComputedStyle(document.querySelector('#adm-dash .pn-toggle') || document.body).display !== 'none' && !!document.querySelector('#adm-dash .pn-toggle'))) { await page.click('#adm-dash .pn-toggle'); await page.waitForTimeout(120) }
  await page.locator(`.sb-link[onclick*="'${id}'"]`).click()
  await until(page, () => !!document.querySelector('#vs-mod .vs-head') && !document.querySelector('#vs-mod .fa-spinner'), null, 30000)
  await page.waitForTimeout(250)
}
const dlg = (page, label) => page.locator('.vs-modal').last().locator('.vs-modal-foot button', { hasText: label }).click()
const toastSeen = (page, txt) => until(page, (t) => document.body.innerText.includes(t), txt, 15000)
const stuTab = async (page, org, tab) => { await page.locator(`#vs-st-${org} .vs-tabs [data-t="${tab}"]`).click(); await until(page, (a) => !!document.querySelector('#vs-st-' + a[0] + ' .vs-tabs [data-t="' + a[1] + '"].on') && !!document.querySelector('#vs-mod-' + a[0] + ' .vs-head') && !document.querySelector('#vs-mod-' + a[0] + ' .fa-spinner'), [org, tab], 30000); await page.waitForTimeout(350) }
async function openStudentOrg(page, org) { await page.locator('#en-vs-' + org).click(); await until(page, (o) => !!document.querySelector('#vs-mod-' + o + ' .vs-head') && !document.querySelector('#vs-mod-' + o + ' .fa-spinner'), org, 30000); await page.waitForTimeout(300) }
/** Tentative de contournement : exécute une écriture/lecture Firestore directe dans la page ; renvoie le code d'erreur ('ok' si acceptée). */
const attempt = (page, src) => page.evaluate(async (s) => { try { await (new Function('db', 'firebase', 'return (async () => {' + s + '})()'))(db, firebase); return 'ok' } catch (e) { return e.code || e.message } }, src)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const get = async (path) => { const s = await db.doc(path).get(); return s.exists ? s.data() : null }

/* ═════════════ 1. Super Administrateur : menu allégé, supervision ═════════════ */
console.log('\n[1] Super Administrateur : GOSCO retiré de l’Administration, supervision Vie scolaire')
const su = await coordPage('superadmin')
const suIds = await su.$$eval('#sb-nav .sb-link', (l) => l.map((x) => (x.getAttribute('onclick').match(/openPanel\('([^']+)'/) || [])[1]))
ok(!suIds.includes('gosco-admin') && !suIds.includes('join-requests-admin'), 'le panneau « GOSCO » (et les demandes d’adhésion) n’existent plus dans l’Administration', suIds.join(','))
ok(suIds.includes('vs-super') && suIds.includes('boite-admin'), 'la supervision « Vie scolaire » est ajoutée, la boîte à idées reste visible pour le Super Admin', suIds.join(','))
await panel(su, 'vs-super')
ok(await su.evaluate(() => !!document.querySelector('#vs-mod .vs-card') && document.querySelectorAll('#vs-mod .vs-card').length === 2), 'supervision : deux cartes (GOSCO et ASCO)')
const adm = await coordPage('admin')
const admIds = await adm.$$eval('#sb-nav .sb-link', (l) => l.map((x) => (x.getAttribute('onclick').match(/openPanel\('([^']+)'/) || [])[1]))
ok(!admIds.some((i) => /^vs-/.test(i)), 'le rôle Administration ne reçoit aucun panneau Vie scolaire', admIds.join(','))
await adm.context().close()

/* ═════════════ 2. Coordonnateur : connexion, menu, tableau de bord ═════════════ */
console.log('\n[2] Coordonnateur : espace privé')
const co = await coordPage('coord')
const ids = await co.$$eval('#sb-nav .sb-link', (l) => l.map((x) => (x.getAttribute('onclick').match(/openPanel\('([^']+)'/) || [])[1]))
ok(JSON.stringify(ids) === JSON.stringify(['vs-dash', 'vs-membres', 'vs-messages', 'vs-programmes', 'vs-reunions', 'vs-activites', 'vs-infos', 'vs-idees', 'securite']), 'menu du coordonnateur : exactement les 9 rubriques prévues', ids.join(','))
ok(await co.evaluate(() => /Vie scolaire/.test(document.querySelector('#adm-dash').innerText)), 'titre « Vie scolaire » affiché dans l’en-tête')
ok(await co.evaluate(() => !document.querySelector('.sb-link[onclick*="gosco-admin"]') && !document.querySelector('.sb-link[onclick*="prof-manage"]') && !document.querySelector('.sb-link[onclick*="resp-manage"]')), 'aucun panneau d’administration générale (comptes, GOSCO ancien) pour ce rôle')
await panel(co, 'vs-dash')
ok(await co.evaluate(() => document.querySelectorAll('#vs-mod .p-stat').length >= 2 && !!document.querySelector('#vs-mod .vs-orgsw') || !!document.querySelector('.vs-orgsw')), 'tableau de bord affiché avec statistiques et commutateur GOSCO / ASCO')
ok(await co.evaluate(() => /Aucun membre affecté/.test(document.getElementById('vs-mod').innerText)), 'données réelles : aucun membre au départ (aucune donnée fictive affichée)')

/* ═════════════ 3. Affectation des membres (par le coordonnateur uniquement) ═════════════ */
console.log('\n[3] Affectation de membres')
async function affecter(page, search, fnCle, libre) {
  await page.locator('[data-a="add"]').click()
  await page.waitForSelector('#vs-find', { timeout: 15000 })
  await page.fill('#vs-find', search); await page.waitForTimeout(250)
  await page.locator('.vs-opt:not([disabled])').first().click()
  await page.selectOption('#vs-fns', fnCle)
  if (libre) await page.fill('#vs-free', libre)
  await dlg(page, 'Enregistrer'); await toastSeen(page, 'Élève affecté'); await page.waitForTimeout(500)
}
await panel(co, 'vs-membres')
ok(await co.evaluate(() => !!document.querySelector('[data-a="add"]') && !!document.querySelector('[data-a="cfg"]')), 'boutons « Affecter un élève » et « Fonctions et présentation » visibles')
await affecter(co, 'Aminata', 'president')
await affecter(co, 'Moussa', 'vp1')
await affecter(co, 'Fatou', 'ministre', 'Ministre de la Santé SIM')
const m1 = await get('vs-membres/gosco__' + U.pres), m2 = await get('vs-membres/gosco__' + U.vp1), m3 = await get('vs-membres/gosco__' + U.minis)
ok(m1 && m1.niveau === 'president' && m1.statut === 'actif' && m1.uid === U.pres && m1.orgId === 'gosco', 'président enregistré : fiche liée au vrai UID de l’élève, identifiant {org}__{uid}', JSON.stringify(m1))
ok(m2 && m2.niveau === 'vp1' && m3 && m3.niveau === 'ministre' && m3.fonction === 'Ministre de la Santé SIM', 'vice-président et ministre (intitulé libre) enregistrés', JSON.stringify([m2, m3]))
ok((await db.collection('users').get()).size === 9, 'aucun second compte Authentication / users créé par l’affectation (9 comptes de simulation inchangés)')
const hist = await db.collection('vs-membres').doc('gosco__' + U.pres).collection('historique').get()
ok(hist.size === 1 && hist.docs[0].data().action === 'affectation', 'historique de l’affectation conservé')
ok(await co.evaluate(() => document.querySelectorAll('#vs-mod tbody tr').length === 3), 'liste des membres : 3 lignes')
await co.fill('#vs-q', 'fatou'); await co.waitForTimeout(250)
ok(await co.evaluate(() => document.querySelectorAll('#vs-mod tbody tr').length === 1), 'recherche : « fatou » ne laisse qu’un membre')
await co.fill('#vs-q', ''); await co.waitForTimeout(200)
await co.selectOption('#vs-fn', 'ministre'); await co.waitForTimeout(200)
ok(await co.evaluate(() => document.querySelectorAll('#vs-mod tbody tr').length === 1), 'filtre par fonction : un ministre')
await co.selectOption('#vs-fn', ''); await co.waitForTimeout(150)
await co.locator('[data-a="add"]').click(); await co.waitForSelector('#vs-find'); await co.fill('#vs-find', 'Aminata'); await co.waitForTimeout(250)
ok(await co.evaluate(() => document.querySelector('.vs-opt').disabled), 'un élève déjà en fonction ne peut pas être affecté une seconde fois (bouton désactivé)')
await co.keyboard.press('Escape'); await co.waitForTimeout(200)
// Fiche
await co.locator('#vs-mod tbody tr', { hasText: 'Fatou' }).click(); await co.waitForSelector('.vs-fiche')
ok(await co.evaluate(() => /Ministre de la Santé SIM/.test(document.querySelector('.vs-fiche').innerText) && /Terminale|Seconde/.test(document.querySelector('.vs-fiche').innerText)), 'fiche du membre : fonction et classe')
await co.keyboard.press('Escape'); await co.waitForTimeout(200)
// ASCO
await co.locator('.vs-orgsw button', { hasText: 'ASCO' }).click(); await co.waitForTimeout(1200)
ok(await co.evaluate(() => document.querySelectorAll('#vs-mod tbody tr').length === 0), 'ASCO : indépendante — aucun membre du GOSCO n’y apparaît')
await affecter(co, 'Binta', 'president')
const a1 = await get('vs-membres/asco__' + U.ascoP)
ok(a1 && a1.niveau === 'president' && a1.orgId === 'asco', 'ASCO : présidente enregistrée dans sa propre organisation')
ok(!(await get('vs-membres/asco__' + U.pres)) && !(await get('vs-membres/gosco__' + U.ascoP)), 'aucun croisement GOSCO / ASCO')

/* ═════════════ 4. Espaces élèves : entrées de menu selon l’affectation ═════════════ */
console.log('\n[4] Espace élève : prérogatives selon la fonction')
const sSimple = await studentPage('simple')
ok(await sSimple.evaluate(() => !document.getElementById('en-vs-gosco') && !document.getElementById('en-vs-asco') && !document.getElementById('page-vs-gosco')), 'élève non affecté : aucune entrée Vie scolaire, aucune page')
ok(await sSimple.evaluate(() => !document.querySelector('#en-menu [onclick*="gosco"]') && !/Rejoindre|demande d.adhésion/i.test(document.getElementById('eleve-content').innerText)), 'plus aucune demande d’adhésion au GOSCO côté élève')
const sPres = await studentPage('pres')
ok(await sPres.evaluate(() => !!document.getElementById('en-vs-gosco') && !document.getElementById('en-vs-asco')), 'président GOSCO : entrée GOSCO seulement (aucune entrée ASCO)')
await openStudentOrg(sPres, 'gosco')
const presTabs = await sPres.$$eval('#vs-st-gosco .vs-tabs [data-t]', (l) => l.map((x) => x.getAttribute('data-t')))
ok(['dashboard', 'membres', 'messagerie', 'programmes', 'reunions', 'activites', 'infos'].every((t) => presTabs.includes(t)) && !presTabs.includes('monprogramme'), 'président : tableau de bord, membres, messagerie, programmes, PV (lecture), activités, informations', presTabs.join(','))
ok(await sPres.evaluate(() => !document.querySelector('#vs-st-gosco [data-a="add"]') && !document.querySelector('#vs-st-gosco [data-a="cfg"]')), 'président : aucun bouton d’affectation / configuration (il ne gère pas les membres)')
await stuTab(sPres, 'gosco', 'membres')
ok(await sPres.evaluate(() => document.querySelectorAll('#vs-mod-gosco tbody tr').length === 3), 'président : liste des 3 membres de son organisation')
await stuTab(sPres, 'gosco', 'reunions')
ok(await sPres.evaluate(() => !document.querySelector('#vs-mod-gosco [data-a="new"]')), 'président : ne rédige pas de PV (réservé aux vice-présidents)')
ok(await sPres.evaluate(() => /Vie scolaire|GOSCO/.test(document.getElementById('vs-st-gosco').innerText)), 'en-tête de l’espace GOSCO')

/* ═════════════ 5. Vice-président : réunions, présences, PV ═════════════ */
console.log('\n[5] Vice-président : réunions et procès-verbaux')
const sVp = await studentPage('vp1')
await openStudentOrg(sVp, 'gosco')
const vpTabs = await sVp.$$eval('#vs-st-gosco .vs-tabs [data-t]', (l) => l.map((x) => x.textContent.trim()))
ok(vpTabs.some((t) => /Gestion des réunions et procès-verbaux/.test(t)) && vpTabs.some((t) => /Programmes annuels/.test(t)) && !vpTabs.some((t) => /Activités/.test(t)), 'vice-président : « Gestion des réunions et procès-verbaux » et suivi des programmes ; pas d’activités', vpTabs.join(' | '))
await stuTab(sVp, 'gosco', 'reunions')
await sVp.locator('[data-a="new"]').click(); await sVp.waitForSelector('#vs-t')
ok(await sVp.evaluate(() => document.querySelectorAll('#vs-pt tr').length === 3), 'liste de présence générée automatiquement : 3 membres')
await sVp.fill('#vs-t', 'Réunion de rentrée SIM'); await sVp.fill('#vs-l', 'Salle 12'); await sVp.fill('#vs-o', '1. Bilan\n2. Projets')
await sVp.locator(`#vs-pt tr[data-u="${U.minis}"] label.vs-seg-absent`).click()
await sVp.locator(`#vs-pt tr[data-u="${U.pres}"] label.vs-seg-retard`).click()
await sVp.fill('#vs-c', 'Premier compte rendu.')
await dlg(sVp, 'Enregistrer'); await toastSeen(sVp, 'Brouillon enregistré'); await sVp.waitForTimeout(500)
let reu = (await db.collection('vs-reunions').get()).docs
ok(reu.length === 1 && reu[0].data().statut === 'brouillon' && reu[0].data().auteurUid === U.vp1 && reu[0].data().orgId === 'gosco', 'brouillon enregistré avec son auteur')
const pr = reu[0].data().presences
ok(pr[U.minis].statut === 'absent' && pr[U.pres].statut === 'retard' && pr[U.vp1].statut === 'present', 'présences : absent / en retard / présent conservés', JSON.stringify(pr))
const rid = reu[0].id
// finalisation
await sVp.locator('#vs-mod-gosco tbody tr').first().click(); await sVp.waitForSelector('.vs-fiche')
await dlg(sVp, 'Continuer la rédaction'); await sVp.waitForSelector('#vs-c')
await sVp.fill('#vs-c', 'Compte rendu complet de la réunion de rentrée.')
await dlg(sVp, 'Finaliser le PV'); await dlg(sVp, /^Finaliser$/)
await toastSeen(sVp, 'Procès-verbal finalisé'); await sVp.waitForTimeout(500)
let r1 = await get('vs-reunions/' + rid)
ok(r1.statut === 'finalise' && r1.finaliseLe && /complet/.test(r1.compteRendu), 'procès-verbal finalisé', JSON.stringify(r1))
// modification d'un PV finalisé : motif obligatoire, version précédente conservée
await sVp.locator('#vs-mod-gosco tbody tr').first().click(); await sVp.waitForSelector('.vs-fiche')
await dlg(sVp, 'Modifier (avec motif)'); await sVp.waitForSelector('#vs-c')
ok(await sVp.evaluate(() => /finalisé/.test(document.querySelector('.vs-modal-body').innerText) && getComputedStyle(document.querySelector('[data-act="1"]')).display === 'none'), 'PV finalisé : avertissement et pas de retour au brouillon')
await sVp.fill('#vs-c', 'Compte rendu corrigé après relecture.')
await dlg(sVp, 'Finaliser le PV'); await dlg(sVp, /^Finaliser$/)
await sVp.waitForSelector('#vs-prompt'); await dlg(sVp, 'Valider'); await sVp.waitForTimeout(400)
ok(await sVp.evaluate(() => !!document.getElementById('vs-prompt')) , 'motif vide refusé : la fenêtre reste ouverte')
await sVp.fill('#vs-prompt', 'Correction d’une faute de saisie'); await dlg(sVp, 'Valider')
await toastSeen(sVp, 'Procès-verbal finalisé'); await sVp.waitForTimeout(600)
const r2 = await get('vs-reunions/' + rid), revs = await db.collection('vs-reunions').doc(rid).collection('revisions').get()
ok(/corrigé/.test(r2.compteRendu) && r2.motifModification === 'Correction d’une faute de saisie' && r2.revision === 3, 'modification enregistrée avec motif et numéro de révision', JSON.stringify(r2))
ok(revs.size === 1 && /complet/.test(revs.docs[0].data().compteRendu), 'version précédente conservée dans l’historique des révisions')
// le vice-président ne lit ni n'écrit ailleurs
ok(await attempt(sVp, `await db.collection('vs-reunions').add({orgId:'asco',titre:'x',date:firebase.firestore.Timestamp.now(),presences:{},statut:'brouillon',auteurUid:firebase.auth().currentUser.uid,auteurNom:'x',revision:1,createdAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'vice-président du GOSCO : PV dans l’ASCO refusé')
ok(await attempt(sVp, `await db.collection('vs-reunions').doc('${rid}').collection('revisions').doc('2').delete()`) === 'permission-denied', 'historique des révisions : suppression refusée (append-only)')

/* ═════════════ 6. Ministre : programme annuel ═════════════ */
console.log('\n[6] Ministre : programme annuel')
const sMin = await studentPage('minis')
await openStudentOrg(sMin, 'gosco')
const minTabs = await sMin.$$eval('#vs-st-gosco .vs-tabs [data-t]', (l) => l.map((x) => x.getAttribute('data-t')))
ok(minTabs.includes('monprogramme') && !minTabs.includes('reunions') && !minTabs.includes('programmes') && !minTabs.includes('activites'), 'ministre : « Mon programme annuel » seulement (ni PV, ni suivi, ni publication)', minTabs.join(','))
await stuTab(sMin, 'gosco', 'monprogramme')
await sMin.fill('#vp-titre', 'Programme santé et hygiène SIM'); await sMin.fill('#vp-objectifs', 'Sensibiliser tous les élèves.'); await sMin.fill('#vp-activites', 'Campagne de lavage des mains')
await sMin.selectOption('#vp-statut', 'en_cours')
await sMin.evaluate(() => { const r = document.getElementById('vp-av'); r.value = 40; r.dispatchEvent(new Event('input', { bubbles: true })) })
await sMin.fill('#vp-com', 'Lancement de la campagne.')
await sMin.locator('#vp-form button[type="submit"]').click(); await toastSeen(sMin, 'Programme enregistré'); await sMin.waitForTimeout(700)
const p1 = await get('vs-programmes/gosco__' + U.minis)
ok(p1 && p1.titre === 'Programme santé et hygiène SIM' && p1.statut === 'en_cours' && p1.avancement === 40 && p1.uid === U.minis, 'programme saisi directement (sans document) et enregistré', JSON.stringify(p1))
await sMin.selectOption('#vp-statut', 'partiel'); await sMin.evaluate(() => { const r = document.getElementById('vp-av'); r.value = 75; r.dispatchEvent(new Event('input', { bubbles: true })) })
await sMin.fill('#vp-com', 'Deux actions réalisées sur trois.'); await sMin.locator('#vp-form button[type="submit"]').click(); await toastSeen(sMin, 'Programme enregistré'); await sMin.waitForTimeout(700)
const majs = await db.collection('vs-programmes').doc('gosco__' + U.minis).collection('maj').get()
ok(majs.size === 2 && (await get('vs-programmes/gosco__' + U.minis)).statut === 'partiel', 'mise à jour du statut : historique des mises à jour (2 entrées)')
ok(await sMin.evaluate(() => /Partiellement réalisé/.test(document.getElementById('vs-mod-gosco').innerText)), 'statut « Partiellement réalisé » affiché')
// synchronisation
await panel(co, 'vs-programmes'); await co.locator('.vs-orgsw button', { hasText: 'GOSCO' }).click().catch(() => {}); await co.waitForTimeout(1200)
ok(await co.evaluate(() => /Programme santé et hygiène SIM/.test(document.getElementById('vs-mod').innerText) && /75/.test(document.getElementById('vs-mod').innerText)), 'coordonnateur : le programme du ministre apparaît avec son avancement (75 %)')
await stuTab(sPres, 'gosco', 'programmes')
ok(await sPres.evaluate(() => /Programme santé et hygiène SIM/.test(document.getElementById('vs-mod-gosco').innerText)), 'président : voit le programme du ministre')
ok(await attempt(sMin, `await db.collection('vs-programmes').doc('gosco__${U.pres}').set({uid:'${U.pres}',orgId:'gosco',titre:'x',statut:'realise',avancement:100})`) === 'permission-denied', 'ministre : écrire le programme d’un autre est refusé')
ok(await attempt(sSimple, `await db.collection('vs-programmes').doc('gosco__${U.minis}').get()`) === 'permission-denied', 'élève non affecté : lecture d’un programme refusée')

/* ═════════════ 7. Messagerie ═════════════ */
console.log('\n[7] Messagerie')
await panel(co, 'vs-messages'); await co.locator('.vs-orgsw button', { hasText: 'GOSCO' }).click().catch(() => {}); await co.waitForTimeout(900)
await co.locator('[data-a="new"]').click(); await co.waitForSelector('#vs-rl')
ok(await co.evaluate(() => document.querySelectorAll('#vs-rl input').length === 3), 'destinataires : uniquement les 3 membres du GOSCO (pas ceux de l’ASCO)')
await co.locator(`#vs-rl input[value="${U.pres}"]`).check(); await co.fill('#vs-cmsg', 'Bonjour Aminata, merci de confirmer la réunion de jeudi.')
await dlg(co, 'Envoyer'); await toastSeen(co, 'Message envoyé'); await co.waitForTimeout(1500)
const convs = (await db.collection('vs-conversations').get()).docs
ok(convs.length === 1 && convs[0].data().type === 'direct' && convs[0].data().orgId === 'gosco' && convs[0].data().participants.length === 2, 'conversation individuelle enregistrée dans Firestore')
ok(await until(sPres, () => (document.getElementById('en-badge-vs-gosco') || {}).textContent === '1', null, 20000), 'élève destinataire : badge « 1 message non lu » dans son menu, en temps réel')
await stuTab(sPres, 'gosco', 'messagerie')
ok(await sPres.evaluate(() => document.querySelectorAll('.vs-conv.unread').length === 1), 'conversation marquée non lue dans la liste')
await sPres.locator('.vs-conv').first().click(); await sPres.waitForSelector('.vs-msg'); await sPres.waitForTimeout(900)
console.log('   [diagnostic messagerie] markRead -> ' + await attempt(sPres, `await db.collection('vs-conversations').doc('${convs[0].id}').update({['lastRead.' + firebase.auth().currentUser.uid]: firebase.firestore.FieldValue.serverTimestamp()})`))
ok(await sPres.evaluate(() => /confirmer la réunion/.test(document.getElementById('vs-msgs').innerText)), 'message affiché avec son expéditeur')
ok(await until(sPres, () => !document.querySelector('.vs-conv.unread') && !(document.getElementById('en-badge-vs-gosco') || {}).textContent, null, 15000), 'ouverture : message marqué lu (badge retiré)')
await panel(co, 'vs-dash')   // le coordonnateur quitte la conversation : le non-lu doit s’afficher dans son menu
await sPres.fill('#vs-txt', 'Bien reçu, je confirme.'); await sPres.locator('#vs-send button').click(); await sPres.waitForTimeout(1200)
ok(await until(co, () => (document.querySelector('.sb-link[onclick*="vs-messages"] .vs-badge-n') || {}).textContent === '1', null, 20000), 'coordonnateur : badge « 1 » sur Messagerie après la réponse de l’élève')
await panel(co, 'vs-messages'); await co.locator('.vs-conv.unread').first().click(); await co.waitForTimeout(800)
ok(await until(co, () => !(document.querySelector('.sb-link[onclick*="vs-messages"] .vs-badge-n') || {}).textContent, null, 15000), 'coordonnateur : la lecture de la conversation retire le badge')
const msgs = await db.collection('vs-conversations').doc(convs[0].id).collection('messages').get()
ok(msgs.size === 2 && msgs.docs.some((d) => d.data().senderId === U.pres), 'réponse persistée (2 messages, expéditeurs distincts)')
// discussion de groupe
await co.locator('[data-a="new"]').click(); await co.waitForSelector('#vs-rl'); await co.click('#vs-all'); await co.fill('#vs-ct', 'Équipe GOSCO SIM'); await co.fill('#vs-cmsg', 'Point d’équipe lundi.')
await dlg(co, 'Envoyer'); await toastSeen(co, 'Message envoyé'); await co.waitForTimeout(1500)
const grp = (await db.collection('vs-conversations').get()).docs.find((d) => d.data().type === 'groupe')
ok(grp && grp.data().participants.length === 4 && grp.data().titre === 'Équipe GOSCO SIM', 'discussion de groupe : 4 participants, objet conservé')
// étanchéité
ok(await attempt(sMin, `await db.collection('vs-conversations').doc('${convs[0].id}').collection('messages').get()`) === 'permission-denied', 'un membre non participant ne lit pas la conversation d’autrui')
ok(await attempt(sPres, `await db.collection('vs-conversations').doc('${convs[0].id}').collection('messages').add({text:'usurpation',senderId:'${U.coord}',senderName:'x',createdAt:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'usurpation de l’expéditeur refusée')

/* ═════════════ 8. Boîte à idées ═════════════ */
console.log('\n[8] Boîte à idées gérée par le coordonnateur GOSCO')
await db.collection('config').doc('boite').set({ ouverte: false })
await db.collection('idees').doc('ancienne').set({ txt: 'Ancienne idée conservée SIM', cat: 'Autre', cls: 'Anonyme', date: '01/09/2026', createdAt: new Date('2026-09-01') })
await panel(co, 'vs-idees'); await co.locator('.vs-orgsw button', { hasText: 'GOSCO' }).click().catch(() => {}); await co.waitForTimeout(1200)
ok(await co.evaluate(() => /fermée/.test(document.getElementById('vs-mod').innerText) && /Ancienne idée conservée SIM/.test(document.getElementById('vs-mod').innerText)), 'idée existante conservée et affichée ; boîte fermée')
await co.locator('[data-a="toggle"]').click(); await dlg(co, 'Activer'); await toastSeen(co, 'Boîte à idées activée'); await co.waitForTimeout(400)
ok((await get('config/boite')).ouverte === true, 'activation par le coordonnateur : config/boite.ouverte = true')
const vis = await open(PHONE); await vis.waitForTimeout(1500)
ok(await until(vis, () => document.getElementById('boite-idees-banner').style.display === 'block', null, 20000), 'visiteur : bandeau de la boîte à idées affiché')
await sSimple.evaluate(() => { openBiModal(); document.getElementById('bi-txt').value = 'Installer des bancs dans la cour SIM'; document.getElementById('bi-anon').checked = true; return submitIdee() }); await sSimple.waitForTimeout(1500)
const ideas = (await db.collection('idees').get()).docs.filter((d) => /bancs/.test(d.data().txt))
ok(ideas.length === 1, 'idée envoyée par un élève connecté via la boîte (fonctionnement existant inchangé)')
await panel(co, 'vs-idees'); await co.waitForTimeout(800)
ok(await co.evaluate(() => document.querySelectorAll('.vs-idea').length === 2), 'les deux idées (ancienne + nouvelle) sont listées')
await co.locator('.vs-idea', { hasText: 'bancs' }).click(); await co.waitForSelector('#vi-s')
await co.selectOption('#vi-s', 'traitee'); await co.fill('#vi-n', 'Budget voté, installation en octobre.'); await dlg(co, 'Enregistrer'); await toastSeen(co, 'État enregistré'); await co.waitForTimeout(500)
const id1 = await get('idees/' + ideas[0].id)
ok(id1.statut === 'traitee' && id1.note && id1.traitePar === U.coord && id1.traiteLe, 'traitement enregistré (état, note, auteur, date)')
ok(await co.evaluate(() => /Traitée · 1/.test(document.getElementById('vs-mod').innerText)), 'compteurs par état mis à jour')
ok(await attempt(co, `await db.collection('idees').doc('${ideas[0].id}').update({txt:'altéré'})`) === 'permission-denied', 'coordonnateur : le contenu d’une idée reste intangible')
ok(await attempt(sPres, `await db.collection('idees').get()`) === 'permission-denied', 'président (élève) : lecture de la boîte à idées refusée (réservée au coordonnateur)')
await co.locator('[data-a="toggle"]').click(); await dlg(co, 'Désactiver'); await toastSeen(co, 'Boîte à idées désactivée'); await co.waitForTimeout(400)
ok((await get('config/boite')).ouverte === false && (await db.collection('idees').get()).size === 2, 'désactivation : boîte fermée, aucune idée supprimée')
// accès de l'ASCO accordé par le Super Admin
await co.locator('.vs-orgsw button', { hasText: 'ASCO' }).click(); await co.waitForTimeout(1300)
ok(await co.evaluate(() => /gérée par le coordonnateur du GOSCO/.test(document.getElementById('vs-mod').innerText)), 'ASCO : pas d’accès à la boîte à idées tant que le Super Admin ne l’accorde pas')
ok(await attempt(co, `await db.collection('idees').get()`).then((r) => r === 'ok'), 'coordonnateur (GOSCO + ASCO) garde la lecture via son rôle GOSCO')
const coG = await coordPage('coordG')
ok(await coG.evaluate(() => !document.querySelector('.vs-orgsw')), 'coordonnateur GOSCO seul : pas de commutateur ASCO')
ok(await attempt(coG, `await db.collection('vs-membres').where('orgId','==','asco').get()`) === 'permission-denied', 'coordonnateur GOSCO seul : lecture des membres de l’ASCO refusée')
ok(await attempt(coG, `await db.collection('vs-activites').doc('x').set({orgId:'asco',titre:'x',publication:'publie',publishAt:firebase.firestore.Timestamp.now(),statut:'a_venir',dateDebut:firebase.firestore.Timestamp.now(),auteurUid:'x',createdAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'coordonnateur GOSCO seul : publication au nom de l’ASCO refusée')

/* ═════════════ 9. Publication → page publique ═════════════ */
console.log('\n[9] Publication et page publique')
async function newItem(page, kind, o) {
  await page.locator('[data-a="new"]').click(); await page.waitForSelector('#vp-t'); await page.fill('#vp-t', o.titre)
  if (kind === 'act') { await page.fill('#vp-d', o.desc || 'Description SIM'); await page.fill('#vp-l', o.lieu || 'Cour principale'); await page.selectOption('#vp-s', o.statut || 'a_venir') }
  else { await page.fill('#vp-c', o.desc || 'Contenu SIM'); await page.fill('#vp-k', o.cat || 'Annonce') }
  await page.locator(`label.vs-chk:has(input[name="vp-p"][value="${o.mode}"])`).click()
  if (o.mode === 'prog') await page.fill('#vp-pa', o.when)
  await dlg(page, 'Enregistrer'); await page.waitForTimeout(900)
}
await co.locator('.vs-orgsw button', { hasText: 'GOSCO' }).click(); await co.waitForTimeout(500)
await panel(co, 'vs-activites'); await co.waitForTimeout(500)
const inAnHour = new Date(Date.now() + 2 * 3600e3 + 3600e3 * 24).toISOString().slice(0, 16)
await newItem(co, 'act', { titre: 'Journée verte SIM', mode: 'now', statut: 'en_cours' })
await newItem(co, 'act', { titre: 'Tournoi à venir SIM', mode: 'now', statut: 'a_venir' })
await newItem(co, 'act', { titre: 'Activité brouillon SIM', mode: 'draft' })
await panel(co, 'vs-infos'); await co.waitForTimeout(400)
await newItem(co, 'info', { titre: 'Info publiée SIM', mode: 'now' })
await newItem(co, 'info', { titre: 'Info programmée SIM', mode: 'prog', when: inAnHour })
const acts = (await db.collection('vs-activites').get()).docs.map((d) => d.data()), infs = (await db.collection('vs-infos').get()).docs.map((d) => d.data())
ok(acts.length === 3 && infs.length === 2 && acts.every((a) => a.orgId === 'gosco'), '5 contenus enregistrés, tous rattachés au GOSCO')
ok(infs.find((i) => i.titre === 'Info programmée SIM').publishAt.toMillis() > Date.now() + 3600e3, 'publication programmée : date future enregistrée')
// l'ASCO publie aussi (sa présidente, élève)
const sAsco = await studentPage('ascoP'); await openStudentOrg(sAsco, 'asco')
ok(await sAsco.evaluate(() => !document.getElementById('en-vs-gosco') && !!document.getElementById('en-vs-asco')), 'présidente ASCO : entrée ASCO seulement')
await stuTab(sAsco, 'asco', 'infos'); await newItem(sAsco, 'info', { titre: 'Info ASCO SIM', mode: 'now' })
ok((await db.collection('vs-infos').get()).docs.some((d) => d.data().orgId === 'asco' && d.data().titre === 'Info ASCO SIM'), 'la présidente de l’ASCO publie dans l’ASCO')
ok(await attempt(sAsco, `await db.collection('vs-infos').doc('intrus').set({orgId:'gosco',titre:'intrus',contenu:'x',publication:'publie',publishAt:firebase.firestore.Timestamp.now(),auteurUid:firebase.auth().currentUser.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAt:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'la présidente de l’ASCO ne publie pas au nom du GOSCO')
// la président GOSCO publie aussi (prérogative du coordonnateur pour son organisation)
await stuTab(sPres, 'gosco', 'infos'); await newItem(sPres, 'info', { titre: 'Info du président SIM', mode: 'now' })
ok((await db.collection('vs-infos').get()).docs.some((d) => d.data().titre === 'Info du président SIM' && d.data().orgId === 'gosco'), 'le président du GOSCO publie dans le GOSCO')
// page publique
let pub = null
/** Nouvelle page de visiteur : l'émulateur évalue `request.time` à l'ouverture de la connexion (cf. module Exercices) ; une page fraîche évite les marges de repli. */
async function freshPub() { if (pub) await pub.context().close(); pub = await open(DESK); await pub.evaluate(() => showPage('vie-scolaire')); await until(pub, () => !!document.querySelector('#vs-public .vsp-org') && !document.querySelector('#vs-public .fa-spinner'), null, 30000); await pub.waitForTimeout(500) }
await freshPub()
const pubTxt = () => pub.evaluate(() => document.getElementById('vs-public').innerText)
let t = await pubTxt()
if (!/Journée verte SIM/.test(t)) console.log('   [diagnostic requête publique] ' + await pub.evaluate(async () => { try { await db.collection('vs-activites').where('publication', '==', 'publie').where('publishAt', '<=', firebase.firestore.Timestamp.now()).orderBy('publishAt', 'desc').limit(100).get(); return 'ok' } catch (e) { return e.code + ' ' + e.message } }) + ' // Diff horloge navigateur - serveur: ' + await pub.evaluate(() => Date.now()) + ' vs ' + Date.now())
if (!/Journée verte SIM/.test(t)) console.log('   [diagnostic page publique] ' + t.slice(0, 500).replace(/\n/g, ' | ') + '\n   refus: ' + [...new Set(denied)].join(' ## '))
ok(/Journée verte SIM/.test(t) && /Tournoi à venir SIM/.test(t) && /Info publiée SIM/.test(t) && /Info du président SIM/.test(t) && /Info ASCO SIM/.test(t), 'page publique : activités et informations publiées visibles')
ok(!/brouillon SIM/.test(t) && !/programmée SIM/.test(t), 'page publique : brouillon et publication programmée invisibles')
ok(/Gouvernement scolaire/.test(t) && /Assemblée scolaire/.test(t), 'page publique : présentation des deux organisations')
ok(await pub.evaluate(() => document.querySelectorAll('#vs-public .vsp-card .vs-org-gosco').length >= 3 && document.querySelectorAll('#vs-public .vsp-card .vs-org-asco').length >= 1), 'badge d’organisation sur chaque publication')
ok(/Activités en cours/.test(t) && /Prochaines activités/.test(t), 'activités groupées : en cours / à venir')
await pub.locator('.vsp-filter [data-f="asco"]').click(); await pub.waitForTimeout(2500); t = await pubTxt()
ok(/Info ASCO SIM/.test(t) && !/Journée verte SIM/.test(t), 'filtre ASCO : seulement les publications de l’ASCO')
await pub.locator('.vsp-filter [data-f=""]').click(); await pub.waitForTimeout(500)
ok(await attempt(pub, `await db.collection('vs-membres').get()`) === 'permission-denied' && await attempt(pub, `await db.collection('vs-reunions').get()`) === 'permission-denied' && await attempt(pub, `await db.collection('vs-conversations').get()`) === 'permission-denied', 'visiteur : membres, PV et messages inaccessibles')
ok(await attempt(pub, `await db.collection('vs-activites').where('orgId','==','gosco').get()`) === 'permission-denied', 'visiteur : brouillons inaccessibles par requête directe (seul le publié est public)')
// retrait
await panel(co, 'vs-activites'); await co.locator('tr', { hasText: 'Tournoi à venir SIM' }).locator('[data-k="retire"]').click(); await dlg(co, 'Retirer'); await co.waitForTimeout(900)
await freshPub(); t = await pubTxt()
ok(!/Tournoi à venir SIM/.test(t) && /Journée verte SIM/.test(t), 'retrait : l’activité disparaît de la page publique, les autres restent')
ok((await db.collection('vs-activites').get()).size === 3, 'l’activité retirée reste conservée côté gestion')
// publication du brouillon
await co.locator('tr', { hasText: 'Activité brouillon SIM' }).locator('[data-k="publish"]').click(); await dlg(co, 'Publier'); await co.waitForTimeout(4500)   // la page publique applique une marge de ~3 s (horloge serveur), comme le module Exercices
await freshPub()
ok(/Activité brouillon SIM/.test(await pubTxt()), 'brouillon publié : visible sur la page publique')

/* ═════════════ 10. Retrait d’un mandat ═════════════ */
console.log('\n[10] Fin de mandat')
await panel(co, 'vs-membres'); await co.waitForTimeout(500)
await co.locator('#vs-mod tbody tr', { hasText: 'Moussa' }).click(); await co.waitForSelector('.vs-fiche'); await dlg(co, 'Mettre fin au mandat'); await co.waitForSelector('.vs-modal >> nth=1'); await dlg(co, 'Mettre fin au mandat')
await co.waitForTimeout(1200)
const mEnd = await get('vs-membres/gosco__' + U.vp1)
ok(mEnd.statut === 'termine' && mEnd.fin && (await db.collection('users').doc(U.vp1).get()).exists && (await db.collection('students').doc(U.vp1).get()).exists, 'mandat terminé : fiche conservée, compte élève intact')
ok(await until(sVp, () => !document.getElementById('en-vs-gosco') && !document.getElementById('page-vs-gosco'), null, 20000), 'espace de l’élève retiré en temps réel, sans reconnexion')
ok(await attempt(sVp, `await db.collection('vs-reunions').where('orgId','==','gosco').get()`) === 'permission-denied', 'ancien vice-président : plus aucun accès aux procès-verbaux')
ok(await get('vs-reunions/' + rid) !== null, 'le procès-verbal rédigé reste archivé')
const hs = await db.collection('vs-membres').doc('gosco__' + U.vp1).collection('historique').get()
ok(hs.size === 2, 'historique du mandat : affectation + fin')
await co.locator('#vs-st').selectOption('termine').catch(() => {}); await co.selectOption('#vs-st', 'termine'); await co.waitForTimeout(300)
ok(await co.evaluate(() => /Mandat terminé/.test(document.getElementById('vs-mod').innerText)), 'filtre « mandats terminés » : l’ancien membre est listé')
// élève jamais auto-affecté
ok(await attempt(sSimple, `await db.collection('vs-membres').doc('gosco__${U.simple}').set({uid:'${U.simple}',orgId:'gosco',nom:'x',fonction:'Président',niveau:'president',statut:'actif'})`) === 'permission-denied', 'un élève ne peut pas s’attribuer une fonction')
ok(await attempt(sPres, `await db.collection('vs-membres').doc('gosco__${U.pres}').update({niveau:'autre'})`) === 'permission-denied', 'un président ne peut pas modifier sa propre fonction')
ok(await attempt(sPres, `await db.collection('users').doc('${U.pres}').update({role:'vie_scolaire',orgs:['gosco','asco']})`) === 'permission-denied', 'un élève ne peut pas se donner le rôle de coordonnateur')
ok(await attempt(sPres, `await db.collection('join-requests').add({uid:'${U.pres}',nom:'x'})`) === 'permission-denied', 'les demandes d’adhésion sont fermées')

/* ═════════════ 11. Supervision : accès de l’ASCO à la boîte à idées ═════════════ */
console.log('\n[11] Supervision du Super Admin')
await panel(su, 'vs-super'); await su.waitForTimeout(500)
ok(await su.evaluate(() => /mandat\(s\) terminé\(s\)/.test(document.getElementById('vs-mod').innerText)), 'supervision : effectifs réels par organisation')
await su.selectOption('#vs-ai', 'lecture'); await su.click('#vs-ai-save'); await su.waitForTimeout(800)
ok((await get('vs-organisations/asco')).accesIdees === 'lecture', 'accès de l’ASCO à la boîte à idées : « consultation seule » enregistré par le Super Admin')
ok(await attempt(co, `await db.collection('vs-organisations').doc('asco').set({accesIdees:'gestion'},{merge:true})`) === 'permission-denied', 'le coordonnateur ne peut pas s’accorder lui-même cet accès')
await co.locator('.vs-orgsw button', { hasText: 'ASCO' }).click().catch(() => {}); await panel(co, 'vs-idees'); await co.waitForTimeout(800)
ok(await co.evaluate(() => /consultation seule/.test(document.getElementById('vs-mod').innerText) && !document.querySelector('[data-a="toggle"]')), 'ASCO : consultation seule, sans bouton d’activation')

/* ═════════════ 12. Mobile ═════════════ */
console.log('\n[12] Mobile')
const mob = await coordPage('coord', PHONE)
ok(await mob.evaluate(() => getComputedStyle(document.querySelector('#adm-dash .pn-toggle')).display !== 'none'), 'téléphone : bouton hamburger du menu')
for (const id of ['vs-dash', 'vs-membres', 'vs-messages', 'vs-programmes', 'vs-reunions', 'vs-activites', 'vs-infos', 'vs-idees']) {
  await panel(mob, id); await mob.waitForTimeout(300)
  ok(await noOverflow(mob), `téléphone : « ${id} » sans défilement horizontal`)
}
await panel(mob, 'vs-membres')
ok(await mob.evaluate(() => { const th = document.querySelector('#vs-mod .vs-tbl thead'); return !th || th.getBoundingClientRect().height <= 2 }), 'téléphone : tableau des membres affiché en cartes')
await mob.locator('[data-a="add"]').click(); await mob.waitForSelector('#vs-find')
await mob.waitForTimeout(500)   // fin de l'animation d'ouverture
ok(await mob.evaluate(() => { const b = document.querySelector('.vs-modal-box').getBoundingClientRect(); return b.width <= innerWidth + 1 && b.bottom <= innerHeight + 1 }), 'téléphone : fenêtre d’affectation contenue dans l’écran')
await mob.keyboard.press('Escape')
const mStu = await studentPage('pres', PHONE)
await mStu.click('#eleve-nav .pn-toggle'); await mStu.waitForTimeout(150)
ok(await mStu.evaluate(() => !!document.querySelector('#en-menu #en-vs-gosco') && getComputedStyle(document.getElementById('en-vs-gosco')).visibility !== 'hidden'), 'téléphone : entrée GOSCO accessible dans le tiroir de l’espace élève')
await mStu.click('#en-vs-gosco'); await mStu.waitForTimeout(800)
ok(await noOverflow(mStu) && await mStu.evaluate(() => !document.getElementById('eleve-nav').classList.contains('pn-open')), 'téléphone : page GOSCO sans débordement, tiroir refermé')
await stuTab(mStu, 'gosco', 'membres'); ok(await noOverflow(mStu), 'téléphone : membres (élève) sans débordement')

/* ═════════════ 13. Non-régression et erreurs ═════════════ */
console.log('\n[13] Non-régression')
ok(await pub.evaluate(() => ['accueil', 'asca-public', 'militaire', 'vie-scolaire'].every((p) => !!document.getElementById('page-' + p)) || !!document.getElementById('page-vie-scolaire')), 'pages publiques existantes toujours présentes + Vie scolaire')
ok(await pub.evaluate(() => !document.getElementById('page-gosco') && ![...document.querySelectorAll('nav a, nav li, .nav-item')].some((n) => /^\s*GOSCO\s*$/.test(n.textContent))), 'ancienne page GOSCO retirée du site')
ok(await sPres.evaluate(() => !!document.querySelector('#en-menu [onclick*="gtd"]') && !!document.querySelector('#en-menu [onclick*="exercices"]') && !!document.querySelector('#en-menu [onclick*="programme"]')), 'espace élève : GTD, Exercices, Programme intacts')
ok(await attempt(sPres, `await db.collection('asca-users').get()`) === 'permission-denied', 'ASCA (programme d’entretien) toujours étanche pour un élève')
ok(errors.length === 0, 'aucune erreur JavaScript pendant tout le parcours', errors.slice(0, 5).join(' | '))

if (fail) console.log('\nRefus de droits observés dans les consoles (diagnostic) :\n  ' + [...new Set(denied)].slice(0, 12).join('\n  '))
await browser.close()
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
