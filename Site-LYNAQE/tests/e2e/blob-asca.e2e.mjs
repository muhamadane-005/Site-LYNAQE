// Migration Firebase Storage → Vercel Blob — module ASCA : présentation (magasin public) et galerie de médias (magasin privé).
// Les VRAIES fonctions api/blob/* tournent dans le serveur de test (tests/e2e/lib/blob-mock.mjs) face au Firestore de l'ÉMULATEUR, avec les
// règles Firestore RÉELLES (aucun assouplissement : les adresses privées canoniques sont en https). Aucun accès à Vercel.
// Couvre : présentation (seul asca_contenu), média surveillant → validation → consentement → publication, lecture d'un visiteur
// uniquement si published + consentVerified + validated (revérifiés par le serveur), dépublication immédiate, vidéo, suppression,
// étanchéité des cycles, fichiers orphelins, aucun appel à Firebase Storage.
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, injectSession, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

const U = {
  su: await createAccount('su@sim.test', PW, 'superadmin', { nom: 'Super Admin SIM' }),
  contenu: await createAccount('contenu@sim.test', PW, 'asca_contenu', { nom: 'Superadmin ASCA SIM' }),
  admA: await createAccount('adma@sim.test', PW, 'asca', { nom: 'Admin ASCA SIM' }),
  survL: await createAccount('survl@sim.test', PW, 'asca', { nom: 'Surveillant lycée SIM' }),
  survC: await createAccount('survc@sim.test', PW, 'asca', { nom: 'Surveillant collège SIM' }),
  eleve: await createAccount('eleveasca@sim.test', PW, 'asca', { nom: 'Élève ASCA SIM' })
}
const ASCA = { admA: { role: 'admin_asca' }, survL: { role: 'surveillant', cycle: 'lycee' }, survC: { role: 'surveillant', cycle: 'college' }, eleve: { role: 'eleve', cycle: 'lycee', classeId: 'sim-2a', classeNom: 'SIM 2nde A' } }
for (const [k, v] of Object.entries(ASCA)) await db.collection('asca-users').doc(U[k]).set({ nom: k, email: k + '@sim.test', actif: true, simulation: true, cycle: null, ...v })
await db.collection('asca-classes').doc('sim-2a').set({ nom: 'SIM 2nde A', cycle: 'lycee', simulation: true })
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

const adminOp = (o) => fetch('http://localhost:8099/_mock-blob/_admin', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json())
const mockState = () => adminOp({ op: 'state' })
await adminOp({ op: 'reset' })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(hash = '', vp = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/permission|PERMISSION|insufficient|favicon|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)) })
  page.on('dialog', (d) => d.accept('Légende de test'))
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && typeof firebase !== 'undefined' && firebase.auth && window.UAuth && window.DB && window.ASCA && window.LynBlob, null, { timeout: 150000 }); await page.waitForTimeout(500)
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
    window.__storageCalls = 0; try { storage.ref = function () { window.__storageCalls++; throw new Error('Firebase Storage appelé') } } catch (e) { /* sans objet */ }
  })
  return page
}
/** Connexion simulée par jeton ; quelques essais car l'émulateur Auth répond parfois trop lentement sur une machine chargée. */
async function signIn(page, uid) { for (let i = 0; ; i++) { try { return await injectSession(page, uid) } catch (e) { if (i >= 3 || !/network-request-failed/.test(String(e && e.message))) throw e; await page.waitForTimeout(2500) } } }
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const poll = async (fn, ms = 45000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, 400)) } }
async function asca(who) {
  const page = await open('#/espace/asca/prive')
  if (!(await until(page, () => window.ASCA?.state?.booted, null, 150000))) throw new Error('ASCA non démarré : ' + JSON.stringify(await page.evaluate(() => ({ st: window.ASCA && ASCA.state, hash: location.hash, loader: document.getElementById('loader')?.className }))))
  await page.waitForSelector('#asca-login'); await signIn(page, U[who])
  await page.waitForSelector('.asca-shell, .asca-gate-card.denied', { timeout: 150000 }); return page
}
const nav = async (page, mod) => { await page.evaluate((m) => { document.querySelectorAll('.asca-mod-inner').forEach((e) => e.remove()); location.hash = '#/espace/asca/prive/' + m }, mod); await page.waitForSelector('.asca-mod-inner, .asca-gate-card.denied', { timeout: 60000 }); await page.waitForTimeout(400) }
const go = async (page, mod) => { if ((await page.evaluate(() => location.hash)).endsWith('/' + mod)) await nav(page, 'ambassador'); await nav(page, mod) }
const chip = (page, s, ms = 60000) => until(page, (t) => [...document.querySelectorAll('#asca-main .asca-st')].some((c) => c.textContent.trim() === t), s, ms)
const tileOf = (page, text) => page.locator('.asca-tile', { hasText: text })
const api = (page, name, body, anon = false) => page.evaluate(async ([n, b, a]) => {
  const h = { 'Content-Type': 'application/json' }; if (!a) h.Authorization = 'Bearer ' + await firebase.auth().currentUser.getIdToken()
  const r = await fetch('/api/blob/' + n, { method: 'POST', headers: h, body: JSON.stringify(b) }); let j = null; try { j = await r.json() } catch (e) { /* vide */ } return { status: r.status, json: j }
}, [name, body, anon])
const tryUpload = (page, path, name, type, b64) => page.evaluate(async ([p, n, t, b]) => {
  try { const f = new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], n, { type: t }); const r = await LynBlob.upload(f, p); return { ok: true, path: r.path } } catch (e) { return { ok: false, code: e.code, msg: e.message } }
}, [path, name, type, b64])
const mkJpeg = (page, w, h) => page.evaluate(async ([w, h]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#1a56db'); g.addColorStop(1, '#c9841a'); x.fillStyle = g; x.fillRect(0, 0, w, h)
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); const buf = new Uint8Array(await b.arrayBuffer()); let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
  return btoa(s)
}, [w, h])
const anonFile = (page, p) => page.evaluate(async (q) => { const r = await fetch('/api/blob/file?p=' + encodeURIComponent(q), { cache: 'no-store' }); return { status: r.status, type: r.headers.get('content-type') } }, p)

/* ═════════════ P. Présentation ASCA (magasin public) ═════════════ */
console.log('[P] Présentation ASCA — images dans le magasin public, réservées au rôle asca_contenu')
const ed = await open(); await ed.evaluate(() => setMode('admin')); await signIn(ed, U.contenu)
await until(ed, () => document.getElementById('adm-dash').style.display === 'block' && document.querySelectorAll('#sb-nav .sb-link').length > 0, null, 90000)
await ed.waitForTimeout(500); console.log('  menu :', (await ed.$$eval('#sb-nav .sb-link', (a) => a.map((x) => x.textContent.trim()))).join(' | '), '| role :', await ed.evaluate(() => (window.CURRENT_USER && CURRENT_USER.role) || document.getElementById('adm-role-chip')?.innerText)); await ed.click('.sb-link:has-text("Présentation")')
ok(await until(ed, () => !!window.APX && !APX.loading && !!document.getElementById('apx-titre'), null, 60000), 'le Superadministrateur ASCA ouvre l’éditeur de la présentation')
await hit(ed, '#apx-sec-0 [data-add="image"]')
const lastImg = '#apx-sec-0 .apx-bloc[data-type="image"] >> nth=-1'
await ed.locator(lastImg + ' >> input[type=file]').setInputFiles({ name: 'illustration.png', mimeType: 'image/png', buffer: PNG })
ok(await until(ed, () => { const l = [...document.querySelectorAll('#apx-sec-0 .apx-bloc[data-type="image"]')].pop(); return !!l && /_mock-blob\/public\/asca-presentation\//.test(l.querySelector('input[data-f="url"]').value) }, null, 60000), 'image envoyée : adresse du magasin PUBLIC enregistrée dans le champ')
const urlVal = await ed.locator(lastImg + ' >> input[data-f="url"]').inputValue()
ok((await fetch(urlVal).then((r) => r.status).catch(() => 0)) === 200, 'l’image de la présentation est lisible publiquement')
ok((await mockState()).files.every((f) => f.store === 'public' && f.path.startsWith('asca-presentation/')), 'fichier rangé dans asca-presentation/ du magasin public')
const rSu = await tryUpload(await (async () => { const p = await open(); await p.evaluate(() => setMode('admin')); await signIn(p, U.su); await p.waitForTimeout(1500); return p })(), 'asca-presentation/x/y.png', 'y.png', 'image/png', PNG.toString('base64'))
ok(!rSu.ok && rSu.code === 'blob/forbidden', 'un Super Admin ordinaire ne peut pas envoyer dans la présentation ASCA', JSON.stringify(rSu))
const pa = await asca('admA')
const rAd = await tryUpload(pa, 'asca-presentation/x/y.png', 'y.png', 'image/png', PNG.toString('base64'))
ok(!rAd.ok && rAd.code === 'blob/forbidden', 'un administrateur ASCA ne le peut pas non plus', JSON.stringify(rAd))
const rPdf = await tryUpload(ed, 'asca-presentation/x/y.pdf', 'y.pdf', 'application/pdf', Buffer.from('%PDF-1.4').toString('base64'))
ok(!rPdf.ok && rPdf.code === 'blob/refused', 'un PDF est refusé par le serveur', JSON.stringify(rPdf))
await adminOp({ op: 'reset' })

/* ═════════════ G. Galerie ASCA (magasin privé) ═════════════ */
console.log('\n[G] Galerie ASCA — téléversement, validation, consentement, publication, lecture publique')
const sl = await asca('survL')
await go(sl, 'gallery')
if (!(await until(sl, () => !!document.getElementById('f-atitle'), null, 20000))) throw new Error('galerie indisponible : ' + (await sl.evaluate(() => (document.getElementById('asca-main') || document.body).innerText)).replace(/\s+/g, ' ').slice(0, 400))
await sl.fill('#f-atitle', 'SIM Semaine propre'); await sl.click('#album-form button[type=submit]')
ok(await until(sl, () => [...document.querySelectorAll('#g-album option')].some((o) => o.textContent.includes('SIM Semaine propre')), null, 25000), 'création d’un album')
const big = Buffer.from(await mkJpeg(sl, 2800, 1900), 'base64')
await sl.selectOption('#f-album', { label: 'SIM Semaine propre' }); await sl.fill('#f-caption', 'SIM Hall nettoyé')
await sl.setInputFiles('#f-files', [{ name: 'Hall été.JPG', mimeType: 'image/jpeg', buffer: big }]); await sl.click('#up-form button[type=submit]')
ok(await until(sl, () => document.querySelectorAll('.asca-tile').length === 1, null, 90000), 'le fichier est envoyé et sa fiche créée')
const meta = await poll(async () => { const q = await db.collection('asca-media').where('cycle', '==', 'lycee').get(); if (q.empty) return null; const d = q.docs[0].data(); return { id: q.docs[0].id, url: d.url, path: d.storagePath, validated: d.validated, published: d.published, consent: d.consentVerified, type: d.type, cycle: d.cycle } })
if (!meta) throw new Error('fiche asca-media introuvable')
ok(/^asca-media\/lycee\/[A-Za-z0-9]+\/Hall-ete-[0-9a-f]{10}\.jpg$/.test(meta.path), 'chemin final sûr (suffixe aléatoire du serveur) : ' + meta.path)
ok(meta.url === 'https://www.lynaqekaffrine.com/api/blob/file?p=' + encodeURIComponent(meta.path), 'adresse enregistrée = adresse privée canonique (https, conforme aux règles Firestore)', meta.url)
ok(!meta.validated && !meta.published && !meta.consent, 'la fiche naît non validée, non publiée, sans consentement')
let st = await mockState()
ok(st.files.length === 1 && st.files[0].store === 'private' && st.files[0].path === meta.path, 'le fichier est dans le magasin PRIVÉ')
ok((await fetch('http://localhost:8099/_mock-blob/private/' + meta.path).then((r) => r.status)) === 401, 'le fichier privé n’a aucune adresse directe')
ok(await until(sl, () => { const i = document.querySelector('.asca-tile img'); return !!i && /\/_mock-blob\/get\?/.test(i.getAttribute('src') || '') }, null, 30000), 'la vignette du surveillant est servie par une adresse SIGNÉE')
await sl.setInputFiles('#f-files', [{ name: 'film.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(2048, 1) }]); await sl.click('#up-form button[type=submit]')
ok(await until(sl, () => document.querySelectorAll('.asca-tile').length === 2, null, 60000) && await sl.locator('.asca-tile video').count() === 1, 'une vidéo est envoyée et affichée avec un lecteur')
ok(await until(sl, () => { const v = document.querySelector('.asca-tile video'); return !!v && /\/_mock-blob\/get\?/.test(v.getAttribute('src') || v.currentSrc || '') }, null, 30000), 'le lecteur vidéo utilise une adresse signée')
const rPdf2 = await tryUpload(sl, 'asca-media/lycee/zz1/note.pdf', 'note.pdf', 'application/pdf', Buffer.from('%PDF-1.4').toString('base64'))
ok(!rPdf2.ok && rPdf2.code === 'blob/refused', 'un PDF est refusé', JSON.stringify(rPdf2))
const rCyc = await tryUpload(await asca('survC'), 'asca-media/lycee/zz2/p.jpg', 'p.jpg', 'image/jpeg', PNG.toString('base64'))
ok(!rCyc.ok && rCyc.code === 'blob/forbidden', 'le surveillant du collège n’envoie rien dans le dossier du lycée', JSON.stringify(rCyc))
const el = await asca('eleve')
const rEl = await tryUpload(el, 'asca-media/lycee/zz3/p.jpg', 'p.jpg', 'image/jpeg', PNG.toString('base64'))
ok(!rEl.ok && rEl.code === 'blob/forbidden', 'un élève n’envoie rien', JSON.stringify(rEl))
await go(el, 'gallery')
ok(await el.locator('.asca-tile').count() === 0, 'l’élève ne voit aucun média non validé')
const vis0 = await anonFile(sl, meta.path)
ok((await api(sl, 'sign', { paths: [meta.path] }, true)).status === 401 && (await fetch('http://localhost:8099/api/blob/file?p=' + encodeURIComponent(meta.path), { redirect: 'manual' })).status === 403 && vis0.status === 403, 'visiteur : média non publié → aucune adresse signée (/sign sans compte : 401 ; /file : 403)', JSON.stringify(vis0))

const adm = await asca('admA'); await go(adm, 'gallery')
await tileOf(adm, 'SIM Hall nettoyé').locator('[data-act="validate"]').click()
ok(await chip(adm, 'Validé · consentement à vérifier'), 'l’administrateur valide (consentement à vérifier)')
ok((await fetch('http://localhost:8099/api/blob/file?p=' + encodeURIComponent(meta.path), { redirect: 'manual' })).status === 403, 'visiteur : média validé mais non publié → 403')
await tileOf(adm, 'SIM Hall nettoyé').locator('[data-act="consent"]').click()
ok(await chip(adm, 'Validé · prêt à publier'), 'consentement vérifié')
await go(sl, 'gallery'); await tileOf(sl, 'SIM Hall nettoyé').locator('[data-act="publish"]').click()
ok(await chip(sl, 'Publié'), 'le surveillant publie')
const a1 = await anonFile(sl, meta.path)
ok(a1.status === 200 && /^image\//.test(a1.type || ''), 'visiteur : média publié → l’adresse stable /api/blob/file renvoie l’image (via une adresse signée de 5 minutes)', JSON.stringify(a1))
const a1s = await api(sl, 'sign', { paths: [meta.path] }, true)
ok(a1s.status === 401, 'visiteur : /api/blob/sign réservé aux comptes connectés (401), même pour un média publié', JSON.stringify(a1s))
const a1r = await fetch('http://localhost:8099/api/blob/file?p=' + encodeURIComponent(meta.path), { redirect: 'manual' })
const a1exp = Number(new URL(a1r.headers.get('location') || 'http://x/?exp=0').searchParams.get('exp'))
ok(a1r.status === 302 && a1exp - Date.now() <= 5 * 60 * 1000 + 2000 && a1r.headers.get('cache-control') === 'public, max-age=120, s-maxage=60', 'visiteur : redirection vers une adresse signée de 5 minutes au plus, partageable 60 s par le cache du CDN', a1r.status + ' | ' + a1r.headers.get('cache-control') + ' | exp ' + a1exp)
const pub = await open('#/espace/asca/public/galerie')
ok(await until(pub, () => document.querySelectorAll('.asca-gallery img').length === 1, null, 40000), 'espace public : le média publié apparaît')
ok(await pub.locator('.asca-gallery img').first().evaluate((i) => (i.getAttribute('src') || '').startsWith('/api/blob/file?p=')), 'l’image publique est appelée par l’adresse stable (jamais une adresse permanente du fichier)')
ok(await pub.locator('.asca-gallery img').first().evaluate((i) => new Promise((r) => { i.complete && i.naturalWidth ? r(true) : (i.onload = () => r(true), i.onerror = () => r(false)) })), 'l’image publique se charge réellement (redirection vers l’adresse signée)')
ok(!(await pub.evaluate(() => document.documentElement.innerHTML)).includes('_mock-blob/private/'), 'aucune adresse privée permanente dans la page publique')
/* dépublication : retrait immédiat côté serveur */
await go(adm, 'gallery'); await tileOf(adm, 'SIM Hall nettoyé').locator('[data-act="unpublish"]').click(); await chip(adm, 'Validé · prêt à publier')
ok((await anonFile(sl, meta.path)).status === 403, 'dépublication : le visiteur n’obtient plus rien (403)')
await go(sl, 'gallery'); await tileOf(sl, 'SIM Hall nettoyé').locator('[data-act="publish"]').click(); await chip(sl, 'Publié')
ok((await anonFile(sl, meta.path)).status === 200, 'republication : lisible de nouveau')
await go(adm, 'gallery'); await chip(adm, 'Publié'); await tileOf(adm, 'SIM Hall nettoyé').locator('[data-act="unvalidate"]').click()
const unv = await chip(adm, 'À valider'); let unvA = await anonFile(sl, meta.path)
for (let i = 0; i < 40 && unvA.status !== 403; i++) { await new Promise((r) => setTimeout(r, 500)); unvA = await anonFile(sl, meta.path) }   // l'écriture de l'administrateur peut ne pas encore avoir atteint le serveur Firestore
ok(unv, 'retirer la validation d’un média publié : statut « À valider »')
ok(unvA.status === 403, 'retirer la validation d’un média publié le dépublie : le visiteur n’a plus rien (403)', JSON.stringify(unvA) + ' ' + JSON.stringify((await db.collection('asca-media').doc(meta.id).get()).data()).slice(0, 300))
/* revérification côté serveur des TROIS conditions (même si la fiche était modifiée en contournant l’interface) */
const setDoc = (o) => db.collection('asca-media').doc(meta.id).update(o)
await setDoc({ published: true, validated: true, consentVerified: false }); ok((await anonFile(sl, meta.path)).status === 403, 'published + validated SANS consentement → refusé par le serveur')
await setDoc({ published: true, validated: false, consentVerified: true }); ok((await anonFile(sl, meta.path)).status === 403, 'published + consentement SANS validation → refusé par le serveur')
await setDoc({ published: false, validated: true, consentVerified: true }); ok((await anonFile(sl, meta.path)).status === 403, 'validé + consentement SANS publication → refusé par le serveur')
await setDoc({ published: true, validated: true, consentVerified: true }); ok((await anonFile(sl, meta.path)).status === 200, 'les trois conditions réunies → autorisé')
await setDoc({ storagePath: 'asca-media/lycee/' + meta.id + '/autre.jpg' }); ok((await anonFile(sl, meta.path)).status === 403, 'chemin différent de celui de la fiche → refusé')
await setDoc({ storagePath: meta.path })
const other = await anonFile(sl, 'asca-media/lycee/inconnu/x.jpg'); ok(other.status === 403, 'média sans fiche → refusé', JSON.stringify(other))
const alb = await anonFile(sl, 'albums/a/b.png'); ok(alb.status === 403, 'un album n’est jamais lisible par un visiteur', JSON.stringify(alb))
await setDoc({ published: false, validated: false, consentVerified: false })

/* ── suppression ── */
await go(sl, 'gallery')
const vidPath = (await poll(async () => { const q = await db.collection('asca-media').where('cycle', '==', 'lycee').where('type', '==', 'video').get(); return q.empty ? null : q.docs[0].data() })).storagePath
await tileOf(sl, 'film').locator('[data-act="del"]').click()
ok(await until(sl, () => document.querySelectorAll('.asca-tile').length === 1, null, 25000), 'le surveillant supprime un média non publié')
ok(await poll(async () => !(await mockState()).files.some((f) => f.path === vidPath)), 'le fichier a aussi été supprimé du magasin')
await setDoc({ published: true, validated: true, consentVerified: true })
const rDelPub = await api(sl, 'delete', { paths: [meta.path] })
ok(rDelPub.json.results[meta.path].error === 'forbidden' && (await mockState()).files.some((f) => f.path === meta.path), 'le surveillant ne peut pas supprimer un média publié (fichier intact)', JSON.stringify(rDelPub.json))
const rDelEl = await api(el, 'delete', { paths: [meta.path] }); ok(rDelEl.json.results[meta.path].error === 'forbidden', 'un élève ne supprime rien')
const rDelOther = await api(await asca('survC'), 'delete', { paths: [meta.path] }); ok(rDelOther.json.results[meta.path].error === 'forbidden', 'le surveillant du collège ne supprime pas un média du lycée')
await setDoc({ published: false, validated: false, consentVerified: false })

/* ── fichier orphelin (envoyé, fiche jamais créée) : nettoyage possible pendant 15 minutes seulement ── */
const orph2 = await tryUpload(sl, 'asca-media/lycee/orph1/o.png', 'o.png', 'image/png', PNG.toString('base64'))
ok(orph2.ok, 'envoi d’un fichier dont la fiche ne sera pas créée', JSON.stringify(orph2))
const sOrph = await api(sl, 'sign', { paths: [orph2.path] }); ok(sOrph.status === 200 && !!sOrph.json.results[orph2.path].url, 'surveillant : lecture d’un fichier de son cycle sans fiche, d’après son profil (storage.rules)', JSON.stringify(sOrph.json))
const sOrphEl = await api(el, 'sign', { paths: [orph2.path] }); ok(sOrphEl.status === 200 && sOrphEl.json.results[orph2.path].error === 'forbidden', 'élève : fichier sans fiche refusé', JSON.stringify(sOrphEl.json))
const rOrph = await api(sl, 'delete', { paths: [orph2.path] }); ok(rOrph.json.results[orph2.path].ok === true, 'orphelin tout juste envoyé : le surveillant peut le nettoyer', JSON.stringify(rOrph.json))
const orph3 = await tryUpload(sl, 'asca-media/lycee/orph2/o.png', 'o.png', 'image/png', PNG.toString('base64'))
await adminOp({ op: 'clock', ms: Date.now() + 16 * 60 * 1000 })
const rOrph3 = await api(sl, 'delete', { paths: [orph3.path] }); ok(rOrph3.json.results[orph3.path].error === 'forbidden', 'orphelin de plus de 15 minutes : suppression refusée au surveillant', JSON.stringify(rOrph3.json))
await adminOp({ op: 'clock', ms: null })
const rOrphAdm = await api(adm, 'delete', { paths: [orph3.path] }); ok(rOrphAdm.json.results[orph3.path].ok === true, 'l’administrateur ASCA nettoie ce fichier', JSON.stringify(rOrphAdm.json))
ok((await sl.evaluate(() => window.__storageCalls)) === 0, 'aucun appel à Firebase Storage (galerie)')

const real = errors.filter((e) => !/auth\/(invalid|wrong|user-|too-many)|net::|Error loading (collection|config)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 4).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
