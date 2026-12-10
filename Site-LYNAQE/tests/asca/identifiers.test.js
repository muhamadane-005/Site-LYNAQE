const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../../assets/js/asca/identifiers.js');

test('normalisation d’un identifiant scolaire', () => {
  assert.equal(I.normalizeId('LYN-2026-0001'), 'lyn-2026-0001');
  assert.equal(I.normalizeId('  Élève Démo  '), 'eleve.demo');
  assert.equal(I.normalizeId('Aïssatou   Ndiaye'), 'aissatou.ndiaye');
  assert.equal(I.normalizeId('a/b\\c;d'), 'abcd');
  assert.equal(I.normalizeId('...'), '');
  assert.equal(I.normalizeId(null), '');
  assert.ok(I.normalizeId('x'.repeat(100)).length <= 40);
});

test('convention d’e-mail technique : identifiant → identifiant@asca.lynaqe.sn', () => {
  assert.equal(I.EMAIL_DOMAIN, 'asca.lynaqe.sn');
  assert.equal(I.identifierToEmail('LYN-2026-0001'), 'lyn-2026-0001@asca.lynaqe.sn');
  assert.equal(I.identifierToEmail('Élève Démo'), 'eleve.demo@asca.lynaqe.sn');
  assert.equal(I.identifierToEmail('abc', 'ecole.example'), 'abc@ecole.example'); // domaine configurable
});

test('une vraie adresse e-mail est conservée ; une adresse invalide est refusée', () => {
  assert.equal(I.identifierToEmail('Prenom.Nom@Gmail.com'), 'prenom.nom@gmail.com');
  for (const bad of ['a@b', '@x.sn', 'a b@x.sn', '', '   ', null, undefined, '###']) assert.equal(I.identifierToEmail(bad), null, String(bad));
});

test('deux saisies équivalentes donnent le même e-mail (pas de doublon par la casse ou les accents)', () => {
  assert.equal(I.identifierToEmail('ÉLÈVE 01'), I.identifierToEmail('eleve 01'));
});

test('reconnaissance des e-mails techniques', () => {
  assert.equal(I.isTechnicalEmail('x@asca.lynaqe.sn'), true);
  assert.equal(I.isTechnicalEmail('x@gmail.com'), false);
  assert.equal(I.isTechnicalEmail(''), false);
});

test('mot de passe initial : aléatoire, 12 caractères, mélange de types, sans ambiguïté', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const p = I.generatePassword();
    assert.equal(p.length, 12);
    assert.match(p, /[A-Z]/); assert.match(p, /[a-z]/); assert.match(p, /[0-9]/);
    assert.doesNotMatch(p, /[0OolI1]/);
    seen.add(p);
  }
  assert.equal(seen.size, 200);
  assert.equal(I.generatePassword(4).length, 10); // jamais en dessous de 10
});

/* ───────── Import CSV ───────── */
const CSV = [
  'identifiant,nom,role,cycle,classe',
  'LYN-001,SIM Alice,eleve,lycée,2nde A',
  'LYN-002,"SIM Bob, fils",élève,college,6e A',
  'SIM-SURV,SIM Surveillant,surveillant,lycee,',
  'SIM-DIR,SIM Directeur,Directeur des études,,',
].join('\n');

test('CSV valide : lignes normalisées', () => {
  const r = I.parseUsersCsv(CSV);
  assert.deepEqual(r.errors, []);
  assert.equal(r.rows.length, 4);
  assert.deepEqual(r.rows[0], { line: 2, id: 'lyn-001', email: 'lyn-001@asca.lynaqe.sn', nom: 'SIM Alice', role: 'eleve', cycle: 'lycee', classe: '2nde A' });
  assert.equal(r.rows[1].nom, 'SIM Bob, fils'); // virgule protégée par les guillemets
  assert.equal(r.rows[1].role, 'eleve');
  assert.equal(r.rows[3].role, 'directeur_etudes'); assert.equal(r.rows[3].cycle, null);
});

test('CSV : séparateur « ; » (Excel français) et BOM acceptés', () => {
  const r = I.parseUsersCsv('﻿matricule;nom;rôle;cycle\nA1;SIM A;eleve;lycee\n');
  assert.deepEqual(r.errors, []); assert.equal(r.rows.length, 1); assert.equal(r.rows[0].email, 'a1@asca.lynaqe.sn');
});

test('CSV : erreurs signalées ligne par ligne, les lignes valides sont conservées', () => {
  const r = I.parseUsersCsv([
    'identifiant,nom,role,cycle',
    'OK1,SIM Ok,eleve,lycee',
    ',SIM Sans id,eleve,lycee',
    'X2,,eleve,lycee',
    'X3,SIM Rôle,sorcier,lycee',
    'X4,SIM Cycle,eleve,primaire',
    'X5,SIM Sans cycle,eleve,',
    'ok1,SIM Doublon,eleve,lycee',
  ].join('\n'));
  assert.equal(r.rows.length, 1);
  assert.deepEqual(r.errors.map((e) => e.line), [3, 4, 5, 6, 7, 8]);
  assert.match(r.errors[5].message, /Doublon/);
});

test('CSV : colonnes obligatoires et fichier vide', () => {
  assert.match(I.parseUsersCsv('nom,role\nA,eleve').errors[0].message, /identifiant/);
  assert.equal(I.parseUsersCsv('').errors.length, 1);
  assert.equal(I.parseUsersCsv('identifiant,nom,role').errors.length, 1);
  assert.equal(I.parseUsersCsv(null).rows.length, 0);
});

test('vérification des doublons avec les comptes existants', () => {
  const rows = I.parseUsersCsv(CSV).rows;
  const r = I.findDuplicates(rows, ['LYN-001@asca.lynaqe.sn', 'autre@x.sn']);
  assert.equal(r.doublons.length, 1); assert.equal(r.doublons[0].id, 'lyn-001');
  assert.equal(r.nouveaux.length, 3);
});
