/* Aide aux tests de règles : depuis le contrôle de SESSION (compte actif + version de session à jour), toute session doit avoir son
   registre `comptes/{uid}` { actif: true, securityVersion: 1 } et un jeton portant `sv: 1`.
   seedSessions() crée ce registre pour tous les comptes déjà semés (users, asca-users, students) ; les tests utilisent
   env.authenticatedContext(uid, { sv: 1 }). Les comptes volontairement désactivés ou périmés sont testés dans auth.rules.test.js. */
const { collection, getDocs, doc, setDoc } = require('firebase/firestore');

async function seedSessions(env) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore(), uids = new Set();
    for (const c of ['users', 'asca-users', 'students']) (await getDocs(collection(d, c))).forEach((x) => uids.add(x.id));
    for (const uid of uids) await setDoc(doc(d, 'comptes/' + uid), { uid, actif: true, securityVersion: 1 }, { merge: true });
  });
}
const SV = { sv: 1 };
module.exports = { seedSessions, SV };
