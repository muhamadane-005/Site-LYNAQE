const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../../assets/js/asca/routes.js');

test('hash vide, « # » ou ancre inconnue : aucune navigation', () => {
  assert.equal(R.parse(''), null);
  assert.equal(R.parse('#'), null);
  assert.equal(R.parse(undefined), null);
  assert.equal(R.parse('#partenaires'), null);
  assert.equal(R.parse('#/inconnu/page'), null);
});

test('accueil et pages institutionnelles existantes', () => {
  assert.deepEqual(R.parse('#/'), { mode: 'public', page: 'accueil' });
  for (const p of R.PAGES) assert.deepEqual(R.parse('#/pages/' + p), { mode: 'public', page: p });
  // page inconnue → accueil (jamais une page cassée)
  assert.deepEqual(R.parse('#/pages/nexiste-pas'), { mode: 'public', page: 'accueil' });
});

test('espaces Administration et Élève', () => {
  assert.deepEqual(R.parse('#/espace/administration'), { mode: 'admin' });
  assert.deepEqual(R.parse('#/espace/eleve'), { mode: 'eleve' });
  assert.deepEqual(R.parse('#/espace/professeur'), { mode: 'prof' });
});

test('rubrique ASCA : accueil, public, privé', () => {
  assert.deepEqual(R.parse('#/espace/asca'), { mode: 'asca', zone: 'accueil' });
  assert.deepEqual(R.parse('#/espace/asca/public'), { mode: 'asca', zone: 'public', section: 'presentation' });
  assert.deepEqual(R.parse('#/espace/asca/public/galerie'), { mode: 'asca', zone: 'public', section: 'galerie' });
  assert.deepEqual(R.parse('#/espace/asca/public/n-importe-quoi'), { mode: 'asca', zone: 'public', section: 'presentation' });
  assert.deepEqual(R.parse('#/espace/asca/prive'), { mode: 'asca', zone: 'prive', module: null });
  assert.deepEqual(R.parse('#/espace/asca/prive/evaluations'), { mode: 'asca', zone: 'prive', module: 'evaluations' });
  assert.deepEqual(R.parse('#/espace/asca/autre'), { mode: 'asca', zone: 'accueil' });
});

test('tolérance : slash final, casse, paramètres de requête', () => {
  assert.deepEqual(R.parse('#/Espace/ASCA/Public/'), { mode: 'asca', zone: 'public', section: 'presentation' });
  assert.deepEqual(R.parse('#/espace/asca/prive/reports?x=1'), { mode: 'asca', zone: 'prive', module: 'reports' });
});

test('un module privé malformé (injection de chemin) est ignoré', () => {
  assert.deepEqual(R.parse('#/espace/asca/prive/../../admin'), { mode: 'asca', zone: 'prive', module: null });
  assert.deepEqual(R.parse('#/espace/asca/prive/<script>'), { mode: 'asca', zone: 'prive', module: null });
  assert.deepEqual(R.parse('#/espace/asca/prive/' + 'a'.repeat(80)), { mode: 'asca', zone: 'prive', module: null });
});

test('build est l’inverse de parse', () => {
  const hashes = ['#/', '#/pages/palmares', '#/espace/administration', '#/espace/eleve', '#/espace/professeur', '#/espace/asca',
    '#/espace/asca/public/historique', '#/espace/asca/prive', '#/espace/asca/prive/calendar'];
  for (const h of hashes) assert.equal(R.build(R.parse(h)), h, h);
});

test('toutes les sections publiques ont un identifiant unique', () => {
  const ids = R.PUBLIC_SECTIONS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 8);
});
