const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../../assets/js/asca/insights.js');
const S = require('../../assets/js/asca/scoring.js');
const C = require('../../assets/js/asca/criteria.js');

const CFG = C.defaults();
const full = (n) => ({ c1: n, c2: n, c3: n, c4: n, c5: n });
const ev = (date, classeId, n, status = 'validee') => ({ date, classeId, cycle: 'lycee', status, scores: full(n) });

test('année scolaire : de septembre à août', () => {
  assert.equal(I.schoolYear('2025-09-01'), '2025-2026');
  assert.equal(I.schoolYear('2026-08-31'), '2025-2026');
  assert.equal(I.schoolYear('2026-01-15'), '2025-2026');
  assert.equal(I.schoolYear('2026-09-01'), '2026-2027');
  assert.equal(I.schoolYear('pas-une-date'), null);
});

test('année scolaire : une semaine appartient à l’année de son jeudi', () => {
  assert.equal(I.schoolYearOfWeek('2025-W36'), '2025-2026'); // 1er sept. 2025 = lundi, jeudi 4 sept.
  assert.equal(I.schoolYearOfWeek('2026-W35'), '2025-2026'); // 24 → 30 août 2026
  assert.equal(I.schoolYearOfWeek('2026-W36'), '2026-2027'); // jeudi 3 sept. 2026
  assert.equal(I.schoolYearOfWeek('n/a'), null);
});

test('année scolaire : bornes, validité, semaines (52 ou 53, sans doublon, sans trou)', () => {
  assert.deepEqual(I.yearBounds('2025-2026'), { from: '2025-09-01', to: '2026-08-31' });
  assert.equal(I.yearBounds('2025-2027'), null);
  assert.equal(I.isSchoolYear('2025-2026'), true);
  assert.equal(I.isSchoolYear('2025-2025'), false);
  const w = I.weeksOfYear('2025-2026');
  assert.ok(w.length === 52 || w.length === 53, 'semaines : ' + w.length);
  assert.equal(new Set(w).size, w.length);
  assert.equal(w[0], '2025-W36');
  for (let i = 1; i < w.length; i++) assert.equal(S.previousWeekId(w[i]), w[i - 1], 'trou avant ' + w[i]);
  assert.deepEqual(I.weeksOfYear('n/a'), []);
});

test('années proposées : celles des données, plus l’année en cours, la plus récente d’abord', () => {
  const ys = I.yearsFrom(['2024-10-05', '2025-02-01', 'x'], new Date(Date.UTC(2026, 10, 30)));
  assert.deepEqual(ys, ['2026-2027', '2024-2025']);
  assert.deepEqual(I.yearsFrom([], new Date(Date.UTC(2026, 0, 10))), ['2025-2026']);
});

const classes = [
  { id: 'a', nom: 'SIM A', cycle: 'lycee' }, { id: 'b', nom: 'SIM B', cycle: 'lycee' },
  { id: 'c', nom: 'SIM C', cycle: 'college' }, { id: 'z', nom: 'SIM Z', cycle: 'college' }
];

test('statistiques : moyennes par semaine, par cycle et par classe ; une classe sans donnée reste « sans donnée »', () => {
  const w = '2026-W10', days = S.weekDays(w);
  const evals = [ev(days[0], 'a', 16), ev(days[1], 'a', 14), ev(days[0], 'b', 10), { ...ev(days[0], 'c', 12), cycle: 'college' }];
  const st = I.statsFor(evals, classes, CFG, [w]);
  assert.equal(st.perWeek.length, 1);
  assert.equal(st.perWeek[0].lycee, 12.5);      // (15 + 10) / 2
  assert.equal(st.perWeek[0].college, 12);
  const z = st.perClass.find((c) => c.id === 'z');
  assert.equal(z.average, null);                 // jamais zéro
  assert.equal(st.perClass[st.perClass.length - 1].id, 'z');
  assert.equal(st.perClass[0].id, 'a');
  assert.equal(st.totals.classesEvaluated, 3);
  assert.equal(st.totals.validatedDays, 4);
});

test('statistiques : brouillons et soumises exclus des moyennes mais comptés par statut', () => {
  const w = '2026-W10', d = S.weekDays(w);
  const st = I.statsFor([ev(d[0], 'a', 18), ev(d[1], 'a', 2, 'brouillon'), ev(d[2], 'a', 2, 'soumise')], classes, CFG, [w]);
  assert.equal(st.perClass[0].average, 18);
  assert.deepEqual(st.totals.byStatus, { brouillon: 1, soumise: 1, validee: 1 });
});

test('statistiques : semaines sans donnée absentes, couverture en pourcentage, évaluations hors période ignorées', () => {
  const w1 = '2026-W10', w2 = '2026-W11';
  const d1 = S.weekDays(w1);
  const st = I.statsFor([ev(d1[0], 'a', 15), ev(S.weekDays('2026-W20')[0], 'a', 5)], classes, CFG, [w1, w2]);
  assert.deepEqual(st.perWeek.map((x) => x.weekId), [w1]);
  assert.equal(st.totals.coverage, Math.round((1 / (4 * 5 * 1)) * 100));
  assert.equal(I.statsFor([], classes, CFG, [w1]).totals.coverage, null);
  assert.equal(I.statsFor([], [], CFG, []).perClass.length, 0);
});

test('statistiques : versions de critères respectées (résolveur)', () => {
  const w = '2026-W10', d = S.weekDays(w);
  const v2 = C.validate({ version: 2, criteria: CFG.criteria.map((c, i) => ({ ...c, coef: i === 0 ? 3 : 1 })), formula: 'moyenne' }).config;
  const e = { ...ev(d[0], 'a', 10), scores: { c1: 20, c2: 10, c3: 10, c4: 10, c5: 10 }, criteriaVersion: 2 };
  const st = I.statsFor([e], classes, (x) => (x.criteriaVersion === 2 ? v2 : CFG), [w]);
  assert.equal(st.perClass[0].average, 14.29);    // (20×3 + 10×4) / 7 : le coefficient 3 de la version 2 s'applique
});

test('tally : répartition par statut', () => {
  assert.deepEqual(I.tally([{ status: 'a' }, { status: 'b' }, { status: 'a' }, {}, null]), { a: 2, b: 1 });
  assert.deepEqual(I.tally([{ k: 'x' }], 'k'), { x: 1 });
});

test('archive : agrégats par classe de l’année, sans note individuelle', () => {
  const w = '2025-W40', d = S.weekDays(w);
  const arc = I.buildArchive('2025-2026', {
    classes, config: CFG,
    evals: [ev(d[0], 'a', 16), ev(d[1], 'a', 14), ev(d[0], 'b', 10), ev(S.weekDays('2024-W40')[0], 'a', 20)],
    ambassadors: [{ weekId: w, cycle: 'lycee', classeNom: 'SIM A' }, { weekId: '2024-W40', cycle: 'lycee', classeNom: 'Ancienne' }],
    reports: [{ weekId: w, cycle: 'lycee', classeNom: 'SIM A', status: 'archive' }, { weekId: w, cycle: 'college', classeNom: 'SIM C', status: 'soumis' }],
    initiatives: [{ title: 'Potager', status: 'realisee', cycle: 'lycee', createdAt: new Date(Date.UTC(2025, 10, 5)) }, { title: 'Ancienne', status: 'proposee', createdAt: new Date(Date.UTC(2024, 10, 5)) }],
    media: [{ createdAt: new Date(Date.UTC(2026, 1, 1)), published: true }, { createdAt: new Date(Date.UTC(2026, 2, 1)), published: false }, { createdAt: new Date(Date.UTC(2020, 2, 1)), published: true }]
  });
  assert.equal(arc.year, '2025-2026');
  assert.equal(arc.weeks.length, 1);
  assert.deepEqual(arc.weeks[0].rows.map((r) => [r.rank, r.classe, r.average]), [[1, 'SIM A', 15], [2, 'SIM B', 10]]);
  assert.equal(arc.summary.validatedDays, 3);
  assert.equal(arc.summary.ambassadorDesignations, 1);
  assert.equal(arc.summary.reports, 2);
  assert.equal(arc.summary.reportsValidated, 1);
  assert.equal(arc.summary.initiatives, 1);
  assert.equal(arc.summary.initiativesDone, 1);
  assert.equal(arc.summary.mediaTotal, 2);
  assert.equal(arc.summary.mediaPublished, 1);
  const json = JSON.stringify(arc);
  assert.ok(!json.includes('scores') && !json.includes('c1'), 'aucune note individuelle dans l’archive');
  assert.equal(I.buildArchive('n/a', {}), null);
});

test('archive : export CSV (séparateur « ; », virgule décimale, BOM)', () => {
  const csv = I.archiveCsv({ weeks: [{ weekId: '2025-W40', rows: [{ rank: 1, classe: 'SIM "A"; test', cycle: 'lycee', average: 15.5, days: 5 }] }] });
  assert.ok(csv.startsWith('﻿Semaine;Rang'));
  assert.match(csv, /2025-W40;1;"SIM ""A""; test";lycee;15,5;5/);
});

const at = (iso) => ({ toMillis: () => Date.parse(iso) });
const LOG = [
  { action: 'evaluation.validate', actorRole: 'admin_asca', actorUid: 'u1', target: 'asca-evaluations/2026-11-23_sim-2a', justification: '', at: at('2026-11-23T10:00:00Z') },
  { action: 'user.create', actorRole: 'surveillant', actorUid: 'u2', target: 'asca-users/x', justification: 'Rentrée', at: at('2026-11-24T09:00:00Z') },
  { action: 'evaluation.correction', actorRole: 'admin_asca', actorUid: 'u1', target: 'asca-evaluations/y', justification: 'Erreur de saisie; "double"', at: at('2026-11-25T23:30:00Z') }
];

test('journal d’audit : familles d’opérations', () => {
  assert.equal(I.auditFamily('evaluation.validate'), 'evaluation');
  assert.equal(I.auditFamily(''), '');
  assert.deepEqual(I.auditFamilies(LOG), ['evaluation', 'user']);
  assert.deepEqual(I.auditFamilies(null), []);
});

test('journal d’audit : filtres (texte, famille, rôle, période inclusive)', () => {
  assert.equal(I.filterAudit(LOG, {}).length, 3);
  assert.equal(I.filterAudit(LOG, { family: 'evaluation' }).length, 2);
  assert.equal(I.filterAudit(LOG, { role: 'surveillant' }).length, 1);
  assert.equal(I.filterAudit(LOG, { q: 'RENTRÉE' }).length, 1);                                     // insensible à la casse
  assert.equal(I.filterAudit(LOG, { q: 'sim-2a' }).length, 1);
  assert.equal(I.filterAudit(LOG, { from: '2026-11-24' }).length, 2);
  assert.equal(I.filterAudit(LOG, { to: '2026-11-25' }).length, 3);                                 // le dernier jour est inclus (23 h 30)
  assert.equal(I.filterAudit(LOG, { from: '2026-11-24', to: '2026-11-24' }).length, 1);
  assert.equal(I.filterAudit(LOG, { family: 'user', role: 'admin_asca' }).length, 0);
  assert.equal(I.filterAudit(null, {}).length, 0);
});

test('journal d’audit : export CSV (échappement, BOM, noms)', () => {
  const csv = I.auditCsv(LOG, (uid) => ({ u1: 'Admin ; SIM', u2: 'Surv' }[uid]));
  assert.ok(csv.startsWith('﻿Date (UTC);Auteur;Rôle;Action;Cible;Justification'));
  assert.match(csv, /2026-11-23T10:00:00\.000Z;"Admin ; SIM";admin_asca;evaluation\.validate;/);
  assert.match(csv, /"Erreur de saisie; ""double"""/);
  assert.equal(csv.split('\r\n').length, 4);
  assert.equal(I.msOf(null), 0);
  assert.equal(I.msOf(new Date(5)), 5);
});

test('médias : formats, taille et nom de fichier', () => {
  assert.equal(I.mediaKind('image/JPEG'), 'image');
  assert.equal(I.mediaKind('video/mp4'), 'video');
  assert.equal(I.mediaKind('application/pdf'), null);
  assert.equal(I.mediaKind('image/svg+xml'), null);   // SVG exclu : peut contenir du script
  assert.equal(I.validateMediaFile({ name: 'a.jpg', type: 'image/jpeg', size: 1000 }), null);
  assert.match(I.validateMediaFile({ name: 'a.pdf', type: 'application/pdf', size: 10 }), /format non accepté/);
  assert.match(I.validateMediaFile({ name: 'a.mp4', type: 'video/mp4', size: 26 * 1024 * 1024 }), /25 Mo/);
  assert.match(I.validateMediaFile({ name: 'a.png', type: 'image/png', size: 0 }), /vide/);
  assert.match(I.validateMediaFile(null), /Aucun fichier/);
  assert.equal(I.safeFileName('Été à l’école (1).JPG'), 'Ete-a-l-ecole-1.jpg');
  assert.equal(I.safeFileName('../../etc/passwd'), 'etc-passwd');
  assert.equal(I.safeFileName(''), 'fichier');
  assert.equal(I.fmtSize(2048), '2 Ko');
  assert.equal(I.fmtSize(5 * 1048576), '5 Mo');
});
