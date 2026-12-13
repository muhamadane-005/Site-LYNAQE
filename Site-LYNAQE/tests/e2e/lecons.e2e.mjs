// Leçons de vie — « Gestion des Leçons de vie » (Super Admin) et page publique en cartes horizontales empilées.
// Vérifie : accès au panneau, validations, création / modification / suppression réelles dans Firestore (émulateur), date de publication
// (leçon future invisible sur le site), classement par thème, cartes verticales, champs du présentateur, lien YouTube présent / absent,
// export du texte (vrai téléchargement), mobile, anciennes leçons conservées, protection contre les écritures non autorisées, XSS.
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { admin, createAccount, injectSession, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

const ymd = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) }
const SA = { email: 'superadmin@sim.test', pin: '4821' }
await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
const eleUid = await createAccount('eleve@sim.test', PW, 'eleve', { nom: 'Élève SIM' })
const TS = (d) => new Date(Date.now() - d * 86400000)
const shotPath = (n) => fileURLToPath(new URL('./shots/' + n, import.meta.url))

/* ───────── Données : anciennes leçons (structure historique) + nouvelles + une leçon programmée + une leçon piégée ───────── */
const old1 = await db.collection('lecons').add({ date: 'Lundi 28 avril 2025', theme: 'Solidarité', titre: 'ANCIENNE Leçon sans vidéo', eleve: 'Moussa FALL', classe: '3e A', extrait: 'Résumé de l’ancienne leçon : on aide son voisin.', video: false, videoUrl: '', createdAt: TS(300) })
const old2 = await db.collection('lecons').add({ date: 'Lundi 5 mai 2025', theme: 'Discipline', titre: 'ANCIENNE Leçon avec vidéo', eleve: 'Fatou NDIAYE', classe: '2nde 1', extrait: 'Résumé avec vidéo.', video: true, videoUrl: 'https://vimeo.com/123456', createdAt: TS(290) })
const mk = (o) => ({ video: false, videoUrl: '', createdAt: TS(5), updatedAt: TS(5), ...o })
const pubYt = await db.collection('lecons').add(mk({ theme: 'Respect', titre: 'NOUVELLE Respect avec YouTube', eleve: 'Awa DIOP', matricule: 'LYN-2026-0042', classe: 'Terminale S2', datePub: ymd(-3), date: 'x',
  contenu: '<p>PREMIER-PARAGRAPHE-SECRET du texte intégral.</p><p>SECOND-PARAGRAPHE avec <strong>gras</strong>.</p><ul><li>Point un</li><li>Point deux</li></ul><ol><li>Étape A</li><li>Étape B</li></ol>', extrait: 'PREMIER-PARAGRAPHE-SECRET', video: true, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }))
await db.collection('lecons').add(mk({ theme: 'Citoyenneté', titre: 'NOUVELLE Citoyenneté sans vidéo', eleve: 'Ibrahima SECK', matricule: 'LYN-2026-0007', classe: '1ère L', datePub: ymd(-1), contenu: '<p>Texte citoyen complet.</p>', extrait: 'Texte citoyen complet.' }))
await db.collection('lecons').add(mk({ theme: 'Résilience', titre: 'FUTURE Leçon programmée', eleve: 'Khady BA', matricule: 'LYN-2026-0099', classe: 'Seconde 3', datePub: ymd(20), contenu: '<p>Contenu futur.</p>', extrait: 'Contenu futur.' }))
const xss = await db.collection('lecons').add(mk({ theme: 'Respect', titre: '<img src=x onerror="window.__xss=1">Piégée', eleve: '<b>Hacker</b>', matricule: 'M<script>window.__xss=2</script>', classe: '1ère', datePub: ymd(-2),
  contenu: '<p onclick="window.__xss=3">Texte <script>window.__xss=4</script>ok<img src=x onerror="window.__xss=5"></p><iframe src="javascript:window.__xss=6"></iframe>', extrait: 'Texte ok' }))
const NB_PUBLIC = 5   // 2 anciennes + 2 nouvelles + 1 piégée ; la programmée est exclue

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB && typeof renderLecons === 'function', null, { timeout: 150000 }); await page.waitForTimeout(500)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important; animation: none !important; transition: none !important } .reveal { opacity: 1 !important; transform: none !important }' })
  return page
}
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
async function login(page, email, secret) { await page.evaluate(() => setMode('admin')); await page.fill('#al-user', email); await page.fill('#al-pass', secret); await hit(page, '#al-btn') }
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const fsFind = async (title) => { for (let i = 0; i < 40; i++) { const s = await db.collection('lecons').where('titre', '==', title).get(); if (!s.empty) return { id: s.docs[0].id, ...s.docs[0].data() }; await new Promise((r) => setTimeout(r, 400)) } return null }
const gotoLecon = async (page) => { await page.evaluate(() => showPage('lecon')); await until(page, () => document.querySelectorAll('#lecon-pub .lvc, #lecon-pub .empty').length > 0); await page.waitForTimeout(200) }
const cards = (page) => page.locator('#lecon-pub .lvc')
const cardText = (page, t) => page.locator('#lecon-pub .lvc', { hasText: t }).first().innerText()
const rowsOf = (page) => page.locator('#lec-list-wrap tbody tr')
const openLecons = async (page) => { await page.click('.sb-link:has-text("Gestion des Leçons de vie")'); await until(page, () => !!document.getElementById('lec-list-wrap')); await until(page, () => document.querySelectorAll('#lec-list-wrap tbody tr').length >= 6, null, 30000) }

/* ═════════════ A. Page publique ═════════════ */
console.log('\n[A] Page publique — cartes horizontales empilées')
const pub = await open(); await gotoLecon(pub)
ok(await cards(pub).count() === NB_PUBLIC, `${NB_PUBLIC} leçons publiées affichées (anciennes comprises), la leçon programmée est exclue`, String(await cards(pub).count()))
ok(!(await pub.locator('#lecon-pub').innerText()).includes('FUTURE Leçon programmée'), 'la leçon à date de publication future n’apparaît pas')
ok(await pub.locator('#lecon-pub').innerText().then((t) => t.includes('ANCIENNE Leçon sans vidéo') && t.includes('ANCIENNE Leçon avec vidéo')), 'anciennes leçons (sans datePub) toujours visibles')
const geo = await pub.evaluate(() => [...document.querySelectorAll('#lecon-pub .lvc')].map((c) => { const r = c.getBoundingClientRect(); return { x: Math.round(r.left), y: r.top + scrollY, w: Math.round(r.width), h: Math.round(r.height), disp: getComputedStyle(c).display } }))
ok(geo.every((g) => g.x === geo[0].x && Math.abs(g.w - geo[0].w) <= 1), 'cartes alignées à gauche et de même largeur (empilées verticalement)')
ok(geo.every((g, i) => i === 0 || g.y > geo[i - 1].y + geo[i - 1].h - 1), 'chaque carte est sous la précédente (aucune côte à côte)')
ok(geo.every((g) => g.w > g.h * 2.2 && g.disp === 'grid'), 'cartes larges et horizontales (largeur > 2,2 × hauteur)', JSON.stringify(geo[0]))
ok(await pub.evaluate(() => getComputedStyle(document.getElementById('lecon-pub')).flexDirection) === 'column', 'conteneur en colonne')
const t1 = await cardText(pub, 'NOUVELLE Respect avec YouTube')
ok(/Respect/.test(t1) && t1.includes('NOUVELLE Respect avec YouTube') && t1.includes('Awa DIOP') && t1.includes('LYN-2026-0042') && t1.includes('Terminale S2'), 'carte : thème, titre, nom et prénom, matricule, classe', t1)
ok(!t1.includes('PREMIER-PARAGRAPHE') && !t1.includes('SECOND-PARAGRAPHE'), 'le texte intégral n’est pas affiché sur la carte')
ok(!/lire la suite|pdf/i.test(await pub.locator('#lecon-pub').innerText()) && await pub.locator('#lecon-pub button:has-text("PDF"), #lecon-pub a:has-text("PDF")').count() === 0, 'ni « Lire la suite » ni bouton PDF')
ok((await pub.locator('#lecon-pub .lvc', { hasText: 'NOUVELLE Respect avec YouTube' }).locator('button').allInnerTexts()).join('|').trim() === 'Exporter le texte', 'bouton « Exporter le texte » présent')
const yt = pub.locator('#lecon-pub .lvc', { hasText: 'NOUVELLE Respect avec YouTube' }).locator('a.lvc-yt')
ok(await yt.count() === 1 && (await yt.getAttribute('href')) === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' && (await yt.getAttribute('target')) === '_blank' && /noopener/.test(await yt.getAttribute('rel')), 'lien YouTube affiché (nouvel onglet, noopener)')
const noYt = pub.locator('#lecon-pub .lvc', { hasText: 'NOUVELLE Citoyenneté sans vidéo' })
ok(await noYt.locator('a, iframe, video, .lvc-yt').count() === 0, 'sans lien : aucun bloc vidéo, aucun lien')
ok(await noYt.locator('button:disabled').count() === 0 && await noYt.locator('button').count() === 1, 'sans lien : un seul bouton (export), rien de désactivé')
const oldCard = pub.locator('#lecon-pub .lvc', { hasText: 'ANCIENNE Leçon sans vidéo' })
ok((await oldCard.innerText()).includes('Moussa FALL') && (await oldCard.innerText()).includes('3e A') && !/Matricule/.test(await oldCard.innerText()), 'ancienne leçon : nom et classe, pas de matricule vide affiché')
ok(await pub.locator('#lecon-pub .lvc', { hasText: 'ANCIENNE Leçon avec vidéo' }).locator('a.lvc-yt').count() === 1, 'ancienne leçon avec lien vidéo : lien conservé')

console.log('\n[B] Classement par thème')
const nTheme = async (t) => { await pub.locator(`#page-lecon .fbtn:has-text("${t}")`).click(); await pub.waitForTimeout(150); return pub.locator('#lecon-pub .lvc').evaluateAll((cs) => cs.map((c) => c.querySelector('.lvc-theme').textContent)) }
const rsp = await nTheme('Respect'); ok(rsp.length === 2 && rsp.every((x) => x === 'Respect'), 'filtre Respect : 2 leçons du thème', rsp.join())
const sol = await nTheme('Solidarité'); ok(sol.length === 1 && sol[0] === 'Solidarité', 'filtre Solidarité : ancienne leçon')
const rsl = await nTheme('Résilience'); ok(rsl.length === 0 && (await pub.locator('#lecon-pub .empty').count()) === 1, 'filtre Résilience : la leçon programmée n’apparaît pas, message « aucune leçon »')
await nTheme('Toutes'); ok(await cards(pub).count() === NB_PUBLIC, 'filtre Toutes : retour à la liste complète')
const themesBtn = (await pub.locator('#page-lecon .filters .fbtn').allInnerTexts()).join('|')
ok(themesBtn === 'Toutes|Citoyenneté|Respect|Résilience|Solidarité|Discipline', 'liste de thèmes existante réutilisée sans doublon', themesBtn)

console.log('\n[C] Export du texte (vrai téléchargement)')
const dl = async (title) => { const [d] = await Promise.all([pub.waitForEvent('download', { timeout: 20000 }), pub.locator('#lecon-pub .lvc', { hasText: title }).locator('button:has-text("Exporter le texte")').click()]); const p = await d.path(); return { name: d.suggestedFilename(), raw: fs.readFileSync(p) } }
const e1 = await dl('NOUVELLE Respect avec YouTube'); const s1 = e1.raw.toString('utf8')
ok(/^Lecon-de-vie_.+\.txt$/.test(e1.name) && e1.raw.length > 100 && e1.raw[0] === 0xEF && e1.raw[1] === 0xBB, 'fichier .txt UTF-8 téléchargé', e1.name)
ok(s1.includes('NOUVELLE Respect avec YouTube') && s1.includes('Thème : Respect') && s1.includes('Awa DIOP') && s1.includes('LYN-2026-0042') && s1.includes('Terminale S2'), 'export : titre, thème, présentateur, matricule, classe')
ok(/PREMIER-PARAGRAPHE-SECRET du texte intégral\.\r\n\r\nSECOND-PARAGRAPHE avec gras\./.test(s1), 'paragraphes séparés par une ligne vide, balises retirées')
ok(/• Point un\r\n• Point deux/.test(s1) && /1\. Étape A\r\n2\. Étape B/.test(s1), 'listes à puces et numérotées conservées')
const e2 = await dl('ANCIENNE Leçon sans vidéo'); ok(e2.raw.toString('utf8').includes('Résumé de l’ancienne leçon') && e2.raw.toString('utf8').includes('Moussa FALL'), 'ancienne leçon : export du résumé existant')
const e3 = await dl('Piégée'); const s3 = e3.raw.toString('utf8')
const body3 = s3.slice(s3.indexOf('Classe :'))
ok(!/<script|<iframe|onclick|__xss=[3-6]/i.test(body3) && /Texte ok/.test(body3) && !/<img[^>]*onerror/.test(body3.replace(/^.*\n/, '')), 'export de la leçon piégée : le corps ne contient ni HTML ni script', body3)

console.log('\n[D] Sécurité d’affichage (XSS)')
ok(await pub.evaluate(() => !window.__xss), 'aucun script exécuté depuis les titres, noms ou contenus')
ok((await cardText(pub, 'Piégée')).includes('<img src=x') && await pub.locator('#lecon-pub img[onerror]').count() === 0, 'le titre piégé est affiché comme texte')
ok(await pub.evaluate(() => leconSanitize('<p onclick="x()">A<script>1</script><a href="javascript:1">l</a><iframe></iframe><b>g</b><style>p{}</style></p>') === '<p>Al<strong>g</strong></p>'), 'assainisseur : liste blanche de balises, aucun attribut')
ok(await pub.evaluate(() => [['https://youtu.be/dQw4w9WgXcQ', 1], ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 1], ['https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=5', 1], ['youtube.com/embed/dQw4w9WgXcQ', 1], ['https://example.com/watch?v=dQw4w9WgXcQ', 0], ['javascript:alert(1)', 0], ['https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 0], ['https://www.youtube.com/watch?v=court', 0]].every(([u, v]) => !!leconYoutube(u) === !!v)), 'reconnaissance des liens YouTube (youtu.be, shorts, mobile, embed) et rejet des autres adresses')
await pub.screenshot({ path: shotPath('lecons-bureau.png') }).catch(() => {})

console.log('\n[E] Mobile (390 px)')
const mob = await open({ width: 390, height: 800 }); await gotoLecon(mob)
ok(await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'aucun défilement horizontal')
const mg = await mob.evaluate(() => [...document.querySelectorAll('#lecon-pub .lvc')].map((c) => { const r = c.getBoundingClientRect(); const b = [...c.querySelectorAll('.lvc-btn')].map((x) => x.getBoundingClientRect()); return { cols: getComputedStyle(c).gridTemplateColumns.trim().split(/\s+/).length, inside: r.left >= 0 && r.right <= innerWidth + 1, btnsInside: b.every((x) => x.right <= r.right + 1 && x.height >= 40) } }))
ok(mg.length === NB_PUBLIC && mg.every((g) => g.cols === 1 && g.inside && g.btnsInside), 'cartes en une colonne, boutons dans la carte et assez grands pour le doigt', JSON.stringify(mg[0]))
await mob.screenshot({ path: shotPath('lecons-mobile.png') }).catch(() => {})
await mob.context().close()

/* ═════════════ F. Panneau Super Admin ═════════════ */
console.log('\n[F] Super Admin — accès au panneau')
const adm = await open(); await login(adm, SA.email, SA.pin); ok(await dashReady(adm), 'connexion du Super Admin')
ok((await adm.locator('.sb-link').allInnerTexts()).join('|').includes('Gestion des Leçons de vie'), 'le panneau « Gestion des Leçons de vie » est dans le menu du Super Admin')
await openLecons(adm)
ok((await adm.locator('#adm-main .p-title').first().innerText()) === 'Gestion des Leçons de vie', 'titre du panneau')
ok(await rowsOf(adm).count() === 6, '6 leçons listées (anciennes, nouvelles et programmée)', String(await rowsOf(adm).count()))
const stat = await adm.evaluate(() => [document.getElementById('lec-n-all').textContent, document.getElementById('lec-n-pub').textContent, document.getElementById('lec-n-prog').textContent])
ok(stat.join() === '6,5,1', 'compteurs : 6 leçons, 5 publiées, 1 programmée', stat.join())
ok(await adm.locator('tr[data-status="prog"]').count() === 1 && (await adm.locator('tr[data-status="prog"]').innerText()).includes('FUTURE Leçon programmée') && (await adm.locator('tr[data-status="prog"]').innerText()).includes('Programmée'), 'statut « Programmée » pour la leçon à date future')
ok(await adm.locator('tr[data-status="pub"]').count() === 5, 'statut « Publiée » pour les 5 autres')
await adm.selectOption('#lec-f-status', 'prog'); ok(await rowsOf(adm).count() === 1, 'filtre statut : programmées')
await adm.selectOption('#lec-f-status', ''); await adm.selectOption('#lec-f-theme', 'Respect'); ok(await rowsOf(adm).count() === 2, 'filtre thème : Respect (2)')
await adm.selectOption('#lec-f-theme', ''); await adm.fill('#lec-f-q', 'LYN-2026-0099'); ok(await rowsOf(adm).count() === 1, 'recherche par matricule')
await adm.fill('#lec-f-q', '')
const chip = await adm.locator('.lec-chip[data-theme="Résilience"]').innerText()
ok(chip.includes('0 publiée(s)') && chip.includes('1 programmée(s)'), 'récapitulatif par thème : publiées / programmées', chip)
await adm.locator('tr', { hasText: 'NOUVELLE Respect avec YouTube' }).locator('.lec-b-view').click()
ok(await until(adm, () => /PREMIER-PARAGRAPHE-SECRET/.test(document.getElementById('lec-prev')?.innerText || '')) && await adm.locator('#lec-prev ul li').count() === 2, 'aperçu : texte intégral avec liste')
await adm.locator('#adm-main button:has-text("Retour à la liste")').click()
await adm.screenshot({ path: shotPath('lecons-admin-liste.png') }).catch(() => {})

console.log('\n[G] Création — validations')
await adm.click('#lec-new'); await until(adm, () => !!document.getElementById('lec-form'))
const before = (await db.collection('lecons').get()).size
await adm.fill('#lec-date', ''); await adm.click('#lec-save')
const errs = await adm.locator('#lec-err li').allInnerTexts()
ok(errs.length === 6 && (await adm.locator('.lec-fg.has-err').count()) === 6, 'champs obligatoires vides : 6 erreurs signalées (titre, date, nom, matricule, classe, contenu)', errs.join(' | '))
ok((await db.collection('lecons').get()).size === before, 'rien n’est enregistré tant que le formulaire est invalide')
await adm.fill('#lec-titre', 'Titre valide'); await adm.fill('#lec-date', ymd(-1)); await adm.fill('#lec-eleve', 'Seulunmot'); await adm.fill('#lec-mat', '!!'); await adm.fill('#lec-cls', 'T S1'); await adm.fill('#lec-yt', 'https://example.com/video')
await adm.evaluate(() => { document.getElementById('lec-contenu').innerHTML = '<p>court</p>' }); await adm.click('#lec-save')
const errs2 = (await adm.locator('#lec-err li').allInnerTexts()).join(' | ')
ok(/prénom et le nom/.test(errs2) && /Matricule invalide/.test(errs2) && /YouTube invalide/.test(errs2) && /20 caractères/.test(errs2), 'nom sans prénom, matricule invalide, lien non YouTube, contenu trop court : refusés', errs2)
ok((await db.collection('lecons').get()).size === before, 'toujours rien d’enregistré')
await adm.screenshot({ path: shotPath('lecons-admin-erreurs.png') }).catch(() => {})

console.log('\n[H] Création réelle')
await adm.selectOption('#lec-theme', 'Discipline')
await adm.fill('#lec-titre', 'TEST Création Discipline'); await adm.fill('#lec-date', ymd(-1)); await adm.fill('#lec-eleve', 'Mame Diarra GUEYE'); await adm.fill('#lec-mat', 'LYN-2026-0123'); await adm.fill('#lec-cls', 'Terminale S1'); await adm.fill('#lec-yt', 'https://youtu.be/dQw4w9WgXcQ?si=abc')
await adm.evaluate(() => { document.getElementById('lec-contenu').innerHTML = '' }); await adm.click('#lec-contenu')
await adm.keyboard.type('Premier paragraphe de test.'); await adm.keyboard.press('Enter'); await adm.keyboard.type('Second paragraphe de test.'); await adm.keyboard.press('Enter')
await adm.click('.lec-tb[title="Liste à puces"]'); await adm.keyboard.type('Élément un'); await adm.keyboard.press('Enter'); await adm.keyboard.type('Élément deux')
await adm.click('.lec-tb[title="Gras"]'); await adm.keyboard.type(' gras')
await adm.screenshot({ path: shotPath('lecons-admin-formulaire.png') }).catch(() => {})
await adm.click('#lec-save')
ok(await until(adm, () => !!document.getElementById('lec-notice') && /enregistrée/.test(document.getElementById('lec-notice').innerText)), 'confirmation claire après enregistrement')
const nw = await fsFind('TEST Création Discipline')
ok(!!nw && nw.theme === 'Discipline' && nw.eleve === 'Mame Diarra GUEYE' && nw.matricule === 'LYN-2026-0123' && nw.classe === 'Terminale S1' && nw.datePub === ymd(-1), 'document Firestore : thème, titre, présentateur, matricule, classe, date de publication', JSON.stringify(nw))
ok(!!nw && nw.videoUrl === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' && nw.video === true && !!nw.createdAt && !!nw.publishAt && !!nw.updatedAt, 'lien YouTube normalisé ; createdAt, publishAt et updatedAt écrits')
ok(!!nw && /^<p>Premier paragraphe de test\.<\/p><p>Second paragraphe de test\.<\/p><ul><li>Élément un<\/li><li>Élément deux/.test(nw.contenu) && /<strong>/.test(nw.contenu) && !/<[a-z0-9]+ [a-z-]+=/.test(nw.contenu) && nw.extrait.startsWith('Premier paragraphe'), 'contenu : paragraphes, liste et gras conservés, sans attribut ; extrait de compatibilité', nw && nw.contenu)
ok(await rowsOf(adm).count() === 7 && (await adm.locator('tr', { hasText: 'TEST Création Discipline' }).innerText()).includes('Publiée'), 'la nouvelle leçon figure dans la liste (Publiée)')
const pub2 = await open(); await gotoLecon(pub2)
const c2 = pub2.locator('#lecon-pub .lvc', { hasText: 'TEST Création Discipline' })
ok(await c2.count() === 1 && (await c2.innerText()).includes('LYN-2026-0123') && await c2.locator('a.lvc-yt').count() === 1, 'rechargement du site : la leçon est affichée avec ses informations et son lien YouTube')
const order = await pub2.locator('#lecon-pub .lvc .lvc-title').allInnerTexts()
const at = (t) => order.findIndex((x) => x.includes(t))
ok(order.length === NB_PUBLIC + 1 && Math.max(at('TEST Création'), at('NOUVELLE Citoyenneté')) < at('Piégée') && at('Piégée') < at('NOUVELLE Respect') && at('NOUVELLE Respect') < at('ANCIENNE Leçon avec vidéo') && at('ANCIENNE Leçon avec vidéo') < at('ANCIENNE Leçon sans vidéo'), 'ordre : par date de publication décroissante (anciennes leçons à la suite)', order.join(' > '))
await pub2.context().close()

console.log('\n[I] Date de publication')
await adm.click('#lec-new'); await until(adm, () => !!document.getElementById('lec-form'))
await adm.selectOption('#lec-theme', 'Résilience'); await adm.fill('#lec-titre', 'TEST Programmée plus tard'); await adm.fill('#lec-date', ymd(7)); await adm.fill('#lec-eleve', 'Seydou Ba'); await adm.fill('#lec-mat', 'LYN-9'); await adm.fill('#lec-cls', '2nde 2')
await adm.evaluate(() => { document.getElementById('lec-contenu').innerHTML = '<p>Contenu de la leçon programmée dans une semaine.</p>' }); await adm.click('#lec-save')
const pr = await fsFind('TEST Programmée plus tard')
ok(!!pr && pr.datePub === ymd(7) && pr.video === false && pr.videoUrl === '', 'leçon programmée enregistrée sans lien YouTube (champ vide, pas de faux lien)', JSON.stringify(pr))
ok(await until(adm, () => /programmée/.test(document.getElementById('lec-notice')?.innerText || '')) && await adm.locator('tr[data-status="prog"]').count() === 2, 'panneau : notice « programmée » et statut Programmée')
const pub3 = await open(); await gotoLecon(pub3)
ok(!(await pub3.locator('#lecon-pub').innerText()).includes('TEST Programmée plus tard'), 'la leçon programmée n’apparaît pas sur le site avant sa date')
ok(await pub3.evaluate(() => { const d = new Date(), today = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); return leconPublished({ datePub: today }) && !leconPublished({ datePub: '2999-01-01' }) && leconPublished({}) }), 'règle : publiée le jour J et après, masquée avant, ancienne leçon (sans date) publiée')
await pub3.context().close()

console.log('\n[J] Modification')
await adm.locator('tr', { hasText: 'TEST Programmée plus tard' }).locator('.lec-b-edit').click(); await until(adm, () => !!document.getElementById('lec-form'))
ok(await adm.inputValue('#lec-titre') === 'TEST Programmée plus tard' && await adm.inputValue('#lec-mat') === 'LYN-9', 'formulaire pré-rempli')
await adm.fill('#lec-titre', 'TEST Programmée MODIFIÉE'); await adm.fill('#lec-date', ymd(-2)); await adm.click('#lec-save')
await until(adm, () => /enregistrée/.test(document.getElementById('lec-notice')?.innerText || ''))
const md = await fsFind('TEST Programmée MODIFIÉE')
ok(!!md && md.id === pr.id && md.datePub === ymd(-2) && md.matricule === 'LYN-9' && md.createdAt.toMillis() === pr.createdAt.toMillis(), 'titre et date modifiés dans Firestore ; même document, createdAt conservé')
ok((await db.collection('lecons').get()).size === before + 2, 'aucun doublon créé par la modification')
const pub4 = await open(); await gotoLecon(pub4)
ok((await pub4.locator('#lecon-pub').innerText()).includes('TEST Programmée MODIFIÉE'), 'avancer la date rend la leçon visible sur le site')
await pub4.context().close()
console.log('   · modification d’une ancienne leçon')
await adm.locator('tr', { hasText: 'ANCIENNE Leçon sans vidéo' }).locator('.lec-b-edit').click(); await until(adm, () => !!document.getElementById('lec-form'))
ok(await adm.inputValue('#lec-eleve') === 'Moussa FALL' && /Résumé de l’ancienne/.test(await adm.locator('#lec-contenu').innerText()) && await adm.inputValue('#lec-mat') === '', 'ancienne leçon : présentateur et résumé repris dans le formulaire, matricule à compléter')
await adm.click('#lec-save'); ok(/matricule/i.test(await adm.locator('#lec-err').innerText()), 'le matricule manquant est exigé pour compléter une ancienne leçon')
await adm.fill('#lec-mat', 'LYN-OLD-1'); await adm.click('#lec-save'); await until(adm, () => /enregistrée/.test(document.getElementById('lec-notice')?.innerText || ''))
const oldAfter = (await db.collection('lecons').doc(old1.id).get()).data()
ok(oldAfter.matricule === 'LYN-OLD-1' && oldAfter.eleve === 'Moussa FALL' && oldAfter.titre === 'ANCIENNE Leçon sans vidéo' && !!oldAfter.createdAt && !!oldAfter.date, 'ancienne leçon complétée : identifiant, champs historiques et createdAt conservés')

console.log('\n[K] Suppression')
await adm.locator('tr', { hasText: 'TEST Création Discipline' }).locator('.lec-b-del').click()
ok(await until(adm, () => !/TEST Création Discipline/.test(document.getElementById('lec-list-wrap').innerText)) && !(await db.collection('lecons').doc(nw.id).get()).exists, 'suppression après confirmation : retirée de la liste et de Firestore')
ok((await db.collection('lecons').doc(old2.id).get()).exists && (await db.collection('lecons').doc(old1.id).get()).exists && (await db.collection('lecons').doc(xss.id).get()).exists, 'les autres leçons (anciennes comprises) sont intactes')

console.log('\n[L] Mobile — panneau d’administration')
const am = await open({ width: 390, height: 800 }); await login(am, SA.email, SA.pin); await dashReady(am)
await am.evaluate(() => openPanel('lecons-admin', null)); await until(am, () => document.querySelectorAll('#lec-list-wrap tbody tr').length >= 5)
ok(await am.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'liste : pas de défilement horizontal de la page (le tableau défile dans son cadre)')
await am.click('#lec-new'); await until(am, () => !!document.getElementById('lec-form'))
const fm = await am.evaluate(() => ({ page: document.documentElement.scrollWidth <= innerWidth + 1, cols: getComputedStyle(document.querySelector('#lec-form .pf-row')).gridTemplateColumns.trim().split(/\s+/).length, inputs: [...document.querySelectorAll('#lec-form input, #lec-form select, #lec-contenu')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1) }))
ok(fm.page && fm.cols === 1 && fm.inputs, 'formulaire : une colonne, aucun champ ne déborde', JSON.stringify(fm))
await am.screenshot({ path: shotPath('lecons-admin-mobile.png') }).catch(() => {})
await am.context().close()

console.log('\n[M] Droits et protection')
const ad = await open(); await login(ad, 'administration@sim.test', PW); await dashReady(ad)
ok(!(await ad.locator('.sb-link').allInnerTexts()).join('|').includes('Gestion des Leçons de vie'), 'le rôle administration n’a pas ce panneau dans son menu')
ok(await ad.evaluate(() => buildPanel('lecons-admin').includes('Accès non autorisé')), 'même en l’appelant directement, le panneau refuse un autre rôle')
await ad.context().close()
const el = await open(); await injectSession(el, eleUid)
const probe = (id) => async (docId) => { const t = async (f) => { try { await f(); return 'OK' } catch (e) { return e.code || 'ERR' } }
  return { add: await t(() => db.collection('lecons').add({ theme: 'Respect', titre: 'x' })), upd: await t(() => db.collection('lecons').doc(docId).update({ titre: 'piraté' })), del: await t(() => db.collection('lecons').doc(docId).delete()), read: await t(() => db.collection('lecons').get()) } }
const elp = await el.evaluate(probe(), pubYt.id)
ok(elp.add === 'permission-denied' && elp.upd === 'permission-denied' && elp.del === 'permission-denied' && elp.read === 'OK', 'un élève ne peut ni créer, ni modifier, ni supprimer (mais lit comme le public)', JSON.stringify(elp))
await el.context().close()
const an = await open()
const anp = await an.evaluate(probe(), pubYt.id)
const anPanel = await an.evaluate(() => buildPanel('lecons-admin'))
ok(anp.add === 'permission-denied' && anp.upd === 'permission-denied' && anp.del === 'permission-denied' && anp.read === 'OK' && anPanel.includes('Accès non autorisé'), 'visiteur anonyme : lecture seule, panneau refusé', JSON.stringify(anp))
ok((await db.collection('lecons').doc(pubYt.id).get()).data().titre === 'NOUVELLE Respect avec YouTube', 'la leçon visée n’a pas été altérée')

const real = errors.filter((e) => !/permission|insufficient|net::|favicon|Failed to load resource|auth\/(invalid|wrong|user-|too-many)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 3).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
