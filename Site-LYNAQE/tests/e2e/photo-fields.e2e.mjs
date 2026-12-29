// Champs photo harmonisés de l'espace Super Admin : adresse (ligne 1) + choix d'un fichier (ligne 2), partout.
// Couvre : Paramètres du site (diapositive, logo de partenaire), Palmarès (photo de l'élève), Journal (couverture), et les 4 champs
// déjà harmonisés de la page Militaire (corps, valeurs, cérémonies, galerie) pour vérifier qu'ils ont exactement la même structure.
// Vérifie : structure/ordre/identifiants, saisie d'une adresse, fichier réellement téléversé dans Storage (émulateur), cohabitation
// des deux méthodes, validations, conservation des données existantes, affichage public, mobile, rôle administration.
// Émulateurs requis : auth, firestore, storage (ONLY=auth,firestore,storage). Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1&storage=firebase'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

const SA = { email: 'superadmin@sim.test', pin: '4821' }
await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

/* Données existantes à conserver (structures inchangées) */
const OLD_SLIDE = { img: 'assets/img/campus.jpg', icon: 'fas fa-star', label: 'Ancien badge', title: 'Ancienne diapositive', sub: 'Sous-titre' }
const OLD_PART = { name: 'Ancien partenaire', logo: 'assets/img/LOGO LYNAQE (1).png', url: '', description: '', actif: true }
await db.collection('config').doc('site').set({ nom: 'LYNAQE', slides: [OLD_SLIDE], partners: [OLD_PART], telephone: '+221 000' })
await db.collection('palmares').add({ nom: 'Élève Ancien', classe: 'T S2', concours: 'Concours général', matiere: 'SVT', distinction: 'Premier Prix', niveau: 'Niveau National', annee: '2024/2025', img: 'https://example.com/ancien.jpg', createdAt: new Date('2025-01-01') })
await db.collection('journal-numeros').add({ numero: '1', titre: 'Numéro ancien', date: 'Juin 2025', desc: 'd', pdfUrl: null, img: 'https://example.com/couv-ancienne.jpg', createdAt: new Date('2025-01-01') })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB && window.MIL, null, { timeout: 150000 }); await page.waitForTimeout(500)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important; animation: none !important; transition: none !important }' })
  return page
}
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
async function login(page, email, secret) {
  await page.evaluate(() => setMode('admin'))
  await page.fill('#al-user', email); await page.fill('#al-pass', secret); await hit(page, '#al-btn')
}
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const panel = async (page, label, field) => { await page.click(`.sb-link:has-text("${label}")`); await until(page, (f) => !!document.getElementById(f), field, 40000); await page.waitForTimeout(250) }
const poll = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, 400)) } }
const toastTxt = (page) => page.evaluate(() => document.getElementById('toast').textContent)
const getSite = async () => (await db.collection('config').doc('site').get()).data()
const byField = async (col, f, v) => { const s = await db.collection(col).where(f, '==', v).get(); return s.empty ? null : { id: s.docs[0].id, ...s.docs[0].data() } }

/* ───────── Connexion Super Admin ───────── */
console.log('[A] Super Admin — structure commune des champs photo')
const adm = await open(); await login(adm, SA.email, SA.pin); ok(await dashReady(adm), 'connexion du Super Admin', await adm.evaluate(() => (document.getElementById('al-err')?.innerText || '') + ' | mode=' + document.getElementById('adm-dash')?.style.display).catch(() => '') + ' ' + errors.slice(0, 5).join(' || '))

/* Structure d'un champ : même gabarit que les champs de la page Militaire (adresse en 1re ligne, fichier en 2e) */
const structure = (page, urlId, fileId) => page.evaluate(([u, f]) => {
  const url = document.getElementById(u), file = document.getElementById(f)
  if (!url || !file) return { found: false }
  const fg = url.closest('.pf-fg'), wrap = file.closest('.mila-file')
  const ru = url.getBoundingClientRect(), rf = file.getBoundingClientRect()
  return { found: true, sameGroup: !!fg && fg === file.closest('.pf-fg'), urlType: url.type, fileType: file.type, accept: file.accept, hasWrap: !!wrap,
    below: rf.top >= ru.bottom - 1, hint: !!fg.querySelector('.mila-hint'), label: !!fg.querySelector('label'), urlW: Math.round(ru.width), vis: ru.width > 0 && rf.width > 0 }
}, [urlId, fileId])
const FIELDS = [
  ['Paramètres du site', 'f-sl-img', 'f-sl-img-file', 'diapositive du slider'],
  ['Paramètres du site', 'f-pt-logo', 'f-pt-logo-file', 'logo de partenaire'],
  ['Palmarès', 'f-pimg', 'f-pimg-file', 'photo de l’élève (palmarès)'],
  ['Journal scolaire', 'f-jimg', 'f-jimg-file', 'couverture du journal'],
  ['Corps militaire', 'mila-c-photo', 'mila-c-photo-file', 'photo officielle (corps militaire)'],
  ['Traditions et valeurs', 'mila-image', 'mila-image-file', 'illustration (traditions et valeurs)'],
  ['Cérémonies militaires', 'mila-affiche', 'mila-affiche-file', 'affiche (cérémonies)'],
  ['Galerie militaire', 'mila-url', 'mila-url-file', 'photo (galerie militaire)']
]
const sig = {}
for (const [lbl, u, f, name] of FIELDS) {
  await panel(adm, lbl, u)
  const s = await structure(adm, u, f); sig[name] = s
  ok(s.found && s.sameGroup && s.urlType === 'text' && s.fileType === 'file' && s.hasWrap && s.below && s.hint && s.label && s.vis, `${name} : adresse en 1re ligne, fichier en 2e ligne, même gabarit`, JSON.stringify(s))
  ok(/image/.test(s.accept), `${name} : le sélecteur n’accepte que des images`, s.accept)
}
const sigs = Object.values(sig).map((s) => [s.sameGroup, s.urlType, s.fileType, s.hasWrap, s.below, s.hint, s.label].join('|'))
ok(new Set(sigs).size === 1, 'les 8 champs photo ont exactement la même structure')

/* ───────── B. Diapositive du slider ───────── */
console.log('\n[B] Paramètres du site — diapositive')
await panel(adm, 'Paramètres du site', 'f-sl-img')
await hit(adm, 'button:has-text("Ajouter la diapositive")')
ok((await toastTxt(adm)).includes('Image et titre obligatoires') && (await getSite()).slides.length === 1, 'sans image ni titre : refusé, rien n’est enregistré')
await adm.fill('#f-sl-title', 'Diapositive adresse'); await adm.fill('#f-sl-img', 'javascript:alert(1)'); await hit(adm, 'button:has-text("Ajouter la diapositive")')
ok(await until(adm, () => /doit commencer par https/.test(document.getElementById('toast').textContent)) && (await getSite()).slides.length === 1, 'adresse dangereuse (javascript:) refusée, rien n’est enregistré')
await adm.fill('#f-sl-img', 'assets/img/apercu.jpg'); await hit(adm, 'button:has-text("Ajouter la diapositive")')
let site = await poll(async () => { const s = await getSite(); return s.slides.length === 2 ? s : null })
ok(!!site && site.slides[1].img === 'assets/img/apercu.jpg' && site.slides[1].title === 'Diapositive adresse', 'saisie manuelle d’un chemin : diapositive enregistrée telle quelle', JSON.stringify(site?.slides))
ok(site && JSON.stringify(site.slides[0]) === JSON.stringify(OLD_SLIDE) && JSON.stringify(site.partners) === JSON.stringify([OLD_PART]) && site.telephone === '+221 000', 'l’ancienne diapositive, les partenaires et les coordonnées sont conservés intacts')
await adm.waitForTimeout(400)
await panel(adm, 'Paramètres du site', 'f-sl-img')
await adm.fill('#f-sl-title', 'Diapositive fichier'); await adm.setInputFiles('#f-sl-img-file', { name: 'ma diapo é.png', mimeType: 'image/png', buffer: PNG })
ok((await adm.evaluate(() => document.getElementById('f-sl-img-file').files[0].name)) === 'ma diapo é.png', 'le nom du fichier choisi est conservé dans le champ')
await hit(adm, 'button:has-text("Ajouter la diapositive")')
site = await poll(async () => { const s = await getSite(); return s.slides.length === 3 ? s : null })
const sl = site?.slides?.[2]
ok(!!sl && /^https?:\/\/.*militaire%2Fphotos%2F/.test(sl.img) && sl.title === 'Diapositive fichier', 'fichier choisi : téléversé dans Storage, adresse de téléchargement enregistrée dans le même champ « img »', JSON.stringify(sl))
ok(sl && (await fetch(sl.img).then((r) => r.status).catch(() => 0)) === 200, 'le fichier téléversé est lisible par tous (adresse publique)')
ok(site && Object.keys(sl).sort().join() === Object.keys(OLD_SLIDE).sort().join(), 'structure de la diapositive inchangée (mêmes champs qu’avant)', Object.keys(sl || {}).join())
ok(await adm.evaluate((u) => !!document.querySelector('#slider .slide .s-bg[data-bg], #slider .slide .s-bg') && [...document.querySelectorAll('#slider .s-bg')].some((e) => (e.getAttribute('data-bg') || e.style.backgroundImage || '').includes('militaire%2Fphotos')), sl?.img), 'la diapositive téléversée est affichée dans le slider public')
/* adresse ET fichier : le fichier l’emporte, sans conflit */
await panel(adm, 'Paramètres du site', 'f-sl-img')
await adm.fill('#f-sl-title', 'Diapositive les deux'); await adm.fill('#f-sl-img', 'assets/img/science.jpg'); await adm.setInputFiles('#f-sl-img-file', { name: 'x.png', mimeType: 'image/png', buffer: PNG })
await hit(adm, 'button:has-text("Ajouter la diapositive")')
site = await poll(async () => { const s = await getSite(); return s.slides.length === 4 ? s : null })
ok(!!site && /militaire%2Fphotos%2F/.test(site.slides[3].img), 'adresse ET fichier renseignés : le fichier choisi est utilisé, sans erreur ni doublon', JSON.stringify(site?.slides?.[3]))
/* le choix d’un fichier ne casse pas la saisie d’adresse : on peut le retirer puis saisir une adresse */
await panel(adm, 'Paramètres du site', 'f-sl-img')
await adm.setInputFiles('#f-sl-img-file', { name: 'y.png', mimeType: 'image/png', buffer: PNG }); await adm.setInputFiles('#f-sl-img-file', [])
await adm.fill('#f-sl-title', 'Diapositive retour adresse'); await adm.fill('#f-sl-img', 'https://example.com/photo.jpg'); await hit(adm, 'button:has-text("Ajouter la diapositive")')
site = await poll(async () => { const s = await getSite(); return s.slides.length === 5 ? s : null })
ok(!!site && site.slides[4].img === 'https://example.com/photo.jpg', 'fichier retiré puis adresse https saisie : l’adresse est bien enregistrée', JSON.stringify(site?.slides?.[4]))
/* fichier trop volumineux : refusé avec un message clair, rien d’enregistré */
await panel(adm, 'Paramètres du site', 'f-sl-img')
await adm.fill('#f-sl-title', 'Trop gros'); await adm.setInputFiles('#f-sl-img-file', { name: 'gros.png', mimeType: 'image/png', buffer: Buffer.alloc(9 * 1024 * 1024, 1) })
await hit(adm, 'button:has-text("Ajouter la diapositive")')
ok(await until(adm, () => /trop volumineux/.test(document.getElementById('toast').textContent), null, 20000) && (await getSite()).slides.length === 5, 'fichier trop volumineux : message clair, rien n’est enregistré')

/* ───────── C. Logo de partenaire ───────── */
console.log('\n[C] Paramètres du site — logo de partenaire')
await panel(adm, 'Paramètres du site', 'f-pt-logo')
await hit(adm, 'button:has-text("Ajouter le partenaire")')
ok((await toastTxt(adm)).includes('Nom et logo obligatoires') && (await getSite()).partners.length === 1, 'sans nom ni logo : refusé')
await adm.fill('#f-pt-name', 'Partenaire adresse'); await adm.fill('#f-pt-logo', 'https://example.com/logo.png'); await hit(adm, 'button:has-text("Ajouter le partenaire")')
site = await poll(async () => { const s = await getSite(); return s.partners.length === 2 ? s : null })
ok(!!site && site.partners[1].logo === 'https://example.com/logo.png' && site.partners[1].actif === true, 'logo saisi par adresse : enregistré', JSON.stringify(site?.partners?.[1]))
ok(site && JSON.stringify(site.partners[0]) === JSON.stringify(OLD_PART) && site.slides.length === 5, 'ancien partenaire et diapositives conservés')
await adm.waitForTimeout(400); await panel(adm, 'Paramètres du site', 'f-pt-logo')
await adm.fill('#f-pt-name', 'Partenaire fichier'); await adm.setInputFiles('#f-pt-logo-file', { name: 'logo.png', mimeType: 'image/png', buffer: PNG }); await hit(adm, 'button:has-text("Ajouter le partenaire")')
site = await poll(async () => { const s = await getSite(); return s.partners.length === 3 ? s : null })
const pt = site?.partners?.[2]
ok(!!pt && /militaire%2Fphotos%2F/.test(pt.logo) && (await fetch(pt.logo).then((r) => r.status).catch(() => 0)) === 200, 'logo choisi dans un fichier : téléversé, adresse enregistrée dans « logo » et lisible', JSON.stringify(pt))
ok(await adm.evaluate((l) => [...document.querySelectorAll('#partners-track img')].some((i) => i.src === l), pt?.logo), 'le logo téléversé est affiché dans le bandeau des partenaires')

/* ───────── D. Palmarès ───────── */
console.log('\n[D] Palmarès — photo de l’élève')
await panel(adm, 'Palmarès', 'f-pimg')
const opts = await adm.evaluate(() => [...document.querySelectorAll('#f-pdist option')].map((o) => o.textContent))
ok(opts.includes('Premier accessit') && opts.includes('Deuxième accessit') && !opts.some((o) => /accessite/.test(o)), 'liste des distinctions : « Premier accessit » et « Deuxième accessit »')
await adm.fill('#f-pnom', 'Élève Sans Photo'); await hit(adm, 'button:has-text("Ajouter au palmarès")')
let pa = await poll(() => byField('palmares', 'nom', 'Élève Sans Photo'))
ok(!!pa && pa.img === null && pa.distinction === 'Premier Prix', 'photo facultative : sans photo, enregistré avec img = null comme avant', JSON.stringify(pa))
await adm.waitForTimeout(400); await panel(adm, 'Palmarès', 'f-pimg')
await adm.fill('#f-pnom', 'Élève Adresse'); await adm.fill('#f-pimg', 'https://example.com/eleve.jpg'); await hit(adm, 'button:has-text("Ajouter au palmarès")')
pa = await poll(() => byField('palmares', 'nom', 'Élève Adresse'))
ok(!!pa && pa.img === 'https://example.com/eleve.jpg', 'photo saisie par adresse : enregistrée', JSON.stringify(pa))
await adm.waitForTimeout(400); await panel(adm, 'Palmarès', 'f-pimg')
await adm.fill('#f-pnom', 'Élève Fichier'); await adm.selectOption('#f-pdist', 'Premier accessit'); await adm.setInputFiles('#f-pimg-file', { name: 'eleve.png', mimeType: 'image/png', buffer: PNG }); await hit(adm, 'button:has-text("Ajouter au palmarès")')
pa = await poll(() => byField('palmares', 'nom', 'Élève Fichier'))
ok(!!pa && /militaire%2Fphotos%2F/.test(pa.img) && pa.distinction === 'Premier accessit' && (await fetch(pa.img).then((r) => r.status).catch(() => 0)) === 200, 'photo choisie dans un fichier : téléversée, adresse enregistrée dans « img »', JSON.stringify(pa))
ok(pa && Object.keys(pa).sort().join() === 'annee,classe,concours,createdAt,distinction,id,img,matiere,niveau,nom'.split(',').sort().join(), 'structure du document inchangée', Object.keys(pa || {}).join())
const old = await byField('palmares', 'nom', 'Élève Ancien')
ok(old?.img === 'https://example.com/ancien.jpg', 'la photo d’une ancienne distinction est conservée')
const palmSrc = await adm.evaluate(() => ({ imgs: [...document.querySelectorAll('.palm-card-photo img')].map((i) => i.src), n: document.querySelectorAll('#palmares-pub .palm-card').length, db: DB.palmares.map((p) => p.nom + '|' + (p.img || '').slice(0, 40)) }))
ok(palmSrc.imgs.includes(pa?.img) && palmSrc.imgs.includes('https://example.com/ancien.jpg'), 'la page publique Palmarès affiche la photo téléversée et l’ancienne photo', JSON.stringify(palmSrc))
await adm.fill('#f-pnom', 'Élève Adresse Mauvaise'); await adm.fill('#f-pimg', 'data:text/html,x'); await hit(adm, 'button:has-text("Ajouter au palmarès")')
ok(await until(adm, () => /doit commencer par https/.test(document.getElementById('toast').textContent)) && !(await byField('palmares', 'nom', 'Élève Adresse Mauvaise')), 'adresse dangereuse (data:) refusée')

/* ───────── E. Journal ───────── */
console.log('\n[E] Journal scolaire — image de couverture')
await panel(adm, 'Journal scolaire', 'f-jimg')
await adm.fill('#f-jtit', 'Numéro adresse'); await adm.fill('#f-jimg', 'assets/img/campus.jpg'); await hit(adm, 'button:has-text("Publier ce numéro")')
let jn = await poll(() => byField('journal-numeros', 'titre', 'Numéro adresse'))
ok(!!jn && jn.img === 'assets/img/campus.jpg', 'couverture saisie par adresse : enregistrée', JSON.stringify(jn))
await adm.waitForTimeout(400); await panel(adm, 'Journal scolaire', 'f-jimg')
await adm.fill('#f-jtit', 'Numéro fichier'); await adm.setInputFiles('#f-jimg-file', { name: 'couv.png', mimeType: 'image/png', buffer: PNG }); await hit(adm, 'button:has-text("Publier ce numéro")')
jn = await poll(() => byField('journal-numeros', 'titre', 'Numéro fichier'))
ok(!!jn && /militaire%2Fphotos%2F/.test(jn.img) && (await fetch(jn.img).then((r) => r.status).catch(() => 0)) === 200, 'couverture choisie dans un fichier : téléversée et lisible', JSON.stringify(jn))
await adm.waitForTimeout(400); await panel(adm, 'Journal scolaire', 'f-jimg')
await adm.fill('#f-jtit', 'Numéro sans image'); await hit(adm, 'button:has-text("Publier ce numéro")')
jn = await poll(() => byField('journal-numeros', 'titre', 'Numéro sans image'))
ok(!!jn && jn.img === null && jn.pdfUrl === null, 'couverture facultative : sans image, img = null comme avant', JSON.stringify(jn))
ok((await byField('journal-numeros', 'titre', 'Numéro ancien'))?.img === 'https://example.com/couv-ancienne.jpg', 'la couverture d’un ancien numéro est conservée')
ok(await adm.evaluate((u) => [...document.querySelectorAll('#page-journal img, #journal-grid img, .jn-card img, img')].some((i) => i.src === u), (await byField('journal-numeros', 'titre', 'Numéro fichier'))?.img), 'la page publique Journal affiche la couverture téléversée')

/* ───────── F. Les champs militaires (déjà harmonisés) restent fonctionnels ───────── */
console.log('\n[F] Page Militaire — champ photo toujours fonctionnel')
await panel(adm, 'Galerie militaire', 'mila-url')
await adm.fill('#mila-legende', 'Photo harmonisation'); await adm.setInputFiles('#mila-url-file', { name: 'g.png', mimeType: 'image/png', buffer: PNG }); await hit(adm, 'button.btn-kaki.mila-save')
const gp = await poll(() => byField('militaire-photos', 'legende', 'Photo harmonisation'))
ok(!!gp && /^militaire\/photos\//.test(gp.storagePath) && gp.publie === true, 'galerie militaire : téléversement inchangé', JSON.stringify(gp))

/* ───────── G. Mobile ───────── */
console.log('\n[G] Mobile (390 px) et tablette (768 px)')
for (const vp of [{ width: 390, height: 800 }, { width: 768, height: 900 }]) {
  const m = await open(vp); await login(m, SA.email, SA.pin); ok(await dashReady(m), `${vp.width} px — connexion du Super Admin`)
  await m.evaluate(() => { const s = document.getElementById('sidebar') || document.querySelector('.adm-sb'); if (s) s.classList.add('open') })
  for (const [lbl, u, f, name] of FIELDS.slice(0, 4)) {
    await m.evaluate((l) => { [...document.querySelectorAll('.sb-link')].find((e) => e.textContent.includes(l)).click() }, lbl); await until(m, (id) => !!document.getElementById(id), u, 40000); await m.waitForTimeout(250)
    const r = await m.evaluate(([a, b]) => { const x = document.getElementById(a).getBoundingClientRect(), y = document.getElementById(b).getBoundingClientRect(), W = window.innerWidth
      return { inside: x.left >= 0 && x.right <= W + 1 && y.left >= 0 && y.right <= W + 1, below: y.top >= x.bottom - 1, noScroll: document.documentElement.scrollWidth <= W + 1, w: Math.round(x.width) } }, [u, f])
    ok(r.inside && r.below && r.noScroll && r.w > 150, `${vp.width} px — ${name} : champs visibles, adresse puis fichier, sans débordement`, JSON.stringify(r))
  }
  await m.screenshot({ path: 'shots/photo-fields-' + vp.width + '.png' }).catch(() => {})
  await m.context().close()
}

/* ───────── H. Rôle administration ───────── */
console.log('\n[H] Rôle administration')
const ad = await open(); await login(ad, 'administration@sim.test', PW); ok(await dashReady(ad), 'connexion du rôle administration')
await panel(ad, 'Palmarès', 'f-pimg')
ok((await structure(ad, 'f-pimg', 'f-pimg-file')).sameGroup, 'le rôle administration voit le même champ photo')
await ad.fill('#f-pnom', 'Élève Administration'); await ad.setInputFiles('#f-pimg-file', { name: 'a.png', mimeType: 'image/png', buffer: PNG }); await hit(ad, 'button:has-text("Ajouter au palmarès")')
const pad = await poll(() => byField('palmares', 'nom', 'Élève Administration'))
ok(!!pad && /militaire%2Fphotos%2F/.test(pad.img), 'le rôle administration peut téléverser une photo (mêmes droits Storage qu’avant)', JSON.stringify(pad))

/* ───────── I. Sans Storage : message clair, rien n’est enregistré ───────── */
console.log('\n[I] Téléversement refusé par Storage')
const un = await open(); await login(un, SA.email, SA.pin); ok(await dashReady(un), 'connexion du Super Admin (essai Storage refusé)')
await panel(un, 'Palmarès', 'f-pimg')
await un.evaluate(() => { window.__realPut = firebase.storage.Reference.prototype.put; firebase.storage.Reference.prototype.put = function () { return Promise.reject({ code: 'storage/unauthorized' }) } })
await un.fill('#f-pnom', 'Élève Storage Refusé'); await un.setInputFiles('#f-pimg-file', { name: 'z.png', mimeType: 'image/png', buffer: PNG }); await hit(un, 'button:has-text("Ajouter au palmarès")')
ok(await until(un, () => /droits insuffisants|stockage/i.test(document.getElementById('toast').textContent), null, 20000), 'Storage refuse : message clair affiché')
await un.waitForTimeout(800)
ok(!(await byField('palmares', 'nom', 'Élève Storage Refusé')), 'rien n’est enregistré quand le téléversement échoue')
ok(await un.evaluate(() => !!document.getElementById('f-pimg') && document.getElementById('f-pnom').value === 'Élève Storage Refusé'), 'le formulaire reste ouvert avec les données saisies (l’administrateur peut saisir une adresse à la place)')
await un.fill('#f-pimg', 'https://example.com/secours.jpg'); await un.setInputFiles('#f-pimg-file', []); await hit(un, 'button:has-text("Ajouter au palmarès")')
const sec = await poll(() => byField('palmares', 'nom', 'Élève Storage Refusé'))
ok(!!sec && sec.img === 'https://example.com/secours.jpg', 'repli : la saisie d’une adresse fonctionne ensuite', JSON.stringify(sec))

const real = errors.filter((e) => !/permission|insufficient|net::|favicon|Failed to load resource|auth\/(invalid|wrong|user-|too-many)|storage\//i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 3).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
