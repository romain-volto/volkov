// Le moteur de la compta, dans l'iPhone (depuis le 02/12/2026, plus de serveur) : règles de calcul (retenue Basic-Fit,
// URSSAF au taux figé à l'encaissement), abonnements mensuels, déclaration URSSAF, livre des recettes.
// Fonctions pures sur l'état de la compta (stockage.js le garde dans l'appareil) ; testées hors navigateur (test/compta.test.js).
// Montants en centimes, dates « AAAA-MM-JJ » à l'heure du téléphone.

export const LIEUX = { valras: 'Valras Body Fitness', basicfit: 'Basic-Fit Béziers', domicile: 'Domicile', exterieur: 'Extérieur' };
export const MODES = { especes: 'Espèces', cb: 'CB', credit_impot: 'Crédit d’impôt' };
// taux et seuils vérifiés le 15/10/2026 sur autoentrepreneur.urssaf.fr (à revérifier chaque année)
export const REGLAGES_DEFAUT = { taux_urssaf: 26.1, taux_basicfit: 10, urssaf_periodicite: 'mensuelle', plafond_micro_cents: 8360000, seuil_tva_cents: 3750000 };

export const etatVide = () => ({
  version: 1, prochain: 1, clients: [], paiements: [], abonnements: [], declarations: [],
  reglages: { ...REGLAGES_DEFAUT }, sauvegarde_le: null, maj: 0,
});

export class ErreurSaisie extends Error {}
const refus = (msg) => { throw new ErreurSaisie(msg); };

// ---------------------------------------------------------------- dates
export const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const depuisIso = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export function addDays(date, n) { const d = depuisIso(date); d.setDate(d.getDate() + n); return isoDate(d); }
/** Même jour n mois plus tard (31 janv. + 1 mois → 28 ou 29 févr.). */
export function addMonths(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const cible = new Date(y, m - 1 + n, 1);
  const dernier = new Date(cible.getFullYear(), cible.getMonth() + 1, 0).getDate();
  return isoDate(new Date(cible.getFullYear(), cible.getMonth(), Math.min(d, dernier)));
}
export const finDuMois = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${pad(new Date(y, m, 0).getDate())}`; };
export const bornesMois = (ym) => [`${ym}-01`, finDuMois(ym)];
export function decalerMois(ym, n) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }

// ---------------------------------------------------------------- calculs
/** Taux à figer quand un paiement est encaissé. */
export function tauxAFiger(lieu, mode, reglages) {
  return {
    taux_basicfit: lieu === 'basicfit' ? reglages.taux_basicfit : 0,
    taux_urssaf: reglages.taux_urssaf, // espèces comprises : tout encaissement est du chiffre d'affaires
  };
}
export function montants(f) {
  if (f.taux_urssaf == null) return { brut: f.montant_cents, retenue: 0, base: 0, urssaf: 0, net: 0 }; // pas encore payé
  const brut = f.montant_cents;
  const retenue = Math.round(brut * f.taux_basicfit / 100);
  const base = brut - retenue; // ce qui est réellement encaissé
  const urssaf = Math.round(base * f.taux_urssaf / 100);
  return { brut, retenue, base, urssaf, net: base - urssaf };
}
function totaux(liste) {
  const t = { brut: 0, retenue: 0, base: 0, urssaf: 0, net: 0, nombre: liste.length };
  for (const f of liste) { const m = montants(f); for (const k of ['brut', 'retenue', 'base', 'urssaf', 'net']) t[k] += m[k]; }
  return t;
}
const payesEntre = (s, du, au) => s.paiements.filter((f) => f.paiement && f.paye_le >= du && f.paye_le <= au);

// ---------------------------------------------------------------- saisies
const texte = (v, champ, max = 80) => {
  const t = String(v ?? '').trim();
  if (!t) refus(`${champ} manquant`);
  if (t.length > max) refus(`${champ} trop long`);
  return t;
};
const cents = (v, champ) => {
  const n = Math.round(Number(String(v ?? '').replace(',', '.').replace(/\s/g, '')) * 100);
  if (String(v ?? '').trim() === '' || !Number.isFinite(n) || n < 0 || n > 100_000_00) refus(`${champ} invalide`);
  return n;
};
const emailOk = (v) => {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) && t.length <= 120 ? t : refus('E-mail invalide');
};
const telOk = (v) => {
  const t = String(v ?? '').replace(/[\s.\-()]/g, '');
  if (!t) return null;
  return /^\+?\d{9,15}$/.test(t) ? t : refus('Numéro de téléphone invalide');
};
const dateOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && isoDate(depuisIso(v)) === v ? v : refus('Date invalide'));
const lieuOk = (v) => (v in LIEUX ? v : refus('Lieu invalide'));
const modeOk = (v) => (v in MODES ? v : refus('Mode de paiement invalide'));
const entier = (v, champ, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : refus(`${champ} invalide`); };

// ---------------------------------------------------------------- clients
const memePrenom = (a, b) => String(a || '').trim().localeCompare(String(b || '').trim(), 'fr', { sensitivity: 'base' }) === 0;
/** Client déjà connu ? Même e-mail = même personne ; même téléphone = même personne seulement avec le même prénom
 *  (un couple, ou un parent et son enfant, peuvent partager un numéro). */
function clientConnu(s, { prenom, email, telephone }) {
  return (email && s.clients.find((c) => c.email && c.email.toLowerCase() === email))
    || (telephone && s.clients.find((c) => c.telephone === telephone && memePrenom(c.prenom, prenom))) || null;
}
// encaissement sans client : rattaché au « client de passage » (créé une seule fois, caché des listes)
function clientPassage(s) {
  let c = s.clients.find((x) => x.passage);
  if (!c) { c = { id: s.prochain++, prenom: 'Client', nom: 'de passage', email: null, telephone: null, passage: true }; s.clients.push(c); }
  return c.id;
}
/** Client existant (id), de passage, ou nouveau (prénom + nom, sans doublon). */
function clientCompta(s, b, { passagePossible = false } = {}) {
  if (b.client_id === 'passage') {
    if (!passagePossible) refus('Un abonnement doit être rattaché à un client');
    return clientPassage(s);
  }
  if (b.client_id) {
    const c = s.clients.find((x) => x.id === Number(b.client_id));
    return c ? c.id : refus('Client introuvable');
  }
  const prenom = texte(b.prenom, 'Prénom', 60), nom = texte(b.nom, 'Nom', 60);
  const email = emailOk(b.email), telephone = telOk(b.telephone);
  const connu = clientConnu(s, { prenom, email, telephone });
  if (connu) return connu.id;
  const c = { id: s.prochain++, prenom, nom, email, telephone, passage: false };
  s.clients.push(c);
  return c.id;
}

// ---------------------------------------------------------------- paiements et abonnements
const paye = (s, lieu, mode, payeLe) => ({ paiement: mode, paye_le: payeLe, ...tauxAFiger(lieu, mode, s.reglages) });
const NON_PAYE = { paiement: null, paye_le: null, taux_urssaf: null, taux_basicfit: null };

/** Encaissement ponctuel (une séance, un pack…), avec ou sans client. */
export function encaisser(s, b, aujourdhui = isoDate(new Date())) {
  const lieu = lieuOk(b.lieu);
  const montant = cents(b.montant, 'Montant');
  if (!montant) refus('Montant requis');
  const date = b.date ? dateOk(b.date) : aujourdhui;
  const mode = modeOk(b.paiement);
  const libelle = String(b.libelle ?? '').trim().slice(0, 80) || 'Séance';
  const client_id = clientCompta(s, b, { passagePossible: true });
  const id = s.prochain++;
  s.paiements.push({ id, client_id, libelle, montant_cents: montant, lieu, attribue_le: date, abonnement_id: null, ...paye(s, lieu, mode, date) });
  return id;
}

export const prochaineEcheance = (a) => addMonths(a.debut, a.mois_crees);

/** Abonnement mensuel : le premier mois (payé ou à encaisser), puis une échéance « à encaisser » chaque mois. */
export function nouvelAbonnement(s, b, aujourdhui = isoDate(new Date())) {
  const lieu = lieuOk(b.lieu);
  const montant = cents(b.montant, 'Montant mensuel');
  if (!montant) refus('Montant mensuel requis');
  const debut = b.debut ? dateOk(b.debut) : aujourdhui;
  const engagement = b.engagement_mois ? entier(b.engagement_mois, 'Engagement', 0, 36) : 0;
  const mode = b.paiement ? modeOk(b.paiement) : null;
  const libelle = b.libelle ? texte(b.libelle, 'Nom de l’offre', 80) : `Abonnement mensuel${engagement ? ` · engagement ${engagement} mois` : ''}`;
  const client_id = clientCompta(s, b);
  const a = { id: s.prochain++, client_id, libelle, montant_cents: montant, lieu, debut, mois_crees: 1,
    fin_engagement: engagement ? addMonths(debut, engagement) : null, actif: true, arrete_le: null };
  s.abonnements.push(a);
  s.paiements.push({ id: s.prochain++, client_id, libelle, montant_cents: montant, lieu, attribue_le: debut, abonnement_id: a.id,
    ...(mode ? paye(s, lieu, mode, b.paye_le ? dateOk(b.paye_le) : debut) : NON_PAYE) });
  renouvellements(s, aujourdhui); // mois déjà échus si le début est dans le passé
  return a.id;
}

/** Crée les échéances des mois échus (rattrapage limité à 12 mois). Appelé à chaque ouverture de l'app. */
export function renouvellements(s, aujourdhui = isoDate(new Date())) {
  let crees = 0;
  for (const a of s.abonnements.filter((x) => x.actif)) {
    const limite = a.mois_crees + 12;
    while (addMonths(a.debut, a.mois_crees) <= aujourdhui && a.mois_crees < limite) {
      const date = addMonths(a.debut, a.mois_crees);
      s.paiements.push({ id: s.prochain++, client_id: a.client_id, libelle: a.libelle, montant_cents: a.montant_cents, lieu: a.lieu,
        attribue_le: date, abonnement_id: a.id, ...NON_PAYE });
      a.mois_crees++;
      crees++;
    }
  }
  return crees;
}

export function arreterAbonnement(s, id, aujourdhui = isoDate(new Date())) {
  const a = s.abonnements.find((x) => x.id === Number(id)) || refus('Abonnement introuvable');
  a.actif = false;
  a.arrete_le = aujourdhui;
}

/** Modifier un paiement, encaissé ou en attente : client, libellé, montant, lieu, mode et date d'encaissement. */
export function modifierPaiement(s, id, b, aujourdhui = isoDate(new Date())) {
  const f = s.paiements.find((x) => x.id === Number(id)) || refus('Paiement introuvable');
  const lieu = lieuOk(b.lieu ?? f.lieu);
  const montant = b.montant != null && String(b.montant).trim() !== '' ? cents(b.montant, 'Montant') : f.montant_cents;
  const libelle = b.libelle != null ? texte(b.libelle, 'Libellé', 80) : f.libelle;
  const mode = b.paiement ? modeOk(b.paiement) : null;
  const payeLe = mode ? (b.paye_le ? dateOk(b.paye_le) : (f.paye_le || aujourdhui)) : null;
  // le client d'un mois d'abonnement ne change pas (l'abonnement reste à son nom)
  const client_id = b.client_id && !f.abonnement_id ? clientCompta(s, { client_id: String(b.client_id) }, { passagePossible: true }) : f.client_id;
  // taux figés à l'encaissement : gardés si le mode et le lieu ne changent pas
  const p = !mode ? NON_PAYE : f.paiement === mode && f.lieu === lieu
    ? { paiement: mode, paye_le: payeLe, taux_urssaf: f.taux_urssaf, taux_basicfit: f.taux_basicfit } : paye(s, lieu, mode, payeLe);
  Object.assign(f, { client_id, libelle, montant_cents: montant, lieu, ...p });
}

export function supprimerPaiement(s, id) {
  const i = s.paiements.findIndex((x) => x.id === Number(id));
  if (i < 0) refus('Paiement introuvable');
  s.paiements.splice(i, 1);
}

// ---------------------------------------------------------------- déclaration URSSAF
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** Période échue la plus récente : mois précédent, ou trimestre précédent, avec sa date limite de déclaration. */
export function periodeEchue(maintenant = new Date(), periodicite = 'mensuelle') {
  const y = maintenant.getFullYear(), m = maintenant.getMonth() + 1;
  if (periodicite === 'trimestrielle') {
    const t = Math.floor((m - 1) / 3); // trimestre en cours (0..3) → le précédent
    const ty = t === 0 ? y - 1 : y, tq = t === 0 ? 4 : t;
    return { periode: `${ty}-T${tq}`, libelle: `${tq}${tq === 1 ? 'er' : 'e'} trimestre ${ty}`, debut: `${ty}-${pad((tq - 1) * 3 + 1)}-01`,
      fin: finDuMois(`${ty}-${pad(tq * 3)}`), limite: finDuMois(`${tq === 4 ? ty + 1 : ty}-${pad((tq * 3) % 12 + 1)}`) };
  }
  const prev = new Date(y, m - 2, 1);
  const ym = `${prev.getFullYear()}-${pad(prev.getMonth() + 1)}`;
  return { periode: ym, libelle: `${MOIS[prev.getMonth()]} ${prev.getFullYear()}`, debut: `${ym}-01`, fin: finDuMois(ym), limite: finDuMois(`${y}-${pad(m)}`) };
}
export function declarationAFaire(s, maintenant = new Date()) {
  const p = periodeEchue(maintenant, s.reglages.urssaf_periodicite);
  let ca = 0, urssaf = 0;
  for (const f of payesEntre(s, p.debut, p.fin)) if (f.taux_urssaf > 0) { const mt = montants(f); ca += mt.base; urssaf += mt.urssaf; }
  return { ...p, ca, urssaf, faite: s.declarations.find((d) => d.periode === p.periode) || null };
}
export function marquerDeclaree(s, periode, maintenant = new Date()) {
  const d = declarationAFaire(s, maintenant);
  if (periode !== d.periode) refus('Période inattendue, recharge la page');
  s.declarations = s.declarations.filter((x) => x.periode !== d.periode);
  s.declarations.push({ periode: d.periode, ca_cents: d.ca, urssaf_cents: d.urssaf, declaree_le: isoDate(maintenant) });
}

// ---------------------------------------------------------------- réglages des calculs
const REGLES = {
  taux_urssaf: (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 60 ? n : refus('Taux URSSAF invalide'); },
  taux_basicfit: (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 100 ? n : refus('Retenue Basic-Fit invalide'); },
  plafond_micro_cents: (v) => { const n = Math.round(Number(v)); return n > 0 ? n : refus('Plafond invalide'); },
  seuil_tva_cents: (v) => { const n = Math.round(Number(v)); return n > 0 ? n : refus('Seuil TVA invalide'); },
  urssaf_periodicite: (v) => (['mensuelle', 'trimestrielle'].includes(v) ? v : refus('Périodicité invalide')),
};
export function reglerCalculs(s, b) {
  const propres = Object.fromEntries(Object.entries(b).filter(([k]) => k in REGLES).map(([k, v]) => [k, REGLES[k](v)]));
  Object.assign(s.reglages, propres);
}

// ---------------------------------------------------------------- ce que montre l'écran Compta
const LIEUX_COMPTA = ['valras', 'basicfit', 'domicile', 'exterieur'];
const parNom = (a, b) => `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`, 'fr');
/** Chiffre d'affaires de chaque lieu (l'extérieur n'apparaît que s'il a servi), avec sa part du total. */
function parLieu(liste, client) {
  const total = totaux(liste).base;
  return LIEUX_COMPTA.map((lieu) => {
    const ici = liste.filter((f) => f.lieu === lieu), t = totaux(ici);
    return { lieu, nom: LIEUX[lieu], ...t, part: total ? Math.round((t.base / total) * 1000) / 10 : 0,
      clients: new Set(ici.filter((f) => !client.get(f.client_id)?.passage).map((f) => f.client_id)).size };
  }).filter((l) => l.lieu !== 'exterieur' || l.nombre);
}
/**
 * Ce que montre l'écran Compta pour un mois. « lieu » (valras, basicfit, domicile, exterieur) filtre tout l'écran sur ce lieu :
 * encaissé, courbe, évolution, modes, à encaisser, encaissés, abonnements, année. Restent tous lieux confondus : la répartition
 * par lieu, la déclaration URSSAF et les seuils (TVA, micro-entreprise), qui portent sur tout le chiffre d'affaires.
 */
export function vueCompta(s, mois, maintenant = new Date(), lieu = null) {
  if (!(lieu in LIEUX)) lieu = null;
  const ici = (f) => !lieu || f.lieu === lieu;
  const aujourdhui = isoDate(maintenant);
  const [du, au] = bornesMois(mois);
  const lignesTous = payesEntre(s, du, au);
  const lignes = lignesTous.filter(ici);
  const client = new Map(s.clients.map((c) => [c.id, c]));
  const avecNom = (f) => { const c = client.get(f.client_id) || {}; return { ...f, prenom: c.prenom || '', nom: c.nom || '', passage: c.passage ? 1 : 0, lieu_nom: LIEUX[f.lieu] }; };
  const abos = s.abonnements.filter((a) => a.actif && ici(a)).map((a) => {
    const c = client.get(a.client_id) || {};
    return { id: a.id, client_id: a.client_id, prenom: c.prenom || '', nom: c.nom || '', lieu: a.lieu, lieu_nom: LIEUX[a.lieu], montant_cents: a.montant_cents,
      libelle: a.libelle, debut: a.debut, fin_engagement: a.fin_engagement, prochaine: prochaineEcheance(a) };
  }).sort(parNom);
  const historique = [];
  for (let i = 11; i >= 0; i--) {
    const m = decalerMois(mois, -i);
    const t = totaux(payesEntre(s, ...bornesMois(m)).filter(ici));
    historique.push({ mois: m, base: t.base, net: t.net });
  }
  // mois en cours : comparé au mois précédent à la même date (sinon on compare un mois entamé à un mois complet)
  const precedent = decalerMois(mois, -1);
  const comparaison = mois === aujourdhui.slice(0, 7)
    ? { base: totaux(payesEntre(s, `${precedent}-01`, [`${precedent}-${aujourdhui.slice(8)}`, finDuMois(precedent)].sort()[0]).filter(ici)).base, meme_date: true }
    : { base: historique.at(-2).base, meme_date: false };
  const annee = mois.slice(0, 4);
  const lignesAnTous = payesEntre(s, `${annee}-01-01`, `${annee}-12-31`);
  const lignesAn = lignesAnTous.filter(ici);
  const an = totaux(lignesAn);
  // suivi par mode de paiement (espèces, CB, crédit d'impôt) : tout est du chiffre d'affaires
  const parMode = (liste) => Object.keys(MODES).map((mode) => ({ mode, nom: MODES[mode], ...totaux(liste.filter((f) => f.paiement === mode)) }));
  return {
    mois, lieu, taux_urssaf: s.reglages.taux_urssaf, taux_basicfit: s.reglages.taux_basicfit, periodicite: s.reglages.urssaf_periodicite,
    totaux: totaux(lignes), par_lieu: parLieu(lignesTous, client), par_lieu_annee: parLieu(lignesAnTous, client),
    par_mode: parMode(lignes), par_mode_annee: parMode(lignesAn),
    a_encaisser: s.paiements.filter((f) => !f.paiement && ici(f)).sort((a, b) => a.attribue_le.localeCompare(b.attribue_le) || a.id - b.id).map(avecNom),
    encaisses: lignes.slice().sort((a, b) => b.paye_le.localeCompare(a.paye_le) || b.id - a.id).map(avecNom),
    abonnements: abos, mensuel_abonnements: abos.reduce((t, a) => t + a.montant_cents, 0),
    fins_proches: abos.filter((a) => a.fin_engagement && a.fin_engagement >= aujourdhui && a.fin_engagement <= addDays(aujourdhui, 7)),
    historique, comparaison, annee: { annee, ca: an.base, net: an.net, urssaf: an.urssaf, brut: an.brut, retenue: an.retenue, nombre: an.nombre },
    annee_tous: { ca: totaux(lignesAnTous).base }, // les seuils portent sur tout le chiffre d'affaires
    plafond_micro_cents: s.reglages.plafond_micro_cents, seuil_tva_cents: s.reglages.seuil_tva_cents,
    declaration: declarationAFaire(s, maintenant),
    clients: s.clients.filter((c) => !c.passage).map(({ id, prenom, nom }) => ({ id, prenom, nom })).sort(parNom),
    vide: !s.paiements.length,
  };
}

// ---------------------------------------------------------------- livre des recettes (Excel, Numbers)
export function livreCSV(s, du, au, lieu = null) {
  const client = new Map(s.clients.map((c) => [c.id, c]));
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const fr = (iso) => iso.split('-').reverse().join('/');
  const e = (c) => (c / 100).toFixed(2).replace('.', ',');
  const lignes = payesEntre(s, du, au).filter((f) => !lieu || f.lieu === lieu)
    .sort((a, b) => a.paye_le.localeCompare(b.paye_le) || a.id - b.id).map((f) => {
      const c = client.get(f.client_id) || {};
      return { date: f.paye_le, client: `${c.nom || ''} ${c.prenom || ''}`.trim(), lieu: f.lieu, montant: montants(f).base, mode: MODES[f.paiement], offre: f.libelle };
    });
  const somme = (liste) => liste.reduce((t, l) => t + l.montant, 0);
  const sortie = [['Date', 'Client', 'Lieu', 'Montant encaissé (€)', 'Mode de paiement', 'Offre'].map(q).join(';')];
  for (const l of lignes) sortie.push([fr(l.date), q(l.client), q(LIEUX[l.lieu]), e(l.montant), q(l.mode), q(l.offre)].join(';'));
  // sous-totaux par lieu (quand le livre couvre tous les lieux), puis le total
  if (!lieu) {
    for (const k of LIEUX_COMPTA) {
      const ici = lignes.filter((l) => l.lieu === k);
      if (ici.length) sortie.push(['', q(`Total ${LIEUX[k]}`), '', e(somme(ici)), '', ''].join(';'));
    }
  }
  sortie.push(['', q(lieu ? `Total ${LIEUX[lieu]}` : 'Total'), '', e(somme(lignes)), '', ''].join(';'));
  return '\ufeff' + sortie.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- sauvegarde : contrôle d'un fichier avant de le restaurer
export function verifierEtat(d) {
  const ok = d && typeof d === 'object' && d.version === 1 && Number.isInteger(d.prochain)
    && ['clients', 'paiements', 'abonnements', 'declarations'].every((k) => Array.isArray(d[k]));
  if (!ok) refus('Ce fichier n’est pas une sauvegarde de la compta VOLKOV.');
  return { ...etatVide(), ...d, reglages: { ...REGLAGES_DEFAUT, ...(d.reglages || {}) } };
}
