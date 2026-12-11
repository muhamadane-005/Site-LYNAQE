/* Aide aux tests de règles : dans le modèle d'authentification par e-mail, tout compte connecté doit avoir un profil users/{uid}
   { role, actif } créé par le Super Administrateur (sinon la connexion Firebase ne donne AUCUN droit : inscription publique).
   seedSessions() complète les profils manquants pour les comptes déjà semés : un profil ASCA reçoit users/{uid} { role: 'asca' },
   une fiche élève { role: 'eleve' }. Les tests utilisent env.authenticatedContext(uid). Les comptes désactivés ou sans profil sont
   testés dans users.rules.test.js. */
const { collection, getDocs, doc, getDoc, setDoc } = require('firebase/firestore');

async function seedSessions(env) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    for (const [c, role] of [['asca-users', 'asca'], ['students', 'eleve']]) {
      for (const x of (await getDocs(collection(d, c))).docs) {
        if (!(await getDoc(doc(d, 'users/' + x.id))).exists()) await setDoc(doc(d, 'users/' + x.id), { role, actif: true });
      }
    }
  });
}
const SV = {};   // plus de jeton à version : conservé vide pour les tests qui le passent encore en revendications
module.exports = { seedSessions, SV };
