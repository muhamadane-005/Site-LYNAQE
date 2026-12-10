// OPTIONNEL — exécution hors ligne : si FIREBASE_SDK_FALLBACK=1, le SDK Firebase (gstatic.com) est servi depuis le paquet npm local
// (tests/rules/node_modules/firebase). Utile quand Google est injoignable depuis la machine de test. ⚠️ La version npm peut différer de
// celle du site (10.12.2) : les résultats obtenus ainsi restent à confirmer avec le vrai SDK dès que le réseau le permet.
// Importer ce module AVANT chromium.launch(). Sans la variable, il ne fait rien.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

if (process.env.FIREBASE_SDK_FALLBACK === '1') {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../rules/node_modules/firebase')
  const orig = chromium.launch.bind(chromium)
  chromium.launch = async (...a) => {
    const b = await orig(...a), nc = b.newContext.bind(b)
    b.newContext = async (...x) => {
      const c = await nc(...x)
      await c.route('https://www.gstatic.com/firebasejs/**', (r) => {
        const f = r.request().url().split('/').pop()
        try { r.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(path.join(dir, f)) }) } catch { r.abort() }
      })
      return c
    }
    return b
  }
}
