// Page Militaire — tableau de bord à six rubriques (organigramme, commandement, chants, traditions et valeurs, cérémonies, galerie)
// et leur gestion dans l'espace Administration : lecture publique des seuls contenus publiés, brouillons / publication, aperçu,
// import des paroles, téléversements réels dans Storage (émulateur), suppression avec confirmation, droits par rôle et règles.
// Émulateurs requis : auth, firestore, storage. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { admin, createAccount, injectSession, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

/* ───────── Données de simulation ───────── */
const SA = { email: 'superadmin@sim.test', pin: '4821' }
const saUid = await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
const eleUid = await createAccount('eleve@sim.test', PW, 'eleve', { nom: 'Élève SIM' })
const GEN = 'assets/img/Colonel.jpg'
const corps = [
  { nom: 'Colonel SIM Alpha', grade: 'Colonel', role: 'Autorité suprême', tier: 'autorite-supreme', badgeLabel: 'MILITAIRE', badgeClass: 'badge-gold', ordre: 1, photo: GEN, description: 'Texte court', biographie: 'Premier paragraphe de la biographie.\n\nSecond paragraphe de la biographie.' },
  { nom: 'Commandant SIM Beta', grade: 'Commandant', role: 'Responsable des forces', tier: 'responsable-forces', badgeLabel: 'MILITAIRE', badgeClass: 'badge-silver', ordre: 1, photo: GEN, description: 'Description du commandant' },
  { nom: 'Poste à pourvoir', grade: 'Intendant', role: 'Corps militaire', tier: 'intendance', badgeLabel: 'Intendance', badgeClass: 'badge-navy', ordre: 1, photo: GEN, vacant: true },
  { nom: 'Capitaine SIM Gamma', grade: 'Capitaine', role: 'Commandant de brigade — 1er cycle', tier: 'brigade-1er-cycle', badgeLabel: '1er Cycle', badgeClass: 'badge-navy', ordre: 1, photo: GEN },
  { nom: 'Chef SIM Delta', tier: 'chef-retraite', ordre: 1, photo: GEN },
  { nom: 'Gendarme SIM Epsilon', tier: 'chef-gendarme', ordre: 1, photo: GEN }
]
for (const c of corps) await db.collection('militaire-corps').add(c)
const DAY = 86400000, now = Date.now()
await db.collection('militaire-chants').add({ titre: 'Chant SIM Alpha', categorie: 'Marche', description: 'Chant de marche', paroles: 'Ligne 1\nLigne 2\n\nCouplet 2 : ligne A', audioUrl: 'https://example.test/alpha.mp3', publie: true, ordre: 1 })
await db.collection('militaire-chants').add({ titre: 'Chant SIM Beta', categorie: 'Hymne', paroles: 'Seulement des paroles', publie: true, ordre: 2 })
await db.collection('militaire-chants').add({ titre: '<img src=x onerror="window.__xss=1">Piégé', categorie: 'Marche', paroles: '<script>window.__xss=2</script>', publie: true, ordre: 3 })
await db.collection('militaire-chants').add({ titre: 'Chant SIM Brouillon', paroles: 'secret', publie: false, ordre: 4 })
await db.collection('militaire-valeurs').add({ titre: 'Valeur SIM Honneur', type: 'valeur', contenu: 'Un premier paragraphe.\n\nUn second paragraphe.', citation: 'Citation SIM', auteurCitation: 'Auteur SIM', publie: true, ordre: 1 })
await db.collection('militaire-valeurs').add({ titre: 'Tradition SIM Levée', type: 'tradition', contenu: 'Texte de tradition', publie: true, ordre: 1 })
await db.collection('militaire-valeurs').add({ titre: 'Valeur SIM Brouillon', type: 'valeur', contenu: 'caché', publie: false })
await db.collection('militaire-evenements').add({ titre: 'Événement SIM À venir', dateDebut: new Date(now + 30 * DAY), avecHeure: true, lieu: 'Place d’armes SIM', description: 'Description à venir', publie: true })
await db.collection('militaire-evenements').add({ titre: 'Événement SIM Passé', dateDebut: new Date(now - 40 * DAY), avecHeure: false, lieu: 'Cour SIM', publie: true })
await db.collection('militaire-evenements').add({ titre: 'Événement SIM Brouillon', dateDebut: new Date(now + 10 * DAY), publie: false })
const photos = [['Photo SIM 1', 'Album A', 1, true], ['Photo SIM 2', 'Album A', 2, true], ['Photo SIM 3', 'Album B', 3, true], ['Photo SIM Brouillon', 'Album A', 4, false]]
for (const [l, a, o, p] of photos) await db.collection('militaire-photos').add({ legende: l, album: a, ordre: o, publie: p, url: 'assets/img/campus.jpg', dateInfo: 'Mars 2026' })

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
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => ''))
const gotoMil = async (page) => { if (await page.locator('#nav-toggle').isVisible()) await page.locator('#nav-toggle').click(); await page.locator('#nav .ni[onclick*="\'militaire\'"]').click(); await page.waitForTimeout(250) }
const tile = async (page, id) => { await hit(page, `#mil-tab-${id}`); await page.waitForTimeout(150) }
const body = (page, id) => page.locator(`#mil-p-${id} .mp-body`)
const loadedPanel = (page, id) => until(page, (i) => { const b = document.querySelector(`#mil-p-${i} .mp-body`); return !!b && !b.querySelector('.mp-spin') && b.innerText.trim().length > 0 }, id, 40000)
const isHidden = (page, sel) => page.locator(sel).evaluate((e) => e.hidden)
async function login(page, mode, email, secret) {
  await page.evaluate((m) => setMode(m), mode)
  const [i, p, b] = mode === 'eleve' ? ['#el-user', '#el-pass', '#el-btn'] : ['#al-user', '#al-pass', '#al-btn']
  await page.fill(i, email); await page.fill(p, secret); await hit(page, b)
}
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const panel = async (page, label, field) => { await page.click(`.sb-link:has-text("${label}")`); await until(page, (f) => !!document.getElementById(f), field || 'mila-titre', 40000); await page.waitForTimeout(250) }
const fsGet = async (col, field, val) => { for (let i = 0; i < 40; i++) { const s = await db.collection(col).where(field, '==', val).get(); if (!s.empty) return { id: s.docs[0].id, ...s.docs[0].data() }; await new Promise((r) => setTimeout(r, 400)) } return null }
const shot = async (page, name, sel = '#mil-tiles') => { await page.locator(sel).first().evaluate((e) => e.scrollIntoView({ block: 'start' })); await page.evaluate(() => window.scrollBy(0, -135)); await page.waitForTimeout(300); await page.screenshot({ path: fileURLToPath(new URL('./shots/mil-' + name + '.png', import.meta.url)) }).catch(() => {}) }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

/* ═════════════ A. Visiteur : tableau de bord, organigramme, commandement ═════════════ */
console.log('[A] Visiteur — tableau de bord et organigramme')
const pub = await open(); await gotoMil(pub); await shot(pub, 'tuiles', '#mdash')
ok(await pub.locator('#mil-tiles [role=tab]').count() === 6, 'six tuiles : organigramme, commandement, chants, traditions et valeurs, cérémonies, galerie')
ok((await pub.locator('#mil-tiles .mdash-tile').allInnerTexts()).join('|').replace(/\n/g, ' ').includes('Cérémonies et événements'), 'titres et descriptions des tuiles présents')
ok(await pub.evaluate(() => { const s = document.querySelector('.mdash-side').getBoundingClientRect(), m = document.getElementById('mdash-main').getBoundingClientRect(); return s.right <= m.left + 1 && Math.abs(s.top - m.top) < 4 && s.width >= 220 }), 'bureau : barre latérale verticale à gauche, contenu principal à droite')
ok(await pub.locator('#mil-tiles').getAttribute('aria-orientation') === 'vertical' && (await pub.locator('.mdash-bar').count()) === 1, 'barre latérale (tablist verticale) et en-tête du contenu présents')
ok(await pub.locator('#mil-tab-organigramme').getAttribute('aria-selected') === 'true' && !(await isHidden(pub, '#mil-p-organigramme')) && await isHidden(pub, '#mil-p-chants'), 'l’organigramme est la rubrique ouverte par défaut ; les autres sont masquées')
ok(await pub.locator('#mil-activites .mil-card').count() === 4 && await pub.locator('#mil-s1').count() === 1, 'activités, statistiques et agenda existants conservés')
ok(await pub.locator('#corps-militaire-container [data-mid]').count() === 6, 'organigramme : les 6 membres de la base sont affichés (aucun inventé)')
ok(await pub.locator('#corps-militaire-container .org-level').count() >= 4 && await pub.locator('.org-link').count() >= 3, 'niveaux hiérarchiques reliés par des lignes de connexion')
ok(await pub.locator('#org-n1 img.chef-avatar').count() === 1, 'le Colonel garde sa photo')
ok(await pub.locator('#org-n2 .mil-initials').count() === 1 && await pub.locator('#org-n2 img').count() === 0, 'un membre qui n’a que la photo générique reçoit ses initiales (pas la photo du Colonel)')
ok((await text(pub, '#org-n3')).includes('Information non communiquée'), 'poste vacant : « Information non communiquée »')
await shot(pub, 'organigramme', '#corps-militaire-container'); await pub.fill('#org-q', 'alpha'); await pub.waitForTimeout(200)
ok(await pub.locator('#corps-militaire-container .org-dim').count() === 5 && (await text(pub, '#org-count')).includes('1 membre'), 'recherche d’un membre : les autres sont atténués, résultat annoncé')
await pub.fill('#org-q', 'zzz'); await pub.waitForTimeout(150); ok((await text(pub, '#org-count')).includes('Aucun membre'), 'recherche sans résultat : message clair')
await pub.fill('#org-q', ''); await pub.locator('[data-mid]', { hasText: 'Colonel SIM Alpha' }).first().click()
ok(await until(pub, () => document.getElementById('mil-modal')?.classList.contains('open')), 'un clic sur une carte ouvre la fiche détaillée')
ok((await text(pub, '#mil-modal')).includes('Colonel SIM Alpha') && await pub.locator('#mil-modal .mil-prof-bio p').count() === 2, 'la fiche affiche la biographie en deux paragraphes')
await pub.keyboard.press('Escape'); ok(await until(pub, () => !document.getElementById('mil-modal').classList.contains('open')), 'Échap ferme la fiche')
await pub.locator('#corps-militaire-container [data-mid]').nth(1).focus(); await pub.keyboard.press('Enter')
ok(await until(pub, () => document.getElementById('mil-modal').classList.contains('open')), 'accessible au clavier : Entrée ouvre la fiche'); await pub.keyboard.press('Escape')

console.log('\n[B] Visiteur — commandement')
await tile(pub, 'commandement')
ok(await pub.locator('#mil-p-commandement .mcmd-card').count() === 4, 'présentation du commandement : 4 responsables (les chefs de classe n’y figurent pas)')
await shot(pub, 'commandement', '#mil-p-commandement'); const cmdTxt = await text(pub, '#mil-p-commandement')
ok(cmdTxt.includes('Colonel SIM Alpha') && cmdTxt.includes('Information non communiquée') && cmdTxt.includes('Description du commandant'), 'noms, fonction, présentation et champ vide géré proprement')
await pub.locator('#mil-p-commandement .mcmd-card', { hasText: 'Commandant SIM Beta' }).click(); ok(await until(pub, () => document.getElementById('mil-modal').classList.contains('open')), 'la fiche détaillée s’ouvre depuis le commandement'); await pub.keyboard.press('Escape')

/* ═════════════ C. Visiteur : chants, valeurs, événements, galerie ═════════════ */
console.log('\n[C] Visiteur — chants militaires')
await tile(pub, 'chants'); await loadedPanel(pub, 'chants')
ok(await pub.locator('#mil-p-chants .mc-item').count() === 3, 'seuls les chants publiés sont listés (le brouillon est absent)')
ok(!(await text(pub, '#mil-p-chants')).includes('Brouillon'), 'aucune trace du brouillon')
ok(await pub.evaluate(() => window.__xss === undefined), 'titre ou paroles contenant du HTML : rien n’est exécuté')
ok((await text(pub, '#mil-p-chants')).includes('<img src=x'), 'le HTML saisi est affiché comme du texte')
await pub.fill('#mc-q', 'couplet'); await pub.waitForTimeout(150); ok(await pub.locator('#mil-p-chants .mc-item').count() === 1, 'recherche dans les paroles')
await pub.fill('#mc-q', ''); await pub.waitForTimeout(100)
await pub.locator('.mp-chip[data-cat="Hymne"]').click(); ok(await pub.locator('#mil-p-chants .mc-item').count() === 1, 'filtre par catégorie')
await pub.locator('.mp-chip[data-cat=""]').click()
await shot(pub, 'chants', '#mil-p-chants'); await pub.locator('.mc-item', { hasText: 'Chant SIM Alpha' }).click()
ok((await text(pub, '#mil-p-chants .mc-lyrics')).includes('Couplet 2 : ligne A') && await pub.locator('#mil-p-chants audio[src="https://example.test/alpha.mp3"]').count() === 1, 'fiche d’un chant : paroles et lecteur audio quand un fichier existe')
await shot(pub, 'chant-detail', '#mil-p-chants'); await pub.locator('.mp-back').click(); await pub.locator('.mc-item', { hasText: 'Chant SIM Beta' }).click()
ok(await pub.locator('#mil-p-chants audio').count() === 0 && await pub.locator('#mil-p-chants a[download]').count() === 0, 'sans audio ni document : ni lecteur ni bouton de téléchargement (rien de factice)')
await pub.locator('.mp-back').click()

console.log('\n[D] Visiteur — traditions et valeurs, cérémonies, galerie')
await tile(pub, 'valeurs'); await loadedPanel(pub, 'valeurs'); await shot(pub, 'valeurs', '#mil-p-valeurs')
const vTxt = await text(pub, '#mil-p-valeurs')
ok(vTxt.includes('Valeur SIM Honneur') && vTxt.includes('Tradition SIM Levée') && !vTxt.includes('Brouillon') && await pub.locator('#mil-p-valeurs blockquote').count() === 1, 'valeurs et traditions publiées, avec citation ; le brouillon est absent')
await tile(pub, 'ceremonies'); await loadedPanel(pub, 'ceremonies'); await shot(pub, 'ceremonies', '#mil-p-ceremonies')
ok(await pub.locator('#mil-p-ceremonies .mev.upcoming').count() === 1 && (await text(pub, '#mil-p-ceremonies')).includes('Place d’armes SIM') && !(await text(pub, '#mil-p-ceremonies')).includes('Brouillon'), 'événement à venir affiché (lieu, description) ; brouillon absent')
await pub.locator('.mev-tabs .mp-chip[data-t="passes"]').click()
ok(await pub.locator('#mil-p-ceremonies .mev.past').count() === 1 && (await text(pub, '#mil-p-ceremonies')).includes('Passé'), 'les événements passés sont distingués')
await tile(pub, 'galerie'); await loadedPanel(pub, 'galerie'); await shot(pub, 'galerie', '#mil-p-galerie')
ok(await pub.locator('#mil-p-galerie .mg-item').count() === 3 && !(await text(pub, '#mil-p-galerie')).includes('Brouillon'), 'galerie : 3 photos publiées, le brouillon est absent')
ok(await pub.locator('#mil-p-galerie img[loading="lazy"]').count() === 3, 'images chargées à la demande (lazy)')
await pub.locator('.mp-chip[data-al="Album B"]').click(); ok(await pub.locator('#mil-p-galerie .mg-item').count() === 1, 'filtre par album')
await pub.locator('.mp-chip[data-al=""]').click(); await pub.locator('.mg-item').first().click()
ok(await pub.locator('#mil-modal.lightbox img').count() === 1 && (await text(pub, '#mil-modal')).includes('1 / 3'), 'ouverture en grand format')
await pub.keyboard.press('ArrowRight'); ok((await text(pub, '#mil-modal')).includes('2 / 3'), 'navigation à la flèche droite')
await pub.locator('.mlb-nav.prev').click(); ok((await text(pub, '#mil-modal')).includes('1 / 3'), 'navigation par bouton')
await pub.keyboard.press('Escape'); ok(await until(pub, () => !document.getElementById('mil-modal').classList.contains('open')), 'Échap ferme la visionneuse')
await pub.locator('#mil-tab-chants').focus(); await tile(pub, 'chants'); await pub.locator('#mil-tab-chants').focus(); await pub.keyboard.press('ArrowRight')
ok(await pub.locator('#mil-tab-valeurs').getAttribute('aria-selected') === 'true', 'navigation clavier entre les tuiles (flèches)')

console.log('\n[E] Visiteur — règles Firestore et Storage')
const probe = await pub.evaluate(async () => {
  const t = async (f) => { try { await f(); return 'OK' } catch (e) { return e.code || 'ERR' } }
  return {
    pubOk: await t(() => db.collection('militaire-chants').where('publie', '==', true).get()),
    listAll: await t(() => db.collection('militaire-chants').get()),
    listDraft: await t(() => db.collection('militaire-evenements').where('publie', '==', false).get()),
    write: await t(() => db.collection('militaire-chants').add({ titre: 'x', publie: true })),
    writeCorps: await t(() => db.collection('militaire-corps').add({ nom: 'x', tier: 'chef-retraite' })),
    storage: await t(() => storage.ref('militaire/chants/x/y.png').put(new Blob(['x'], { type: 'image/png' })))
  }
})
ok(probe.pubOk === 'OK', 'lecture des seuls contenus publiés autorisée', JSON.stringify(probe))
ok(probe.listAll === 'permission-denied' && probe.listDraft === 'permission-denied', 'lire tous les contenus ou les brouillons est refusé', JSON.stringify(probe))
ok(probe.write === 'permission-denied' && probe.writeCorps === 'permission-denied' && /unauthorized|unauthenticated/.test(probe.storage), 'écrire (Firestore ou Storage) sans compte est refusé', JSON.stringify(probe))

console.log('\n[F] Mobile')
const mob = await open({ width: 390, height: 800 }); await gotoMil(mob)
ok(await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'organigramme : aucun défilement horizontal à 390 px')
await shot(mob, 'mobile-organigramme')
for (const id of ['commandement', 'chants', 'valeurs', 'ceremonies', 'galerie']) { await tile(mob, id); if (id !== 'commandement') await loadedPanel(mob, id); await mob.waitForTimeout(150); await shot(mob, 'mobile-' + id, '#mil-p-' + id)
  ok(await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${id} : aucun défilement horizontal à 390 px`) }
ok(await mob.evaluate(() => { const t = getComputedStyle(document.getElementById('mil-tiles')); return t.flexDirection === 'row' && t.overflowX === 'auto' }), 'sur mobile, la barre latérale devient une bande de rubriques défilante (une ligne)')
ok(await mob.evaluate(() => getComputedStyle(document.getElementById('mdash')).gridTemplateColumns.trim().split(/\s+/).length === 1 && !!(document.querySelector('.mdash-side').compareDocumentPosition(document.getElementById('mdash-main')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'sur mobile, une seule colonne : la bande de rubriques précède le contenu')
await mob.context().close()

/* ═════════════ G. Super Admin : gestion ═════════════ */
console.log('\n[G] Super Admin — chants')
const adm = await open(); await login(adm, 'admin', SA.email, SA.pin); ok(await dashReady(adm), 'connexion du Super Admin')
const menu = (await adm.locator('.sb-link').allInnerTexts()).join('|')
ok(['Corps militaire', 'Chants militaires', 'Traditions et valeurs', 'Cérémonies militaires', 'Galerie militaire'].every((m) => menu.includes(m)), 'les rubriques sont intégrées au menu Administration existant')
await panel(adm, 'Chants militaires'); await shot(adm, 'admin-chants', '#adm-main')
ok((await text(adm, '#adm-main')).includes('3 publié(s), 1 brouillon(s)'), 'liste : statut publié / brouillon de chaque chant')
await hit(adm, 'button.btn-kaki.mila-save'); ok(await until(adm, () => document.getElementById('mila-err')?.classList.contains('show') && /titre/i.test(document.getElementById('mila-err').innerText)), 'titre obligatoire : message clair')
await adm.fill('#mila-titre', 'Chant ADMIN SIM'); await hit(adm, 'button.btn-kaki.mila-save')
ok(await until(adm, () => /paroles ou un enregistrement/.test(document.getElementById('mila-err').innerText)), 'publication refusée sans paroles ni audio')
ok(await adm.evaluate(async () => (await db.collection('militaire-chants').where('titre', '==', 'Chant ADMIN SIM').get()).empty), 'rien n’est enregistré quand la validation échoue')
await adm.fill('#mila-categorie', 'Test'); await adm.setInputFiles('#mila-paroles-file', { name: 'paroles.txt', mimeType: 'text/plain', buffer: Buffer.from('Vers importé 1\nVers importé 2\n\nCouplet importé\n', 'utf-8') })
ok(await until(adm, () => /Vers importé 2/.test(document.getElementById('mila-paroles').value)), 'import des paroles depuis un fichier texte')
await hit(adm, '#adm-main button:has-text("Aperçu")')
ok(await until(adm, () => document.getElementById('mil-modal').classList.contains('open')) && (await text(adm, '#mil-modal')).includes('Aperçu') && (await text(adm, '#mil-modal')).includes('Chant ADMIN SIM') && (await text(adm, '#mil-modal')).includes('Vers importé 1'), 'aperçu avant publication (même rendu que le site)')
await adm.keyboard.press('Escape')
await hit(adm, '#adm-main button:has-text("Enregistrer en brouillon")')
const brouillon = await fsGet('militaire-chants', 'titre', 'Chant ADMIN SIM')
ok(!!brouillon && brouillon.publie === false && brouillon.creePar === saUid && brouillon.paroles.includes('Couplet importé') && !!brouillon.createdAt, 'enregistré en brouillon (publie:false, auteur, date)', JSON.stringify(brouillon))
await pub.evaluate(() => { milInvalidate(); milShowPanel('chants') }); await loadedPanel(pub, 'chants')
ok(!(await text(pub, '#mil-p-chants')).includes('ADMIN SIM'), 'le brouillon n’apparaît pas sur la page publique')
await adm.locator('tr', { hasText: 'Chant ADMIN SIM' }).locator('button:has-text("Publier")').click()
ok(await until(adm, () => /4 publié\(s\)/.test(document.getElementById('adm-main').innerText)), 'publication depuis la liste')
await pub.evaluate(() => { milInvalidate(); milShowPanel('chants') }); await loadedPanel(pub, 'chants')
ok((await text(pub, '#mil-p-chants')).includes('Chant ADMIN SIM'), 'le chant publié apparaît sur la page publique')
await adm.locator('tr', { hasText: 'Chant ADMIN SIM' }).locator('button:has-text("Modifier")').click()
ok(await until(adm, () => document.getElementById('mila-titre').value === 'Chant ADMIN SIM' && /Couplet importé/.test(document.getElementById('mila-paroles').value)), 'modification : le formulaire est prérempli')
await adm.fill('#mila-categorie', 'Modifié'); await hit(adm, 'button.btn-kaki.mila-save')
ok((await fsGet('militaire-chants', 'categorie', 'Modifié'))?.titre === 'Chant ADMIN SIM', 'la catégorie modifiée est bien enregistrée (même fiche)')
await adm.locator('tr', { hasText: 'Chant ADMIN SIM' }).locator('button:has-text("Dépublier")').click()
ok(await until(adm, () => /3 publié\(s\)/.test(document.getElementById('adm-main').innerText)), 'dépublication')
// audio réel dans Storage (émulateur)
await adm.fill('#mila-titre', 'Chant AUDIO SIM'); await adm.setInputFiles('#mila-audio-file', { name: 'chant.mp3', mimeType: 'audio/mpeg', buffer: Buffer.alloc(4096, 1) })
await adm.fill('#mila-paroles', 'Paroles audio'); await hit(adm, 'button.btn-kaki.mila-save')
const aud = await fsGet('militaire-chants', 'titre', 'Chant AUDIO SIM')
ok(!!aud && aud.publie === true && /^militaire\/chants\//.test(aud.audioPath || '') && /^https?:\/\//.test(aud.audioUrl || ''), 'fichier audio téléversé dans Storage et lié au chant', JSON.stringify(aud))
const fetched = aud ? await fetch(aud.audioUrl).then((r) => r.status).catch(() => 0) : 0
ok(fetched === 200, 'le fichier audio est lisible par tous (adresse publique)', String(fetched))
await adm.locator('tr', { hasText: 'Chant AUDIO SIM' }).locator('.btn-d').click()
ok(await until(adm, () => !/Chant AUDIO SIM/.test(document.getElementById('adm-main').innerText)), 'suppression après confirmation')
ok((await db.collection('militaire-chants').where('titre', '==', 'Chant AUDIO SIM').get()).empty, 'la fiche est supprimée de Firestore')
let gone = 0; for (let i = 0; i < 20 && aud; i++) { gone = await fetch(aud.audioUrl).then((r) => r.status).catch(() => 0); if (gone !== 200) break; await new Promise((r) => setTimeout(r, 400)) }
ok(gone !== 200, 'le fichier audio associé est supprimé de Storage', String(gone))

console.log('\n[H] Super Admin — traditions, événements, galerie, corps militaire')
await panel(adm, 'Traditions et valeurs')
await adm.fill('#mila-titre', 'Valeur ADMIN SIM'); await adm.selectOption('#mila-type', 'principe'); await adm.fill('#mila-contenu', 'Premier.\n\nSecond.'); await hit(adm, 'button.btn-kaki.mila-save')
const val = await fsGet('militaire-valeurs', 'titre', 'Valeur ADMIN SIM'); ok(!!val && val.type === 'principe' && val.publie === true, 'tradition / valeur / principe créé et publié', JSON.stringify(val))
await pub.evaluate(() => { milInvalidate(); milShowPanel('valeurs') }); await loadedPanel(pub, 'valeurs')
ok(/nos principes/i.test(await text(pub, '#mil-p-valeurs')) && (await text(pub, '#mil-p-valeurs')).includes('Valeur ADMIN SIM'), 'visible sur la page publique, groupé par type')
await panel(adm, 'Cérémonies militaires')
await adm.fill('#mila-titre', 'Cérémonie ADMIN SIM'); await hit(adm, 'button.btn-kaki.mila-save'); ok(await until(adm, () => /date/i.test(document.getElementById('mila-err').innerText)), 'date obligatoire pour un événement')
const futur = new Date(Date.now() + 20 * DAY).toISOString().slice(0, 10)
await adm.fill('#mila-date', futur); await adm.fill('#mila-heure', '10:15'); await adm.fill('#mila-lieu', 'Stade SIM'); await hit(adm, 'button.btn-kaki.mila-save')
const ev = await fsGet('militaire-evenements', 'titre', 'Cérémonie ADMIN SIM')
ok(!!ev && ev.publie === true && ev.avecHeure === true && ev.lieu === 'Stade SIM' && ev.dateDebut?.toDate?.() > new Date(), 'événement enregistré avec date, heure et lieu', JSON.stringify(ev))
await pub.evaluate(() => { MIL.evTab = 'avenir'; milInvalidate(); milShowPanel('ceremonies') }); await loadedPanel(pub, 'ceremonies')
const evTxt = await text(pub, '#mil-p-ceremonies')
ok(evTxt.includes('Cérémonie ADMIN SIM') && /10 h 15/.test(evTxt), 'affiché dans « À venir » avec l’heure', JSON.stringify(evTxt.slice(0, 400)))
await panel(adm, 'Galerie militaire', 'mila-url')
await adm.fill('#mila-url', 'assets/img/campus.jpg'); await adm.fill('#mila-legende', 'Photo ADMIN SIM'); await adm.fill('#mila-album', 'Album ADMIN'); await hit(adm, 'button.btn-kaki.mila-save')
const ph = await fsGet('militaire-photos', 'legende', 'Photo ADMIN SIM'); ok(!!ph && ph.album === 'Album ADMIN' && ph.publie === true, 'photo par adresse enregistrée et publiée', JSON.stringify(ph))
await adm.fill('#mila-url', 'javascript:alert(1)'); await adm.fill('#mila-legende', 'Piège'); await hit(adm, 'button.btn-kaki.mila-save')
ok(await until(adm, () => /https:\/\/|assets/.test(document.getElementById('mila-err').innerText)) && (await db.collection('militaire-photos').where('legende', '==', 'Piège').get()).empty, 'adresse dangereuse (javascript:) refusée')
await adm.fill('#mila-url', ''); await adm.fill('#mila-legende', 'Lot ADMIN'); await adm.fill('#mila-album', 'Album Lot')
await adm.setInputFiles('#mila-url-file', [{ name: 'a.png', mimeType: 'image/png', buffer: PNG }, { name: 'b.png', mimeType: 'image/png', buffer: PNG }]); await hit(adm, 'button.btn-kaki.mila-save')
let lot = []; for (let i = 0; i < 40; i++) { lot = (await db.collection('militaire-photos').where('album', '==', 'Album Lot').get()).docs.map((d) => d.data()); if (lot.length >= 2) break; await new Promise((r) => setTimeout(r, 500)) }
ok(lot.length === 2 && lot.every((p) => /^militaire\/photos\//.test(p.storagePath) && p.publie === true), 'plusieurs photos téléversées d’un coup : une fiche par fichier, stockées dans Storage', JSON.stringify(lot))
ok(lot.length === 2 && await fetch(lot[0].url).then((r) => r.status) === 200, 'photo téléversée lisible publiquement')
await panel(adm, 'Corps militaire', 'mila-c-nom')
await adm.locator('tr', { hasText: 'Commandant SIM Beta' }).locator('button:has-text("Modifier")').click()
ok(await until(adm, () => document.getElementById('mila-c-nom').value === 'Commandant SIM Beta'), 'corps militaire : un membre peut maintenant être modifié')
await adm.fill('#mila-c-bio', 'Biographie ajoutée par l’administration.'); await hit(adm, 'button.btn-kaki.mila-save')
const cm = await fsGet('militaire-corps', 'nom', 'Commandant SIM Beta')
for (let i = 0; i < 20 && cm && !cm.biographie; i++) await new Promise((r) => setTimeout(r, 400))
const cm2 = await fsGet('militaire-corps', 'nom', 'Commandant SIM Beta'); ok(cm2?.biographie === 'Biographie ajoutée par l’administration.' && cm2.description === cm2.biographie, 'biographie enregistrée (organigramme et commandement cohérents)', JSON.stringify(cm2))
await until(adm, () => document.getElementById('mila-c-nom') && document.getElementById('mila-c-nom').value === '')
await adm.fill('#mila-c-nom', 'Membre ADMIN SIM'); await adm.fill('#mila-c-grade', 'Lieutenant'); await adm.selectOption('#mila-c-tier', 'brigade-2nd-cycle')
await adm.setInputFiles('#mila-c-photo-file', { name: 'p.png', mimeType: 'image/png', buffer: PNG }); await hit(adm, 'button.btn-kaki.mila-save')
const nm = await fsGet('militaire-corps', 'nom', 'Membre ADMIN SIM'); ok(!!nm && /^militaire\/corps\//.test(nm.photoPath || '') && nm.tier === 'brigade-2nd-cycle', 'nouveau membre avec photo téléversée', JSON.stringify(nm))

/* ═════════════ I. Droits par rôle ═════════════ */
console.log('\n[I] Droits par rôle')
const ad = await open(); await login(ad, 'admin', 'administration@sim.test', PW); ok(await dashReady(ad), 'connexion du rôle administration')
const adMenu = (await ad.locator('.sb-link').allInnerTexts()).join('|')
ok(['Corps militaire', 'Chants militaires', 'Cérémonies militaires', 'Galerie militaire', 'Traditions et valeurs'].every((m) => adMenu.includes(m)), 'le rôle administration voit les rubriques militaires')
await panel(ad, 'Chants militaires'); await ad.fill('#mila-titre', 'Chant ADMINISTRATION SIM'); await ad.fill('#mila-paroles', 'ok'); await hit(ad, '#adm-main button:has-text("Enregistrer en brouillon")')
ok(!!(await fsGet('militaire-chants', 'titre', 'Chant ADMINISTRATION SIM')), 'le rôle administration crée un contenu')
const el = await open(); await injectSession(el, eleUid)
const elp = await el.evaluate(async () => { const t = async (f) => { try { await f(); return 'OK' } catch (e) { return e.code || 'ERR' } }
  return { chant: await t(() => db.collection('militaire-chants').add({ titre: 'x', publie: true })), upd: await t(() => db.collection('militaire-corps').doc('zzz').set({ nom: 'x' })), drafts: await t(() => db.collection('militaire-chants').where('publie', '==', false).get()),
    st: await t(() => storage.ref('militaire/photos/x/y.png').put(new Blob(['x'], { type: 'image/png' }))) } })
ok(elp.chant === 'permission-denied' && elp.upd === 'permission-denied' && elp.drafts === 'permission-denied' && /unauthorized/.test(elp.st), 'un élève ne peut ni écrire, ni lire les brouillons, ni téléverser', JSON.stringify(elp))
await el.context().close()
const adp = await ad.evaluate(async () => { const t = async (f) => { try { await f(); return 'OK' } catch (e) { return e.code || 'ERR' } }
  return { invalid: await t(() => db.collection('militaire-chants').add({ titre: '', publie: true })), type: await t(() => db.collection('militaire-valeurs').add({ titre: 'x', type: 'bidon', publie: true })), noDate: await t(() => db.collection('militaire-evenements').add({ titre: 'x', publie: true })), nopub: await t(() => db.collection('militaire-photos').add({ url: 'assets/x.jpg' })) } })
ok(Object.values(adp).every((v) => v === 'permission-denied'), 'même un gestionnaire ne peut pas enregistrer des champs invalides (titre vide, type inconnu, date absente, publie absent)', JSON.stringify(adp))

const real = errors.filter((e) => !/permission|insufficient|net::|favicon|Failed to load resource|auth\/(invalid|wrong|user-|too-many)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 3).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
