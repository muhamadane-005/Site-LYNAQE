/* Rejoue les tests de l'API d'authentification contre le SERVEUR PORTABLE (sans Cloud Functions) sur les émulateurs Firestore + Auth.
   firebase emulators:exec --only firestore,auth --project demo-lynaqe "node functions/test/run-portable.mjs" */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..')
const PORT = 8788
const env = Object.assign({}, process.env, { PORT: String(PORT), PIN_PEPPER: process.env.PIN_PEPPER || 'poivre-de-test-0123456789', GCLOUD_PROJECT: 'demo-lynaqe', ALLOWED_ORIGINS: 'http://localhost:5500', API_BASE: `http://127.0.0.1:${PORT}/api/` })
const srv = spawn(process.execPath, [path.join(root, 'portable', 'server.js')], { env, stdio: ['ignore', 'inherit', 'inherit'] })
const alive = async () => { for (let i = 0; i < 100; i++) { try { await fetch(env.API_BASE + 'x', { method: 'POST' }); return true } catch { await new Promise((r) => setTimeout(r, 200)) } } return false }
let code = 1
try {
  if (!(await alive())) throw new Error('le serveur portable ne démarre pas')
  code = await new Promise((res) => spawn(process.execPath, ['--test', '--test-concurrency=1', path.join(here, 'callable.test.js'), path.join(here, 'portable.test.js')], { env, stdio: 'inherit' }).on('exit', res))
} finally { srv.kill() }
process.exit(code)
