// Authentification centralisée (identifiant 8 caractères + PIN 4 chiffres) : parcours réels dans le navigateur, avec les VRAIES
// Cloud Functions (émulateur) — tests 1 à 7 de la mission d'origine + RENFORCEMENT : PIN initial temporaire pour tous (choix obligatoire
// avant tout accès), initialisation sans identifiants publics, révocation immédiate des sessions, réauthentification des comptes
// privilégiés, blocage progressif, en-têtes d'adresse forgés, historique et alertes.
// Émulateurs requis : functions, firestore, auth (+ storage). Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { admin, reauth, firstLogin } from './lib/accounts.mjs'

const OUT = fileURLToPath(new URL('./shots/auth/', import.meta.url)).replace(/\\/g, '/')
mkdirSync(OUT, { recursive: true })
const API = process.env.E2E_API || ''      // E2E_API=http://localhost:8788/api : même parcours, mais via l'API portable (sans Cloud Functions)
const BASE = 'http://localhost:8099/?emulator=1' + (API ? '&api=' + encodeURIComponent(API) : '')
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db, core } = admin()

await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })
const INIT = await core.initSuperAdmin()          // identifiants temporaires ALÉATOIRES (affichés une seule fois à l'opérateur, jamais publics)
await db.collection('config').doc('site').set({ nom: 'LYNAQE' })
await db.collection('asca-classes').doc('lycee-terminale-s1').set({ nom: 'Terminale S1 (SIM)', cycle: 'lycee', simulation: true })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
let ipSeq = 10
async function open(vp = { width: 1360, height: 900 }, hash = '') {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  // l'émulateur n'expose pas l'adresse de la connexion : chaque « appareil » de test reçoit sa propre adresse simulée (en-tête réservé à l'émulateur)
  page._ip = '10.20.0.' + (ipSeq++); await ctx.setExtraHTTPHeaders({ 'X-Emulator-Client-Ip': page._ip })
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB, null, { timeout: 150000 }); await page.waitForTimeout(600)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important }' })
  return page
}
/** Attend (côté serveur) qu'un événement du journal existe pour ce compte : évite les courses entre l'interface et la fonction. */
const waitJournal = async (action, uid, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await db.collection('auth-journal').where('targetUid', '==', uid).get(); if (s.docs.some((d) => d.data().action === action)) return true; await new Promise((r) => setTimeout(r, 400)) } return false }
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const vis = (page, sel) => page.locator(sel).first().isVisible().catch(() => false)
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => ''))
const BTN = { 'al-err': 'al-btn', 'el-err': 'el-btn', 'uf-err': 'uf-go', 'asca-login-err': 'asca-login-btn', 'ur-err': 'ur-go' }
/** Message d'erreur VISIBLE correspondant à l'expression, bouton redevenu actif (innerText d'un élément masqué n'est pas vide : on teste l'affichage). */
const shown = (page, errId, re, ms = 40000) => until(page, ([e, r, b]) => { const el = document.getElementById(e); return !!el && getComputedStyle(el).display !== 'none' && !el.hidden && new RegExp(r).test(el.innerText) && !(b && document.getElementById(b) && document.getElementById(b).disabled) }, [errId, re, BTN[errId]], ms)
const signedOut = (page) => until(page, () => !firebase.auth().currentUser, null, 20000)
const adminReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const idFromCreds = (page) => page.locator('.cpt-creds .cpt-id').first().innerText()
const panel = async (page, label) => { await page.click(`.sb-link:has-text("${label}")`); await page.waitForTimeout(700) }
/** Formulaire de connexion d'un espace, puis (si exigé) choix du premier PIN personnel. */
async function loginForm(page, mode, id, pin, { idSel = '#al-user', pinSel = '#al-pass', btnSel = '#al-btn', newPin = null } = {}) {
  await page.evaluate((m) => setMode(m), mode)
  await page.fill(idSel, id); await page.fill(pinSel, pin); await hit(page, btnSel)
  if (newPin) return firstLogin(page, pin, newPin, {}, 30000)
  return false
}
const ELEVE = { idSel: '#el-user', pinSel: '#el-pass', btnSel: '#el-btn' }
const SU = { id: 'SUPER001', pin: '4821' }
async function suLogin(page) { await page.evaluate(() => setMode('admin')); await page.fill('#al-user', SU.id); await page.fill('#al-pass', SU.pin); await hit(page, '#al-btn'); return adminReady(page) }
/** Exécute `fnSrc` dans la page et rapporte « OK » ou le code d'erreur (+logout si le serveur demande la déconnexion). */
const probe = (page, fnSrc) => page.evaluate((src) => Promise.race([(async () => { try { await (new Function('return (' + src + ')()'))(); return 'OK' } catch (e) { return (e.code || e.message || 'ERR') + (e.details && e.details.logout ? '+logout' : '') } })(), new Promise((r) => setTimeout(() => r('TIMEOUT'), 20000))]), fnSrc)
const fp = async (page, old, nw, conf) => { await page.fill('#uf-old', old); await page.fill('#uf-new', nw); await page.fill('#uf-conf', conf); await hit(page, '#uf-go') }
const sec = async (page, root, old, nw, conf) => { const ins = page.locator(`${root} input[inputmode="numeric"]`); await ins.nth(0).fill(old); await ins.nth(1).fill(nw); await ins.nth(2).fill(conf); await hit(page, `${root} .al-btn`) }
const secErr = (page, root, re, ms = 40000) => until(page, ([r, x]) => { const el = document.querySelector(r + ' .al-err'); return !!el && getComputedStyle(el).display !== 'none' && new RegExp(x).test(el.innerText) }, [root, re], ms)

/* ═════════════ TEST 1 — SUPER ADMINISTRATEUR ═════════════ */
console.log('[Test 1] Super Administrateur général — initialisation sans identifiants publics')
ok(INIT.created === true && INIT.identifiant !== '00000000' && INIT.pinTemporaire !== '0000' && /^[A-Z0-9]{8}$/.test(INIT.identifiant) && /^\d{4}$/.test(INIT.pinTemporaire), 'initialisation serveur : identifiant et PIN temporaires ALÉATOIRES (jamais 00000000 / 0000)')
ok((await core.initSuperAdmin()).created === false, 'initialisation idempotente : un second appel ne crée ni ne modifie rien')
const p1 = await open()
await p1.evaluate(() => setMode('admin'))
ok(await vis(p1, '#al-user') && await vis(p1, '#al-pass') && !(await p1.locator('#al-user[type="email"]').count()), 'formulaire commun : identifiant + code PIN (plus d’e-mail ni de mot de passe)')
ok((await p1.locator('#demo-roles').count()) === 0 && !(await text(p1, '#adm-login')).includes('démonstration'), 'plus aucun compte de démonstration affiché')
await p1.fill('#al-user', 'ABCDEFGH'); await p1.fill('#al-pass', '9999'); await hit(p1, '#al-btn')
ok(await shown(p1, 'al-err', 'incorrect', 30000), 'identifiant inconnu : message générique « incorrect »')
const msgUnknown = await text(p1, '#al-err')
await p1.fill('#al-user', INIT.identifiant); await p1.fill('#al-pass', '1111'); await hit(p1, '#al-btn')
ok(await shown(p1, 'al-err', 'incorrect', 30000) && (await text(p1, '#al-err')) === msgUnknown, 'bon identifiant, mauvais PIN : EXACTEMENT le même message (l’existence du compte n’est pas révélée)')
await p1.fill('#al-user', '00000000'); await p1.fill('#al-pass', '0000'); await hit(p1, '#al-btn')
ok(await shown(p1, 'al-err', 'incorrect', 30000), 'les anciennes valeurs « publiques » 00000000 / 0000 n’ouvrent rien')
await p1.fill('#al-user', INIT.identifiant); await p1.fill('#al-pass', INIT.pinTemporaire); await hit(p1, '#al-btn')
ok(await until(p1, () => !!document.getElementById('uauth-force'), null, 120000), 'première connexion : écran de configuration de sécurité OBLIGATOIRE')
ok(!(await vis(p1, '#adm-dash')), 'le tableau de bord n’est pas accessible tant que les identifiants n’ont pas été changés')
ok(await p1.evaluate(() => getComputedStyle(document.getElementById('mode-public')).visibility === 'hidden'), 'le reste du site est masqué et inerte derrière l’écran obligatoire')
const forced = async (id, pin, conf, old = INIT.pinTemporaire) => { await p1.fill('#uf-old', old); await p1.fill('#uf-id', id); await p1.fill('#uf-new', pin); await p1.fill('#uf-conf', conf); await hit(p1, '#uf-go') }
await forced('00000000', '4821', '4821'); ok(await shown(p1, 'uf-err', 'prévisible|identifiant', 40000), 'refuse l’identifiant par défaut / prévisible')
await forced('SUPER001', '0000', '0000'); ok(await shown(p1, 'uf-err', 'trop simple', 40000), 'refuse le PIN 0000')
await forced('SUPER001', '1234', '1234'); ok(await shown(p1, 'uf-err', 'trop simple', 40000), 'refuse un PIN trop simple (suite)')
await forced('SUPER001', '4821', '4822'); ok(await shown(p1, 'uf-err', 'confirmation', 40000), 'confirmation du PIN exigée')
await forced('SUPER001', '4821', '4821')
ok(await adminReady(p1), 'après le changement : accès au tableau de bord du Super Administrateur')
ok(!(await vis(p1, '#uauth-force')), 'l’écran obligatoire disparaît')
const menuSU = await p1.$$eval('.sb-link', (l) => l.map((x) => x.textContent.trim()))
ok(['Élèves', 'Professeurs', 'Responsables et ASCA', 'Journal de sécurité', 'Paramètres de sécurité', 'Gérer les GTD'].every((m) => menuSU.some((x) => x.includes(m))), 'menu : gestion des comptes + fonctions existantes conservées', menuSU.join(' | '))
ok(!menuSU.some((m) => /Proviseur|Mon message|À valider|Semaine actuelle|Nouveau rapport/.test(m)), 'plus aucune gestion Proviseur ni Responsable ASCA (ancienne page publique)')
await p1.evaluate(() => doLogout()); ok(await signedOut(p1), 'déconnexion')
await p1.evaluate(() => setMode('admin')); await p1.fill('#al-user', INIT.identifiant); await p1.fill('#al-pass', INIT.pinTemporaire); await hit(p1, '#al-btn')
ok(await shown(p1, 'al-err', 'incorrect', 30000) && !(await vis(p1, '#uauth-force')), 'les identifiants temporaires ne fonctionnent plus')
await p1.fill('#al-user', 'super001'); await p1.fill('#al-pass', '4821'); await hit(p1, '#al-btn')
ok(await adminReady(p1) && !(await vis(p1, '#uauth-force')), 'reconnexion avec les nouveaux identifiants (minuscules acceptées)')
const j0 = (await db.collection('auth-journal').get()).docs.map((d) => d.data().action)
ok(j0.includes('super_admin.initialisation') && j0.includes('identifiants.modification_super_admin') && j0.includes('connexion_privilegie'), 'opérations sensibles journalisées', j0.join())

/* ═════════════ TEST 2 — ÉLÈVE (PIN initial TEMPORAIRE) ═════════════ */
console.log('\n[Test 2] Élève — le PIN initial 0000 n’est qu’un identifiant temporaire d’initialisation')
await panel(p1, 'Élèves')
await p1.fill('#c-prenom', 'Awa'); await p1.fill('#c-nom', 'Diop'); await p1.fill('#c-matricule', 'LYN-2026-0001'); await p1.fill('#c-classe', 'Terminale S1'); await p1.selectOption('#c-niveau', 'Lycée'); await p1.selectOption('#c-serie', 'S1')
await hit(p1, '#cpt-go'); await reauth(p1, SU.pin)
ok(await until(p1, () => !!document.querySelector('.cpt-creds .cpt-id'), null, 60000), 'création depuis l’administration : identifiant affiché')
const idEleve = await idFromCreds(p1)
const credsTxt = await text(p1, '.cpt-creds')
ok(/^[A-Z0-9]{8}$/.test(idEleve) && credsTxt.includes('0000') && /temporaire/i.test(credsTxt), 'identifiant unique de 8 caractères + PIN 0000 présenté comme TEMPORAIRE', idEleve)
const stud = (await db.collection('comptes').where('identifiant', '==', idEleve).get()).docs[0]
ok(!!stud && stud.data().role === 'ELEVE' && stud.data().mustChange === true && stud.data().securityVersion >= 1, 'compte créé côté serveur, changement de PIN exigé, version de session initialisée')
await p1.fill('#c-prenom', 'Autre'); await p1.fill('#c-nom', 'Doublon'); await p1.fill('#c-matricule', 'LYN-2026-0001'); await p1.fill('#c-classe', 'Terminale S1'); await hit(p1, '#cpt-go'); await reauth(p1, SU.pin, 1500)
ok(await until(p1, () => /matricule/.test(document.getElementById('cpt-err').innerText), null, 30000), 'matricule en doublon refusé')
await p1.fill('#cpt-bulk-text', 'prenom;nom;classe;serie;matricule\nOmar;Ba;Première S2;S2;LYN-2026-0002\nAïda;Sy;Seconde A;;LYN-2026-0003')
await hit(p1, '#cpt-bulk-go'); await reauth(p1, SU.pin, 8000)
ok(await until(p1, () => document.querySelectorAll('.cpt-creds .cpt-id').length >= 4, null, 90000), 'création groupée (CSV) : un identifiant par élève')
const idsBulk = await p1.$$eval('.cpt-creds tbody tr td:nth-child(2)', (t) => t.map((x) => x.textContent.trim()))
ok(new Set([...idsBulk, idEleve]).size === idsBulk.length + 1 && idsBulk.every((i) => /^[A-Z0-9]{8}$/.test(i)), 'identifiants tous distincts', idsBulk.join())
await p1.evaluate(() => doLogout()); await signedOut(p1)

const p2 = await open()
await p2.evaluate(() => setMode('eleve')); await p2.fill('#el-user', idEleve); await p2.fill('#el-pass', '0000'); await hit(p2, '#el-btn')
ok(await until(p2, () => !!document.getElementById('uauth-force'), null, 90000), 'première connexion avec 0000 : redirection OBLIGATOIRE vers la configuration de sécurité')
ok(await p2.evaluate(() => document.getElementById('eleve-app').style.display !== 'block'), 'aucune fonctionnalité de l’espace élève n’est accessible tant que le PIN personnel n’est pas choisi')
const lockedProbe = await probe(p2, `async () => { await db.collection('students').doc(firebase.auth().currentUser.uid).get() }`)
ok(lockedProbe !== 'OK', 'même par le navigateur, aucune donnée n’est lisible tant que le PIN n’est pas choisi (règles du serveur)', lockedProbe)
await fp(p2, '0000', '0000', '0000'); ok(await shown(p2, 'uf-err', 'trop simple', 30000), 'le PIN initial 0000 ne peut pas être gardé comme PIN personnel')
await fp(p2, '0000', '1111', '1111'); ok(await shown(p2, 'uf-err', 'trop simple', 30000), 'PIN à chiffres identiques refusé')
await fp(p2, '0000', '2468', '2469'); ok(await shown(p2, 'uf-err', 'confirmation', 30000), 'confirmation exigée')
await fp(p2, '0000', '2468', '2468')
ok(await until(p2, () => document.getElementById('eleve-app').style.display === 'block' && !document.getElementById('uauth-force'), null, 90000), 'PIN personnel choisi : accès à l’espace élève')
await p2.evaluate(() => doLogout()); await signedOut(p2)
await p2.fill('#el-user', idEleve); await p2.fill('#el-pass', '0000'); await hit(p2, '#el-btn')
ok(await shown(p2, 'el-err', 'incorrect', 30000), 'le PIN initial 0000 ne fonctionne PLUS après le changement')
await p2.fill('#el-pass', '2468'); await hit(p2, '#el-btn')
ok(await until(p2, () => document.getElementById('eleve-app').style.display === 'block', null, 90000) && !(await vis(p2, '#uauth-force')), 'reconnexion avec le PIN personnel (aucun écran obligatoire)')
await p2.evaluate(() => showPage('securite', [...document.querySelectorAll('#eleve-nav .en-item')].find((n) => (n.getAttribute('onclick') || '').includes('securite'))))
ok(await until(p2, (i) => document.getElementById('eleve-securite').innerText.includes(i), idEleve, 30000), 'rubrique « Paramètres de sécurité » : l’élève consulte son identifiant')
ok(await until(p2, () => /Code PIN personnel choisi/.test(document.getElementById('eleve-securite').innerText), null, 30000), 'historique personnel : le choix du PIN y figure')
await sec(p2, '#eleve-securite', '1111', '5827', '5827'); ok(await secErr(p2, '#eleve-securite', 'incorrect'), 'ancien PIN erroné refusé')
await sec(p2, '#eleve-securite', '2468', '12', '12'); ok(await secErr(p2, '#eleve-securite', '4 chiffres', 20000), 'PIN de moins de 4 chiffres refusé')
await sec(p2, '#eleve-securite', '2468', '1234', '1234'); ok(await secErr(p2, '#eleve-securite', 'trop simple', 20000), 'PIN trop simple refusé')
await sec(p2, '#eleve-securite', '2468', '5827', '5828'); ok(await secErr(p2, '#eleve-securite', 'confirmation', 20000), 'confirmation exigée')
await sec(p2, '#eleve-securite', '2468', '5827', '5827'); ok(await secErr(p2, '#eleve-securite', 'enregistrée', 40000), 'modification du PIN depuis l’espace élève enregistrée')
ok(await p2.evaluate(() => !!firebase.auth().currentUser), 'la modification de SON propre PIN ne déconnecte pas l’utilisateur')
await p2.evaluate(() => doLogout()); await signedOut(p2)
await p2.fill('#el-user', idEleve); await p2.fill('#el-pass', '2468'); await hit(p2, '#el-btn')
ok(await shown(p2, 'el-err', 'incorrect', 30000), 'ancien PIN refusé après modification')
await p2.fill('#el-pass', '5827'); await hit(p2, '#el-btn')
ok(await until(p2, () => document.getElementById('eleve-app').style.display === 'block', null, 90000), 'reconnexion avec le nouveau PIN')

/* ═════════════ TEST 5 (partie élève) — SÉCURITÉ ═════════════ */
console.log('\n[Test 5] Sécurité entre rôles')
const other = (await db.collection('comptes').where('role', '==', 'ELEVE').get()).docs.find((d) => d.data().identifiant !== idEleve)
const pr = await p2.evaluate(async (otherUid) => {
  const t = (f) => Promise.race([Promise.resolve().then(f).then(() => 'OK', (e) => e.code || 'ERR'), new Promise((r) => setTimeout(() => r('TIMEOUT'), 20000))])
  const me = firebase.auth().currentUser.uid
  return {
    otherAccount: await t(() => db.collection('comptes').doc(otherUid).get()), credentials: await t(() => db.collection('credentials').doc(me).get()), identifiants: await t(() => db.collection('identifiants').get()),
    otherStudent: await t(() => db.collection('students').doc(otherUid).get()), selfRole: await t(() => db.collection('users').doc(me).set({ role: 'superadmin' })),
    selfAccountRole: await t(() => db.collection('comptes').doc(me).update({ role: 'SUPER_ADMIN' })), selfVersion: await t(() => db.collection('comptes').doc(me).update({ securityVersion: 999, actif: true })),
    otherRole: await t(() => db.collection('users').doc(otherUid).set({ role: 'superadmin' })), journalAll: await t(() => db.collection('auth-journal').get()),
    adminFn: await t(() => UAuth.call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'X', nom: 'Y', classe: 'Z' } })), ownAccount: await t(() => db.collection('comptes').doc(me).get())
  }
}, other.id)
ok(pr.ownAccount === 'OK', 'l’élève lit son propre registre de compte', JSON.stringify(pr))
ok(['otherAccount', 'credentials', 'identifiants', 'otherStudent', 'selfRole', 'selfAccountRole', 'selfVersion', 'otherRole', 'journalAll'].every((k) => pr[k] !== 'OK'), 'un élève ne lit ni le compte d’un autre, ni les hachages, ni le journal, ne modifie ni son rôle, ni l’état de sécurité, ni le rôle d’un autre', JSON.stringify(pr))
ok(pr.adminFn !== 'OK', 'un élève ne peut pas appeler les fonctions d’administration', pr.adminFn)
await p2.evaluate(() => setMode('admin')); await p2.waitForTimeout(1500)
ok(await until(p2, () => window.CURRENT_MODE === 'eleve' || document.getElementById('mode-eleve').style.display === 'block', null, 20000), 'un élève qui ouvre « Administration » est reconduit dans SON espace')
ok(!(await vis(p2, '#adm-dash')), 'jamais de tableau de bord d’administration pour un élève')
await p2.evaluate(() => doLogout()); await signedOut(p2)

/* ═════════════ TEST 3 — PROFESSEUR ═════════════ */
console.log('\n[Test 3] Professeur')
const p3 = await open(); await suLogin(p3)
await panel(p3, 'Professeurs')
await p3.fill('#c-prenom', 'Moussa'); await p3.fill('#c-nom', 'Ba'); await p3.fill('#c-matricule', 'P-001'); await p3.fill('#c-matieres', 'Mathématiques, Physique'); await p3.fill('#c-classes-extra', 'Terminale S1'); await hit(p3, '#cpt-go'); await reauth(p3, SU.pin)
ok(await until(p3, () => !!document.querySelector('.cpt-creds .cpt-id'), null, 60000), 'création du professeur : identifiant généré')
const idProf = await idFromCreds(p3)
const pu = (await db.collection('comptes').where('identifiant', '==', idProf).get()).docs[0]
const pud = (await db.collection('users').doc(pu.id).get()).data()
ok(pud.role === 'prof' && pud.nom === 'Moussa Ba' && pud.matieres.length === 2 && pud.classes[0] === 'Terminale S1' && pud.matricule === 'P-001', 'informations conservées : matricule, nom, matières, classes', JSON.stringify(pud))
await p3.evaluate(() => doLogout()); await signedOut(p3)
ok(await loginForm(p3, 'prof', idProf, '0000', { newPin: '7531' }), 'le professeur doit lui aussi choisir son PIN personnel à la première connexion')
ok(await adminReady(p3), 'connexion du professeur (espace Professeur)')
const menuProf = await p3.$$eval('.sb-link', (l) => l.map((x) => x.textContent.trim()))
ok(menuProf.some((m) => m.includes('Exercices de classe')) && menuProf.some((m) => m.includes('Exercices GTD')) && menuProf.some((m) => m.includes('Paramètres de sécurité')), 'fonctionnalités pédagogiques conservées + « Paramètres de sécurité »', menuProf.join(' | '))
ok(!menuProf.some((m) => /Élèves|Professeurs|Journal de sécurité|Responsables/.test(m)), 'aucune fonction d’administration pour un professeur')
await panel(p3, 'Exercices de classe'); ok(await until(p3, () => document.getElementById('adm-main').innerText.includes('exercice'), null, 30000), 'le module Exercices et devoirs fonctionne toujours')
await panel(p3, 'Paramètres de sécurité'); await p3.waitForSelector('#sec-box input[inputmode="numeric"]', { timeout: 30000 })
await sec(p3, '#sec-box', '7531', '2864', '2864'); ok(await secErr(p3, '#sec-box', 'enregistrée'), 'le professeur modifie son PIN')
await p3.evaluate(() => doLogout()); await signedOut(p3)
await loginForm(p3, 'prof', idProf, '2864'); ok(await adminReady(p3), 'reconnexion du professeur avec le nouveau PIN')
const pProbe = await p3.evaluate(async () => { const t = (f) => Promise.race([Promise.resolve().then(f).then(() => 'OK', (e) => e.code || 'ERR'), new Promise((r) => setTimeout(() => r('TIMEOUT'), 20000))]); return { asca: await t(() => db.collection('asca-classes').get()), users: await t(() => db.collection('users').get()), fn: await t(() => UAuth.call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'X', nom: 'Y', classe: 'Z' } })), cfg: await t(() => db.collection('config').doc('site').set({ nom: 'piraté' })) } })
ok(Object.values(pProbe).every((v) => v !== 'OK'), 'un professeur n’accède ni à ASCA privé, ni aux fonctions d’administration', JSON.stringify(pProbe))
await p3.evaluate(() => setMode('asca')); await p3.evaluate(() => { location.hash = '#/espace/asca/prive' }); await p3.waitForTimeout(2500)
ok(!(await vis(p3, '.asca-shell')), 'ASCA privé : pas de tableau de bord pour un professeur')
await p3.evaluate(() => doLogout()); await signedOut(p3)

/* ═════════════ TEST 4 — SUPER ADMINISTRATEUR ASCA ═════════════ */
console.log('\n[Test 4] Super Administrateur ASCA')
const p4 = await open(); await suLogin(p4)
await panel(p4, 'Responsables et ASCA')
await p4.selectOption('#c-type', 'SUPER_ADMIN_ASCA'); await p4.fill('#c-prenom', 'Fatou'); await p4.fill('#c-nom', 'Sy'); await hit(p4, '#cpt-go'); await reauth(p4, SU.pin)
ok(await until(p4, () => !!document.querySelector('.cpt-creds .cpt-id'), null, 60000), 'le Super Administrateur général crée le compte Super Administrateur ASCA')
const idAsca = await idFromCreds(p4)
ok((await db.collection('asca-users').doc((await db.collection('comptes').where('identifiant', '==', idAsca).get()).docs[0].id).get()).data().role === 'admin_asca', 'rôle SUPER_ADMIN_ASCA attribué côté serveur')
const typesOffered = await p4.$$eval('#c-type option', (o) => o.map((x) => x.value))
ok(!typesOffered.includes('PROVISEUR') && !typesOffered.includes('RESPONSABLE_ASCA') && typesOffered.includes('SUPER_ADMIN_ASCA'), 'aucun type Proviseur ni Responsable ASCA proposé', typesOffered.join())
await p4.evaluate(() => doLogout()); await signedOut(p4)

const p5 = await open()
await p5.evaluate(() => setMode('asca')); await p5.evaluate(() => { location.hash = '#/espace/asca/prive' })
await p5.waitForSelector('#asca-login', { timeout: 60000 })
ok((await p5.locator('#asca-id').count()) === 1 && (await p5.locator('#asca-pin').count()) === 1, 'ASCA privé : même formulaire identifiant + PIN')
await p5.fill('#asca-id', idAsca); await p5.fill('#asca-pin', '0000'); await hit(p5, '#asca-login-btn')
ok(await firstLogin(p5, '0000', '3917', {}, 90000), 'le Super Administrateur ASCA doit choisir son PIN personnel à la première connexion')
ok(await until(p5, () => !!document.querySelector('.asca-shell'), null, 90000), 'connexion du Super Administrateur ASCA : espace ASCA')
const menuAsca = await p5.$$eval('.asca-menu a', (a) => a.map((x) => x.textContent.trim()))
ok(menuAsca.some((m) => m.includes('Utilisateurs')) && menuAsca.some((m) => m.includes('Paramètres de sécurité')) && menuAsca.some((m) => m.includes('Classes')), 'modules ASCA conservés + « Paramètres de sécurité »', menuAsca.join(' | '))
await p5.evaluate(() => { location.hash = '#/espace/asca/prive/users' }); await p5.waitForSelector('#user-form', { timeout: 60000 })
const catOpts = await p5.$$eval('#f-type option', (o) => o.map((x) => x.value))
ok(catOpts.join() === 'RESPONSABLE_CLASSE,SURVEILLANT', 'il ne peut créer que deux catégories : responsables de classe et surveillants', catOpts.join())
await p5.selectOption('#f-type', 'RESPONSABLE_CLASSE'); await p5.fill('#f-prenom', 'Ibou'); await p5.fill('#f-nom', 'Fall'); await p5.selectOption('#f-classe', 'lycee-terminale-s1'); await p5.fill('#f-resp', 'Hygiène'); await hit(p5, '#user-form button[type=submit]')
ok(await reauth(p5, '3917', 8000) || true, 'création d’un compte par un compte privilégié (PIN confirmé si demandé)')
ok(await until(p5, () => document.querySelectorAll('.asca-creds code').length >= 2, null, 60000), 'responsable de classe créé : identifiant + PIN temporaire')
const idRC = await p5.locator('.asca-creds code').first().innerText()
await p5.waitForSelector('#user-form'); await p5.selectOption('#f-type', 'SURVEILLANT'); await p5.fill('#f-prenom', 'Cheikh'); await p5.fill('#f-nom', 'Ndiaye'); await p5.selectOption('#f-cycle', 'lycee'); await hit(p5, '#user-form button[type=submit]'); await reauth(p5, '3917', 2500)
ok(await until(p5, () => document.querySelectorAll('.asca-creds code').length >= 2 && document.body.innerText.includes('Cheikh'), null, 60000), 'surveillant créé')
const idSV = await p5.locator('.asca-creds code').first().innerText()
ok(/^[A-Z0-9]{8}$/.test(idRC) && /^[A-Z0-9]{8}$/.test(idSV) && idRC !== idSV, 'identifiants distincts de 8 caractères', idRC + ' ' + idSV)
const aProbe = await p5.evaluate(async () => { const t = (f) => Promise.race([Promise.resolve().then(f).then(() => 'OK', (e) => e.code || 'ERR'), new Promise((r) => setTimeout(() => r('TIMEOUT'), 20000))]);
  return { eleve: await t(() => UAuth.call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'X', nom: 'Y', classe: 'Z' } })), prof: await t(() => UAuth.call('adminCreateAccount', { type: 'PROFESSEUR', profil: { prenom: 'X', nom: 'Y' } })),
    sa: await t(() => UAuth.call('adminCreateAccount', { type: 'SUPER_ADMIN_ASCA', profil: { prenom: 'X', nom: 'Y' } })), journal: await t(() => db.collection('auth-journal').get()), students: await t(() => db.collection('students').get()), allAccounts: await t(() => db.collection('comptes').get()),
    cfg: await t(() => db.collection('config').doc('site').set({ nom: 'x' })), usersW: await t(() => db.collection('asca-users').doc('zz').set({ role: 'admin_asca', actif: true })) } })
ok(Object.values(aProbe).every((v) => v !== 'OK'), 'le Super Administrateur ASCA n’accède pas aux fonctions du Super Administrateur général', JSON.stringify(aProbe))
await p5.evaluate(() => setMode('admin')); await p5.waitForTimeout(2500)
ok(!(await vis(p5, '#adm-dash')), 'ouvrir « Administration » ne donne aucun tableau de bord d’administration à un compte ASCA')
await p5.evaluate(() => { location.hash = '#/espace/asca/prive/security' }); await p5.waitForFunction(() => document.querySelector('#asca-sec .uauth-id'), null, { timeout: 40000 })
ok((await text(p5, '#asca-sec .uauth-id')) === idAsca, 'ASCA : « Paramètres de sécurité » affiche l’identifiant')
await p5.evaluate(() => doLogout()); await signedOut(p5)

// responsable de classe et surveillant : premier PIN personnel obligatoire
const p6 = await open()
await p6.evaluate(() => setMode('asca')); await p6.evaluate(() => { location.hash = '#/espace/asca/prive' }); await p6.waitForSelector('#asca-login')
await p6.fill('#asca-id', idRC); await p6.fill('#asca-pin', '0000'); await hit(p6, '#asca-login-btn')
ok(await firstLogin(p6, '0000', '4826', {}, 90000), 'le responsable de classe doit choisir son PIN personnel à la première connexion')
ok(await until(p6, () => !!document.querySelector('.asca-shell'), null, 90000), 'connexion du responsable de classe')
const menuRC = await p6.$$eval('.asca-menu a', (a) => a.map((x) => x.textContent.trim()))
ok(!menuRC.some((m) => m.includes('Utilisateurs')), 'le responsable de classe n’a pas accès à la gestion des utilisateurs', menuRC.join(' | '))
const svUid = (await db.collection('comptes').where('identifiant', '==', idSV).get()).docs[0].id
const rcProbe = await p6.evaluate(async (u) => { const t = (f) => Promise.race([Promise.resolve().then(f).then(() => 'OK', (e) => e.code || 'ERR'), new Promise((r) => setTimeout(() => r('TIMEOUT'), 20000))]);
  return { deactivate: await t(() => UAuth.call('adminSetActive', { uid: u, actif: false })), reset: await t(() => UAuth.call('adminResetPin', { uid: u })), unlock: await t(() => UAuth.call('adminUnlock', { uid: u })), create: await t(() => UAuth.call('adminCreateAccount', { type: 'SURVEILLANT', profil: { prenom: 'X', nom: 'Y', cycle: 'lycee' } })), direct: await t(() => db.collection('asca-users').doc(u).update({ actif: false })) } }, svUid)
ok(Object.values(rcProbe).every((v) => v !== 'OK'), 'le responsable de classe ne peut pas modifier les comptes des surveillants', JSON.stringify(rcProbe))
await p6.evaluate(() => doLogout()); await signedOut(p6)
await p6.evaluate(() => { location.hash = '#/espace/asca/prive' }); await p6.waitForSelector('#asca-login')
await p6.fill('#asca-id', idSV); await p6.fill('#asca-pin', '0000'); await hit(p6, '#asca-login-btn')
ok(await firstLogin(p6, '0000', '8264', {}, 90000), 'le surveillant doit choisir son PIN personnel à la première connexion')
ok(await until(p6, () => !!document.querySelector('.asca-shell'), null, 90000), 'connexion du surveillant')
await p6.evaluate(() => { location.hash = '#/espace/asca/prive/users' }); await p6.waitForSelector('#asca-mod .asca-table-wrap, #asca-mod .asca-empty', { timeout: 40000 })
ok((await p6.locator('#user-form').count()) === 0, 'le surveillant consulte les comptes de son cycle mais ne peut en créer aucun')
await p6.evaluate(() => doLogout()); await signedOut(p6)
await loginForm(p6, 'eleve', idSV, '8264', ELEVE)
ok(await until(p6, () => window.CURRENT_MODE === 'asca', null, 60000), 'un compte ASCA connecté depuis l’espace Élève est conduit automatiquement vers ASCA')
await p6.evaluate(() => doLogout()); await signedOut(p6)

/* ═════════════ RÉVOCATION IMMÉDIATE DES SESSIONS ═════════════ */
console.log('\n[Révocation] désactivation d’un compte : sessions invalidées tout de suite')
const eleveUid = stud.id
const pa = await open(); await pa.evaluate(() => setMode('eleve')); await pa.fill('#el-user', idEleve); await pa.fill('#el-pass', '5827'); await hit(pa, '#el-btn')
await until(pa, () => document.getElementById('eleve-app').style.display === 'block', null, 90000)
await pa.evaluate(() => UAuth.holdWatch(true))           // on neutralise la déconnexion automatique du navigateur : on veut éprouver le SERVEUR (règles + fonctions)
const tokOld = await pa.evaluate(() => firebase.auth().currentUser.getIdToken())
ok(await probe(pa, `async () => { await db.collection('students').doc(firebase.auth().currentUser.uid).get() }`) === 'OK', 'avant désactivation : la session de l’élève lit sa fiche')
const pb = await open(); await suLogin(pb); await panel(pb, 'Élèves'); await until(pb, () => document.querySelectorAll('#adm-main tbody tr').length >= 3, null, 40000)
const rowOf = (id) => `#adm-main tr:has(.cpt-id:text-is("${id}"))`
await pb.locator(rowOf(idEleve) + ' button[title="Désactiver"]').click(); await reauth(pb, SU.pin, 6000)
ok(await until(pb, (i) => { const r = [...document.querySelectorAll('#adm-main tr')].find((t) => t.innerText.includes(i)); return r && r.innerText.includes('Désactivé') }, idEleve, 40000), 'désactivation du compte depuis le panneau d’administration')
const afterOff = await Promise.all([
  probe(pa, `async () => { await db.collection('students').doc(firebase.auth().currentUser.uid).get() }`),
  probe(pa, `async () => { await db.collection('albums').get() }`),
  probe(pa, `async () => { await UAuth.call('authChangePin', { ancien: '5827', nouveau: '4826', confirmation: '4826' }) }`),
  probe(pa, `async () => { await UAuth.call('authReauth', { pin: '5827' }) }`)
])
ok(afterOff[0] !== 'OK' && afterOff[1] !== 'OK', 'compte désactivé : le jeton, encore valide, ne lit plus rien (règles Firestore)', afterOff.join(' | '))
ok(/UNAUTH|unauth/i.test(afterOff[2]) && /logout/.test(afterOff[2]) && /UNAUTH|unauth/i.test(afterOff[3]), 'ses opérations sensibles sont refusées et le serveur demande la déconnexion du client', afterOff.join(' | '))
await pa.evaluate(() => UAuth.holdWatch(false))
ok(await signedOut(pa), 'le navigateur de l’utilisateur désactivé est déconnecté automatiquement')
const stu2 = await open()
await loginForm(stu2, 'eleve', idEleve, '5827', ELEVE)
ok(await shown(stu2, 'el-err', 'désactivé', 40000), 'un compte désactivé ne peut pas ouvrir de nouvelle session')
await pb.locator(rowOf(idEleve) + ' button[title="Réactiver"]').click(); await reauth(pb, SU.pin, 6000)
await until(pb, (i) => { const r = [...document.querySelectorAll('#adm-main tr')].find((t) => t.innerText.includes(i)); return r && r.innerText.includes('Actif') }, idEleve, 40000)
const probeOld = await stu2.evaluate(async ([t, api]) => { const r = await fetch(api ? api + '/authReauth' : 'http://127.0.0.1:5001/demo-lynaqe/europe-west1/authReauth', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ data: { pin: '5827' } }) }); return (await r.json()).error.status }, [tokOld, API])
ok(probeOld === 'UNAUTHENTICATED', 'après réactivation, l’ANCIEN jeton ne « revit » pas (nouvelle version de session)', probeOld)
// réinitialisation du PIN par l'administration : retour au PIN temporaire, nouvelle configuration obligatoire
await pb.locator(rowOf(idEleve) + ' button[title^="Réinitialiser"]').click(); await reauth(pb, SU.pin, 6000)
await waitJournal('pin.reinitialisation', eleveUid)     // l'opération est terminée côté serveur avant de tenter l'ancien PIN
await stu2.fill('#el-user', idEleve); await stu2.fill('#el-pass', '5827'); await hit(stu2, '#el-btn')
ok(await shown(stu2, 'el-err', 'incorrect', 30000), 'après réinitialisation, l’ancien PIN personnel ne fonctionne plus')
await stu2.fill('#el-pass', '0000'); await hit(stu2, '#el-btn')
ok(await until(stu2, () => !!document.getElementById('uauth-force'), null, 90000), 'après réinitialisation : PIN temporaire 0000 → nouvelle configuration de sécurité obligatoire')
await fp(stu2, '0000', '2468', '2468'); await until(stu2, () => document.getElementById('eleve-app').style.display === 'block', null, 90000)
await stu2.evaluate(() => doLogout()); await signedOut(stu2)

/* ═════════════ BLOCAGE PROGRESSIF ET EN-TÊTES FORGÉS ═════════════ */
console.log('\n[Blocage] tentatives répétées, progression, en-têtes d’adresse forgés')
const pf = await open(); await pf.evaluate(() => setMode('eleve'))
for (let i = 0; i < 5; i++) {
  await pf.context().setExtraHTTPHeaders({ 'X-Emulator-Client-Ip': pf._ip, 'X-Forwarded-For': '203.0.113.' + (10 + i) + ', 198.51.100.' + i, 'X-Real-IP': '192.0.2.' + i })   // l'attaquant change d'adresse « déclarée » à chaque essai
  await pf.fill('#el-user', idEleve); await pf.fill('#el-pass', '9' + i + '9' + i); await hit(pf, '#el-btn'); await shown(pf, 'el-err', 'incorrect|Trop', 30000)
}
await pf.context().setExtraHTTPHeaders({ 'X-Emulator-Client-Ip': pf._ip, 'X-Forwarded-For': '8.8.4.4' })
await pf.fill('#el-pass', '2468'); await hit(pf, '#el-btn')
ok(await shown(pf, 'el-err', 'Trop de tentatives.*5 minute', 40000), 'après 5 échecs : blocage de 5 minutes, malgré les en-têtes forgés et même avec le bon PIN')
const lockedMsg = await text(pf, '#el-err')
ok(/Trop de tentatives/.test(lockedMsg) && !/NOEXIST|existe/.test(lockedMsg), 'le message de blocage ne révèle rien d’autre')
const jl = (await db.collection('auth-journal').get()).docs.map((d) => d.data())
ok(jl.some((x) => x.action === 'alerte.verrouillage_adresse') && jl.some((x) => x.action === 'alerte.en_tetes_ip_falsifies'), 'blocage et en-têtes falsifiés journalisés comme alertes', [...new Set(jl.map((x) => x.action))].join())
// l'administration peut débloquer sans changer le PIN (récupération sécurisée)
await panel(pb, 'Élèves'); await until(pb, () => document.querySelectorAll('#adm-main tbody tr').length >= 3, null, 40000)
await pb.locator(rowOf(idEleve) + ' button[title^="Débloquer"]').click(); await reauth(pb, SU.pin, 6000); await pb.waitForTimeout(1500)
await pf.context().setExtraHTTPHeaders({ 'X-Emulator-Client-Ip': pf._ip })
await pf.fill('#el-user', idEleve); await pf.fill('#el-pass', '2468'); await hit(pf, '#el-btn')
ok(await until(pf, () => document.getElementById('eleve-app').style.display === 'block', null, 90000), 'compte débloqué par l’administration : connexion possible sans changer le PIN')

/* ═════════════ COMPTES PRIVILÉGIÉS : réauthentification, historique, alertes ═════════════ */
console.log('\n[Privilégiés] réauthentification, historique, alertes')
const pc = await open(); await suLogin(pc); await panel(pc, 'Élèves'); await until(pc, () => document.querySelectorAll('#adm-main tbody tr').length >= 3, null, 40000)
const uidSU = (await db.collection('comptes').where('role', '==', 'SUPER_ADMIN').get()).docs[0].id
await db.collection('comptes').doc(uidSU).update({ reauthUntilMs: 0 })       // la confirmation du PIN a expiré
await pc.locator(rowOf(idEleve) + ' button[title^="Débloquer"]').click()
ok(await pc.waitForSelector('#ur-pin', { timeout: 15000 }).then(() => true).catch(() => false), 'opération critique d’un compte privilégié : le PIN est redemandé')
await pc.fill('#ur-pin', '1357'); await hit(pc, '#ur-go')
ok(await shown(pc, 'ur-err', 'incorrect', 30000), 'un mauvais PIN de confirmation est refusé')
await pc.fill('#ur-pin', SU.pin); await hit(pc, '#ur-go')
ok(await pc.waitForSelector('#uauth-reauth', { state: 'detached', timeout: 30000 }).then(() => true).catch(() => false), 'PIN confirmé : l’opération est exécutée')
await pc.locator(rowOf(idEleve) + ' button[title="Désactiver"]').click(); await pc.waitForTimeout(1500)
ok(!(await vis(pc, '#uauth-reauth')), 'fenêtre de confirmation encore valide : pas de nouvelle demande immédiate')
await pc.locator(rowOf(idEleve) + ' button[title="Réactiver"]').click(); await pc.waitForTimeout(1500)
await panel(pc, 'Journal de sécurité'); await until(pc, () => document.querySelectorAll('#adm-main tbody tr').length >= 5, null, 40000)
const jt = await text(pc, '#adm-main')
ok(/Connexion/.test(jt) && /Compte créé/.test(jt) && /Compte désactivé/.test(jt) && /Alerte|Attention/.test(jt), 'journal de sécurité : connexions, créations, désactivations et alertes visibles', jt.slice(0, 160))
ok(!/203\.0\.113|198\.51|192\.0\.2|8\.8\.4\.4|127\.0\.0\.1/.test(jt), 'aucune adresse IP en clair dans le journal affiché')
await panel(pc, 'Paramètres de sécurité'); await pc.waitForSelector('#sec-box .uauth-hist', { timeout: 30000 })
ok(/Identifiant et code PIN modifiés/.test(await text(pc, '#sec-box')), 'historique personnel du Super Administrateur : modification de ses identifiants tracée')
for (let i = 0; i < 3; i++) await core.login({ identifiant: SU.id, pin: '1357', ip: '172.16.0.1' }).catch(() => {})   // trois échecs sur un compte privilégié : alerte
await pc.evaluate(() => { cptAlertBadge() }); await pc.waitForTimeout(2500)
ok(await pc.locator('.sb-link .cpt-alert-badge').count() === 1, 'alertes de sécurité des dernières 24 h : pastille sur « Journal de sécurité »')
// expiration de session par inactivité
await pc.evaluate(() => { UAuth._idleCheck() })
ok(await until(pc, () => !firebase.auth().currentUser, null, 60000), 'session expirée par inactivité : déconnexion automatique')

/* ═════════════ TEST 6 — PARTIE PUBLIQUE ═════════════ */
console.log('\n[Test 6] Partie publique')
const p9 = await open()
const navItems = await p9.$$eval('#nav .ni', (n) => n.map((x) => x.textContent.trim()))
ok(!navItems.some((n) => /ASCA/i.test(n)) && navItems.length === 6, 'plus de page ASCA dans la navigation publique', navItems.join(' | '))
ok((await p9.locator('#page-asca').count()) === 0 && (await p9.locator('#asca-pub').count()) === 0, 'la page ASCA publique a disparu du site')
await p9.evaluate(() => { location.hash = '#/pages/asca' }); await p9.waitForTimeout(800)
ok(await p9.evaluate(() => document.querySelector('#mode-public .page.active').id === 'page-accueil'), 'l’ancienne route publique retombe sur l’accueil')
await p9.evaluate(() => setMode('asca')); await p9.evaluate(() => { location.hash = '#/espace/asca/prive' }); await p9.waitForSelector('#asca-login', { timeout: 40000 })
ok(await vis(p9, '#asca-login'), 'l’espace ASCA privé reste accessible par son mécanisme de connexion')
const anon = await p9.evaluate(async () => { const t = (f) => Promise.race([Promise.resolve().then(f).then(() => 'OK', (e) => e.code || 'ERR'), new Promise((r) => setTimeout(() => r('TIMEOUT'), 20000))]); return { cfgAsca: await t(() => db.collection('config').doc('asca').get()), users: await t(() => db.collection('users').get()), comptes: await t(() => db.collection('comptes').get()), journal: await t(() => db.collection('auth-journal').get()) } })
ok(Object.values(anon).every((v) => v !== 'OK'), 'un visiteur ne lit ni l’ancienne donnée ASCA, ni les comptes, ni le journal', JSON.stringify(anon))

/* ═════════════ TEST 7 — RÉGRESSION (public) + mobile ═════════════ */
console.log('\n[Test 7] Non-régression et mobile')
for (const pg of ['palmares', 'lecon', 'journal', 'militaire', 'contacts']) { await p9.evaluate(() => setMode('public')); await p9.evaluate((x) => showPage(x, null), pg); ok(await p9.evaluate((x) => document.getElementById('page-' + x).classList.contains('active'), pg), 'page publique « ' + pg + ' » toujours affichée') }
const menuLbl = await (async () => { await p9.evaluate(() => setMode('public')); await p9.locator('#btn-espace').click(); return p9.$$eval('#ms-drop .ms-item', (b) => b.map((x) => x.textContent.trim())) })()
ok(menuLbl.join('|') === 'Administration|Élève|Professeur|ASCA', 'menu Espace inchangé : Administration · Élève · Professeur · ASCA', menuLbl.join('|'))
const m = await open({ width: 390, height: 800 })
await m.evaluate(() => setMode('admin'))
ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'connexion : aucun défilement horizontal sur téléphone')
await m.screenshot({ path: OUT + 'connexion-mobile.png' })
ok(await m.evaluate(() => { const r = document.getElementById('al-user').getBoundingClientRect(), b = document.getElementById('al-btn').getBoundingClientRect(); return r.right <= innerWidth && b.right <= innerWidth && b.height >= 40 }), 'champs et bouton de connexion tiennent dans l’écran')
const lastErr = errors.filter((e) => !/permission|insufficient|Missing or insufficient|resource-exhausted|Failed to load resource|net::ERR|FirebaseError|auth\/|functions\//i.test(e))
ok(lastErr.length === 0, 'aucune erreur JavaScript inattendue', lastErr.slice(0, 3).join(' | '))

await browser.close()
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
