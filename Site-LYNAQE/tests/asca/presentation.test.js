const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../assets/js/asca/presentation-logic.js');
const Routes = require('../../assets/js/asca/routes.js');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* HTML EXACT de l'ancienne page écrite en dur dans public.js (avant cette fonctionnalité) */
const OBJECTIFS = ['Promouvoir le civisme.', 'Améliorer la propreté de l’établissement.', 'Développer la discipline.',
  'Encourager la responsabilité collective.', 'Valoriser les initiatives des élèves.', 'Améliorer le cadre scolaire.',
  'Développer l’engagement citoyen.', 'Encourager l’excellence comportementale.'];
const LEGACY = '<div class="asca-prose">' +
  '<h2>Le programme ASCA LYNAQE</h2>' +
  '<p class="asca-lead">« La citoyenneté s’organise, l’excellence se construit. »</p>' +
  '<p><strong>ASCA</strong> — Classe Ambassadrice de la Semaine à la Citoyenneté Active — concerne les élèves du collège et du lycée du LYNAQE.</p>' +
  '<p>Chaque semaine, une classe est désignée comme <strong>classe ambassadrice</strong>. Elle reçoit des responsabilités particulières et participe activement à la promotion des valeurs citoyennes. Parallèlement, toutes les classes participent aux évaluations communes.</p>' +
  '<h3>Nos objectifs</h3><ul class="asca-checks">' + OBJECTIFS.map((o) => '<li><i class="fas fa-check"></i> ' + esc(o) + '</li>').join('') + '</ul>' +
  '</div>';

test('contenu d’origine : rendu identique, au caractère près, à l’ancienne page écrite en dur', () => {
  assert.equal(P.render(P.origine(), esc), LEGACY);
  assert.equal(P.render(P.CONTENU_ORIGINE, esc), LEGACY);
});

test('un contenu illisible ou absent retombe sur le contenu d’origine (page jamais vide)', () => {
  for (const bad of [null, undefined, 42, 'texte', {}, { titre: 'x' }, { sections: 'non' }]) assert.equal(P.render(bad, esc), LEGACY);
});

test('normalisation : types inconnus retirés, tailles et quantités bornées, identifiants uniques', () => {
  const c = P.normalize({ titre: 'T'.repeat(500), sections: [
    { id: 'a', titre: 'S', blocs: [{ id: 'x', type: 'paragraphe', texte: 'a'.repeat(9000) }, { id: 'x', type: 'script', texte: '<b>' }, null, { type: 'liste', items: ['  un ', '', 'deux\nlignes'] }] },
    { id: 'a', titre: 'Doublon', blocs: [] }, 'pas une section'
  ] });
  assert.equal(c.titre.length, P.LIMITS.titre);
  assert.equal(c.sections.length, 2);
  assert.equal(c.sections[0].blocs.length, 2);                                   // « script » et null retirés
  assert.equal(c.sections[0].blocs[0].texte.length, P.LIMITS.texte);
  assert.deepEqual(c.sections[0].blocs[1].items, ['un', 'deux lignes']);
  assert.notEqual(c.sections[0].id, c.sections[1].id);                           // identifiant en double corrigé
  const many = P.normalize({ titre: 't', sections: Array.from({ length: 80 }, () => ({ titre: 's', blocs: Array.from({ length: 80 }, () => ({ type: 'paragraphe', texte: 'x' })) })) });
  assert.equal(many.sections.length, P.LIMITS.sections);
  assert.equal(many.sections[0].blocs.length, P.LIMITS.blocs);
  const ids = new Set(); many.sections.forEach((s) => { ids.add(s.id); s.blocs.forEach((b) => ids.add(b.id)); });
  assert.equal(ids.size, P.LIMITS.sections * (1 + P.LIMITS.blocs));              // tous uniques
});

test('sécurité du rendu : jamais de HTML saisi, adresses dangereuses refusées', () => {
  const html = P.render({ titre: '<img src=x onerror=alert(1)>', sections: [{ titre: '<script>x</script>', blocs: [
    { type: 'paragraphe', texte: '<b onclick="x()">gras</b> & **vrai gras** "q"' },
    { type: 'liste', items: ['<i>a</i>'] },
    { type: 'image', url: 'javascript:alert(1)', alt: 'x', legende: 'y' },
    { type: 'image', url: 'data:text/html,<script>1</script>', alt: 'x', legende: '' },
    { type: 'bouton', libelle: 'Clic', lien: 'javascript:alert(1)' },
    { type: 'bouton', libelle: 'Clic2', lien: 'vbscript:x' },
    { type: 'image', url: 'https://exemple.sn/a.jpg" onerror="x', alt: 'z', legende: '' }
  ] }] }, esc);
  assert.ok(!/<script|<img src=x|<b onclick|<i>a/.test(html), html);       // aucune balise saisie ne survit : tout est échappé (&lt;…)
  assert.ok(!/<[^>]*\sonerror=/.test(html), html);                          // et aucun gestionnaire d'événement dans une vraie balise
  assert.ok(html.includes('&lt;b onclick=&quot;x()&quot;&gt;gras&lt;/b&gt; &amp; <strong>vrai gras</strong> &quot;q&quot;'));
  assert.ok(!/javascript:|vbscript:|data:text/i.test(html), html);              // blocs à adresse dangereuse = non affichés
  assert.ok(!html.includes('<figure') && !html.includes('asca-pres-btn'));
});

test('liens : https, http, #/ et assets/ acceptés ; externe → nouvel onglet sécurisé ; interne → même onglet', () => {
  for (const ok of ['https://exemple.sn/x', 'http://exemple.sn', '#/espace/asca/public/actualites', 'assets/docs/charte.pdf']) assert.equal(P.safeLink(ok), ok);
  for (const ko of ['', 'javascript:alert(1)', 'mailto:a@b.sn', '//exemple.sn', 'ftp://x', 'https://a b', 'https://x"y']) assert.equal(P.safeLink(ko), '', ko);
  const ext = P.render({ titre: 't', sections: [{ titre: '', blocs: [{ type: 'bouton', libelle: 'Aller', lien: 'https://exemple.sn/x' }] }] }, esc);
  assert.ok(ext.includes('target="_blank" rel="noopener noreferrer"'));
  const int = P.render({ titre: 't', sections: [{ titre: '', blocs: [{ type: 'bouton', libelle: 'Actus', lien: '#/espace/asca/public/actualites' }] }] }, esc);
  assert.ok(!int.includes('target=') && int.includes('href="#/espace/asca/public/actualites"'));
});

test('images : légende affichée, texte alternatif repris de la légende à défaut', () => {
  const h = P.render({ titre: 't', sections: [{ titre: '', blocs: [{ type: 'image', url: 'assets/img/a.jpg', alt: '', legende: 'Notre classe' }, { type: 'image', url: 'https://x.sn/b.png', alt: 'Une vue', legende: '' }] }] }, esc);
  assert.ok(h.includes('<img src="assets/img/a.jpg" alt="Notre classe"'));
  assert.ok(h.includes('<figcaption>Notre classe</figcaption>'));
  assert.ok(h.includes('alt="Une vue"') && h.split('<figcaption>').length === 2);
});

test('blocs vides : ignorés à l’affichage public, section sans titre sans balise h3', () => {
  const h = P.render({ titre: 'Titre', sections: [{ titre: '', blocs: [{ type: 'paragraphe', texte: '   ' }, { type: 'liste', items: [] }, { type: 'paragraphe', texte: 'Visible' }] }, { titre: 'Vide', blocs: [] }] }, esc);
  assert.equal(h, '<div class="asca-prose"><h2>Titre</h2><p>Visible</p><h3>Vide</h3></div>');
});

test('validation avant publication : titre, contenu, images et boutons', () => {
  assert.deepEqual(P.validate(P.origine()), []);
  const e1 = P.validate({ titre: ' ', sections: [] }).map((e) => e.message);
  assert.ok(e1.some((m) => /titre principal/.test(m)) && e1.some((m) => /au moins un bloc/.test(m)));
  const e2 = P.validate({ titre: 'T', sections: [{ titre: 'S', blocs: [
    { type: 'paragraphe', texte: 'ok' }, { type: 'image', url: '', alt: '', legende: '' }, { type: 'image', url: 'javascript:1', alt: '', legende: '' },
    { type: 'bouton', libelle: '', lien: '' }, { type: 'bouton', libelle: 'B', lien: 'ftp://x' }] }] }).map((e) => e.message);
  assert.equal(e2.length, 5, JSON.stringify(e2));
  assert.ok(e2.some((m) => /choisissez une image/.test(m)) && e2.some((m) => /commencer par https:\/\/ ou assets\//.test(m)));
  assert.ok(e2.some((m) => /texte du bouton/.test(m)) && e2.some((m) => /lien du bouton est obligatoire/.test(m)) && e2.some((m) => /le lien doit commencer/.test(m)));
  assert.ok(P.validate(null).length === 1);
});

test('réorganisation : monter / descendre, bornes respectées', () => {
  const a = [1, 2, 3];
  assert.equal(P.move(a, 1, -1), 0); assert.deepEqual(a, [2, 1, 3]);
  assert.equal(P.move(a, 0, -1), 0); assert.deepEqual(a, [2, 1, 3]);           // déjà en haut
  assert.equal(P.move(a, 2, 1), 2); assert.deepEqual(a, [2, 1, 3]);            // déjà en bas
  assert.equal(P.move(a, 0, 1), 1); assert.deepEqual(a, [1, 2, 3]);
  assert.equal(P.move(null, 0, 1), 0);
});

test('égalité de contenus et état de publication (modifié / enregistré / publié / origine)', () => {
  const o = P.origine(), pub = P.clone(o); pub.titre = 'Publié';
  assert.ok(P.same(o, P.clone(o)));
  assert.ok(!P.same(o, pub));
  assert.ok(P.same({ titre: 'a', sections: [{ id: 'x', titre: 'b', blocs: [{ id: 'y', type: 'paragraphe', texte: 'c', parasite: 1 }] }] }, { titre: 'a', sections: [{ id: 'x', titre: 'b', blocs: [{ id: 'y', type: 'paragraphe', texte: 'c' }] }] }));   // champs inconnus ignorés
  assert.equal(P.etat({ brouillon: o, publie: null, dirty: false }), 'origine');
  assert.equal(P.etat({ brouillon: pub, publie: null, dirty: false }), 'enregistre');
  assert.equal(P.etat({ brouillon: pub, publie: pub, dirty: false }), 'publie');
  assert.equal(P.etat({ brouillon: o, publie: pub, dirty: false }), 'enregistre');
  assert.equal(P.etat({ brouillon: pub, publie: pub, dirty: true }), 'modifie');
});

test('nouveaux blocs et sections : valeurs vides cohérentes avec la normalisation', () => {
  for (const t of P.TYPES) { const b = P.newBloc(t); assert.equal(b.type, t); assert.deepEqual(P.normalize({ titre: 'x', sections: [{ id: 's', titre: '', blocs: [b] }] }).sections[0].blocs[0], b); assert.ok(P.TYPE_INFO[t].label); }
  assert.deepEqual(P.newSection('Titre').blocs, []);
  assert.notEqual(P.newId('b'), P.newId('b'));
});

test('navigation publique inchangée : la section « Présentation » reste la première, avec le même libellé et la même icône', () => {
  assert.deepEqual(Routes.PUBLIC_SECTIONS[0], { id: 'presentation', label: 'Présentation', icon: 'fa-flag' });
  assert.equal(Routes.PUBLIC_SECTIONS.length, 8);
});
