const test = require('node:test')
const assert = require('node:assert/strict')
const { normalizeId, isValidId, isValidPin, isWeakPin, generateId, generatePin, GEN_ALPHABET } = require('../src/ids')
const { clientIp, clean } = require('../src/ip')
const { hashPin, verifyPin, dummyVerify, needsRehash, PARAMS } = require('../src/pin')
const { POLICY, lockRemaining, afterFailure, minutes } = require('../src/ratelimit')
const { canCreate, canManage, espaceOf } = require('../src/policy')
const { classify, split } = require('../src/migration')
const C = require('../src/config')

test('identifiant : 8 caractères, majuscules et chiffres, normalisation tolérante', () => {
  assert.equal(normalizeId(' a7k9-p2m4 '), 'A7K9P2M4')
  assert.equal(normalizeId('00000000'), '00000000')
  for (const bad of ['', 'ABC', 'A7K9P2M45', 'A7K9P2M!', 'é7K9P2M4', null, undefined, 12345678]) assert.equal(normalizeId(bad) === '' || bad === 12345678, true, String(bad))
  assert.ok(isValidId('A7K9P2M4') && !isValidId('a7k9p2m4') && !isValidId('A7K9P2M'))
})
test('PIN : exactement 4 chiffres (texte)', () => {
  assert.ok(isValidPin('0000') && isValidPin('0420'))
  for (const bad of ['000', '00000', 'abcd', '12 4', 1234, null, '']) assert.ok(!isValidPin(bad), String(bad))
})
test('identifiants générés : 8 caractères valides, sans caractères ambigus, tous différents', () => {
  const seen = new Set()
  for (let i = 0; i < 2000; i++) { const id = generateId(); assert.ok(isValidId(id)); assert.ok(!/[OIL01]/.test(id)); seen.add(id) }
  assert.ok(seen.size > 1990)
  assert.ok(GEN_ALPHABET.length === 31)
})
test('PIN temporaire : jamais 0000 ni suite triviale', () => {
  for (let i = 0; i < 500; i++) { const p = generatePin(); assert.ok(isValidPin(p) && p !== '0000' && p !== '1234' && !/^(\d)\1{3}$/.test(p)) }
})
test('hachage du PIN : sel aléatoire, poivre indispensable, comparaison correcte', async () => {
  const a = await hashPin('0000', 'poivre-test-poivre-test'), b = await hashPin('0000', 'poivre-test-poivre-test')
  assert.notEqual(a.hash, b.hash)                       // sels différents
  assert.ok(await verifyPin('0000', a, 'poivre-test-poivre-test'))
  assert.ok(!(await verifyPin('0001', a, 'poivre-test-poivre-test')))
  assert.ok(!(await verifyPin('0000', a, 'autre-poivre-autre-poivre')))   // sans le poivre, le hachage est inutilisable
  assert.ok(!JSON.stringify(a).includes('"0000"') && a.params.algo === 'scrypt')
  assert.equal(await dummyVerify('0000', 'poivre-test-poivre-test'), false)
  await assert.rejects(() => hashPin('0000', ''), /poivre/)
})
test('limitation PROGRESSIVE : 5 échecs → 5 min, puis 15 min, puis plus long, plafonné (jamais définitif)', () => {
  const P = POLICY.pair, MIN = 60000
  let s = null, t = 0
  const serie = () => { for (let i = 0; i < P.max; i++) { s = afterFailure(s, t, P); t += 1000 } return s }
  serie(); assert.equal(s.justLocked, true); assert.equal(lockRemaining(s, t), 5 * MIN - 1000)          // 1re série : 5 minutes
  t += 6 * MIN; assert.equal(lockRemaining(s, t), 0)                                                    // levé
  serie(); assert.ok(lockRemaining(s, t) > 14 * MIN && lockRemaining(s, t) <= 15 * MIN)                  // 2e série : 15 minutes
  t += 16 * MIN; serie(); assert.ok(lockRemaining(s, t) > 29 * MIN)                                       // 3e série : 30 minutes
  for (let i = 0; i < 12; i++) { t += 600 * MIN; serie() }
  assert.ok(lockRemaining(s, t) <= 480 * MIN, 'plafonné à 8 h : jamais un blocage définitif')
  assert.equal(P.lockMinutes[P.lockMinutes.length - 1], 480)
})
test('limitation : en dessous du seuil rien n’est bloqué ; la fenêtre et le palier se remettent à zéro avec le temps', () => {
  const P = POLICY.pair, MIN = 60000
  let s = null
  for (let i = 0; i < P.max - 1; i++) s = afterFailure(s, i * 1000, P)
  assert.equal(lockRemaining(s, 10000), 0); assert.ok(!s.justLocked)
  const later = afterFailure(s, P.windowMs + 100000, P); assert.equal(later.count, 1)                    // nouvelle fenêtre
  // palier : après 24 h sans échec, on repart du premier palier
  let a = null; for (let i = 0; i < P.max; i++) a = afterFailure(a, i, P)
  assert.equal(a.level, 1)
  const b = afterFailure(a, 25 * 60 * MIN, P); assert.equal(b.level, 0)
  assert.equal(minutes(1), 1); assert.equal(minutes(61000), 2)
})
test('limitation : comptes privilégiés plus stricts ; attaque distribuée = blocage doux seulement si plusieurs adresses distinctes', () => {
  assert.ok(POLICY.pairPriv.max < POLICY.pair.max); assert.ok(POLICY.accountPriv.max < POLICY.account.max)
  assert.ok(POLICY.account.lockMinutes[POLICY.account.lockMinutes.length - 1] <= 120, 'blocage du compte plafonné à 2 h')
  // un seul élève qui se trompe souvent depuis la MÊME adresse ne déclenche jamais le blocage « distribué »
  let s = null; for (let i = 0; i < 40; i++) s = afterFailure(s, i * 1000, POLICY.account, 'adresse-unique')
  assert.equal(lockRemaining(s, 41000), 0)
  // 3 adresses distinctes au-delà du seuil : blocage
  let d = null; for (let i = 0; i < POLICY.account.max; i++) d = afterFailure(d, i * 1000, POLICY.account, 'ip' + (i % 3))
  assert.ok(lockRemaining(d, 20000) > 0 && d.justLocked)
  // réseau scolaire : 80 échecs seulement déclenchent le blocage par adresse, et seulement avec des identifiants variés
  assert.ok(POLICY.ip.max >= 80)
  let r = null; for (let i = 0; i < 200; i++) r = afterFailure(r, i * 100, POLICY.ip, 'seul-identifiant')
  assert.equal(lockRemaining(r, 30000), 0)
})
test('PIN personnel : 0000, chiffres identiques et suites sont refusés ; les PIN temporaires générés ne sont jamais faibles', () => {
  for (const p of ['0000', '1111', '9999', '1234', '4321', '0123', '3210', '6789', '9876', 'abcd', '12']) assert.equal(isWeakPin(p), true, p)
  for (const p of ['2468', '7391', '1357', '5827', '0420', '1212', '1359']) assert.equal(isWeakPin(p), false, p)
  for (let i = 0; i < 300; i++) assert.equal(isWeakPin(generatePin()), false)
})
test('adresse IP de référence : jamais dictée par le navigateur', () => {
  const fake = { 'X-Forwarded-For': '6.6.6.6, 7.7.7.7', 'x-real-ip': '8.8.8.8', 'CF-Connecting-IP': '9.9.9.9', 'Forwarded': 'for=5.5.5.5' }
  // « socket » : seule l'adresse de la connexion compte ; tous les en-têtes sont ignorés et signalés
  const a = clientIp({ headers: fake, socketIp: '::ffff:10.0.0.5', mode: 'socket' })
  assert.deepEqual([a.ip, a.source, a.spoofSuspected], ['10.0.0.5', 'socket', true])
  assert.equal(clientIp({ headers: {}, socketIp: '10.0.0.5', mode: 'socket' }).spoofSuspected, false)
  assert.equal(clientIp({ headers: fake, socketIp: '', mode: 'socket' }).ip, 'inconnue')                      // jamais de repli sur un en-tête
  // « proxy » (production) : seule l'entrée AJOUTÉE par le proxy de confiance (la plus à droite) compte ; les entrées de gauche, forgeables, jamais
  const p = clientIp({ headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 203.0.113.9' }, socketIp: '10.0.0.5', mode: 'proxy', trustedHops: 0 })
  assert.equal(p.ip, '203.0.113.9'); assert.equal(p.source, 'xff')
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.9, 130.211.0.1' }, mode: 'proxy', trustedHops: 1 }).ip, '203.0.113.9')   // un proxy de confiance (équilibreur) sauté
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '1.1.1.1', 'x-real-ip': '4.4.4.4', 'cf-connecting-ip': '3.3.3.3' }, mode: 'proxy' }).ip, '1.1.1.1')   // X-Real-IP & co. jamais lus
  // l'attaquant ajoute des entrées À GAUCHE : sans effet
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '9.9.9.9, 8.8.8.8, 7.7.7.7, 203.0.113.9' }, mode: 'proxy' }).ip, '203.0.113.9')
  // valeurs invalides ou absentes : « inconnue » — surtout PAS l'adresse de la connexion (celle du proxy, commune à tous : elle bloquerait tout le monde)
  assert.equal(clientIp({ headers: { 'x-forwarded-for': 'pas-une-ip, <script>' }, socketIp: '10.0.0.5', mode: 'proxy' }).ip, 'inconnue')
  assert.equal(clientIp({ headers: {}, socketIp: '10.0.0.5', mode: 'proxy' }).ip, 'inconnue')
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '1.2.3.4' }, socketIp: '10.0.0.5', mode: 'proxy', trustedHops: 5 }).ip, 'inconnue')
  // « emulator » : en-tête de test uniquement, les autres en-têtes sont ignorés et signalés
  const e = clientIp({ headers: { 'x-emulator-client-ip': '10.9.9.9', 'x-forwarded-for': '1.2.3.4' }, mode: 'emulator' })
  assert.deepEqual([e.ip, e.source, e.spoofSuspected], ['10.9.9.9', 'emulateur', true])
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '1.2.3.4' }, mode: 'emulator' }).ip, 'inconnue')
  assert.equal(clean('[2001:db8::1]:443'), '2001:db8::1'); assert.equal(clean('1.2.3.4:8080'), '1.2.3.4'); assert.equal(clean('999.1.1.1'), ''); assert.equal(clean(''), '')
})
test('hachage : paramètres renforcés (scrypt N=32768) et ré-hachage des anciens enregistrements détecté', async () => {
  assert.equal(PARAMS.N, 32768)
  const h = await hashPin('2468', 'poivre-test-poivre-test'); assert.equal(needsRehash(h), false)
  const old = Object.assign({}, h, { params: Object.assign({}, h.params, { N: 16384 }) }); assert.equal(needsRehash(old), true)
  assert.equal(needsRehash(null), true)
})
test('politique : qui peut créer / gérer qui', () => {
  assert.ok(canCreate('SUPER_ADMIN', 'ELEVE') && canCreate('SUPER_ADMIN', 'PROFESSEUR') && canCreate('SUPER_ADMIN', 'SUPER_ADMIN_ASCA'))
  assert.ok(!canCreate('SUPER_ADMIN', 'SUPER_ADMIN'))                                      // un seul Super Administrateur général : jamais créé depuis l'interface
  assert.ok(canCreate('SUPER_ADMIN_ASCA', 'RESPONSABLE_CLASSE') && canCreate('SUPER_ADMIN_ASCA', 'SURVEILLANT'))
  for (const t of ['ELEVE', 'PROFESSEUR', 'SUPER_ADMIN', 'SUPER_ADMIN_ASCA', 'RESPONSABLE_GALERIE']) assert.ok(!canCreate('SUPER_ADMIN_ASCA', t), t)
  for (const r of ['ELEVE', 'PROFESSEUR', 'RESPONSABLE_CLASSE', 'SURVEILLANT']) for (const t of Object.keys(C.ROLES)) assert.ok(!canCreate(r, t) && !canManage(r, t), r + '→' + t)
  assert.ok(!canManage('SUPER_ADMIN_ASCA', 'ELEVE') && !canManage('SUPER_ADMIN_ASCA', 'PROFESSEUR') && !canManage('SUPER_ADMIN_ASCA', 'SUPER_ADMIN'))
  assert.ok(!canManage('SUPER_ADMIN', 'SUPER_ADMIN'))
  assert.equal(espaceOf('SURVEILLANT'), 'ASCA'); assert.equal(espaceOf('ELEVE'), 'ELEVES'); assert.equal(espaceOf('X'), null)
})
test('migration : classement des comptes existants', () => {
  assert.deepEqual(classify({ users: { role: 'superadmin' } }).type, 'SUPER_ADMIN')
  assert.equal(classify({ users: { role: 'superadmin' } }).pin, 'random')
  assert.equal(classify({ users: { role: 'prof', nom: 'M. Ba', matieres: ['Maths'] } }).type, 'PROFESSEUR')
  assert.equal(classify({ users: { role: 'eleve' }, student: { prenom: 'A', nom: 'B', classe: '2nde A', actif: true } }).type, 'ELEVE')
  assert.equal(classify({ users: { role: 'eleve' }, student: { actif: false } }).actif, false)
  assert.equal(classify({ users: { role: 'gtd', gtdId: 'g1' } }).type, 'RESPONSABLE_GTD')
  assert.equal(classify({ users: { role: 'galerie' } }).type, 'RESPONSABLE_GALERIE')
  assert.ok(classify({ users: { role: 'proviseur' } }).skip && classify({ users: { role: 'proviseur' } }).retired)
  assert.ok(classify({ users: { role: 'asca' } }).skip && classify({ users: { role: 'asca' } }).retired)
  assert.equal(classify({ asca: { role: 'admin_asca', nom: 'A B' } }).type, 'SUPER_ADMIN_ASCA')
  assert.equal(classify({ asca: { role: 'surveillant', nom: 'A B', cycle: 'college' } }).type, 'SURVEILLANT')
  assert.equal(classify({ asca: { role: 'admin_classe', nom: 'A B', classeId: 'c' } }).type, 'RESPONSABLE_CLASSE')
  for (const r of ['colonel', 'directeur_etudes', 'encadrement', 'eleve']) assert.ok(classify({ asca: { role: r } }).skip, r)
  assert.ok(classify({}).skip && classify({ users: { role: 'inconnu' } }).skip)
  assert.deepEqual(split('Aminata Sow'), { prenom: 'Aminata', nom: 'Sow' }); assert.deepEqual(split('Ba'), { prenom: '', nom: 'Ba' })
  assert.equal(classify({ users: { role: 'eleve' }, student: { classe: 'x' }, disabled: true }).actif, false)
})
