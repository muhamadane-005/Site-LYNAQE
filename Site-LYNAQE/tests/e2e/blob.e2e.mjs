// Migration Firebase Storage → Vercel Blob : parcours de bout en bout (navigateur piloté par Playwright), SANS aucun accès à Vercel.
// Les VRAIES fonctions api/blob/* tournent dans le serveur de test (tests/e2e/lib/blob-mock.mjs) face au Firestore de l'ÉMULATEUR ;
// seul le magasin Blob est simulé en mémoire (envoi direct, adresses signées expirantes, magasins public/privé distincts).
// Couvre : champs photo (Paramètres du site, Palmarès, Journal), Militaire (galerie, chant audio, corps), Albums privés, Exercices
// (documents d'un professeur), Vie scolaire (image d'une publication) ; droits par rôle ; adresses signées ; nettoyage des fichiers ;
// aucun appel à Firebase Storage. Le module ASCA (présentation, médias) est couvert par blob-asca.e2e.mjs.
// Émulateurs requis : auth, firestore (ONLY par défaut). Serveur du site sur le port 8099 (voir README).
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
  su: await createAccount('su@sim.test', PW, 'superadmin', { nom: 'Super Admin SIM' }),
  adm: await createAccount('adm@sim.test', PW, 'administration', { nom: 'Administration SIM' }),
  gal: await createAccount('gal@sim.test', PW, 'galerie', { nom: 'Resp Galerie SIM' }),
  coord: await createAccount('coord@sim.test', PW, 'vie_scolaire', { nom: 'Coordonnateur SIM', orgs: ['gosco'] }),
  profA: await createAccount('profa@sim.test', PW, 'prof', { nom: 'M. SIM Ba', matieres: ['Mathématiques'] }),
  profB: await createAccount('profb@sim.test', PW, 'prof', { nom: 'M. SIM Sy', matieres: ['Physique'] }),
  ts1: await createStudent('ts1@sim.test', { prenom: 'Awa', nom: 'SIM Diop', classe: 'Terminale S1', niveauScolaire: 'Lycée', serie: 'S1' }),
  ts2: await createStudent('ts2@sim.test', { prenom: 'Moussa', nom: 'SIM Ba', classe: 'Terminale S2', niveauScolaire: 'Lycée', serie: 'S2' }),
  off: await createStudent('off@sim.test', { prenom: 'Ibou', nom: 'SIM Inactif', classe: 'Seconde A', niveauScolaire: 'Lycée' }),
  pres: await createStudent('pres@sim.test', { prenom: 'Aminata', nom: 'Présidente SIM', classe: 'Terminale S1', niveauScolaire: 'Lycée', serie: 'S1' }),
  simple: await createStudent('simple@sim.test', { prenom: 'Cheikh', nom: 'Simple SIM', classe: 'Seconde B', niveauScolaire: 'Lycée' })
}
await db.collection('students').doc(U.off).update({ actif: false })
await db.collection('vs-membres').doc('gosco__' + U.pres).set({ uid: U.pres, orgId: 'gosco', niveau: 'president', statut: 'actif', nom: 'Aminata Présidente SIM' })
await db.collection('config').doc('site').set({ nom: 'LYNAQE', slides: [], partners: [] })
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')

/* ───────── Maquette Blob (serveur de test) ───────── */
const adminOp = (o) => fetch('http://localhost:8099/_mock-blob/_admin', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json())
const mockState = () => adminOp({ op: 'state' })
const filesOf = async (prefix) => (await mockState()).files.filter((f) => f.path.startsWith(prefix))
await adminOp({ op: 'reset' })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(vp = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/permission|PERMISSION|insufficient|favicon|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && typeof firebase !== 'undefined' && firebase.auth && window.UAuth && window.DB && window.LynBlob, null, { timeout: 150000 }); await page.waitForTimeout(400)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important; animation: none !important; transition: none !important }' })
  await page.evaluate(() => {
    // Envoi direct simulé : imite le SDK « uploadPresigned » (il interroge la VRAIE fonction api/blob/upload, puis envoie le fichier au faux magasin)
    LynBlob.state.transport = { upload: async (pathname, file, o) => {
      const g = await fetch(o.handleUploadUrl, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, o.headers), body: JSON.stringify({ type: 'blob.generate-presigned-url', payload: { pathname, clientPayload: o.clientPayload, multipart: o.multipart } }) })
      if (!g.ok) throw new Error('Failed to retrieve the presigned URL')
      const pp = (await g.json()).presignedUrlPayload; if (!pp) throw new Error('Missing presignedUrlPayload')
      const r = await fetch('/_mock-blob/put?pathname=' + encodeURIComponent(pathname), { method: 'PUT', headers: { Authorization: 'Bearer ' + pp.delegationToken, 'Content-Type': o.contentType }, body: file })
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'put ' + r.status); return j } }
    // Preuve de non-régression : plus aucun appel à Firebase Storage
    window.__storageCalls = 0; try { storage.ref = function () { window.__storageCalls++; throw new Error('Firebase Storage appelé') } } catch (e) { /* sans objet */ }
  })
  return page
}
/** Connexion simulée par jeton ; quelques essais car l'émulateur Auth répond parfois trop lentement sur une machine chargée. */
async function signIn(page, uid) { for (let i = 0; ; i++) { try { return await injectSession(page, uid) } catch (e) { if (i >= 3 || !/network-request-failed/.test(String(e && e.message))) throw e; await page.waitForTimeout(2500) } } }
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const poll = async (fn, ms = 45000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, 400)) } }
async function adminPage(who) {
  const page = await open(); await page.evaluate(() => setMode('admin')); await signIn(page, U[who])
  await until(page, () => document.getElementById('adm-dash').style.display === 'block' && document.querySelectorAll('#sb-nav .sb-link').length > 0, null, 90000)
  await page.waitForTimeout(500); return page
}
async function studentPage(who) {
  const page = await open(); await page.evaluate(() => setMode('eleve')); await signIn(page, U[who])
  await until(page, () => document.getElementById('eleve-app').style.display === 'block', null, 90000)
  await page.waitForTimeout(1200); return page
}
const panel = async (page, label, field) => { await page.click(`.sb-link:has-text("${label}")`); if (field) await until(page, (f) => !!document.getElementById(f), field, 40000); await page.waitForTimeout(350) }
const toastTxt = (page) => page.evaluate(() => (document.getElementById('toast') || {}).textContent || '')
const getSite = async () => (await db.collection('config').doc('site').get()).data()
const byField = async (col, f, v) => { const s = await db.collection(col).where(f, '==', v).get(); return s.empty ? null : { id: s.docs[0].id, ...s.docs[0].data() } }
/** Appel direct de l'API avec le jeton du compte de la page (ou sans jeton si anon = true) : { status, json } */
const api = (page, name, body, anon = false) => page.evaluate(async ([n, b, a]) => {
  const h = { 'Content-Type': 'application/json' }; if (!a) h.Authorization = 'Bearer ' + await firebase.auth().currentUser.getIdToken()
  const r = await fetch('/api/blob/' + n, { method: 'POST', headers: h, body: JSON.stringify(b) }); let j = null; try { j = await r.json() } catch (e) { /* vide */ } return { status: r.status, json: j }
}, [name, body, anon])
const tryUpload = (page, path, name = 'x.png', type = 'image/png', b64 = PNG.toString('base64'), size) => page.evaluate(async ([p, n, t, b, s]) => {
  try { const bin = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); const f = new File(s ? [new Uint8Array(s)] : [bin], n, { type: t }); const r = await LynBlob.upload(f, p); return { ok: true, path: r.path, url: r.url } }
  catch (e) { return { ok: false, code: e.code, msg: e.message } }
}, [path, name, type, b64, size || 0])
const storageCalls = (page) => page.evaluate(() => window.__storageCalls)
const SITE = 'http://localhost:8099'

/* ═════════════ A. Magasin PUBLIC : champs photo du Super Admin ═════════════ */
console.log('[A] Magasin public — Paramètres du site, Palmarès, Journal (Super Admin)')
const su = await adminPage('su')
await panel(su, 'Paramètres du site', 'f-sl-img')
await su.fill('#f-sl-title', 'Diapo Blob'); await su.setInputFiles('#f-sl-img-file', { name: 'ma diapo é.png', mimeType: 'image/png', buffer: PNG }); await hit(su, 'button:has-text("Ajouter la diapositive")')
let site = await poll(async () => { const s = await getSite(); return s.slides && s.slides.length === 1 ? s : null })
const sl = site && site.slides[0]
ok(!!sl && /^http:\/\/localhost:8099\/_mock-blob\/public\/militaire\/photos\//.test(sl.img), 'diapositive : fichier envoyé dans le magasin PUBLIC, adresse durable enregistrée', JSON.stringify(sl))
ok(sl && (await fetch(sl.img).then((r) => r.status).catch(() => 0)) === 200, 'le fichier public est lisible sans connexion')
ok(sl && Object.keys(sl).sort().join() === 'icon,img,label,sub,title', 'structure de la diapositive inchangée', Object.keys(sl || {}).join())
let st = await mockState()
ok(st.files.length === 1 && st.files[0].store === 'public' && /-[0-9a-f]{10}\.(png|jpg)$/.test(st.files[0].path), 'le serveur a ajouté un suffixe aléatoire au chemin (pas d’écrasement)', JSON.stringify(st.files))
await panel(su, 'Paramètres du site', 'f-pt-logo'); await su.fill('#f-pt-name', 'Partenaire Blob'); await su.setInputFiles('#f-pt-logo-file', { name: 'logo.png', mimeType: 'image/png', buffer: PNG }); await hit(su, 'button:has-text("Ajouter le partenaire")')
site = await poll(async () => { const s = await getSite(); return s.partners && s.partners.length === 1 ? s : null })
ok(!!site && /_mock-blob\/public\//.test(site.partners[0].logo), 'logo de partenaire : magasin public', JSON.stringify(site && site.partners))
await panel(su, 'Palmarès', 'f-pimg'); await su.fill('#f-pnom', 'Élève Blob'); await su.setInputFiles('#f-pimg-file', { name: 'eleve.png', mimeType: 'image/png', buffer: PNG }); await hit(su, 'button:has-text("Ajouter au palmarès")')
const pa = await poll(() => byField('palmares', 'nom', 'Élève Blob'))
ok(!!pa && /_mock-blob\/public\//.test(pa.img) && (await fetch(pa.img).then((r) => r.status)) === 200, 'palmarès : photo dans le magasin public, lisible', JSON.stringify(pa))
await panel(su, 'Journal scolaire', 'f-jimg'); await su.fill('#f-jtit', 'Numéro Blob'); await su.setInputFiles('#f-jimg-file', { name: 'couv.png', mimeType: 'image/png', buffer: PNG }); await hit(su, 'button:has-text("Publier ce numéro")')
const jn = await poll(() => byField('journal-numeros', 'titre', 'Numéro Blob'))
ok(!!jn && /_mock-blob\/public\//.test(jn.img), 'journal : couverture dans le magasin public', JSON.stringify(jn))
/* fichier trop volumineux : refusé AVANT l’envoi (message clair), rien d’enregistré, rien de stocké */
await panel(su, 'Palmarès', 'f-pimg'); await su.fill('#f-pnom', 'Trop gros'); await su.setInputFiles('#f-pimg-file', { name: 'gros.png', mimeType: 'image/png', buffer: Buffer.alloc(9 * 1024 * 1024, 1) }); await hit(su, 'button:has-text("Ajouter au palmarès")')
ok(await until(su, () => /trop volumineux|refusé/i.test(document.getElementById('toast').textContent), null, 20000) && !(await byField('palmares', 'nom', 'Trop gros')), 'fichier de 9 Mo : refusé avec un message clair, rien d’enregistré')
ok((await storageCalls(su)) === 0, 'aucun appel à Firebase Storage pendant tout le parcours')
await adminOp({ op: 'reset' })

/* ═════════════ B. Militaire (public) ═════════════ */
console.log('\n[B] Page Militaire — galerie, chant audio, corps (magasin public)')
await panel(su, 'Galerie militaire', 'mila-url')
await su.fill('#mila-legende', 'Lot Blob'); await su.fill('#mila-album', 'Album Blob')
await su.setInputFiles('#mila-url-file', [{ name: 'a.png', mimeType: 'image/png', buffer: PNG }, { name: 'b.png', mimeType: 'image/png', buffer: PNG }]); await hit(su, 'button.btn-kaki.mila-save')
let lot = await poll(async () => { const s = await db.collection('militaire-photos').where('album', '==', 'Album Blob').get(); return s.size >= 2 ? s.docs.map((d) => d.data()) : null }, 30000)
ok(!!lot && lot.length === 2 && lot.every((p) => /^militaire\/photos\//.test(p.storagePath) && p.publie === true && /_mock-blob\/public\//.test(p.url)), 'plusieurs photos : une fiche par fichier, chemin final (avec suffixe) enregistré', JSON.stringify(lot))
ok(lot && (await Promise.all(lot.map((p) => fetch(p.url).then((r) => r.status)))).every((s) => s === 200), 'photos de la galerie lisibles publiquement')
await panel(su, 'Chants militaires', 'mila-titre')
await su.fill('#mila-titre', 'Chant Blob'); await su.setInputFiles('#mila-audio-file', { name: 'chant.mp3', mimeType: 'audio/mpeg', buffer: Buffer.alloc(4096, 1) }); await su.fill('#mila-paroles', 'Paroles'); await hit(su, 'button.btn-kaki.mila-save')
const ch = await poll(() => byField('militaire-chants', 'titre', 'Chant Blob'))
ok(!!ch && /^militaire\/chants\//.test(ch.audioPath || '') && /_mock-blob\/public\/militaire\/chants\//.test(ch.audioUrl || ''), 'chant : fichier audio dans le magasin public, lié à la fiche', JSON.stringify(ch))
ok(ch && (await fetch(ch.audioUrl).then((r) => r.headers.get('content-type'))) === 'audio/mpeg', 'le fichier audio est servi avec son type')
await su.locator('tr', { hasText: 'Chant Blob' }).locator('.btn-d').click()
ok(await poll(async () => (await filesOf('militaire/chants/')).length === 0), 'suppression du chant : le fichier audio est supprimé du magasin')
await panel(su, 'Corps militaire', 'mila-c-nom')
await su.fill('#mila-c-nom', 'Membre Blob'); await su.fill('#mila-c-grade', 'Lieutenant'); await su.selectOption('#mila-c-tier', 'brigade-2nd-cycle')
await su.setInputFiles('#mila-c-photo-file', { name: 'p.png', mimeType: 'image/png', buffer: PNG }); await hit(su, 'button.btn-kaki.mila-save')
const cm = await poll(() => byField('militaire-corps', 'nom', 'Membre Blob'))
ok(!!cm && /^militaire\/corps\//.test(cm.photoPath || ''), 'corps militaire : photo envoyée', JSON.stringify(cm))
/* droits */
const ad = await adminPage('adm')
const rA = await tryUpload(ad, 'militaire/photos/adm1/x.png')
ok(rA.ok, 'rôle administration : peut envoyer dans le magasin militaire (comme avant)', JSON.stringify(rA))
const ga = await adminPage('gal')
const rG = await tryUpload(ga, 'militaire/photos/gal1/x.png')
ok(!rG.ok && rG.code === 'blob/forbidden', 'rôle galerie : refusé sur le magasin militaire (permissions non étendues)', JSON.stringify(rG))
const rGt = await tryUpload(ga, 'militaire/chants/gal1/x.mp3', 'x.mp3', 'audio/mpeg', Buffer.alloc(100, 1).toString('base64'))
ok(!rGt.ok && rGt.code === 'blob/forbidden', 'rôle galerie : refusé aussi pour l’audio', JSON.stringify(rGt))
const sm = await studentPage('simple')
const rS = await tryUpload(sm, 'militaire/photos/stu1/x.png')
ok(!rS.ok && rS.code === 'blob/forbidden', 'élève : refusé', JSON.stringify(rS))
const rAnon = await sm.evaluate(async () => { const r = await fetch('/api/blob/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'blob.generate-presigned-url', payload: { pathname: 'militaire/photos/z/x.png', clientPayload: JSON.stringify({ contentType: 'image/png', size: 70 }) } }) }); return r.status })
ok(rAnon === 401, 'sans jeton : refusé (401)', String(rAnon))
const rType = await tryUpload(su, 'militaire/photos/su1/x.exe', 'x.exe', 'application/x-msdownload')
ok(!rType.ok && rType.code === 'blob/refused', 'type de fichier non autorisé : refusé par le serveur', JSON.stringify(rType))
const rPdfPhoto = await tryUpload(su, 'militaire/photos/su1/x.pdf', 'x.pdf', 'application/pdf', Buffer.from(PDF).toString('base64'))
ok(!rPdfPhoto.ok && rPdfPhoto.code === 'blob/refused', 'PDF refusé dans la rubrique photos', JSON.stringify(rPdfPhoto))
const rBig = await tryUpload(su, 'militaire/photos/su1/big.png', 'big.png', 'image/png', '', 9 * 1024 * 1024)
ok(!rBig.ok && rBig.code === 'blob/refused', 'taille hors limite (9 Mo > 8 Mo) : refusé par le serveur', JSON.stringify(rBig))
const rTrav = await api(su, 'upload', { type: 'blob.generate-presigned-url', payload: { pathname: 'militaire/photos/../../albums/x/y.png', clientPayload: JSON.stringify({ contentType: 'image/png', size: 70 }) } })
ok(rTrav.status === 400, 'chemin avec « .. » : refusé (400)', JSON.stringify(rTrav))
const rWrongStore = await api(su, 'upload', { type: 'blob.generate-presigned-url', payload: { pathname: 'albums/x/y.png', clientPayload: JSON.stringify({ contentType: 'image/png', size: 70 }) } })
ok(rWrongStore.status === 200, 'Super Admin : jeton délivré pour un chemin d’album (magasin privé)', JSON.stringify(rWrongStore))
/* le jeton d'envoi ne vaut que pour son chemin, son type et sa taille */
const tok = (await api(su, 'upload', { type: 'blob.generate-presigned-url', payload: { pathname: 'militaire/photos/tk/a.png', clientPayload: JSON.stringify({ contentType: 'image/png', size: 70 }) } })).json.presignedUrlPayload.delegationToken
const put = (p, ct, body, t = tok) => fetch(SITE + '/_mock-blob/put?pathname=' + encodeURIComponent(p), { method: 'PUT', headers: { Authorization: 'Bearer ' + t, 'Content-Type': ct }, body }).then((r) => r.status)
ok(await put('militaire/photos/tk/AUTRE.png', 'image/png', PNG) === 403, 'le jeton d’envoi est refusé pour un autre chemin')
ok(await put('militaire/photos/tk/a.png', 'application/pdf', PDF) === 400, 'le jeton d’envoi est refusé pour un autre type de fichier')
ok(await put('militaire/photos/tk/a.png', 'image/png', Buffer.alloc(9 * 1024 * 1024, 1)) === 400, 'le jeton d’envoi est refusé au-delà de la taille autorisée')
await adminOp({ op: 'clock', ms: Date.now() + 11 * 60 * 1000 })
ok(await put('militaire/photos/tk/a.png', 'image/png', PNG) === 401, 'le jeton d’envoi expire après 10 minutes')
await adminOp({ op: 'clock', ms: null })
ok(await put('militaire/photos/tk/a.png', 'image/png', PNG) === 200, 'le jeton d’envoi encore valide permet l’envoi du bon fichier')
await adminOp({ op: 'reset' })

/* ═════════════ C. Albums (privé) ═════════════ */
console.log('\n[C] Albums — magasin privé, adresses signées (responsable galerie, élèves)')
await panel(ga, 'Publier un album', 'f-anom')
await ga.fill('#f-anom', 'Album Blob é'); await ga.fill('#f-adate', 'Mai 2026')
await ga.setInputFiles('#gal-input', [{ name: 'photo un.png', mimeType: 'image/png', buffer: PNG }, { name: 'photo deux.png', mimeType: 'image/png', buffer: PNG }])
await hit(ga, '#btn-publish-album')
const alb = await poll(() => byField('albums', 'nom', 'Album Blob é'))
ok(!!alb && alb.images.length === 2 && alb.images.every((u) => u.startsWith('https://www.lynaqekaffrine.com/api/blob/file?p=albums%2F')) && alb.img === alb.images[0], 'album enregistré avec des adresses PRIVÉES canoniques (aucune adresse publique de fichier)', JSON.stringify(alb))
st = await mockState()
ok(st.files.length === 2 && st.files.every((f) => f.store === 'private' && /^albums\//.test(f.path)), 'les 2 fichiers sont dans le magasin PRIVÉ', JSON.stringify(st.files))
const albPaths = alb ? alb.images.map((u) => decodeURIComponent(new URL(u).searchParams.get('p'))) : []
ok(albPaths.length === 2 && albPaths.every((p) => st.files.some((f) => f.path === p)), 'les chemins enregistrés sont les chemins finaux du magasin')
ok((await fetch(SITE + '/_mock-blob/private/' + albPaths[0]).then((r) => r.status)) === 401, 'un fichier privé n’est pas lisible directement')
ok((await fetch(SITE + '/api/blob/file?p=' + encodeURIComponent(albPaths[0]), { redirect: 'manual' }).then((r) => r.status)) === 403, 'adresse stable /api/blob/file sans compte : 403')
/* élève actif : voit les images par adresses signées temporaires */
const stu = await studentPage('ts1')
ok(await stu.evaluate(() => DB.albums.length) >= 1 || await until(stu, () => DB.albums.length >= 1, null, 15000), 'l’élève reçoit la liste des albums (Firestore)')
await stu.evaluate(() => renderAlbums())
ok(await until(stu, () => { const i = document.querySelector('#galerie-pub img'); return !!i && /\/_mock-blob\/get\?/.test(i.getAttribute('src') || '') }, null, 20000), 'l’élève voit l’album : image chargée par une adresse SIGNÉE temporaire')
ok(await stu.evaluate(async () => { const i = document.querySelector('#galerie-pub img'); const r = await fetch(i.getAttribute('src')); return r.status === 200 && /^image\//.test(r.headers.get('content-type') || '') }), 'l’adresse signée de l’image renvoie bien l’image')
const sgn = await api(stu, 'sign', { paths: albPaths })
ok(sgn.status === 200 && albPaths.every((p) => sgn.json.results[p] && sgn.json.results[p].url && sgn.json.results[p].expiresAt - Date.now() <= 10 * 60 * 1000 + 2000), 'adresses signées : durée de vie de 10 minutes au plus', JSON.stringify(sgn.json))
const signedUrl = sgn.json && sgn.json.results[albPaths[0]].url
ok((await fetch(signedUrl).then((r) => r.status)) === 200, 'adresse signée valide : fichier lu')
await adminOp({ op: 'clock', ms: Date.now() + 11 * 60 * 1000 })
ok((await fetch(signedUrl).then((r) => r.status)) === 403, 'adresse signée expirée : refusée')
await adminOp({ op: 'clock', ms: null })
ok((await fetch(signedUrl.replace(/sig=[^&]+/, 'sig=AAAA')).then((r) => r.status)) === 403, 'adresse signée falsifiée : refusée')
const off = await studentPage('off')
const sOff = await api(off, 'sign', { paths: albPaths })
ok(sOff.status === 200 && albPaths.every((p) => sOff.json.results[p].error === 'forbidden'), 'élève désactivé : aucune adresse signée', JSON.stringify(sOff.json))
const sAdm = await api(ad, 'sign', { paths: albPaths })
ok(albPaths.every((p) => sAdm.json.results[p].error === 'forbidden'), 'rôle administration : pas de lecture des albums privés (identique aux anciennes règles Storage)', JSON.stringify(sAdm.json))
const sGal = await api(ga, 'sign', { paths: albPaths })
ok(albPaths.every((p) => sGal.json.results[p].url), 'rôle galerie : lecture autorisée', JSON.stringify(sGal.json))
const sAnon = await api(stu, 'sign', { paths: albPaths }, true)
ok(albPaths.every((p) => sAnon.json.results[p].error === 'forbidden'), 'visiteur sans compte : aucune adresse signée', JSON.stringify(sAnon.json))
const sBad = await api(stu, 'sign', { paths: ['albums/../exercices/x/y.png', 'militaire/photos/a/b.png', 'asca-media/lycee/zzz/ghost.png'] })
ok(sBad.status === 200 && Object.values(sBad.json.results).every((r) => r.error), 'chemins invalides, publics ou sans fiche : jamais signés', JSON.stringify(sBad.json))
const rGalUp = await tryUpload(ga, 'albums/Galerie_SIM/1_a.png')
ok(rGalUp.ok, 'rôle galerie : peut envoyer dans les albums', JSON.stringify(rGalUp))
const rAdmUp = await tryUpload(ad, 'albums/Adm_SIM/1_a.png'); ok(!rAdmUp.ok && rAdmUp.code === 'blob/forbidden', 'rôle administration : envoi dans les albums refusé (comme avant)', JSON.stringify(rAdmUp))
const rStuUp = await tryUpload(stu, 'albums/Stu_SIM/1_a.png'); ok(!rStuUp.ok && rStuUp.code === 'blob/forbidden', 'élève : envoi dans les albums refusé', JSON.stringify(rStuUp))
const rStuDel = await api(stu, 'delete', { paths: albPaths }); ok(albPaths.every((p) => rStuDel.json.results[p].error === 'forbidden') && (await filesOf('albums/')).length >= 2, 'élève : suppression d’un fichier d’album refusée, fichiers intacts', JSON.stringify(rStuDel.json))
/* suppression de l'album : fichiers supprimés */
await panel(ga, 'Mes albums')
await ga.locator('tr', { hasText: 'Album Blob é' }).locator('.btn-d').click()
ok(await poll(async () => (await filesOf('albums/Album_Blob')).length === 0), 'suppression de l’album : ses fichiers sont supprimés du magasin')
ok((await storageCalls(ga)) === 0 && (await storageCalls(stu)) === 0, 'aucun appel à Firebase Storage (responsable galerie et élève)')
await adminOp({ op: 'reset' })

/* ═════════════ D. Exercices (privé, par professeur) ═════════════ */
console.log('\n[D] Exercices — documents d’un professeur')
await panel(su, 'Niveaux, séries, classes'); await until(su, () => /[1-9]\d*\s*Classes/.test((document.querySelector('.sco-stats') || {}).innerText || ''), null, 60000); await su.waitForTimeout(500); await su.click('button:has-text("Enregistrer la configuration")')
ok(await until(su, () => document.getElementById('toast').textContent.includes('Configuration enregistrée'), null, 40000), 'préparation : configuration des niveaux, séries et classes enregistrée (Super Admin)')
ok(!!(await poll(async () => { const d = await db.collection('config').doc('scolarite').get(); return d.exists && (d.data().classes || []).length >= 2 ? d : null })), 'config/scolarite écrite (classes disponibles pour les professeurs)')
const pr = await adminPage('profA')
await pr.evaluate(() => setMode('prof')); await pr.waitForTimeout(500)
await panel(pr, 'Exercices de classe'); await pr.click('button:has-text("Nouvel exercice de classe")'); await pr.waitForSelector('#exa-titre'); await pr.waitForSelector('input[name="exa-classe"][value="Terminale S1"]', { timeout: 60000 }); await pr.waitForTimeout(800)   // le formulaire se redessine quand la configuration des classes arrive : remplir ensuite
await pr.fill('#exa-titre', 'SIM Exo Blob'); await pr.fill('#exa-matiere', 'Mathématiques'); await pr.fill('#exa-chapitre', 'Limites'); await pr.fill('#exa-consignes', 'Exercices 1 à 4.')
await pr.check('input[name="exa-classe"][value="Terminale S1"]')
await pr.setInputFiles('#exa-fileinput', [{ name: 'enoncé.pdf', mimeType: 'application/pdf', buffer: PDF }, { name: 'schéma.png', mimeType: 'image/png', buffer: PNG }])
await pr.check('input[name="exa-mode"][value="publie"]'); await pr.click('#exa-save')
ok(await until(pr, () => [...document.querySelectorAll('.exa-item')].some((e) => e.innerText.includes('SIM Exo Blob')), null, 90000), 'exercice publié avec 2 documents', await pr.evaluate(() => (document.getElementById('exa-err') || {}).innerText + ' | ' + (document.getElementById('toast') || {}).textContent).catch(() => '') + ' | ' + errors.slice(-3).join(' ; '))
const exo = await poll(() => byField('exercices', 'titre', 'SIM Exo Blob'))
const dpaths = exo ? exo.documents.map((d) => d.path) : []
ok(!!exo && dpaths.length === 2 && dpaths.every((p) => p.startsWith('exercices/' + U.profA + '/' + exo.id + '/')), 'chemins des documents : exercices/<professeur>/<exercice>/…', JSON.stringify(dpaths))
ok(!!exo && exo.documents.every((d) => !d.url || d.url.startsWith('https://www.lynaqekaffrine.com/api/blob/file?p=')) && !JSON.stringify(exo.documents).includes('_mock-blob'), 'aucune adresse publique de fichier enregistrée dans l’exercice', JSON.stringify(exo && exo.documents))
st = await mockState()
ok(dpaths.length === 2 && dpaths.every((p) => st.files.some((f) => f.path === p && f.store === 'private')), 'les documents sont dans le magasin PRIVÉ')
await pr.waitForTimeout(6000)
const t1 = await studentPage('ts1')
await t1.evaluate(() => { ExoUI.loadedAt = 0 }); await t1.evaluate(() => showPage('exercices', [...document.querySelectorAll('#eleve-nav .en-item')].find((n) => (n.getAttribute('onclick') || '').includes("'exercices'"))))
ok(await until(t1, () => [...document.querySelectorAll('.exo-card')].some((e) => e.innerText.includes('SIM Exo Blob')), null, 30000), 'élève de la classe ciblée : voit l’exercice')
const prev = await t1.evaluate(async () => { const x = DB.myExercices.find((e) => e.titre === 'SIM Exo Blob'); const r = await exoDocUrl(x._id, 0); return r })
ok(prev && /\/_mock-blob\/get\?/.test(prev.url), 'aperçu / téléchargement : adresse signée temporaire', JSON.stringify(prev))
const pdfRes = prev && await fetch(prev.url)
ok(pdfRes && pdfRes.status === 200 && pdfRes.headers.get('content-type') === 'application/pdf', 'le PDF signé est servi avec son type')
// la liste se redessine parfois pendant l'essai (machine lente) : on rouvre la fiche et on recommence jusqu'à l'ouverture de l'aperçu
for (let i = 0; i < 6 && !(await t1.evaluate(() => !!document.querySelector('#exo-modal img'))); i++) {
  await t1.evaluate(() => { const c = [...document.querySelectorAll('.exo-card')].find((e) => e.innerText.includes('SIM Exo Blob')); if (c) c.open = true; const b = c && [...c.querySelectorAll('.exo-doc')].find((d) => d.innerText.includes('schéma.png')); const btn = b && [...b.querySelectorAll('button')].find((x) => /Aperçu/.test(x.innerText)); if (btn) btn.click() })
  await t1.waitForTimeout(1500)
}
ok(await until(t1, () => { const i = document.querySelector('#exo-modal img'); return !!i && /\/_mock-blob\/get\?/.test(i.src) && i.complete && i.naturalWidth > 0 }, null, 20000), 'aperçu de l’image dans la plateforme (adresse signée)')
const t2 = await studentPage('ts2')
const s2 = await api(t2, 'sign', { paths: dpaths })
ok(s2.status === 200 && dpaths.every((p) => s2.json.results[p].error === 'forbidden'), 'élève d’une AUTRE classe : aucune adresse signée', JSON.stringify(s2.json))
const pb = await adminPage('profB')
const sB = await api(pb, 'sign', { paths: dpaths }); ok(dpaths.every((p) => sB.json.results[p].error === 'forbidden'), 'un autre professeur ne lit pas ces documents (règle d’origine)', JSON.stringify(sB.json))
const rB = await tryUpload(pb, 'exercices/' + U.profA + '/' + (exo && exo.id) + '/intrus.pdf', 'intrus.pdf', 'application/pdf', PDF.toString('base64'))
ok(!rB.ok && rB.code === 'blob/forbidden', 'un professeur ne dépose rien dans le dossier d’un autre', JSON.stringify(rB))
const rBd = await api(pb, 'delete', { paths: dpaths }); ok(dpaths.every((p) => rBd.json.results[p].error === 'forbidden'), 'ni ne supprime ses documents', JSON.stringify(rBd.json))
const rTsUp = await tryUpload(t1, 'exercices/' + U.ts1 + '/e1/copie.pdf', 'copie.pdf', 'application/pdf', PDF.toString('base64')); ok(!rTsUp.ok && rTsUp.code === 'blob/forbidden', 'un élève ne peut déposer aucune copie (pas de remise numérique)', JSON.stringify(rTsUp))
const sAnon2 = await api(pr, 'sign', { paths: dpaths }, true); ok(dpaths.every((p) => sAnon2.json.results[p].error === 'forbidden'), 'visiteur sans compte : aucun document', JSON.stringify(sAnon2.json))
const rSu = await api(su, 'sign', { paths: dpaths }); ok(dpaths.every((p) => rSu.json.results[p].error === 'forbidden') || dpaths.every((p) => rSu.json.results[p].url), 'Super Admin : même décision que les règles d’origine (lecture selon la fiche)', JSON.stringify(rSu.json))
/* duplication : les documents sont recopiés dans le dossier du nouvel exercice */
await pr.click('.exa-item:has-text("SIM Exo Blob") button:has-text("Dupliquer")'); await pr.waitForSelector('#exa-titre')
await pr.fill('#exa-titre', 'SIM Exo Copie'); await pr.check('input[name="exa-classe"][value="Terminale S1"]'); await pr.check('input[name="exa-mode"][value="brouillon"]'); await pr.click('#exa-save')
const cop = await poll(async () => { const e = await byField('exercices', 'titre', 'SIM Exo Copie'); return e && e.documents && e.documents.length === 2 ? e : null }, 40000)
ok(!!cop && cop.documents.every((d) => d.path.startsWith('exercices/' + U.profA + '/' + cop.id + '/')) && cop.id !== (exo && exo.id), 'duplication : documents recopiés sous le nouvel exercice', JSON.stringify(cop && cop.documents))
ok(cop && (await mockState()).files.filter((f) => f.path.startsWith('exercices/' + U.profA + '/' + cop.id + '/')).length === 2, 'les copies existent dans le magasin privé')
/* suppression d'un brouillon : ses documents sont supprimés */
await pr.click('.exa-item:has-text("SIM Exo Copie") button:has-text("Supprimer")')
ok(await poll(async () => (await filesOf('exercices/' + U.profA + '/' + (cop && cop.id) + '/')).length === 0), 'suppression du brouillon : ses documents sont supprimés du magasin')
ok((await filesOf('exercices/' + U.profA + '/' + (exo && exo.id) + '/')).length === 2, 'les documents de l’exercice publié restent intacts')
ok((await storageCalls(pr)) === 0 && (await storageCalls(t1)) === 0, 'aucun appel à Firebase Storage (professeur et élève)')
await adminOp({ op: 'reset' })

/* ═════════════ E. Vie scolaire (public) ═════════════ */
console.log('\n[E] Vie scolaire — image d’une publication (GOSCO)')
const co = await adminPage('coord')
const rCo = await tryUpload(co, 'vs/gosco/act1/img.png'); ok(rCo.ok && /_mock-blob\/public\/vs\/gosco\//.test(rCo.url), 'coordonnateur GOSCO : envoi autorisé, magasin public', JSON.stringify(rCo))
const rCoAsco = await tryUpload(co, 'vs/asco/act1/img.png'); ok(!rCoAsco.ok && rCoAsco.code === 'blob/forbidden', 'coordonnateur GOSCO : envoi refusé côté ASCO (étanchéité)', JSON.stringify(rCoAsco))
const pre = await studentPage('pres')
const rPre = await tryUpload(pre, 'vs/gosco/act2/img.png'); ok(rPre.ok, 'président GOSCO (élève actif de la fonction) : envoi autorisé', JSON.stringify(rPre))
const rPreAsco = await tryUpload(pre, 'vs/asco/act2/img.png'); ok(!rPreAsco.ok && rPreAsco.code === 'blob/forbidden', 'président GOSCO : refusé côté ASCO', JSON.stringify(rPreAsco))
const sim = await studentPage('simple')
const rSim = await tryUpload(sim, 'vs/gosco/act3/img.png'); ok(!rSim.ok && rSim.code === 'blob/forbidden', 'élève simple : refusé', JSON.stringify(rSim))
const rGif = await tryUpload(co, 'vs/gosco/act4/img.gif', 'a.gif', 'image/gif', PNG.toString('base64')); ok(!rGif.ok && rGif.code === 'blob/refused', 'format GIF refusé (JPEG, PNG, WebP seulement)', JSON.stringify(rGif))
await adminOp({ op: 'reset' })
// parcours complet par l'interface : information avec image, puis remplacement
await co.evaluate(() => { const l = [...document.querySelectorAll('#sb-nav .sb-link')].find((x) => (x.getAttribute('onclick') || '').includes("'vs-infos'")); l.click() })
await until(co, () => !!document.querySelector('#vs-mod .vs-head') && !document.querySelector('#vs-mod .fa-spinner'), null, 30000)
await co.locator('[data-a="new"]').click(); await co.waitForSelector('#vp-t')
await co.fill('#vp-t', 'Info Blob'); await co.fill('#vp-c', 'Contenu'); await co.fill('#vp-k', 'Annonce'); await co.setInputFiles('#vp-i', { name: 'info.png', mimeType: 'image/png', buffer: PNG })
await co.locator('label.vs-chk:has(input[name="vp-p"][value="now"])').click()
await co.locator('.vs-modal').last().locator('.vs-modal-foot button', { hasText: 'Enregistrer' }).click()
const info = await poll(() => byField('vs-infos', 'titre', 'Info Blob'), 30000)
ok(!!info && /_mock-blob\/public\/vs\/gosco\//.test(info.image || ''), 'publication GOSCO : image enregistrée (magasin public)', JSON.stringify(info))
ok(info && (await fetch(info.image).then((r) => r.status)) === 200, 'l’image de la publication est lisible publiquement')
ok((await storageCalls(co)) === 0, 'aucun appel à Firebase Storage (Vie scolaire)')

/* ═════════════ F. Robustesse du serveur ═════════════ */
console.log('\n[F] Robustesse')
const rInv = await api(su, 'sign', { paths: [] }); ok(rInv.status === 400, 'liste vide : 400')
const rMeth = await su.evaluate(async () => (await fetch('/api/blob/upload')).status); ok(rMeth === 405, 'méthode GET sur /upload : 405', String(rMeth))
const rTok = await su.evaluate(async () => { const r = await fetch('/api/blob/sign', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer faux.jeton.invalide' }, body: JSON.stringify({ paths: ['albums/a/b.png'] }) }); return r.status })
ok(rTok === 401, 'jeton Firebase invalide : 401 (jamais traité comme visiteur)', String(rTok))
const rEvent = await api(su, 'upload', { type: 'blob.upload-completed', payload: { blob: { pathname: 'albums/a/b.png' } } }); ok(rEvent.status === 400, 'événement « upload-completed » non accepté', JSON.stringify(rEvent))
const noSecret = await su.evaluate(async () => { const r = await fetch('/api/blob/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paths: ['albums/a/b.png'] }) }); return await r.text() })
ok(!/BLOB_|token|vercel_blob_rw/i.test(noSecret), 'aucune réponse ne contient de jeton ou de nom de variable', noSecret.slice(0, 200))

const real = errors.filter((e) => !/auth\/(invalid|wrong|user-|too-many)|net::|Error loading (collection|config)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 4).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
