const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../assets/js/asca/permissions.js');

const ROLES = Object.keys(P.ROLES);

test('les 7 rôles du cahier des charges existent', () => {
  assert.deepEqual(ROLES.sort(), ['admin_asca', 'admin_classe', 'colonel', 'directeur_etudes', 'eleve', 'encadrement', 'surveillant']);
});

test('les 19 modules ASCA Privé (dont « Paramètres de sécurité ») existent, sans doublon', () => {
  const ids = P.MODULES.map((m) => m.id);
  assert.equal(ids.length, 19);
  assert.equal(new Set(ids).size, 19);
});

test('toute entrée de la matrice vise un rôle, un module et des actions connus', () => {
  const modIds = P.MODULES.map((m) => m.id);
  for (const [role, mods] of Object.entries(P.MATRIX)) {
    assert.ok(P.isKnownRole(role), role);
    for (const [mod, def] of Object.entries(mods)) {
      assert.ok(modIds.includes(mod), `${role}.${mod} : module inconnu`);
      for (const a of def.actions) assert.ok(P.ACTIONS.includes(a), `${role}.${mod} : action ${a}`);
    }
  }
});

test('rôle, module ou action inconnus : refus (jamais d’accès par défaut)', () => {
  assert.equal(P.can('pirate', 'dashboard', 'read'), false);
  assert.equal(P.can('admin_asca', 'inexistant', 'read'), false);
  assert.equal(P.can('admin_asca', 'dashboard', 'supprimer-tout'), false);
  assert.equal(P.can(undefined, 'dashboard', 'read'), false);
  assert.equal(P.can('__proto__', 'dashboard', 'read'), false);
});

test('l’élève consulte mais ne crée, ne modifie ni ne supprime rien d’officiel', () => {
  for (const mod of ['evaluations', 'rankings', 'reports', 'users', 'classes', 'calendar', 'announcements', 'gallery']) {
    for (const a of ['create', 'update', 'delete', 'validate', 'publish', 'admin']) {
      assert.equal(P.can('eleve', mod, a), false, `eleve ${a} ${mod}`);
    }
  }
  assert.equal(P.can('eleve', 'calendar', 'read'), true);
  assert.equal(P.can('eleve', 'audit', 'read'), false);
  assert.equal(P.can('eleve', 'settings', 'read'), false);
});

test('personne ne peut modifier le journal d’audit, pas même l’administrateur', () => {
  for (const role of ROLES) {
    for (const a of ['create', 'update', 'delete', 'validate', 'publish', 'archive', 'admin']) {
      assert.equal(P.can(role, 'audit', a), false, `${role} ${a} audit`);
    }
  }
  assert.equal(P.can('admin_asca', 'audit', 'read'), true);
  assert.equal(P.can('surveillant', 'audit', 'read'), false);
});

test('galerie : seuls les surveillants publient ; l’administrateur valide', () => {
  const publishers = ROLES.filter((r) => P.can(r, 'gallery', 'publish'));
  assert.deepEqual(publishers, ['surveillant']);
  assert.equal(P.can('admin_asca', 'gallery', 'validate'), true);
});

test('le surveillant désigne la classe ambassadrice et saisit les évaluations, mais ne les valide pas', () => {
  assert.equal(P.can('surveillant', 'ambassador', 'create'), true);
  assert.equal(P.can('surveillant', 'evaluations', 'create'), true);
  assert.equal(P.can('surveillant', 'evaluations', 'validate'), false);
  assert.equal(P.can('admin_asca', 'evaluations', 'validate'), true);
});

test('seul l’administrateur ASCA accède aux paramètres et aux utilisateurs sans restriction', () => {
  assert.equal(P.can('admin_asca', 'settings', 'update'), true);
  assert.equal(P.can('surveillant', 'settings', 'read'), false);
  assert.equal(P.can('surveillant', 'users', 'delete'), false);
});

test('rapport : l’administrateur de classe n’écrit que si sa classe est ambassadrice', () => {
  assert.equal(P.can('admin_classe', 'reports', 'read'), true);
  assert.equal(P.can('admin_classe', 'reports', 'create', { isAmbassadrice: false }), false);
  assert.equal(P.can('admin_classe', 'reports', 'create'), false);
  assert.equal(P.can('admin_classe', 'reports', 'create', { isAmbassadrice: true }), true);
  assert.equal(P.can('admin_classe', 'reports', 'update', { isAmbassadrice: true }), true);
  assert.equal(P.can('admin_classe', 'reports', 'delete', { isAmbassadrice: true }), false);
});

test('observation participative : réservée à l’administrateur de la classe ambassadrice', () => {
  assert.equal(P.canSpecial('admin_classe', 'peer_observation', { isAmbassadrice: true }), true);
  assert.equal(P.canSpecial('admin_classe', 'peer_observation', { isAmbassadrice: false }), false);
  assert.equal(P.canSpecial('admin_classe', 'peer_observation'), false);
  for (const r of ROLES.filter((r) => r !== 'admin_classe')) {
    assert.equal(P.canSpecial(r, 'peer_observation', { isAmbassadrice: true }), false, r);
  }
  // elle ne donne aucun droit sur les évaluations officielles
  assert.equal(P.can('admin_classe', 'evaluations', 'create', { isAmbassadrice: true }), false);
  assert.equal(P.can('admin_classe', 'evaluations', 'update', { isAmbassadrice: true }), false);
});

test('messagerie : seul l’administrateur de classe peut répondre', () => {
  const repliers = ROLES.filter((r) => P.canSpecial(r, 'reply_message'));
  assert.deepEqual(repliers, ['admin_classe']);
  assert.equal(P.can('eleve', 'messaging', 'create'), false);
  assert.equal(P.can('admin_classe', 'messaging', 'create'), false); // la réponse passe par le droit spécial, pas par « create »
  assert.equal(P.can('surveillant', 'messaging', 'create'), true);
});

test('droits institutionnels : lecture seule par défaut, jamais de modification', () => {
  for (const role of ['directeur_etudes', 'colonel', 'encadrement']) {
    const mods = P.modulesFor(role);
    assert.ok(mods.length > 0, role);
    for (const mod of P.MODULES) {
      for (const a of P.ACTIONS.filter((x) => x !== 'read')) {
        assert.equal(P.can(role, mod.id, a), false, `${role} ${a} ${mod.id}`);
      }
    }
    assert.equal(P.can(role, 'users', 'read'), false);
    assert.equal(P.can(role, 'settings', 'read'), false);
    assert.equal(P.can(role, 'audit', 'read'), false);
  }
});

test('le menu d’un rôle ne contient que des modules lisibles, dans l’ordre officiel', () => {
  const order = P.MODULES.map((m) => m.id);
  for (const role of ROLES) {
    const ids = P.modulesFor(role).map((m) => m.id);
    for (const id of ids) assert.equal(P.can(role, id, 'read'), true, `${role} ${id}`);
    assert.deepEqual(ids, order.filter((x) => ids.includes(x)), role);
    assert.ok(ids.includes('dashboard'), `${role} doit voir le tableau de bord`);
  }
  assert.equal(P.modulesFor('admin_asca').length, 19);
});

test('whoCan renvoie les rôles réels d’un module', () => {
  const who = P.whoCan('audit').map((w) => w.role);
  assert.deepEqual(who, ['admin_asca']);
  assert.ok(P.whoCan('dashboard').length === 7);
});

test('les hypothèses de travail sont documentées', () => {
  assert.ok(P.HYPOTHESES.length >= 4);
});

test('authentification centralisée : seul le Super Administrateur ASCA gère les comptes ; tous ont « Paramètres de sécurité »', () => {
  for (const role of ROLES) assert.equal(P.can(role, 'security', 'read'), true, role);
  assert.equal(P.can('admin_asca', 'users', 'create'), true);
  for (const role of ROLES.filter((r) => r !== 'admin_asca')) {
    assert.equal(P.can(role, 'users', 'create'), false, role + ' ne crée aucun compte');
    assert.equal(P.can(role, 'users', 'update'), false, role + ' ne modifie aucun compte');
  }
  assert.equal(P.can('surveillant', 'users', 'read'), true);        // consulte les comptes de son cycle
  assert.equal(P.can('admin_classe', 'users', 'read'), false);      // un responsable de classe ne voit pas la gestion des comptes
});
