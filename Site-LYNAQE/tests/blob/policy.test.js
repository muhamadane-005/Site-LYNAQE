'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../../api/_lib/policy');

const F = (role, extra) => Object.assign({ uid: 'u1', user: { role, actif: true }, student: null, asca: null, vsMembre: () => null }, extra || {});
const parse = (p) => { const r = P.parsePath(p); assert.ok(r.ok, p + ' → ' + r.reason); r.pathname = p; return r; };

test('parsePath : formes valides pour chaque zone', () => {
  for (const [p, store] of [
    ['militaire/chants/abc/1-a.mp3', 'public'], ['militaire/photos/palmares-x1/1-a.jpg', 'public'], ['asca-presentation/img1/a.png', 'public'],
    ['vs/gosco/id1/a.jpg', 'public'], ['albums/Rentree_2026/a.jpg', 'private'], ['asca-media/lycee/m1/a.mp4', 'private'], ['exercices/profA/ex1/a.pdf', 'private']
  ]) { const r = P.parsePath(p); assert.ok(r.ok, p); assert.strictEqual(r.store, store, p); }
});
test('parsePath : refuse les chemins hors zone, trop courts/longs, traversée, espaces, accents, noms réservés', () => {
  for (const p of ['', '/militaire/a/b/c', 'militaire/a/b/c/', 'militaire/chants/x', 'militaire/chants/x/y/z', 'militaire/inconnue/x/y.jpg', 'secret/a/b', '__proto__/a/b', 'constructor/a/b',
    'militaire/chants/../y.jpg', 'militaire/chants/x/..', 'militaire/chants/x/a b.jpg', 'militaire/chants/x/é.jpg', 'militaire/chants/x/a%2fb.jpg', 'vs/autre/x/y.jpg', 'asca-media/secret/x/y.jpg',
    'militaire/chants/x/' + 'a'.repeat(300), 'albums/a/b/c.jpg', 'albums/a', 'militaire/chants//y.jpg'])
    assert.strictEqual(P.parsePath(p).ok, false, JSON.stringify(p));
  for (const v of [null, undefined, 5, {}, []]) assert.strictEqual(P.parsePath(v).ok, false);
});

test('checkUpload : types et tailles (taille maximale exclue, comme storage.rules)', () => {
  const mil = (r) => P.parsePath('militaire/' + r + '/x/f');
  assert.ok(P.checkUpload(mil('photos'), 'image/jpeg', 8 * P.MB - 1).ok);
  assert.strictEqual(P.checkUpload(mil('photos'), 'image/jpeg', 8 * P.MB).ok, false);
  assert.strictEqual(P.checkUpload(mil('photos'), 'audio/mpeg', 100).ok, false, 'audio seulement pour les chants');
  assert.ok(P.checkUpload(mil('chants'), 'audio/mpeg', 20 * P.MB - 1).ok);
  assert.strictEqual(P.checkUpload(mil('chants'), 'audio/mpeg', 20 * P.MB).ok, false);
  assert.ok(P.checkUpload(mil('chants'), 'application/pdf', 10 * P.MB - 1).ok);
  assert.strictEqual(P.checkUpload(mil('chants'), 'application/pdf', 10 * P.MB).ok, false);
  assert.ok(P.checkUpload(mil('chants'), 'text/plain; charset=utf-8', 10).ok, 'paramètre de type ignoré');
  assert.strictEqual(P.checkUpload(mil('chants'), 'image/svg+xml', 10).ok, false, 'SVG refusé');
  assert.strictEqual(P.checkUpload(mil('chants'), 'text/html', 10).ok, false);
  assert.strictEqual(P.checkUpload(mil('chants'), 'application/x-msdownload', 10).ok, false);
  assert.strictEqual(P.checkUpload(mil('photos'), 'image/jpeg', 0).ok, false);
  assert.strictEqual(P.checkUpload(mil('photos'), 'image/jpeg', -5).ok, false);
  assert.strictEqual(P.checkUpload(mil('photos'), 'image/jpeg', NaN).ok, false);
  assert.strictEqual(P.checkUpload(mil('photos'), '', 5).ok, false);
  const a = P.parsePath('asca-presentation/i/f'); assert.ok(P.checkUpload(a, 'image/gif', 8 * P.MB - 1).ok); assert.strictEqual(P.checkUpload(a, 'image/gif', 8 * P.MB).ok, false); assert.strictEqual(P.checkUpload(a, 'video/mp4', 5).ok, false);
  const v = P.parsePath('vs/gosco/i/f'); assert.ok(P.checkUpload(v, 'image/webp', 5 * P.MB - 1).ok); assert.strictEqual(P.checkUpload(v, 'image/gif', 5).ok, false, 'GIF refusé pour Vie scolaire'); assert.strictEqual(P.checkUpload(v, 'image/png', 5 * P.MB).ok, false);
  const m = P.parsePath('asca-media/lycee/m/f'); assert.ok(P.checkUpload(m, 'video/quicktime', 25 * P.MB - 1).ok); assert.strictEqual(P.checkUpload(m, 'video/mp4', 25 * P.MB).ok, false); assert.strictEqual(P.checkUpload(m, 'application/pdf', 5).ok, false);
  const e = P.parsePath('exercices/p/e/f'); assert.ok(P.checkUpload(e, 'application/pdf', 15 * P.MB - 1).ok); assert.strictEqual(P.checkUpload(e, 'application/pdf', 15 * P.MB).ok, false);
  assert.ok(P.checkUpload(e, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 10).ok); assert.strictEqual(P.checkUpload(e, 'image/svg+xml', 10).ok, false); assert.strictEqual(P.checkUpload(e, 'video/mp4', 10).ok, false);
  const al = P.parsePath('albums/a/f'); assert.ok(P.checkUpload(al, 'image/png', 12 * P.MB - 1).ok); assert.strictEqual(P.checkUpload(al, 'application/pdf', 10).ok, false);
});

test('militaire : écriture/suppression = Super Admin et Administration seulement', () => {
  const p = parse('militaire/photos/x/f.jpg');
  for (const r of ['superadmin', 'administration']) { assert.ok(P.can('write', p, F(r)), r); assert.ok(P.can('delete', p, F(r)), r); }
  for (const r of ['galerie', 'lecon', 'prof', 'eleve', 'vie_scolaire', 'asca_contenu', 'asca', 'gtd', '', 'inconnu']) { assert.strictEqual(P.can('write', p, F(r)), false, r); assert.strictEqual(P.can('delete', p, F(r)), false, r); }
  assert.strictEqual(P.can('write', p, F('superadmin', { user: { role: 'superadmin', actif: false } })), false, 'compte désactivé');
  assert.ok(P.can('write', p, F('superadmin', { user: { role: 'superadmin' } })), 'actif absent = actif');
  assert.strictEqual(P.can('write', p, { uid: 'x', user: null }), false, 'sans profil');
  assert.strictEqual(P.can('write', p, null), false);
});

test('albums : écriture superadmin/galerie ; lecture superadmin/galerie/lecon ou élève actif — « administration » NON ajouté (storage.rules)', () => {
  const p = parse('albums/A/f.jpg');
  for (const r of ['superadmin', 'galerie']) { assert.ok(P.can('write', p, F(r))); assert.ok(P.can('delete', p, F(r))); }
  for (const r of ['administration', 'lecon', 'eleve', 'prof']) { assert.strictEqual(P.can('write', p, F(r)), false, r); assert.strictEqual(P.can('delete', p, F(r)), false, r); }
  for (const r of ['superadmin', 'galerie', 'lecon']) assert.ok(P.can('read', p, F(r)), r);
  assert.strictEqual(P.can('read', p, F('administration')), false, 'rôle administration : lecture non accordée par storage.rules');
  assert.ok(P.can('read', p, F('eleve', { student: { actif: true } })));
  assert.strictEqual(P.can('read', p, F('eleve', { student: { actif: false } })), false, 'élève désactivé');
  assert.strictEqual(P.can('read', p, F('eleve', { student: null })), false, 'élève sans fiche');
  assert.strictEqual(P.can('read', p, F('prof', { student: { actif: true } })), false, 'seul le rôle eleve compte');
  assert.strictEqual(P.can('read', p, F('galerie', { user: { role: 'galerie', actif: false } })), false);
  assert.strictEqual(P.can('read', p, { uid: 'x', user: null }), false);
});

test('asca-presentation : uniquement le rôle asca_contenu (jamais le Super Admin ni l’administrateur ASCA)', () => {
  const p = parse('asca-presentation/i/f.png');
  assert.ok(P.can('write', p, F('asca_contenu'))); assert.ok(P.can('delete', p, F('asca_contenu')));
  for (const r of ['superadmin', 'administration', 'asca', 'galerie', 'eleve', 'prof']) { assert.strictEqual(P.can('write', p, F(r)), false, r); assert.strictEqual(P.can('delete', p, F(r)), false, r); }
  assert.strictEqual(P.can('write', p, F('asca_contenu', { user: { role: 'asca_contenu', actif: false } })), false);
});

test('vs : coordonnateur de l’organisation ou président actif de cette organisation', () => {
  const g = parse('vs/gosco/i/f.png'), a = parse('vs/asco/i/f.png');
  const coord = (orgs) => F('vie_scolaire', { user: { role: 'vie_scolaire', actif: true, orgs } });
  assert.ok(P.can('write', g, coord(['gosco']))); assert.strictEqual(P.can('write', a, coord(['gosco'])), false); assert.ok(P.can('write', a, coord(['gosco', 'asco'])));
  assert.strictEqual(P.can('write', g, coord([])), false); assert.strictEqual(P.can('write', g, coord(undefined)), false);
  const pres = (m) => F('eleve', { vsMembre: (org) => (org === 'gosco' ? m : null) });
  assert.ok(P.can('write', g, pres({ niveau: 'president', statut: 'actif' })));
  assert.strictEqual(P.can('write', a, pres({ niveau: 'president', statut: 'actif' })), false, 'autre organisation');
  assert.strictEqual(P.can('write', g, pres({ niveau: 'membre', statut: 'actif' })), false);
  assert.strictEqual(P.can('write', g, pres({ niveau: 'president', statut: 'suspendu' })), false);
  assert.strictEqual(P.can('write', g, pres(null)), false);
  for (const r of ['superadmin', 'administration', 'prof', 'galerie']) assert.strictEqual(P.can('write', g, F(r)), false, r);
  assert.ok(P.can('delete', g, coord(['gosco'])));
});

test('asca-media : écriture admin ASCA / superadmin / surveillant du cycle', () => {
  const m = (c) => parse('asca-media/' + c + '/m1/f.jpg');
  const asc = (role, cycle, actif) => F('asca', { asca: { role, cycle, actif: actif !== false } });
  assert.ok(P.can('write', m('lycee'), asc('admin_asca')));
  assert.ok(P.can('write', m('lycee'), F('superadmin')));
  assert.ok(P.can('write', m('lycee'), asc('surveillant', 'lycee')));
  assert.strictEqual(P.can('write', m('college'), asc('surveillant', 'lycee')), false, 'autre cycle');
  assert.strictEqual(P.can('write', m('all'), asc('surveillant', 'lycee')), false);
  assert.ok(P.can('write', m('all'), asc('admin_asca')));
  assert.strictEqual(P.can('write', m('lycee'), asc('surveillant', 'lycee', false)), false, 'profil ASCA désactivé');
  for (const r of ['eleve', 'admin_classe', 'colonel', 'encadrement', 'directeur_etudes']) assert.strictEqual(P.can('write', m('lycee'), asc(r, 'lycee')), false, r);
  assert.strictEqual(P.can('write', m('lycee'), F('administration')), false);
  assert.strictEqual(P.can('write', m('lycee'), F('asca')), false, 'rôle users.asca sans profil asca-users');
});
test('asca-media : suppression — jamais un média publié par le surveillant ; orphelin récent seulement', () => {
  const p = parse('asca-media/lycee/m1/f.jpg'), surv = F('asca', { asca: { role: 'surveillant', cycle: 'lycee', actif: true } });
  assert.ok(P.can('delete', p, F('superadmin'), {}));
  assert.ok(P.can('delete', p, F('asca', { asca: { role: 'admin_asca', actif: true } }), { media: { published: true } }), 'admin : même publié');
  assert.ok(P.can('delete', p, surv, { media: { published: false } }));
  assert.strictEqual(P.can('delete', p, surv, { media: { published: true } }), false);
  assert.strictEqual(P.can('delete', p, surv, {}), false, 'fiche inconnue sans fenêtre de nettoyage');
  assert.ok(P.can('delete', p, surv, { orphanOk: true }));
  assert.strictEqual(P.can('delete', parse('asca-media/college/m1/f.jpg'), surv, { media: { published: false } }), false, 'autre cycle');
});
test('asca-media : lecture SANS fiche réservée au personnel ASCA (administrateur ASCA, Super Admin, surveillant du cycle — storage.rules)', () => {
  const m = (c) => parse('asca-media/' + c + '/m1/f.jpg');
  const asc = (role, cycle, actif) => F('asca', { asca: { role, cycle, actif: actif !== false } });
  assert.ok(P.can('read', m('lycee'), F('superadmin')));
  assert.ok(P.can('read', m('college'), asc('admin_asca')));
  assert.ok(P.can('read', m('all'), asc('admin_asca')));
  assert.ok(P.can('read', m('lycee'), asc('surveillant', 'lycee')));
  assert.strictEqual(P.can('read', m('college'), asc('surveillant', 'lycee')), false, 'autre cycle');
  assert.strictEqual(P.can('read', m('lycee'), asc('surveillant', 'lycee', false)), false, 'profil ASCA désactivé');
  assert.strictEqual(P.can('read', m('lycee'), F('asca', { user: { role: 'asca', actif: false }, asca: { role: 'surveillant', cycle: 'lycee', actif: true } })), false, 'compte désactivé');
  assert.strictEqual(P.can('read', m('lycee'), F('superadmin', { user: { role: 'superadmin', actif: false } })), false, 'Super Admin désactivé');
  for (const r of ['membre', 'eleve', 'admin_classe', 'colonel', 'encadrement', 'directeur_etudes']) assert.strictEqual(P.can('read', m('lycee'), asc(r, 'lycee')), false, r + ' : la fiche décide (validée / publiée)');
  for (const r of ['administration', 'galerie', 'lecon', 'prof', 'eleve', 'asca_contenu']) assert.strictEqual(P.can('read', m('lycee'), F(r)), false, r);
  assert.strictEqual(P.can('read', m('lycee'), F('asca')), false, 'rôle users.asca sans profil asca-users');
});

test('exercices : un professeur dans SON dossier ; suppression par lui ou le Super Admin', () => {
  const p = parse('exercices/profA/e1/f.pdf');
  assert.ok(P.can('write', p, F('prof', { uid: 'profA' }))); assert.ok(P.can('delete', p, F('prof', { uid: 'profA' })));
  assert.strictEqual(P.can('write', p, F('prof', { uid: 'profB' })), false, 'dossier d’un autre professeur');
  assert.strictEqual(P.can('delete', p, F('prof', { uid: 'profB' })), false);
  assert.strictEqual(P.can('write', p, F('superadmin', { uid: 'profA' })), false, 'le Super Admin ne téléverse pas ici');
  assert.ok(P.can('delete', p, F('superadmin', { uid: 'su' })));
  for (const r of ['eleve', 'administration', 'galerie', 'vie_scolaire']) assert.strictEqual(P.can('write', p, F(r, { uid: 'profA' })), false, r);
});

test('une zone sans règle de lecture ne se lit jamais par can()', () => {
  assert.strictEqual(P.can('read', parse('militaire/photos/x/f.jpg'), F('superadmin')), false);
  assert.strictEqual(P.can('read', parse('exercices/p/e/f.pdf'), F('superadmin')), false);
  assert.strictEqual(P.can('inconnue', parse('albums/a/f.jpg'), F('superadmin')), false);
});

test('les zones privées sont exactement : albums, asca-media, exercices', () => {
  assert.deepStrictEqual(Object.keys(P.AREAS).filter((k) => P.AREAS[k].store === 'private').sort(), ['albums', 'asca-media', 'exercices']);
  assert.deepStrictEqual(Object.keys(P.AREAS).filter((k) => P.AREAS[k].store === 'public').sort(), ['asca-presentation', 'militaire', 'vs']);
});
