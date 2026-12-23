// Vérification EN LECTURE SEULE (requêtes GET) des redirections des anciennes adresses Firebase vers https://www.lynaqekaffrine.com
//   node tests/seo/check-redirects.mjs --mode=baseline            état actuel (avant toute modification) : tout répond 200 ou 404, rien ne redirige
//   node tests/seo/check-redirects.mjs --mode=302                 après la phase 1 (redirections temporaires)
//   node tests/seo/check-redirects.mjs --mode=301                 après la phase 2 (redirections permanentes)
//   options : --host=https://lynaqe-kaffrine.web.app  (répétable ; défaut = les deux anciennes adresses)
//             --host=https://lynaqe-kaffrine--redirect-test-xxxx.web.app   pour contrôler un canal d’aperçu
// Aucune écriture, aucun accès à Firebase Auth, Firestore ou Storage : seulement des GET sur des pages publiques.
const ORIGIN = 'https://www.lynaqekaffrine.com'
const args = process.argv.slice(2)
const opt = (n) => args.filter((a) => a.startsWith(`--${n}=`)).map((a) => a.slice(n.length + 3))
const MODE = opt('mode')[0] || 'baseline'
const HOSTS = opt('host').length ? opt('host') : ['https://lynaqe-kaffrine.web.app', 'https://lynaqe-kaffrine.firebaseapp.com']
if (!['baseline', '302', '301'].includes(MODE)) { console.error('--mode doit valoir baseline, 302 ou 301'); process.exit(2) }
const CODE = Number(MODE)

// Chemins publics qui doivent être redirigés (une fois les règles en place)
const REDIRIGES = ['/', '/palmares', '/lecon-de-vie', '/vie-scolaire', '/assets/js/app.js', '/robots.txt', '/?x=1', '/palmares?utm_source=test']
// Chemins réservés de Firebase Hosting : ils ne doivent JAMAIS être redirigés (réinitialisation du mot de passe, init Firebase)
const RESERVES = ['/__/firebase/init.json', '/__/firebase/init.js', '/__/auth/handler', '/__/auth/iframe', '/__/auth/action', '/__/auth/links']

let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const get = (url) => fetch(url, { redirect: 'manual', headers: { 'user-agent': 'lynaqe-check-redirects' } })
const estRedirection = (s) => s >= 300 && s < 400

console.log(`Mode : ${MODE}   Hôtes : ${HOSTS.join(', ')}`)
for (const host of HOSTS) {
  console.log(`\n=== ${host} ===`)
  let base
  try { base = await get(host + '/') } catch (e) { ok(false, 'hôte joignable', e.message); continue }

  console.log('\n[1] Chemins réservés Firebase (jamais redirigés, quel que soit le mode)')
  for (const p of RESERVES) {
    const r = await get(host + p)
    ok(!estRedirection(r.status) && r.status < 500, `${p} : pas de redirection (statut ${r.status})`, `${r.status} → ${r.headers.get('location')}`)
  }
  const init = await get(host + '/__/firebase/init.json')
  ok(init.status === 200 && /json/.test(init.headers.get('content-type') || ''), '/__/firebase/init.json : 200 JSON (configuration Firebase servie)', `${init.status} ${init.headers.get('content-type')}`)
  for (const p of ['/__/auth/handler', '/__/auth/action']) {
    const r = await get(host + p)
    ok(r.status === 200, `${p} : 200 (page d’action Auth intacte — indispensable à la réinitialisation du mot de passe)`, `statut ${r.status}`)
  }

  console.log(`\n[2] Chemins publics (${MODE === 'baseline' ? 'aucune redirection attendue' : 'redirection ' + CODE + ' attendue vers ' + ORIGIN})`)
  for (const p of REDIRIGES) {
    const r = await get(host + p)
    const loc = r.headers.get('location')
    if (MODE === 'baseline') ok(!estRedirection(r.status), `${p} : pas de redirection (statut ${r.status})`, `${r.status} → ${loc}`)
    else ok(r.status === CODE && loc === ORIGIN + p, `${p} → ${CODE} ${ORIGIN}${p}`, `${r.status} → ${loc}`)
  }

  if (MODE !== 'baseline') {
    console.log('\n[3] Destination : un seul saut, pas de boucle')
    for (const p of ['/', '/palmares', '/lecon-de-vie']) {
      const r1 = await get(host + p)
      const loc = r1.headers.get('location')
      if (!loc) { ok(false, `${p} : Location absent`, String(r1.status)); continue }
      const r2 = await get(loc)
      // www répond directement (200) ou, au pire, par un autre saut vers le même site — jamais vers l’ancienne adresse
      ok(r2.status === 200, `${p} : ${loc} répond 200 directement`, `${r2.status} → ${r2.headers.get('location')}`)
      ok(!/web\.app|firebaseapp\.com/.test(r2.headers.get('location') || ''), `${p} : www ne renvoie pas vers l’ancienne adresse`)
    }
    const c = (await get(host + '/palmares')).headers.get('cache-control')
    console.log(`  ℹ Cache-Control de la redirection : ${c || '(absent)'}` + (MODE === '301' ? ' — une 301 peut être mise en cache par les navigateurs : le retour arrière doit être anticipé' : ''))
  }
}
console.log(`\n${fail ? '✖' : '✔'} ${pass} réussis, ${fail} échoués`)
process.exitCode = fail ? 1 : 0
