const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../assets/js/exercices-logic.js');

const T = (iso) => Date.parse(iso);
const at = (iso) => ({ toMillis: () => Date.parse(iso) });

/* ───────── Niveau scolaire déduit de la classe ───────── */
test('niveau scolaire : déduit du texte de la classe, sans inventer', () => {
  assert.equal(X.niveauScolaire('Terminale S2', 'Lycée'), 'Terminale');
  assert.equal(X.niveauScolaire('Tle S1', 'Lycée'), 'Terminale');
  assert.equal(X.niveauScolaire('Première S1C', 'Lycée'), 'Première');
  assert.equal(X.niveauScolaire('1ère S2', 'Lycée'), 'Première');
  assert.equal(X.niveauScolaire('Seconde A', 'Lycée'), 'Seconde');
  assert.equal(X.niveauScolaire('2nde B', 'Lycée'), 'Seconde');
  assert.equal(X.niveauScolaire('5M1 A', 'Collège'), 'Collège');
  assert.equal(X.niveauScolaire('6e B', ''), 'Collège');
  assert.equal(X.niveauScolaire('', 'Collège'), 'Collège');
  assert.equal(X.niveauScolaire('', 'Lycée'), '');            // indéterminé : jamais deviné
  assert.equal(X.niveauScolaire('Classe spéciale', 'Lycée'), '');
});

/* ───────── Clés de ciblage ───────── */
test('ciblage : clés de classe et de GTD', () => {
  assert.deepEqual(X.keysForClasses(['Terminale S1', ' Terminale S1 ', 'Première S2', '']), ['classe:Terminale S1', 'classe:Première S2']);
  assert.deepEqual(X.keysForGtd('Terminale', 'S1'), ['gtd:Terminale|S1']);
  assert.deepEqual(X.keysForGtd('Première', ''), ['gtd:Première|*']);
  assert.deepEqual(X.keysForGtd('Première', '*'), ['gtd:Première|*']);
  assert.deepEqual(X.keysForGtd('', 'S1'), []);
});
test('ciblage : un élève reçoit les clés de SA classe, de SA série et de « toutes les séries » de son niveau', () => {
  assert.deepEqual(X.studentKeys({ classe: 'Terminale S1', niveauScolaire: 'Terminale', serie: 'S1' }), { classe: ['classe:Terminale S1'], gtd: ['gtd:Terminale|*', 'gtd:Terminale|S1'] });
  assert.deepEqual(X.studentKeys({ classe: 'Seconde A', niveauScolaire: 'Seconde', serie: '' }), { classe: ['classe:Seconde A'], gtd: ['gtd:Seconde|*'] });
  assert.deepEqual(X.studentKeys({ classe: '', niveauScolaire: '' }), { classe: [], gtd: [] });
  assert.deepEqual(X.studentKeys(null), { classe: [], gtd: [] });
});

const TS1 = { classe: 'Terminale S1', niveauScolaire: 'Terminale', serie: 'S1' };
const TS2 = { classe: 'Terminale S2', niveauScolaire: 'Terminale', serie: 'S2' };
const P1 = { classe: 'Première S1', niveauScolaire: 'Première', serie: 'S1' };
const P2 = { classe: 'Première S2', niveauScolaire: 'Première', serie: 'S2' };
const SEC = { classe: 'Seconde A', niveauScolaire: 'Seconde', serie: '' };
const now = T('2026-11-30T10:00:00Z');
const exo = (o) => ({ _id: 'x', status: 'publie', publishAt: at('2026-11-29T08:00:00Z'), cibleKeys: [], type: 'classe', ...o });

test('SCÉNARIO 1 — exercice de classe : seuls les élèves de la classe y ont accès', () => {
  const e = exo({ cibleKeys: X.keysForClasses(['Terminale S1']) });
  assert.equal(X.visibleToStudent(e, TS1, now), true);
  for (const s of [TS2, P1, P2, SEC]) assert.equal(X.visibleToStudent(e, s, now), false);
});
test('SCÉNARIO 1 bis — plusieurs classes destinataires', () => {
  const e = exo({ cibleKeys: X.keysForClasses(['Terminale S1', 'Terminale S2']) });
  assert.equal(X.visibleToStudent(e, TS1, now) && X.visibleToStudent(e, TS2, now), true);
  assert.equal(X.visibleToStudent(e, P1, now), false);
});
test('SCÉNARIO 2 — GTD Terminale S1 : visible des seuls Terminale S1, jamais des autres séries ni niveaux', () => {
  const e = exo({ type: 'gtd', cibleKeys: X.keysForGtd('Terminale', 'S1') });
  assert.equal(X.visibleToStudent(e, TS1, now), true);
  for (const s of [TS2, P1, P2, SEC]) assert.equal(X.visibleToStudent(e, s, now), false);
});
test('SCÉNARIO 3 — GTD « toutes les séries » de Première : tous les élèves de Première, et eux seuls', () => {
  const e = exo({ type: 'gtd', cibleKeys: X.keysForGtd('Première', '*') });
  assert.equal(X.visibleToStudent(e, P1, now) && X.visibleToStudent(e, P2, now), true);
  for (const s of [TS1, TS2, SEC]) assert.equal(X.visibleToStudent(e, s, now), false);
});
test('un GTD d’un niveau sans série (Seconde) atteint tous les élèves de ce niveau', () => {
  const e = exo({ type: 'gtd', cibleKeys: X.keysForGtd('Seconde', '') });
  assert.equal(X.visibleToStudent(e, SEC, now), true);
  assert.equal(X.visibleToStudent(e, P1, now), false);
});
test('un élève dont le niveau est indéterminé ne reçoit aucun GTD (jamais de devinette)', () => {
  const e = exo({ type: 'gtd', cibleKeys: X.keysForGtd('Terminale', '*') });
  assert.equal(X.visibleToStudent(e, { classe: 'Autre', niveauScolaire: '', serie: 'S1' }, now), false);
});
test('visibilité : jamais un brouillon ; programmé seulement une fois la publication échue ; archivé reste consultable', () => {
  const base = { cibleKeys: X.keysForClasses(['Terminale S1']) };
  assert.equal(X.visibleToStudent(exo({ ...base, status: 'brouillon' }), TS1, now), false);
  assert.equal(X.visibleToStudent(exo({ ...base, status: 'programme', publishAt: at('2026-12-02T08:00:00Z') }), TS1, now), false);
  assert.equal(X.visibleToStudent(exo({ ...base, status: 'programme', publishAt: at('2026-11-30T09:59:00Z') }), TS1, now), true);   // exécutée automatiquement
  assert.equal(X.visibleToStudent(exo({ ...base, status: 'archive' }), TS1, now), true);
  assert.equal(X.visibleToStudent(null, TS1, now), false);
});

/* ───────── Statuts ───────── */
test('statut effectif : « programmé » devient « publié » à l’heure dite', () => {
  assert.equal(X.effectiveStatus({ status: 'programme', publishAt: at('2026-12-01T00:00:00Z') }, now), 'programme');
  assert.equal(X.effectiveStatus({ status: 'programme', publishAt: at('2026-11-30T09:00:00Z') }, now), 'publie');
  assert.equal(X.effectiveStatus({ status: 'brouillon', publishAt: at('2020-01-01T00:00:00Z') }, now), 'brouillon');
  assert.equal(X.effectiveStatus({ status: 'archive' }, now), 'archive');
});

/* ───────── Validation ───────── */
const CTX = { series: { Terminale: ['S1', 'S2'], Première: ['S1', 'S2'], Seconde: [], Collège: [] } };
const gtd = (o = {}) => ({ type: 'gtd', mode: 'publie', titre: 'Fonctions', consignes: 'Exercices 1 à 4', matiere: 'Mathématiques', niveau: 'Terminale', serie: 'S1', seanceDate: '2026-12-05', ...o });
test('validation : exercice GTD complet', () => {
  assert.deepEqual(X.validate(gtd(), CTX), []);
});
test('validation : champs obligatoires pour publier ; brouillon tolérant', () => {
  assert.ok(X.validate(gtd({ titre: '' }), CTX).some((m) => /titre/.test(m)));
  assert.ok(X.validate(gtd({ consignes: ' ' }), CTX).some((m) => /consignes/.test(m)));
  assert.ok(X.validate(gtd({ matiere: '' }), CTX).some((m) => /matière/.test(m)));
  assert.ok(X.validate(gtd({ niveau: '' }), CTX).some((m) => /niveau/.test(m)));
  assert.ok(X.validate(gtd({ seanceDate: '' }), CTX).some((m) => /séance/.test(m)));
  assert.deepEqual(X.validate({ type: 'gtd', mode: 'brouillon', titre: 'À finir' }, CTX), []);
  assert.ok(X.validate({ type: 'gtd', mode: 'brouillon', titre: '' }, CTX).length > 0);
});
test('validation : la série est exigée seulement quand le niveau a des séries RÉELLES (configuration)', () => {
  assert.ok(X.validate(gtd({ serie: '' }), CTX).some((m) => /série/.test(m)));
  assert.deepEqual(X.validate(gtd({ serie: '*' }), CTX), []);                                     // « Toutes les séries »
  assert.deepEqual(X.validate(gtd({ niveau: 'Seconde', serie: '' }), CTX), []);                  // pas de série en Seconde
  assert.ok(X.validate(gtd({ serie: 'S9' }), CTX).some((m) => /n’existe pas/.test(m)));        // série non configurée refusée
  assert.deepEqual(X.validate(gtd({ niveau: 'Terminale', serie: '' }), { series: { Terminale: [] } }), []);
});
test('validation : exercice de classe', () => {
  const c = { type: 'classe', mode: 'publie', titre: 'Limites', consignes: 'Ex 1', matiere: 'Mathématiques', classes: ['Terminale S1'] };
  assert.deepEqual(X.validate(c, CTX), []);
  assert.ok(X.validate({ ...c, classes: [] }, CTX).some((m) => /classe/.test(m)));
  assert.ok(X.validate({ ...c, dateRealisation: '31/12/2026' }, CTX).some((m) => /réalisation/.test(m)));
  assert.ok(X.validate({ type: 'inconnu', mode: 'publie' }, CTX).some((m) => /Type/.test(m)));
});
test('validation : programmation dans le futur, avant la fin du jour de séance ; date de séance ≠ date de publication', () => {
  const ok = gtd({ mode: 'programme', publishAtMs: T('2026-12-01T08:00:00Z'), nowMs: now });
  assert.deepEqual(X.validate(ok, CTX), []);
  assert.ok(X.validate({ ...ok, publishAtMs: 0 }, CTX).some((m) => /publication sont obligatoires/.test(m)));
  assert.ok(X.validate({ ...ok, publishAtMs: T('2026-11-29T08:00:00Z') }, CTX).some((m) => /futur/.test(m)));
  assert.ok(X.validate({ ...ok, publishAtMs: new Date(2026, 11, 6, 8).getTime() }, CTX).some((m) => /précéder/.test(m)));
});
test('fichiers joints : PDF, Word, images ; 15 Mo ; noms sûrs', () => {
  assert.equal(X.validateFile({ name: 'a.pdf', type: 'application/pdf', size: 100 }), null);
  assert.equal(X.validateFile({ name: 'a.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 100 }), null);
  assert.equal(X.validateFile({ name: 'a.png', type: 'image/png', size: 100 }), null);
  assert.match(X.validateFile({ name: 'a.exe', type: 'application/x-msdownload', size: 100 }), /format non accepté/);
  assert.match(X.validateFile({ name: 'a.svg', type: 'image/svg+xml', size: 100 }), /format non accepté/);
  assert.match(X.validateFile({ name: 'a.pdf', type: 'application/pdf', size: 16 * 1024 * 1024 }), /15 Mo/);
  assert.match(X.validateFile({ name: 'a.pdf', type: 'application/pdf', size: 0 }), /vide/);
  assert.equal(X.fileKind('application/pdf'), 'pdf');
  assert.equal(X.fileKind('application/msword'), 'word');
  assert.equal(X.safeFileName('Énoncé n°1 (Limites).PDF'), 'Enonce-n-1-Limites.pdf');
  assert.equal(X.safeFileName('../../x'), 'x');
});

/* ───────── Dates et semaines ───────── */
test('semaine : du lundi au dimanche', () => {
  assert.deepEqual(X.weekRange(new Date(2026, 10, 30)), { from: '2026-11-30', to: '2026-12-06' });   // lundi 30 novembre
  assert.deepEqual(X.weekRange(new Date(2026, 11, 6)), { from: '2026-11-30', to: '2026-12-06' });    // dimanche
  assert.deepEqual(X.weekRange(new Date(2026, 11, 7)), { from: '2026-12-07', to: '2026-12-13' });
  assert.equal(X.fmtWeek({ from: '2026-11-30', to: '2026-12-06' }), 'du 30 novembre au 6 décembre');
  assert.equal(X.fmtDay('2026-12-01'), '1er décembre');
  assert.equal(X.fmtDayLong('2026-12-05'), 'samedi 5 décembre 2026');
  assert.equal(X.isDayKey('2026-02-30'), false);
  assert.equal(X.isDayKey('2026-12-05'), true);
});

/* ───────── Séances GTD classées ───────── */
const G = (id, d, extra = {}) => ({ _id: id, type: 'gtd', seanceDate: d, matiere: 'Maths', ...extra });
test('GTD : prochaines séances, séances de la semaine, anciennes séances', () => {
  const s = X.gtdSections([G('a', '2026-12-05'), G('b', '2026-12-20'), G('c', '2026-11-10'), G('d', '2026-11-30'), G('e', '2026-12-08')], new Date(2026, 11, 2));
  assert.deepEqual(s.semaine.map((x) => x._id), ['d', 'a']);
  assert.deepEqual(s.prochaines.map((x) => x._id), ['e', 'b']);
  assert.deepEqual(s.anciennes.map((x) => x._id), ['c']);
});

/* ───────── Mon programme de travail ───────── */
test('programme de travail : exercices de classe + GTD de la semaine, tout est tiré des publications', () => {
  const list = [
    { _id: 'c1', type: 'classe', matiere: 'Mathématiques', dateRealisation: '2026-12-02', publishAt: at('2026-11-25T08:00:00Z') },
    { _id: 'c2', type: 'classe', matiere: 'Physique', publishAt: at('2026-12-01T08:00:00Z') },                       // sans date de réalisation : publié cette semaine
    { _id: 'c3', type: 'classe', matiere: 'Histoire', dateRealisation: '2026-12-20', publishAt: at('2026-12-01T08:00:00Z') }, // à faire plus tard
    { _id: 'c4', type: 'classe', matiere: 'Français', dateRealisation: '2026-12-02', status: 'archive', publishAt: at('2026-11-25T08:00:00Z') },
    G('g1', '2026-12-05', { publishAt: at('2026-11-25T08:00:00Z') }), G('g2', '2026-12-06', { matiere: 'Physique' }), G('g3', '2026-12-13')
  ];
  const p = X.programme(list, new Date(2026, 11, 2));
  assert.equal(p.label, 'du 30 novembre au 6 décembre');
  assert.deepEqual(p.classe.map((x) => x._id), ['c2', 'c1']);   // c3 (plus tard) et c4 (archivé) exclus
  assert.deepEqual(p.gtd.map((x) => x._id), ['g1', 'g2']);
});

/* ───────── Filtres, recherche ───────── */
test('filtres élève : matière, professeur, chapitre, période, favoris, recherche', () => {
  const L = [
    { _id: 'a', matiere: 'Mathématiques', profNom: 'M. Ba', chapitre: 'Limites', titre: 'Série 1', consignes: 'Calculer', publishAt: at('2026-11-10T08:00:00Z') },
    { _id: 'b', matiere: 'Physique', profNom: 'Mme Sow', chapitre: 'Électricité', titre: 'Circuits', consignes: 'Schémas', publishAt: at('2026-11-20T08:00:00Z') },
    { _id: 'c', matiere: 'Mathématiques', profNom: 'M. Ba', chapitre: 'Dérivées', titre: 'Série 2', consignes: 'Étude de fonctions', publishAt: at('2026-11-28T08:00:00Z') }
  ];
  const ids = (f, fav) => X.applyFilters(L, f, fav).map((x) => x._id);
  assert.deepEqual(ids({}), ['a', 'b', 'c']);
  assert.deepEqual(ids({ matiere: 'Mathématiques' }), ['a', 'c']);
  assert.deepEqual(ids({ prof: 'Mme Sow' }), ['b']);
  assert.deepEqual(ids({ chapitre: 'derivees' }), ['c']);                       // insensible aux accents et à la casse
  assert.deepEqual(ids({ q: 'ELECTRICITE' }), ['b']);
  assert.deepEqual(ids({ q: 'fonctions' }), ['c']);
  assert.deepEqual(ids({ from: '2026-11-15', to: '2026-11-25' }), ['b']);
  assert.deepEqual(ids({ favoris: true }, ['a', 'c']), ['a', 'c']);
  assert.deepEqual(ids({ favoris: true }, []), []);
  assert.deepEqual(X.distinct(L, 'matiere'), ['Mathématiques', 'Physique']);
});

/* ───────── Notifications ───────── */
test('SCÉNARIO 4 — notifications : publication, puis modification (date de séance changée)', () => {
  const e = { _id: 'g', type: 'gtd', titre: 'Fonctions', matiere: 'Mathématiques', profNom: 'M. Ba', seanceDate: '2026-12-05', publishAt: at('2026-11-25T08:00:00Z') };
  let f = X.feed([e], null, now);
  assert.equal(f.length, 1); assert.equal(f[0].kind, 'publication'); assert.equal(f[0].isNew, false);
  assert.equal(X.feedText(f[0]), 'Nouvel exercice GTD · Mathématiques · Fonctions — séance du 5 décembre · M. Ba');
  const modifie = { ...e, seanceDate: '2026-12-08', modifiedAt: at('2026-11-29T12:00:00Z') };
  f = X.feed([modifie], T('2026-11-28T00:00:00Z'), now);
  assert.equal(f[0].kind, 'modification'); assert.equal(f[0].isNew, true);
  assert.match(X.feedText(f[0]), /^Exercice modifié · Mathématiques · Fonctions — séance du 8 décembre · M\. Ba$/);
  assert.equal(X.feed([modifie], T('2026-11-29T13:00:00Z'), now)[0].isNew, false);          // déjà vu
});
test('notifications : tri récent d’abord, fenêtre de 30 jours, plafond, première visite sans « nouveau »', () => {
  const mk = (i, iso) => ({ _id: 'n' + i, type: 'classe', titre: 't', matiere: 'm', profNom: 'p', publishAt: at(iso) });
  const f = X.feed([mk(1, '2026-11-01T00:00:00Z'), mk(2, '2026-11-29T00:00:00Z'), mk(3, '2026-09-01T00:00:00Z'), mk(4, '2026-12-25T00:00:00Z')], null, now);
  assert.deepEqual(f.map((x) => x.id), ['n2', 'n1']);                                         // n3 trop ancien, n4 dans le futur
  assert.ok(f.every((x) => !x.isNew));
  const many = Array.from({ length: 100 }, (_, i) => mk(i, new Date(now - (i + 1) * 3600e3).toISOString()));
  assert.equal(X.feed(many, null, now).length, 40);
});
test('notification d’une publication programmée : elle apparaît à l’heure de publication, pas à la création', () => {
  const e = { _id: 'p', type: 'gtd', titre: 'T', matiere: 'M', profNom: 'P', seanceDate: '2026-12-05', status: 'programme', publishAt: at('2026-12-01T08:00:00Z'), createdAt: at('2026-11-20T08:00:00Z') };
  assert.equal(X.feed([e], null, now).length, 0);                                               // pas encore publié
  assert.equal(X.feed([e], null, T('2026-12-01T08:00:01Z')).length, 1);                         // à l'heure dite
});

/* ───────── Niveaux, séries et classes réels ───────── */
test('scolarité : niveaux, séries et classes issus des élèves ACTIFS réels (rien n’est codé en dur)', () => {
  const st = [
    { classe: 'Terminale S1', niveau: 'Lycée', serie: 'S1', actif: true }, { classe: 'Terminale S2', niveau: 'Lycée', serie: 'S2', actif: true },
    { classe: 'Première S1C', niveau: 'Lycée', serie: 'S1', actif: true }, { classe: 'Première S2', niveau: 'Lycée', serie: 'S2', actif: true },
    { classe: 'Seconde A', niveau: 'Lycée', serie: '', actif: true }, { classe: '5M1 A', niveau: 'Collège', serie: '', actif: true },
    { classe: 'Terminale S3', niveau: 'Lycée', serie: 'S3', actif: false },                      // désactivé : ignoré
    { classe: 'Mystère', niveau: 'Lycée', serie: '', actif: true }                               // niveau indéterminé
  ];
  const c = X.buildScolarite(st);
  assert.deepEqual(c.niveaux.map((n) => n.nom), ['Collège', 'Seconde', 'Première', 'Terminale']);
  assert.deepEqual(c.niveaux.find((n) => n.nom === 'Terminale').series, ['S1', 'S2']);          // S3 (désactivé) absent
  assert.deepEqual(c.niveaux.find((n) => n.nom === 'Seconde').series, []);
  assert.ok(c.classes.includes('Première S1C') && c.classes.includes('Mystère'));
  assert.deepEqual(c.sansNiveau.map((s) => s.classe), ['Mystère']);
  assert.deepEqual(X.buildScolarite([]).niveaux, []);
  assert.deepEqual(X.buildScolarite(null).classes, []);
});
test('scolarité : un niveau scolaire déjà enregistré par l’administration prime sur la déduction', () => {
  const c = X.buildScolarite([{ classe: 'Classe spéciale', niveau: 'Lycée', niveauScolaire: 'Terminale', serie: 'S2', actif: true }]);
  assert.deepEqual(c.niveaux, [{ nom: 'Terminale', series: ['S2'] }]);
  assert.deepEqual(c.sansNiveau, []);
});

/* ───────── Classes FA, matières LLA / CAI ───────── */
test('FA : reconnaissance des classes FA par leur nom, sans faux positif', () => {
  for (const c of ['Seconde FA', 'Terminale FA', '6e FA', '3e FA2', 'FA', 'Première S1 FA', 'Seconde - FA']) assert.equal(X.isFA(c), true, c);
  for (const c of ['Terminale S2', 'Première S1', '5M1 A', 'Fatou', 'Seconde A', 'FAB', '', null, undefined]) assert.equal(X.isFA(c), false, String(c));
});
test('FA : matières LLA et CAI', () => {
  for (const m of ['LLA', 'lla', 'CAI', 'L.L.A.', 'Langues (LLA)', ' cai ']) assert.equal(X.isMatiereFA(m), true, m);
  for (const m of ['Mathématiques', 'Anglais', 'Physique-Chimie', 'Scaia', '', null]) assert.equal(X.isMatiereFA(m), false, String(m));
});
test('FA : un professeur LLA ou CAI (seulement) ne voit que les classes FA ; les autres gardent tout', () => {
  const classes = ['Terminale S2', 'Terminale FA', 'Seconde A', 'Seconde FA'];
  assert.deepEqual(X.classesVisibles(classes, ['LLA']), ['Terminale FA', 'Seconde FA']);
  assert.deepEqual(X.classesVisibles(classes, ['CAI']), ['Terminale FA', 'Seconde FA']);
  assert.deepEqual(X.classesVisibles(classes, ['LLA', 'CAI']), ['Terminale FA', 'Seconde FA']);
  assert.deepEqual(X.classesVisibles(classes, ['Mathématiques']), classes);
  assert.deepEqual(X.classesVisibles(classes, ['LLA', 'Mathématiques']), classes, 'matière mixte : la restriction se fait matière par matière');
  assert.deepEqual(X.classesVisibles(classes, []), classes, 'sans matière renseignée : aucune restriction inventée');
  assert.deepEqual(X.classesPourMatiere(classes, 'LLA'), ['Terminale FA', 'Seconde FA']);
  assert.deepEqual(X.classesPourMatiere(classes, 'Mathématiques'), classes);
  assert.deepEqual(X.classesInterdites(['Terminale S2', 'Terminale FA'], ['CAI']), ['Terminale S2']);
  assert.deepEqual(X.classesInterdites(['Terminale S2', 'Terminale FA'], ['Anglais']), []);
});
test('FA : la validation d’un exercice LLA/CAI refuse une classe ordinaire', () => {
  const base = { type: 'classe', mode: 'publie', titre: 'T', consignes: 'c', matiere: 'LLA', classes: ['Terminale FA'] };
  assert.deepEqual(X.validate(base, {}), []);
  assert.ok(X.validate(Object.assign({}, base, { classes: ['Terminale FA', 'Terminale S2'] }), {}).some((m) => /LLA et CAI/.test(m)));
  assert.deepEqual(X.validate(Object.assign({}, base, { matiere: 'Mathématiques', classes: ['Terminale FA', 'Terminale S2'] }), {}), []);
});

/* ───────── Arbre niveaux → séries → classes ───────── */
const el = (classe, serie, over) => Object.assign({ uid: classe + serie + Math.random(), nom: 'N', prenom: 'P', classe, serie, actif: true, niveauScolaire: '', niveau: 'Lycée' }, over || {});
test('arbre : niveaux, séries, classes et effectifs calculés depuis les élèves réels', () => {
  const st = [el('Terminale S2', 'S2'), el('Terminale S2', 'S2'), el('Terminale S1', 'S1'), el('Terminale FA', 'S1'), el('Terminale FA', 'S2'),
    el('Seconde A', ''), el('Seconde A', '', { actif: false }), el('6e B', '', { niveau: 'Collège' })];
  const t = X.buildClasseTree(st);
  assert.deepEqual(t.niveaux.map((n) => n.nom), ['Collège', 'Seconde', 'Terminale']);
  const term = t.niveaux.find((n) => n.nom === 'Terminale');
  assert.equal(term.nbSeries, 2); assert.equal(term.nbClasses, 3); assert.equal(term.effectif, 5);
  assert.deepEqual(term.series.map((s) => [s.nom, s.classes.join(), s.effectif]), [['S1', 'Terminale S1', 1], ['S2', 'Terminale S2', 2]]);
  assert.deepEqual(term.fa, ['Terminale FA']); assert.deepEqual(term.ordinaires, ['Terminale S1', 'Terminale S2']);
  assert.equal(t.classes['Terminale FA'].effectif, 2); assert.equal(t.classes['Terminale FA'].fa, true);
  assert.equal(t.classes['Terminale S2'].effectif, 2, 'FA et classe ordinaire : effectifs jamais mélangés');
  const sec = t.niveaux.find((n) => n.nom === 'Seconde');
  assert.equal(sec.series.length, 1); assert.equal(sec.series[0].nom, ''); assert.equal(t.classes['Seconde A'].effectif, 1); assert.equal(t.classes['Seconde A'].desactives, 1);
  assert.equal(st.length, 8, 'aucun élève dupliqué ni retiré de la liste source');
});
test('arbre : garçons / filles seulement si la donnée existe, sinon « non renseigné »', () => {
  const none = X.buildClasseTree([el('Seconde A', ''), el('Seconde A', '')]).classes['Seconde A'];
  assert.equal(none.sexeRenseigne, false); assert.equal(none.garcons, 0); assert.equal(none.filles, 0); assert.equal(none.sexeInconnu, 2);
  const some = X.buildClasseTree([el('Seconde A', '', { sexe: 'M' }), el('Seconde A', '', { sexe: 'F' }), el('Seconde A', '', { genre: 'Fille' }), el('Seconde A', '', { sexe: 'G' }), el('Seconde A', '')]).classes['Seconde A'];
  assert.equal(some.garcons, 2); assert.equal(some.filles, 2); assert.equal(some.sexeInconnu, 1); assert.equal(some.sexeRenseigne, true);
});
test('arbre : niveau indéterminé signalé, élève sans classe ignoré', () => {
  const t = X.buildClasseTree([el('Classe spéciale', ''), el('', '')]);
  assert.deepEqual(t.niveaux, []); assert.deepEqual(t.sansNiveau, ['Classe spéciale']); assert.equal(t.sansClasse, 1);
});
