const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../../assets/js/asca/workflow.js');

test('rapport : identifiant = semaine + cycle', () => {
  assert.equal(W.reportId('2026-W12', 'lycee'), '2026-W12_lycee');
});

test('rapport : un brouillon incomplet est valide, une soumission exige résumé et activités', () => {
  assert.deepEqual(W.validateReport({ resume: '' }, false), []);
  const errs = W.validateReport({ resume: 'ok', activites: '   ' }, true);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /Activités réalisées/);
  assert.deepEqual(W.validateReport({ resume: 'a', activites: 'b' }, true), []);
});

test('rapport : limite de longueur', () => {
  const errs = W.validateReport({ resume: 'x'.repeat(4001), activites: 'b' }, true);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /4000/);
});

test('rapport : normalizeContent ne garde que les sections connues', () => {
  const c = W.normalizeContent({ resume: ' a ', intrus: 'x' });
  assert.deepEqual(Object.keys(c), ['resume', 'activites', 'resultats', 'difficultes', 'propositions']);
  assert.equal(c.resume, 'a');
});

test('rapport : seule la classe ambassadrice (auteur) rédige et soumet', () => {
  const ids = (st, who) => W.reportActions(st, who).map(a => a.id);
  assert.deepEqual(ids('brouillon', { role: 'admin_classe', isAuthor: true }), ['save', 'submit']);
  assert.deepEqual(ids('a_corriger', { role: 'admin_classe', isAuthor: true }), ['save', 'submit']);
  assert.deepEqual(ids('brouillon', { role: 'admin_classe', isAuthor: false }), []);
  assert.deepEqual(ids('brouillon', { role: 'eleve', isAuthor: true }), []);
  assert.deepEqual(ids('soumis', { role: 'admin_classe', isAuthor: true }), []);
});

test('rapport : seul le surveillant valide ; ni l’administrateur, ni l’auteur, ni la Direction', () => {
  const ids = (role) => W.reportActions('soumis', { role, isAuthor: false }).map(a => a.id);
  assert.deepEqual(ids('surveillant'), ['validate', 'correct']);
  for (const r of ['admin_asca', 'directeur_etudes', 'colonel', 'encadrement', 'eleve', 'admin_classe']) assert.deepEqual(ids(r), [], r);
  assert.equal(W.reportActions('soumis', { role: 'surveillant' }).find(a => a.id === 'correct').needsComment, true);
});

test('rapport : un rapport validé ne se modifie plus ; seul l’administrateur l’archive', () => {
  assert.equal(W.reportEditable('valide', { role: 'admin_classe', isAuthor: true }), false);
  assert.equal(W.reportEditable('soumis', { role: 'admin_classe', isAuthor: true }), false);
  assert.equal(W.reportEditable('a_corriger', { role: 'admin_classe', isAuthor: true }), true);
  assert.deepEqual(W.reportActions('valide', { role: 'admin_asca' }).map(a => a.id), ['archive']);
  assert.deepEqual(W.reportActions('valide', { role: 'surveillant' }), []);
  assert.deepEqual(W.reportActions('archive', { role: 'admin_asca' }), []);
});

test('initiatives : étape suivante, refus, suspension ; statut final figé', () => {
  assert.deepEqual(W.initiativeNext('proposee'), ['etude', 'suspendue', 'refusee']);
  assert.deepEqual(W.initiativeNext('cours'), ['realisee', 'suspendue', 'refusee']);
  assert.deepEqual(W.initiativeNext('realisee'), []);
  assert.deepEqual(W.initiativeNext('refusee'), []);
  assert.ok(W.initiativeNext('suspendue').includes('cours'));
  assert.ok(!W.initiativeNext('suspendue').includes('suspendue'));
});

test('initiatives : même vocabulaire que l’espace public', () => {
  assert.deepEqual(Object.keys(W.INITIATIVE_STATUS), ['proposee', 'etude', 'acceptee', 'preparation', 'cours', 'realisee', 'refusee', 'suspendue']);
});

test('initiatives : co-auteurs nettoyés, sans doublon, 10 au plus', () => {
  assert.deepEqual(W.parseMembers('Awa Diop\nMoussa  Ba; awa diop, Fatou'), ['Awa Diop', 'Moussa Ba', 'Fatou']);
  assert.deepEqual(W.parseMembers(''), []);
  assert.deepEqual(W.parseMembers(null), []);
  assert.equal(W.parseMembers(Array.from({ length: 30 }, (_, i) => 'Élève ' + i).join('\n')).length, 10);
  assert.equal(W.parseMembers('x'.repeat(200))[0].length, 80);
});

test('initiatives : l’auteur modifie sa proposition tant qu’elle est « proposée » et non publiée', () => {
  const base = { createdBy: 'u1', status: 'proposee', published: false };
  assert.equal(W.proposalEditable(base, 'u1'), true);
  assert.equal(W.proposalEditable(base, 'u2'), false);
  assert.equal(W.proposalEditable({ ...base, status: 'etude' }, 'u1'), false);
  assert.equal(W.proposalEditable({ ...base, published: true }, 'u1'), false);
  assert.equal(W.proposalEditable(null, 'u1'), false);
});

test('audience : clés de destinataires', () => {
  assert.equal(W.audienceKey('all'), 'all:');
  assert.equal(W.audienceKey('all', 'ignoré'), 'all:');
  assert.equal(W.audienceKey('cycle', 'lycee'), 'cycle:lycee');
  assert.deepEqual(W.audiencesFor({ uid: 'u1', cycle: 'college', classeId: 'c6A' }), ['all:', 'cycle:college', 'classe:c6A', 'user:u1']);
  assert.deepEqual(W.audiencesFor({ uid: 'u2' }), ['all:', 'user:u2']);
  assert.deepEqual(W.audiencesFor(null), ['all:']);
});

test('audience : cohérence du cycle de l’envoi', () => {
  assert.equal(W.audienceCycle('all'), 'all');
  assert.equal(W.audienceCycle('cycle', 'lycee'), 'lycee');
  assert.equal(W.audienceCycle('classe', 'c1', 'college'), 'college');
});

test('audience : cibles autorisées par rôle (annonce vs message)', () => {
  assert.deepEqual(W.targetKinds('admin_asca', false), ['all', 'cycle', 'classe']);
  assert.deepEqual(W.targetKinds('admin_asca', true), ['all', 'cycle', 'classe', 'user']);
  assert.deepEqual(W.targetKinds('surveillant', false), ['cycle', 'classe']);
  assert.deepEqual(W.targetKinds('surveillant', true), ['cycle', 'classe', 'user']);
  assert.deepEqual(W.targetKinds('eleve', true), []);
  assert.deepEqual(W.targetKinds('admin_classe', true), []);
});

test('notifications : tri, nouveauté, fenêtre de 30 jours, plafond', () => {
  const now = 1_800_000_000_000, day = 86_400_000;
  const feed = W.buildFeed([
    { kind: 'a', at: now - 2 * day }, { kind: 'b', at: now - 40 * day }, { kind: 'c', at: now - 1 * day }, { kind: 'd', at: 0 }, null
  ], now - 1.5 * day, now);
  assert.deepEqual(feed.map(f => f.kind), ['c', 'a']);
  assert.deepEqual(feed.map(f => f.isNew), [true, false]);
  assert.equal(W.countNew(feed), 1);
  const many = Array.from({ length: 100 }, (_, i) => ({ kind: 'k', at: now - i * 1000 }));
  assert.equal(W.buildFeed(many, null, now).length, W.FEED_MAX);
});

test('notifications : première visite → rien n’est présenté comme « nouveau »', () => {
  const now = 1_800_000_000_000;
  const feed = W.buildFeed([{ kind: 'a', at: now - 1000 }], null, now);
  assert.equal(feed[0].isNew, false);
});

test('toMs : Timestamp Firestore, Date, nombre, vide', () => {
  assert.equal(W.toMs({ toMillis: () => 42 }), 42);
  assert.equal(W.toMs(new Date(5)), 5);
  assert.equal(W.toMs(7), 7);
  assert.equal(W.toMs(null), 0);
  assert.equal(W.toMs('x'), 0);
});
