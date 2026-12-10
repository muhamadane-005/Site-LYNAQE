/**
 * DONNÉES DE SIMULATION — jamais utilisées comme données officielles.
 * Servent uniquement aux tests et à l'émulateur. Chaque document porte `simulation: true`,
 * et les noms commencent par « SIM ». Générateur déterministe (mêmes données à chaque exécution).
 */
const S = require('../../assets/js/asca/scoring.js');
const I = require('../../assets/js/asca/identifiers.js');

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function buildSimulation(week = '2026-W47') {
  const classes = [
    { id: 'sim-6a', nom: 'SIM 6e A', cycle: 'college' }, { id: 'sim-5a', nom: 'SIM 5e A', cycle: 'college' },
    { id: 'sim-2a', nom: 'SIM 2nde A', cycle: 'lycee' }, { id: 'sim-1a', nom: 'SIM 1ère A', cycle: 'lycee' },
    { id: 'sim-tl', nom: 'SIM Terminale', cycle: 'lycee' }, { id: 'sim-vide', nom: 'SIM Sans évaluation', cycle: 'lycee' },
  ].map((c) => ({ ...c, simulation: true }));

  const users = [
    { id: 'SIM-ADMIN', nom: 'SIM Administrateur', role: 'admin_asca', cycle: null },
    { id: 'SIM-SURV-COL', nom: 'SIM Surveillant collège', role: 'surveillant', cycle: 'college' },
    { id: 'SIM-SURV-LYC', nom: 'SIM Surveillant lycée', role: 'surveillant', cycle: 'lycee' },
    { id: 'SIM-CLASSE-2A', nom: 'SIM Admin de classe 2nde A', role: 'admin_classe', cycle: 'lycee', classeId: 'sim-2a', classeNom: 'SIM 2nde A' },
    { id: 'SIM-ELEVE-2A', nom: 'SIM Élève 2nde A', role: 'eleve', cycle: 'lycee', classeId: 'sim-2a', classeNom: 'SIM 2nde A' },
    { id: 'SIM-DIRECTEUR', nom: 'SIM Directeur des études', role: 'directeur_etudes', cycle: null },
  ].map((u) => ({ ...u, email: I.identifierToEmail(u.id), actif: true, simulation: true }));

  const days = S.weekDays(week).slice(0, 5); // lundi → vendredi
  const r = rng(2026);
  const sc = () => Math.round((8 + r() * 11) * 2) / 2; // 8 → 19, par pas de 0,5
  const full = () => ({ c1: sc(), c2: sc(), c3: sc(), c4: sc(), c5: sc() });
  const evals = [];
  classes.filter((c) => c.id !== 'sim-vide').forEach((c) => {
    days.forEach((date, i) => {
      if (c.id === 'sim-5a' && i >= 3) return;                                         // jours NON évalués : exclus, jamais comptés zéro
      const status = (c.id === 'sim-2a' && i === 4) ? 'brouillon' : 'validee';          // un brouillon : exclu du classement
      evals.push({ id: `${date}_${c.id}`, date, classeId: c.id, classeNom: c.nom, cycle: c.cycle, scores: full(), status, simulation: true });
    });
  });
  return { week, classes, users, evals, days };
}

module.exports = { buildSimulation };
