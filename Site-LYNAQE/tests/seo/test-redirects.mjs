// Test LOCAL des redirections proposées pour les anciennes adresses Firebase (web.app / firebaseapp.com) — AUCUN déploiement.
// Lit docs/seo/redirections-firebase.proposition.json, construit une configuration TEMPORAIRE (dossier système temporaire) et la sert avec
// l'émulateur Firebase Hosting. firebase.json du dépôt n'est ni lu en écriture ni modifié ; aucun accès à Auth, Firestore, Storage ni au réseau Firebase.
//   node tests/seo/test-redirects.mjs
// Limite connue : l'émulateur n'applique pas la règle de la racine « / » comme la production (il sert index.html avant les redirections) ;
// ce point se vérifie en aperçu réel avec tests/seo/check-redirects.mjs (voir docs/seo/PROPOSITION_redirection-anciennes-adresses-firebase.md).
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ORIGIN = 'https://www.lynaqekaffrine.com'
const PORT = 5077
const PROBE = process.argv.includes('--probe')   // la sonde est copiée dans le dossier temporaire (chemin sans espace) et lit rules.json
const proposal = JSON.parse(PROBE ? readFileSync('rules.json', 'utf8') : readFileSync(new URL('../../docs/seo/redirections-firebase.proposition.json', import.meta.url), 'utf8'))
const rules = proposal.hosting.redirects
const TYPE = rules[0].type
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

if (PROBE) {
  const base = `http://127.0.0.1:${PORT}`
  const get = (p) => fetch(base + p, { redirect: 'manual' })
  console.log(`\n[B] Émulateur Hosting — règles du fichier de proposition (type ${TYPE})`)
  for (const [p, loc] of [['/palmares', '/palmares'], ['/lecon-de-vie', '/lecon-de-vie'], ['/a/b/c', '/a/b/c'], ['/assets/js/app.js', '/assets/js/app.js'], ['/index.html', '/index.html'], ['/robots.txt', '/robots.txt'], ['/palmares?utm_source=x&y=1', '/palmares?utm_source=x&y=1']]) {
    const r = await get(p)
    ok(r.status === TYPE && r.headers.get('location') === ORIGIN + loc, `${p} → ${TYPE} ${ORIGIN}${loc}`, `${r.status} ${r.headers.get('location')}`)
  }
  for (const p of ['/__/firebase/init.json', '/__/auth/handler', '/__/auth/action', '/__/auth/iframe', '/__/anything']) {
    const r = await get(p)
    ok(r.status < 300 || r.status >= 400, `${p} : jamais redirigé (statut ${r.status})`, `${r.status} ${r.headers.get('location')}`)
  }
  ok((await get('/__/firebase/init.json')).status === 200, '/__/firebase/init.json reste servi par Hosting (200)')
  console.log('  ℹ « / » : non vérifiable dans l’émulateur (voir en-tête du fichier) — à contrôler en aperçu réel')
  console.log(`\n${fail ? '✖' : '✔'} ${pass} réussis, ${fail} échoués`)
  process.exitCode = fail ? 1 : 0   // pas de process.exit() : sur Windows il provoque une assertion libuv avec fetch en cours
}
if (!PROBE) {

console.log('\n[A] Règles : cohérence du fichier de proposition')
ok(rules.length === 2 && rules.every((r) => r.type === TYPE) && [301, 302].includes(TYPE), 'deux règles, même type (301 ou 302)', JSON.stringify(rules.map((r) => r.type)))
ok(rules.every((r) => r.destination.startsWith(ORIGIN + '/')), 'toutes les destinations sont sur https://www.lynaqekaffrine.com/')
ok(rules[0].source === '/' && !rules[0].regex && rules[1].regex && !rules[1].source, 'racine en glob exact, reste en regex (même ordre que le plan)')
// Le regex doit être compilable par RE2 : pas d'assertion avant/arrière ni de référence arrière
ok(!/\(\?[=!<]|\\[1-9]/.test(rules[1].regex), 'regex sans assertion ni référence arrière (compatible RE2)')
const re = new RegExp(rules[1].regex)
const chemins = [['/palmares', true], ['/a/b', true], ['/assets/x_y.js', true], ['/index.html', true], ['/robots.txt', true], ['/__/auth/action', false], ['/__/auth/handler', false], ['/__/auth/iframe', false], ['/__/firebase/init.json', false], ['/_x', false], ['/', false]]
for (const [p, attendu] of chemins) ok(re.test(p) === attendu, `${p} ${attendu ? 'est redirigé' : 'n’est PAS redirigé par la règle générale'}`)
ok(re.exec('/a/b?x=1'.split('?')[0])[1] === 'a/b', 'le groupe 1 contient le chemin sans la barre initiale (destination …/:1)')

console.log('\n[B0] Préparation de l’émulateur (configuration temporaire, hors dépôt)')
const dir = mkdtempSync(join(tmpdir(), 'lynaqe-redirect-'))
mkdirSync(join(dir, 'pub'))
writeFileSync(join(dir, 'rules.json'), JSON.stringify(proposal))
writeFileSync(join(dir, 'probe.mjs'), readFileSync(fileURLToPath(import.meta.url)))
writeFileSync(join(dir, 'pub', 'index.html'), '<!doctype html><title>ancien site</title>')
writeFileSync(join(dir, 'pub', 'palmares.html'), 'fichier statique homonyme : la redirection doit passer avant')
const realHosting = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8')).hosting
writeFileSync(join(dir, 'firebase.json'), JSON.stringify({ hosting: { ...realHosting, public: 'pub', redirects: rules }, emulators: { hosting: { port: PORT }, ui: { enabled: false } } }, null, 1))
console.log('  dossier temporaire : ' + dir)
const r = spawnSync('firebase', ['emulators:exec', '--only', 'hosting', '--project', 'demo-lynaqe', '--config', join(dir, 'firebase.json'), '"node probe.mjs --probe"'], { cwd: dir, stdio: 'inherit', shell: true, env: process.env })
const sub = r.status === 0
try { rmSync(dir, { recursive: true, force: true }) } catch { /* nettoyage facultatif */ }
ok(sub, 'sondes de l’émulateur Hosting (voir [B] ci-dessus)')
console.log(`\n${fail ? '✖' : '✔'} ${pass} réussis, ${fail} échoués (hors sondes ci-dessus)`)
process.exit(fail ? 1 : 0)
}
