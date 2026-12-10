const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../assets/js/asca/criteria.js');
const S = require('../../assets/js/asca/scoring.js');
const { buildSimulation } = require('../simulation/simulation.js');

const full = (a, b, c, d, e) => ({ c1: a, c2: b, c3: c, c4: d, c5: e });
const ev = (date, classeId, scores, status = 'validee') => ({ date, classeId, scores, status });

/* ───────── Critères ───────── */
test('cinq critères communs c1…c5, coefficients égaux par défaut', () => {
  assert.deepEqual(C.DEFAULT.criteria.map((c) => c.key), ['c1', 'c2', 'c3', 'c4', 'c5']);
  assert.ok(C.DEFAULT.criteria.every((c) => c.coef === 1 && c.label.length > 5));
  assert.equal(C.validate(C.defaults()).ok, true);
});

test('aucun critère ne concerne les tâches spécifiques ASCA (elles n’influencent pas le classement)', () => {
  const labels = C.DEFAULT.criteria.map((c) => c.label.toLowerCase()).join(' ');
  for (const mot of ['arrosage', 'initiative', 'ambassad', 'zone particulière']) assert.ok(!labels.includes(mot), mot);
});

test('validation de la configuration : cinq critères, intitulés, coefficients bornés', () => {
  const cfg = C.defaults();
  cfg.criteria.pop();
  assert.equal(C.validate(cfg).ok, false);
  for (const coef of [0, -1, 11, NaN, 'abc']) { const c = C.defaults(); c.criteria[2].coef = coef; assert.equal(C.validate(c).ok, false, String(coef)); }
  const e = C.defaults(); e.criteria[0].label = '   '; assert.equal(C.validate(e).ok, false);
  const k = C.defaults(); k.criteria[1].key = 'zz'; assert.equal(C.validate(k).ok, false);
  const f = C.defaults(); f.formula = 'magique'; assert.equal(C.validate(f).ok, false);
  const ok = C.defaults(); ok.criteria[0].coef = 2.5; ok.criteria[0].label = 'Nouvel intitulé'; assert.equal(C.validate(ok).ok, true);
  assert.equal(C.validate(null).ok, false);
});

test('notes valides : 0 à 20 inclus, null = non noté, rien d’autre', () => {
  for (const v of [0, 20, 7.5, null]) assert.equal(C.isValidScore(v), true, String(v));
  for (const v of [-0.1, 20.1, NaN, Infinity, '12', undefined, {}]) assert.equal(C.isValidScore(v), false, String(v));
  assert.equal(C.scoresAreValid({ c1: 10, c2: null }), true);
  assert.equal(C.scoresAreValid({ c1: 10, c9: 12 }), false); // clé inconnue
  assert.equal(C.scoresAreValid({ c1: 21 }), false);
  assert.equal(C.scoresAreValid(null), false);
});

/* ───────── Semaines ISO ───────── */
test('semaines ISO (2026 compte 53 semaines)', () => {
  assert.equal(S.weekId(new Date('2026-11-29T00:00:00Z')), '2026-W48'); // dimanche
  assert.equal(S.weekId(new Date('2026-11-23T00:00:00Z')), '2026-W48'); // lundi
  assert.equal(S.weekId(new Date('2026-12-31T00:00:00Z')), '2026-W53');
  assert.equal(S.weekId(new Date('2027-01-03T00:00:00Z')), '2026-W53');
  assert.equal(S.weekId(new Date('2027-01-04T00:00:00Z')), '2027-W01');
  assert.equal(S.dateKey(S.weekStart('2026-W48')), '2026-11-23');
  assert.equal(S.weekStart('2026-W54'), null);
  assert.equal(S.weekStart('2026-W00'), null);
  assert.equal(S.weekStart('n’importe quoi'), null);
  assert.equal(S.previousWeekId('2026-W48'), '2026-W47');
  assert.equal(S.previousWeekId('2027-W01'), '2026-W53');
  assert.deepEqual(S.weekDays('2026-W48'), ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']);
});

test('dates : parseKey refuse les dates impossibles', () => {
  assert.ok(S.parseKey('2026-11-29'));
  assert.equal(S.parseKey('2026-02-31'), null);
  assert.equal(S.parseKey('2026-13-01'), null);
  assert.equal(S.parseKey('29/11/2026'), null);
});

/* ───────── Moyennes ───────── */
test('moyenne journalière = somme pondérée / somme des coefficients', () => {
  assert.equal(S.dailyAverage(full(10, 12, 14, 16, 18)), 14);
  const cfg = C.defaults(); cfg.criteria.forEach((c, i) => { c.coef = [1, 2, 1, 2, 1][i]; });
  assert.equal(S.dailyAverage(full(10, 10, 10, 20, 20), cfg), 14.29); // (10+20+10+40+20)/7
  assert.equal(S.dailyAverage(full(0, 0, 0, 0, 0)), 0);                // un vrai zéro reste un zéro
  assert.equal(S.dailyAverage(full(20, 20, 20, 20, 20)), 20);
});

test('une journée incomplète ou invalide n’a PAS de moyenne (jamais transformée en zéro)', () => {
  assert.equal(S.dailyAverage({ c1: 10, c2: 10, c3: 10, c4: 10 }), null);
  assert.equal(S.dailyAverage(full(10, 10, 10, 10, null)), null);
  assert.equal(S.dailyAverage(full(10, 10, 10, 10, 21)), null);
  assert.equal(S.dailyAverage(null), null);
  assert.equal(S.isCompleteDay(full(1, 2, 3, 4, 5)), true);
});

test('moyenne hebdomadaire : les journées non évaluées sont EXCLUES, pas comptées zéro', () => {
  const w = S.weeklyAverage([ev('2026-11-23', 'a', full(14, 14, 14, 14, 14)), ev('2026-11-24', 'a', full(16, 16, 16, 16, 16))]);
  assert.deepEqual(w, { average: 15, days: 2 }); // et non (14+16+0)/3
});

test('seules les évaluations VALIDÉES et COMPLÈTES comptent', () => {
  const w = S.weeklyAverage([
    ev('2026-11-23', 'a', full(10, 10, 10, 10, 10)),
    ev('2026-11-24', 'a', full(20, 20, 20, 20, 20), 'brouillon'),
    ev('2026-11-25', 'a', full(20, 20, 20, 20, 20), 'soumise'),
    ev('2026-11-26', 'a', full(20, 20, 20, 20, null)),
  ]);
  assert.deepEqual(w, { average: 10, days: 1 });
  assert.deepEqual(S.weeklyAverage([]), { average: null, days: 0 });
  assert.deepEqual(S.weeklyAverage(null), { average: null, days: 0 });
});

test('note finale proposée : formule configurable, jamais de valeur inventée', () => {
  assert.equal(S.proposedFinal({ average: 14.5, days: 3 }), 14.5);
  assert.equal(S.proposedFinal({ average: null, days: 0 }), null);
  assert.equal(S.proposedFinal({ average: 14, days: 1 }, { formula: 'inconnue' }), null);
});

/* ───────── Classement ───────── */
const classes = [{ id: 'a', nom: 'A', cycle: 'lycee' }, { id: 'b', nom: 'B', cycle: 'lycee' }, { id: 'c', nom: 'C', cycle: 'college' }, { id: 'd', nom: 'D', cycle: 'college' }];

test('classement : tri décroissant, ex æquo au même rang (1, 2, 2, 4), non évaluées à la fin', () => {
  const e = [
    ev('2026-11-23', 'a', full(18, 18, 18, 18, 18)),
    ev('2026-11-23', 'b', full(15, 15, 15, 15, 15)),
    ev('2026-11-23', 'c', full(15, 15, 15, 15, 15)),
  ];
  const r = S.rankWeek([...classes, { id: 'e', nom: 'E', cycle: 'lycee' }], e, '2026-W48');
  assert.deepEqual(r.map((x) => [x.classe, x.rank, x.status]), [['A', 1, 'classée'], ['B', 2, 'classée'], ['C', 2, 'classée'], ['D', null, 'non évaluée'], ['E', null, 'non évaluée']]);
  assert.equal(r[0].average, 18); assert.equal(r[0].days, 1);
});

test('classement : ex æquo suivi d’un classe — le rang saute (1, 2, 2, 4)', () => {
  const e = [
    ev('2026-11-23', 'a', full(18, 18, 18, 18, 18)), ev('2026-11-23', 'b', full(15, 15, 15, 15, 15)),
    ev('2026-11-23', 'c', full(15, 15, 15, 15, 15)), ev('2026-11-23', 'd', full(10, 10, 10, 10, 10)),
  ];
  assert.deepEqual(S.rankWeek(classes, e, '2026-W48').map((x) => x.rank), [1, 2, 2, 4]);
});

test('classement : seules les évaluations de LA semaine comptent ; évolution vs semaine précédente', () => {
  const e = [
    ev('2026-11-16', 'a', full(12, 12, 12, 12, 12)), // semaine précédente (W47)
    ev('2026-11-23', 'a', full(15, 15, 15, 15, 15)), // semaine courante (W48)
    ev('2026-11-30', 'a', full(20, 20, 20, 20, 20)), // semaine suivante : ignorée
  ];
  const [a] = S.rankWeek(classes, e, '2026-W48');
  assert.equal(a.average, 15); assert.equal(a.days, 1); assert.equal(a.evolution, 3);
  const [first] = S.rankWeek(classes, e, '2026-W47');
  assert.equal(first.evolution, null); // pas de semaine antérieure
});

test('classement : un brouillon ne classe personne', () => {
  const r = S.rankWeek(classes, [ev('2026-11-23', 'a', full(20, 20, 20, 20, 20), 'brouillon')], '2026-W48');
  assert.ok(r.every((x) => x.status === 'non évaluée' && x.rank === null));
});

test('simulation : cohérence du jeu de données (aucune donnée réelle, tout est marqué)', () => {
  const sim = buildSimulation('2026-W47');
  assert.ok([...sim.classes, ...sim.users, ...sim.evals].every((d) => d.simulation === true));
  assert.ok(sim.classes.every((c) => c.nom.startsWith('SIM')));
  assert.ok(sim.users.every((u) => u.nom.startsWith('SIM') && u.email.endsWith('@asca.lynaqe.sn')));
  const r = S.rankWeek(sim.classes, sim.evals, '2026-W47');
  const byId = Object.fromEntries(r.map((x) => [x.classeId, x]));
  assert.equal(byId['sim-5a'].days, 3, 'jours non évalués exclus');
  assert.equal(byId['sim-2a'].days, 4, 'le brouillon est exclu');
  assert.equal(byId['sim-vide'].status, 'non évaluée');
  assert.equal(byId['sim-6a'].days, 5);
  assert.deepEqual(r.filter((x) => x.rank).map((x) => x.rank), [...r.filter((x) => x.rank).map((x) => x.rank)].sort((a, b) => a - b));
  // déterministe : deux générations identiques
  assert.deepEqual(buildSimulation('2026-W47').evals, sim.evals);
});

test('critères versionnés : chaque journée est calculée avec la version utilisée lors de la saisie', () => {
  const v1 = C.defaults();                                   // coefficients égaux
  const v2 = C.defaults(); v2.version = 2; v2.criteria[0].coef = 3; // la version 2 pèse davantage le critère 1
  const scores = full(20, 10, 10, 10, 10);
  assert.equal(S.dailyAverage(scores, v1), 12);              // (20+10+10+10+10)/5
  assert.equal(S.dailyAverage(scores, v2), 14.29);           // (60+10+10+10+10)/7
  const evals = [
    { date: '2026-11-23', classeId: 'a', scores, status: 'validee', criteriaVersion: 1 },
    { date: '2026-11-24', classeId: 'a', scores, status: 'validee', criteriaVersion: 2 },
  ];
  const resolver = (e) => (e.criteriaVersion === 2 ? v2 : v1);
  assert.deepEqual(S.weeklyAverage(evals, resolver), { average: 13.14, days: 2 }); // (12 + 14,2857…) / 2, un seul arrondi final
  // changer les coefficients plus tard ne réécrit PAS les journées déjà validées avec l'ancienne version
  assert.equal(S.dailyAverage(scores, resolver(evals[0])), 12);
  const r = S.rankWeek([{ id: 'a', nom: 'A', cycle: 'lycee' }], evals, '2026-W48', resolver);
  assert.equal(r[0].average, 13.14);
});

test('arrondi robuste : 13,145 devient 13,15 (pas 13,14) ; pas de biais de double arrondi', () => {
  assert.equal(S.round2(13.145), 13.15);
  assert.equal(S.round2(1.005), 1.01);
  assert.equal(S.round2(2.5), 2.5);
  // trois journées pondérées : moyenne calculée sur les valeurs exactes
  const cfg = C.defaults(); cfg.criteria.forEach((c, i) => { c.coef = [1, 2, 1, 2, 1][i]; });
  const ev = (d, sc) => ({ date: d, classeId: 'a', scores: sc, status: 'validee' });
  const w = S.weeklyAverage([ev('2026-11-23', full(10, 10, 10, 20, 20)), ev('2026-11-24', full(10, 10, 10, 20, 20)), ev('2026-11-25', full(10, 10, 10, 20, 19))], cfg);
  assert.equal(w.days, 3); assert.equal(w.average, 14.24); // (14,2857 + 14,2857 + 14,1429) / 3
});

test('le classement refuse silencieusement des classes sans « id » : l’intégration doit fournir { id, nom, cycle }', () => {
  // Régression : des documents Firestore (champ _id) passés tels quels ne classent personne. Le module les convertit explicitement.
  const e = [ev('2026-11-23', 'a', full(15, 15, 15, 15, 15))];
  const brut = S.rankWeek([{ _id: 'a', nom: 'A', cycle: 'lycee' }], e, '2026-W48');
  assert.equal(brut[0].status, 'non évaluée');
  const convertis = S.rankWeek([{ _id: 'a', nom: 'A', cycle: 'lycee' }].map((c) => ({ id: c._id, nom: c.nom, cycle: c.cycle })), e, '2026-W48');
  assert.equal(convertis[0].rank, 1);
});
