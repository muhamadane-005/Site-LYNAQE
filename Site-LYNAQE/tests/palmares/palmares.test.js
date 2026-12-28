const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../assets/js/pages/palmares-logic.js');

/* Ancienne fiche (un seul prix, champs plats) : exactement ce que l'ancien formulaire enregistrait */
const OLD = (o) => Object.assign({ nom: 'Élève Ancien', classe: 'T S2', concours: 'Concours général', matiere: 'SVT', distinction: 'Premier Prix', niveau: 'Niveau National', annee: '2024/2025', img: 'https://example.com/a.jpg' }, o);

test('cas 1 / 9 — une ancienne fiche à un seul prix reste valable et donne exactement un prix', () => {
  const f = P.fiche(Object.assign(OLD(), { _id: 'a1' }));
  assert.equal(f.nom, 'Élève Ancien');
  assert.deepEqual(f.distinctions, [{ distinction: 'Premier Prix', matiere: 'SVT', niveau: 'Niveau National' }]);
  assert.equal(f.annee, '2024/2025'); assert.equal(f.img, 'https://example.com/a.jpg');
  assert.deepEqual(P.count([OLD()]), { laureats: 1, distinctions: 1 });
});

test('cas 2 — deux prix dans deux matières, même année : UNE seule fiche avec deux prix', () => {
  const doc = OLD({ nom: 'Mouhamadane Fall', distinction: '1er prix', matiere: 'Mathématiques',
    distinctions: [{ distinction: '1er prix', matiere: 'Mathématiques', niveau: 'Niveau National' }, { distinction: 'Premier accessit', matiere: 'Anglais', niveau: 'Niveau National' }] });
  const g = P.groupFiches([doc]);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].distinctions.map((d) => d.distinction + '/' + d.matiere), ['1er prix/Mathématiques', 'Premier accessit/Anglais']);
  assert.deepEqual(P.count([doc]), { laureats: 1, distinctions: 2 });     // plusieurs prix ≠ plusieurs lauréats
});

test('cas 3 — trois prix ou davantage : tous présents', () => {
  const ds = ['Premier Prix', 'Deuxième Prix', 'Premier accessit', 'Mention'].map((d, i) => ({ distinction: d, matiere: 'M' + i, niveau: '' }));
  const g = P.groupFiches([OLD({ distinctions: ds })]);
  assert.equal(g[0].distinctions.length, 4);
  assert.deepEqual(P.count([OLD({ distinctions: ds })]), { laureats: 1, distinctions: 4 });
});

test('un tableau « distinctions » vide ou invalide retombe sur les champs d’origine, sans perdre le prix', () => {
  assert.equal(P.distinctionsOf(OLD({ distinctions: [] })).length, 1);
  assert.equal(P.distinctionsOf(OLD({ distinctions: [{ matiere: 'x' }, null] })).length, 1);
  assert.deepEqual(P.distinctionsOf({ nom: 'X' }), []);
});

test('regroupement à l’affichage : anciennes fiches du même élève, même année, même concours → une carte, sans doublon', () => {
  const docs = [
    Object.assign(OLD({ nom: 'Awa  Diop', distinction: '1er prix', matiere: 'Mathématiques', img: '' }), { _id: 'd1' }),
    Object.assign(OLD({ nom: 'awa diop', distinction: 'Premier accessit', matiere: 'Anglais', img: 'https://example.com/awa.jpg', classe: '' }), { _id: 'd2' }),
    Object.assign(OLD({ nom: 'Awa Diop', distinction: '1er prix', matiere: 'Mathématiques' }), { _id: 'd3' })      // doublon exact
  ];
  const g = P.groupFiches(docs);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].ids, ['d1', 'd2', 'd3']);
  assert.equal(g[0].distinctions.length, 2, 'le doublon exact n’est pas répété');
  assert.equal(g[0].img, 'https://example.com/awa.jpg', 'la photo disponible est conservée');
  assert.equal(g[0].classe, 'T S2');
});

test('on ne mélange jamais les années ni les concours : même élève, autre année → autre carte', () => {
  const g = P.groupFiches([OLD({ annee: '2024/2025' }), OLD({ annee: '2025/2026' }), OLD({ annee: '2025-2026', concours: 'Miss Maths' })]);
  assert.equal(g.length, 3);
  assert.deepEqual(g.map((f) => f.annee), ['2024/2025', '2025/2026', '2025/2026']);
});

test('deux élèves différents ne sont jamais fusionnés', () => {
  assert.equal(P.groupFiches([OLD({ nom: 'Awa Diop' }), OLD({ nom: 'Awa Sow' })]).length, 2);
});

test('cas 4 / 5 — photo : une seule photo pour plusieurs prix ; sans photo, initiales de remplacement', () => {
  const f = P.groupFiches([OLD({ distinctions: [{ distinction: 'A', matiere: '', niveau: '' }, { distinction: 'B', matiere: '', niveau: '' }] })])[0];
  assert.equal(f.img, 'https://example.com/a.jpg');
  assert.equal(P.groupFiches([OLD({ img: null })])[0].img, '');
  assert.equal(P.initials('Mouhamadane Fall'), 'MF');
  assert.equal(P.initials('Awa'), 'A');
  assert.equal(P.initials('  '), '');
});

test('années : normalisation, tri décroissant, « sans année » à part', () => {
  assert.equal(P.yearLabel('2025-2026'), '2025/2026');
  assert.equal(P.yearLabel(' 2025 / 2026 '), '2025/2026');
  assert.equal(P.yearLabel('2026'), '2026');
  const fs = P.groupFiches([OLD({ nom: 'A', annee: '2023/2024' }), OLD({ nom: 'B', annee: '2025/2026' }), OLD({ nom: 'C', annee: '2025-2026' }), OLD({ nom: 'D', annee: '' }), OLD({ nom: 'E', annee: '2024/2025' })]);
  const y = P.years(fs);
  assert.deepEqual(y.list, ['2025/2026', '2024/2025', '2023/2024']);
  assert.equal(y.undated, true);
  assert.deepEqual(P.byYear(fs).map((g) => g.annee + ':' + g.fiches.length), ['2025/2026:2', '2024/2025:1', '2023/2024:1', ':1']);
});

test('cas 6 — filtre par année : seules les fiches de cette année', () => {
  const fs = P.groupFiches([OLD({ nom: 'A', annee: '2024/2025' }), OLD({ nom: 'B', annee: '2025/2026' }), OLD({ nom: 'C', annee: '' })]);
  assert.deepEqual(P.filter(fs, { year: '2025/2026' }).map((f) => f.nom), ['B']);
  assert.deepEqual(P.filter(fs, { year: P.NO_YEAR }).map((f) => f.nom), ['C']);
});

test('cas 7 — « Toutes les années » : tous les lauréats, une seule fois chacun', () => {
  const fs = P.groupFiches([OLD({ nom: 'A', annee: '2024/2025' }), OLD({ nom: 'B', annee: '2025/2026', distinctions: [{ distinction: 'x', matiere: 'm1', niveau: '' }, { distinction: 'y', matiere: 'm2', niveau: '' }] }), OLD({ nom: 'C', annee: '' })]);
  const all = P.filter(fs, { year: '' });
  assert.equal(all.length, 3);
  assert.equal(new Set(all.map((f) => f.key + f.nom)).size, 3);
  assert.deepEqual(P.filter(fs, { year: '', concours: 'Miss Maths' }), []);
  assert.equal(P.filter(fs, { year: '2025/2026', concours: 'Concours général' }).length, 1);
});

test('médailles : correspondance intitulé → couleur (anciens et nouveaux intitulés)', () => {
  assert.equal(P.medalClass('Premier Prix'), 'or'); assert.equal(P.medalClass('1er prix en Mathématiques'), 'or'); assert.equal(P.medalClass('Médaille d\'or'), 'or');
  assert.equal(P.medalClass('Deuxième Prix'), 'arg'); assert.equal(P.medalClass('Troisième Prix'), 'bro');
  assert.equal(P.medalClass('Premier accessit'), 'hon'); assert.equal(P.medalClass(''), 'hon');
});

test('enregistrement : un seul prix = champs d’origine seulement (comme avant) ; ≥ 2 prix = tableau + 1er prix recopié', () => {
  const one = P.distinctionFields([{ distinction: 'Premier Prix', matiere: 'SVT', niveau: 'Niveau National' }]);
  assert.deepEqual(one, { distinction: 'Premier Prix', matiere: 'SVT', niveau: 'Niveau National', distinctions: null });
  const two = P.distinctionFields([{ distinction: '1er prix', matiere: 'Maths', niveau: 'N' }, { distinction: 'Premier accessit', matiere: 'Anglais', niveau: 'N' }]);
  assert.equal(two.distinction, '1er prix'); assert.equal(two.matiere, 'Maths'); assert.equal(two.distinctions.length, 2);
  assert.deepEqual(P.distinctionFields([]), { distinction: '', matiere: '', niveau: '', distinctions: null });
});

test('cas 8 — retirer ou modifier UN prix laisse les autres intacts', () => {
  const doc = OLD({ distinctions: [{ distinction: 'A', matiere: 'm1', niveau: 'n' }, { distinction: 'B', matiere: 'm2', niveau: 'n' }, { distinction: 'C', matiere: 'm3', niveau: 'n' }] });
  const list = P.distinctionsOf(doc); list.splice(1, 1);                       // on retire B
  assert.deepEqual(list.map((d) => d.distinction), ['A', 'C']);
  const edit = P.distinctionsOf(doc); edit[2].distinction = 'C2';              // on modifie C
  assert.deepEqual(edit.map((d) => d.distinction), ['A', 'B', 'C2']);
  assert.deepEqual(P.distinctionsOf(doc).map((d) => d.distinction), ['A', 'B', 'C'], 'le document d’origine n’est pas modifié');
});

test('validation du formulaire', () => {
  const ok = { nom: 'A B', concours: 'Concours général', distinctions: [{ distinction: 'Premier Prix', matiere: 'SVT' }] };
  assert.equal(P.validate(ok).ok, true);
  assert.match(P.validate(Object.assign({}, ok, { nom: ' ' })).error, /nom/);
  assert.match(P.validate(Object.assign({}, ok, { concours: '' })).error, /concours/);
  assert.match(P.validate(Object.assign({}, ok, { distinctions: [] })).error, /au moins un prix/);
  assert.match(P.validate(Object.assign({}, ok, { distinctions: [{ distinction: '' }] })).error, /n° 1/);
  assert.match(P.validate(Object.assign({}, ok, { distinctions: [ok.distinctions[0], { distinction: 'premier prix', matiere: 'svt' }] })).error, /déjà saisi/);
  assert.equal(P.validate(Object.assign({}, ok, { distinctions: [ok.distinctions[0], { distinction: 'Premier Prix', matiere: 'Anglais' }] })).ok, true, 'même intitulé dans une autre matière : permis');
  assert.match(P.validate(Object.assign({}, ok, { distinctions: Array.from({ length: 21 }, (_, i) => ({ distinction: 'P' + i })) })).error, /Vingt/);
});

test('robustesse : documents vides ou incomplets ne cassent rien', () => {
  assert.deepEqual(P.groupFiches(null), []);
  assert.deepEqual(P.groupFiches([{}, null, { _id: 'x' }]), []);
  assert.equal(P.groupFiches([{ _id: 'z', nom: 'Sans prix' }]).length, 1);
  assert.deepEqual(P.years([]), { list: [], undated: false });
});
