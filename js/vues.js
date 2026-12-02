// Les écrans de VOLKOV, l'app de compta du coaching (tout se passe dans l'iPhone) : la Compta, et ses Réglages
// (sauvegarde, restauration, stockage de l'appareil).
import { $, $$, esc, appli, toast, feuille, choisir, vibrer, compter, ICONES, eur, eurRiche, decimal, dateIso, dateCourte, nomMois, majuscule } from './base.js';
import { vueCompta, encaisser, nouvelAbonnement, modifierPaiement as majPaiement, supprimerPaiement, arreterAbonnement, marquerDeclaree,
  reglerCalculs, livreCSV, decalerMois } from './compta.js';
import { lire, modifier, sauvegarder, restaurer, toutEffacer, protege, partagerFichier } from './stockage.js';

const NOMS_ECRANS = { compta: 'Compta', reglages: 'Réglages' };
const titre = (h1, { sur = '', sous = '', droite = '', retour = '' } = {}) => `
  ${retour ? `<button class="retour" data-retour="${retour}">${ICONES.gauche}${NOMS_ECRANS[retour] || 'Retour'}</button>` : ''}
  <div class="titre-vue"><div>${sur ? `<div class="surtitre">${esc(sur)}</div>` : ''}<h1>${esc(h1)}</h1>${sous ? `<div class="sous-titre">${esc(sous)}</div>` : ''}</div>${droite}</div>`;
const section = (nom, contenu, { pied = '', action = '', ancre = '' } = {}) => `<div class="section"${ancre ? ` data-ancre="${ancre}"` : ''}>
  ${nom ? `<div class="section-tete"><h2>${esc(nom)}</h2>${action}</div>` : ''}${contenu}${pied ? `<div class="section-pied">${pied}</div>` : ''}</div>`;
const chevron = ICONES.chevron.replace('<svg', '<svg class="chevron"');
// bandeau en tête de la Compta (sauvegarde à faire, déclaration URSSAF, fin d'engagement) ; « action » : bouton qui y mène
const bandeau = (action, ic, titreB, texteB, teinte = '') => (action
  ? `<button type="button" class="bandeau ${teinte}" data-${action}><span class="bandeau-icone">${ICONES[ic]}</span><span class="bandeau-texte"><b>${esc(titreB)}</b><small>${esc(texteB)}</small></span>${chevron}</button>`
  : `<div class="bandeau ${teinte}"><span class="bandeau-icone">${ICONES[ic]}</span><span class="bandeau-texte"><b>${esc(titreB)}</b><small>${esc(texteB)}</small></span></div>`);
const joursDepuis = (iso) => Math.floor((Date.now() - new Date(`${iso}T12:00:00`).getTime()) / 864e5);

/** Sauvegarde en un geste : un fichier à ranger dans iCloud Drive (feuille de partage de l'iPhone). */
export async function sauvegarderMaintenant() {
  vibrer();
  try { if (await sauvegarder()) { toast('Sauvegarde enregistrée', 'ok'); appli.redessiner?.(); } } catch (e) { toast(e.message); }
}

// ======================================================================= COMPTA
const MODES_PAIEMENT = { especes: 'Espèces', cb: 'CB / virement', credit_impot: 'Crédit d’impôt (SAP)' };
const COULEURS_LIEUX = { valras: '#59b8ff', basicfit: '#9b7bff', domicile: '#5cf2c4', exterieur: '#ffb340' };
// « 16 oct. », ou « 16 oct. 2027 » hors de l'année en cours
const dateAn = (iso) => (iso && iso.slice(0, 4) !== String(new Date().getFullYear()) ? `${dateCourte(iso)} ${iso.slice(0, 4)}` : dateCourte(iso));
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
let mois = dateIso(new Date()).slice(0, 7);
// lieu affiché (sélecteur en haut de la Compta) : '' = tous les lieux ; gardé sur l'appareil d'une ouverture à l'autre
let lieu = (() => { try { return localStorage.getItem('volkov.lieu') || ''; } catch { return ''; } })();
const NOMS_COURTS = { valras: 'Valras', basicfit: 'Basic-Fit', domicile: 'Domicile', exterieur: 'Extérieur' };
function choisirLieu(l) {
  lieu = l;
  try { localStorage.setItem('volkov.lieu', l); } catch { /* préférence non gardée */ }
  vibrer();
  rendreCompta();
}

export function rendreCompta() {
  dessinerCompta(vueCompta(lire(), mois, new Date(), lieu || null));
}
const recharger = () => rendreCompta();
// toute modification de la compta : « tout ou rien » (une saisie refusée ne change rien), puis l'écran est redessiné
async function changer(fn, message) {
  try {
    await modifier(fn);
    vibrer();
    if (message) toast(message, 'ok');
    recharger();
    return true;
  } catch (e) { toast(e.message); return false; }
}

// courbe lissée des 12 derniers mois : un point au milieu de chaque mois (aligné sur les initiales en dessous)
const H_COURBE = 104;
function courbe(valeurs, largeur, [c1, c2, c3] = ['#5cf2c4', '#59b8ff', '#9b7bff']) {
  const H = H_COURBE, haut = 12, bas = 10, W = Math.max(200, largeur), pas = W / valeurs.length;
  const max = Math.max(1, ...valeurs);
  const pts = valeurs.map((v, i) => [(i + 0.5) * pas, H - bas - (v / max) * (H - haut - bas)]);
  // points de contrôle bornés : la courbe ne descend jamais sous zéro
  const plancher = (y) => Math.min(H - bas, y);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[Math.max(0, i - 1)], [x1, y1] = pts[i], [x2, y2] = pts[i + 1], [x3, y3] = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C${x1 + (x2 - x0) / 6},${plancher(y1 + (y2 - y0) / 6)} ${x2 - (x3 - x1) / 6},${plancher(y2 - (y3 - y1) / 6)} ${x2},${y2}`;
  }
  const [px, py] = pts.at(-1);
  const svg = `<svg class="courbe" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <defs><linearGradient id="degrade-trait" x1="0" x2="1"><stop offset="0" stop-color="${c1}"/><stop offset=".55" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient>
      <linearGradient id="degrade-aire" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c2}" stop-opacity=".32"/><stop offset="1" stop-color="${c2}" stop-opacity="0"/></linearGradient></defs>
    <path class="aire" d="${d} L${px},${H} L${pts[0][0]},${H} Z"/><path class="trait" d="${d}" pathLength="1"/>
    <line class="repere" x1="0" x2="0" y1="0" y2="${H}"/>
    <circle class="onde" cx="${px}" cy="${py}" r="4.5"/><circle class="point" cx="${px}" cy="${py}" r="4.5"/></svg>`;
  return { svg, pts, pas };
}

// au doigt (ou à la souris) : on parcourt les mois, le grand montant suit, un petit clic à chaque mois
function brancherCourbe(heros, c, pts, pas, enTete) {
  const zone = $('.courbe-zone', heros), svg = $('.courbe', zone), repere = $('.repere', svg), point = $('.point', svg);
  const lettres = $$('.mois-courbe span', heros);
  let actif = -1, appuye = false;
  const montrer = (x) => {
    const i = Math.max(0, Math.min(pts.length - 1, Math.floor(x / pas)));
    if (i === actif) return;
    if (actif >= 0) vibrer();
    actif = i;
    const [px, py] = pts[i], h = c.historique[i];
    heros.classList.add('parcours');
    repere.setAttribute('x1', px); repere.setAttribute('x2', px);
    point.setAttribute('cx', px); point.setAttribute('cy', py);
    for (const [k, l] of lettres.entries()) l.classList.toggle('on', k === i);
    enTete(h);
  };
  const finir = () => {
    if (actif < 0) return;
    actif = -1; appuye = false;
    heros.classList.remove('parcours');
    const [px, py] = pts.at(-1);
    point.setAttribute('cx', px); point.setAttribute('cy', py);
    for (const l of lettres) l.classList.remove('on');
    enTete(null);
  };
  const x = (e) => e.clientX - zone.getBoundingClientRect().left;
  zone.addEventListener('pointerdown', (e) => { appuye = true; zone.setPointerCapture(e.pointerId); vibrer(); actif = -1; montrer(x(e)); });
  zone.addEventListener('pointermove', (e) => { if (appuye || e.pointerType === 'mouse') montrer(x(e)); });
  zone.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') finir(); appuye = false; });
  zone.addEventListener('pointercancel', finir);
  zone.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') finir(); });
}

function dessinerCompta(c) {
  const el = $('#compta');
  // « Domicile » → « À domicile » (nom du lieu seulement : jamais le nom du client)
  for (const l of [...c.par_lieu, ...c.par_lieu_annee]) if (l.lieu === 'domicile') l.nom = 'À domicile';
  for (const x of [...c.a_encaisser, ...c.encaisses, ...c.abonnements]) if (x.lieu === 'domicile') x.lieu_nom = 'À domicile';
  const t = c.totaux;
  const aEncaisser = c.a_encaisser.reduce((x, f) => x + f.montant_cents, 0);
  // mois en cours : comparé au mois précédent à la même date
  const precedent = c.comparaison?.base ?? c.historique.at(-2)?.base ?? 0;
  const evolution = precedent ? Math.round(((t.base - precedent) / precedent) * 100) : null;
  const moisPrec = new Date(`${decalerMois(c.mois, -1)}-15T12:00:00`).toLocaleDateString('fr-FR', { month: 'short' });
  const refEvolution = c.comparaison?.meme_date ? `vs ${new Date().getDate()} ${moisPrec}` : `vs ${moisPrec}`;
  const totalLieux = c.par_lieu.reduce((x, l) => x + l.base, 0);
  const d = c.declaration;
  const nomLieu = c.lieu ? NOMS_COURTS[c.lieu] : '';
  const libHeros = c.lieu ? `Encaissé · ${nomLieu}` : 'Encaissé';
  const choixLieux = [['', 'Tout'], ['valras', 'Valras'], ['basicfit', 'Basic-Fit'], ['domicile', 'Domicile'],
    ...(c.lieu === 'exterieur' || c.par_lieu_annee.some((l) => l.lieu === 'exterieur') ? [['exterieur', 'Extérieur']] : [])];
  const selecteur = `<div class="segments lieux" role="tablist" aria-label="Lieu" style="--n:${choixLieux.length}">${choixLieux.map(([k, l]) => `<button type="button" role="tab"
    data-lieu="${k}" class="${k === (c.lieu || '') ? 'on' : ''}" aria-selected="${k === (c.lieu || '')}">${k ? `<i style="background:${COULEURS_LIEUX[k]}"></i>` : ''}${l}</button>`).join('')}</div>`;
  // une ligne par lieu (mois ou année) : chiffre d'affaires, part du total, net ; la retenue pour Basic-Fit
  const ligneLieu = (l, periode) => `<button class="ligne" type="button" data-choisir-lieu="${l.lieu}"><span class="pastille-couleur" style="background:${COULEURS_LIEUX[l.lieu]}"></span>
    <div class="texte">${esc(l.nom)}<div class="sous">${l.nombre ? [`${decimal(l.part)} %`, `net ${eur(l.net)}`, l.retenue && `retenue ${eur(l.retenue)}`, pluriel(l.nombre, 'encaissement')].filter(Boolean).join(' · ') : `Rien ${periode}`}</div></div>
    <span class="valeur chiffre">${eur(l.base)}</span>${chevron}</button>`;
  const repartition = (liste) => (liste.some((l) => l.base) ? `<div class="ligne empile"><div class="repartition">${liste.filter((l) => l.base).map((l) => `<i style="flex:${l.base};background:${COULEURS_LIEUX[l.lieu]}"></i>`).join('')}</div></div>` : '');
  const ceLieu = c.lieu && c.par_lieu.find((l) => l.lieu === c.lieu), ceLieuAn = c.lieu && c.par_lieu_annee.find((l) => l.lieu === c.lieu);
  const jauge = (val, max, lib) => {
    const p = Math.min(100, Math.round((val / max) * 100));
    return `<div class="ligne empile"><div style="display:flex;justify-content:space-between"><span>${lib}</span><span class="chiffre" style="color:var(--texte-2)">${p} %</span></div>
      <div class="barre-progres" style="margin-top:-2px"><i class="${p >= 80 ? 'chaud' : ''}" style="width:${p}%"></i></div>
      <div class="sous" style="margin-top:-4px">${eur(val)} sur ${eur(max)}${p >= 80 ? ' · seuil proche' : ''}</div></div>`;
  };

  const derniere = lire().sauvegarde_le;
  const bandeaux = [
    !c.vide && (!derniere || joursDepuis(derniere) >= 7)
      && bandeau('sauvegarder', 'cadenas', 'Sauvegarde ta compta', `${derniere ? `Dernière le ${dateCourte(derniere)}` : 'Jamais sauvegardée'} · un fichier à ranger dans iCloud Drive`),
    !d.faite && d.ca > 0 && bandeau('vers-urssaf', 'banque', 'Déclaration URSSAF à faire', `${majuscule(d.libelle)} · ${eur(d.ca)} à déclarer avant le ${dateCourte(d.limite)}`, 'ambre'),
    ...c.fins_proches.map((a) => bandeau('', 'abonnement', 'Fin d’engagement', `${a.prenom} ${a.nom} · le ${dateCourte(a.fin_engagement)} · sans action, l’abonnement continue chaque mois`, 'ambre')),
  ].filter(Boolean).join('');
  el.innerHTML = `<div class="barre-haut"><button class="bouton-rond" type="button" data-reglages aria-label="Réglages">${ICONES.reglages}</button></div>
    ${titre('Compta', {
    sur: 'Epsilone',
    droite: `<div class="navigation-mois"><button data-m="-1" aria-label="Mois précédent">${ICONES.gauche}</button><span>${esc(majuscule(nomMois(c.mois)))}</span><button data-m="1" aria-label="Mois suivant">${ICONES.chevron}</button></div>`,
  })}
    ${selecteur}
    <div class="heros"${c.lieu ? ` style="--lieu:${COULEURS_LIEUX[c.lieu]}"` : ''}>
      <div class="lib" id="c-lib">${esc(libHeros)}</div>
      <div class="montant"><span id="c-montant" data-compte="${t.base}">${eurRiche(t.base)}</span>${evolution != null ? `<span class="evolution ${evolution >= 0 ? 'hausse' : 'baisse'}" title="${esc(refEvolution)}">${evolution >= 0 ? '▲' : '▼'} ${Math.abs(evolution)} %<small>${esc(refEvolution)}</small></span>` : ''}</div>
      <div class="detail" id="c-detail">Net estimé <b>${eur(t.net)}</b> · URSSAF ${eur(t.urssaf)}${t.retenue ? ` · retenue Basic-Fit ${eur(t.retenue)}` : ''}${ceLieu && totalLieux ? ` · ${decimal(ceLieu.part)} % du mois` : ''}</div>
      <div class="courbe-zone"></div>
      <div class="mois-courbe">${c.historique.map((h) => `<span>${esc(new Date(`${h.mois}-15T12:00:00`).toLocaleDateString('fr-FR', { month: 'narrow' }))}</span>`).join('')}</div>
    </div>
    ${c.vide ? `<div class="bienvenue"><b>Ta compta, dans ton iPhone</b><p>Rien n’est envoyé nulle part, et l’app marche sans réseau. Commence par ton premier encaissement ou abonnement.</p>
      <div class="rangee"><button class="bouton primaire" type="button" data-nouveau="encaissement">${ICONES.plus}Encaissement</button><button class="bouton" type="button" data-nouveau="abonnement">${ICONES.plus}Abonnement</button></div></div>` : ''}
    ${bandeaux}
    <div class="tuiles">
      <div class="tuile ${aEncaisser ? 'alerte' : ''}" data-vers-encaisser role="button" tabindex="0"><div class="lib">À encaisser</div><div class="val" data-compte="${aEncaisser}">${eurRiche(aEncaisser)}</div><div class="sous">${c.a_encaisser.length} en attente</div></div>
      <div class="tuile"><div class="lib">Abonnements</div><div class="val" data-compte="${c.mensuel_abonnements}">${eurRiche(c.mensuel_abonnements)}</div><div class="sous">${c.abonnements.length} actif${c.abonnements.length > 1 ? 's' : ''} · par mois</div></div>
    </div>

    ${c.lieu ? section(`${nomLieu} dans ton chiffre d’affaires`, `<div class="groupe">
      <div class="ligne"><div class="texte">${esc(majuscule(nomMois(c.mois)))}<div class="sous">${ceLieu.nombre ? `${pluriel(ceLieu.nombre, 'encaissement')} · ${pluriel(ceLieu.clients, 'client')}` : 'Rien ce mois-ci'}</div></div>
        <span class="valeur chiffre">${totalLieux ? `${decimal(ceLieu.part)} %` : '—'}</span></div>
      <div class="ligne"><div class="texte">Année ${esc(c.annee.annee)}<div class="sous">${eur(ceLieuAn.base)} sur ${eur(c.annee_tous.ca)}</div></div>
        <span class="valeur chiffre">${c.annee_tous.ca ? `${decimal(ceLieuAn.part)} %` : '—'}</span></div>
      ${c.lieu === 'basicfit' ? `<div class="ligne"><div class="texte">Retenue Basic-Fit en ${esc(c.annee.annee)}<div class="sous">${decimal(c.taux_basicfit)} % de ${eur(c.annee.brut)} encaissés</div></div><span class="valeur chiffre">${eur(c.annee.retenue)}</span></div>` : ''}
      <button class="ligne action gauche" type="button" data-choisir-lieu="">Voir tous les lieux</button>
    </div>`) : `${section('Par lieu', `<div class="groupe">${repartition(c.par_lieu)}${c.par_lieu.map((l) => ligneLieu(l, 'ce mois-ci')).join('')}</div>`,
      { pied: 'Chiffre d’affaires du mois par lieu, après la retenue Basic-Fit. Touche un lieu pour ne voir que lui.' })}
    ${section(`Par lieu en ${c.annee.annee}`, `<div class="groupe">${repartition(c.par_lieu_annee)}${c.par_lieu_annee.map((l) => ligneLieu(l, 'cette année')).join('')}</div>`)}`}

    ${section('Par mode de paiement', `<div class="groupe">${c.par_mode.map((m) => {
      const an = c.par_mode_annee.find((x) => x.mode === m.mode);
      return `<div class="ligne"><div class="texte">${esc(MODES_PAIEMENT[m.mode] || m.nom)}<div class="sous">${eur(an.base)} en ${esc(c.annee.annee)}</div></div><span class="valeur chiffre">${eur(m.base)}</span></div>`;
    }).join('')}</div>`)}

    ${section(`À encaisser${c.a_encaisser.length ? ` · ${c.a_encaisser.length}` : ''}`, `<div class="groupe" id="liste-a-encaisser">${c.a_encaisser.length ? c.a_encaisser.map((f) => lignePaiement(f, 'a-encaisser')).join('')
      : '<div class="vide">Tout est encaissé.</div>'}</div>`, { pied: c.a_encaisser.length ? 'Touche un paiement pour l’encaisser ou le modifier.' : '', ancre: 'a-encaisser' })}

    ${section(`Encaissés en ${nomMois(c.mois).split(' ')[0]}${c.encaisses.length ? ` · ${c.encaisses.length}` : ''}`, `<div class="groupe">${c.encaisses.length ? c.encaisses.map((f) => lignePaiement(f, '')).join('')
      : '<div class="vide">Aucun encaissement ce mois-ci.</div>'}</div>`, { pied: c.encaisses.length ? 'Touche un paiement pour le modifier ou le supprimer.' : '' })}

    ${section('Abonnements', `<div class="groupe">
      ${c.abonnements.map((a) => `<button class="ligne" data-abo="${a.id}">
        <div class="texte">${esc(a.prenom)} ${esc(a.nom)}<div class="sous">${esc(a.lieu_nom)} · prochaine échéance ${dateAn(a.prochaine)}${a.fin_engagement ? ` · engagé jusqu’au ${dateAn(a.fin_engagement)}` : ''}</div></div>
        <span class="valeur chiffre">${eur(a.montant_cents)}</span>${chevron}</button>`).join('')}
      <button class="ligne action gauche" data-nouveau="abonnement">${ICONES.plus}Nouvel abonnement</button>
      <button class="ligne action gauche" data-nouveau="encaissement">${ICONES.plus}Encaissement ponctuel</button>
    </div>`, { pied: 'Chaque mois, à la date anniversaire, l’échéance apparaît dans « À encaisser ».' })}

    ${section('Déclaration URSSAF', `<div class="groupe">
      <div class="ligne"><div class="texte">${esc(majuscule(d.libelle))}</div><span class="etat ${d.faite ? 'ok' : 'attention'}">${d.faite ? 'Déclarée' : `Avant le ${dateCourte(d.limite)}`}</span></div>
      <div class="ligne"><div class="texte">Chiffre d’affaires à déclarer</div><span class="valeur chiffre" style="color:var(--texte)">${eur(d.ca)}</span></div>
      <div class="ligne"><div class="texte">Cotisations estimées</div><span class="valeur chiffre">${eur(d.urssaf)}</span></div>
      ${d.faite ? '' : `<button class="ligne action" data-declarer="${esc(d.periode)}">C’est déclaré</button>`}
      <a class="ligne action" href="https://www.autoentrepreneur.urssaf.fr" target="_blank" rel="noopener">Ouvrir le site de l’URSSAF</a>
    </div>`, { ancre: 'urssaf' })}

    ${section(`Année ${c.annee.annee}`, `<div class="groupe">
      <div class="ligne"><div class="texte">Chiffre d’affaires${c.lieu ? ` · ${esc(nomLieu)}` : ''}</div><span class="valeur chiffre" style="color:var(--texte)">${eur(c.annee.ca)}</span></div>
      <div class="ligne"><div class="texte">Net estimé${c.lieu ? ` · ${esc(nomLieu)}` : ''}</div><span class="valeur chiffre">${eur(c.annee.net)}</span></div>
      ${jauge(c.annee_tous.ca, c.seuil_tva_cents, c.lieu ? 'Franchise de TVA (tous lieux)' : 'Franchise de TVA')}
      ${jauge(c.annee_tous.ca, c.plafond_micro_cents, c.lieu ? 'Plafond micro-entreprise (tous lieux)' : 'Plafond micro-entreprise')}
      <button class="ligne action" type="button" data-livre="${esc(c.annee.annee)}">Exporter le livre des recettes${c.lieu ? ` · ${esc(nomLieu)}` : ''}</button>
    </div>`)}

    <div class="section"><details class="repli"><summary class="section-tete" style="display:flex"><h2>Réglages compta</h2>${chevron}</summary>
      <form id="f-reglages-compta" class="groupe">
        <label class="ligne"><span class="texte">Taux URSSAF</span><input class="saisie" name="taux_urssaf" inputmode="decimal" value="${decimal(c.taux_urssaf)}" style="max-width:80px"> %</label>
        <label class="ligne"><span class="texte">Retenue Basic-Fit</span><input class="saisie" name="taux_basicfit" inputmode="decimal" value="${decimal(c.taux_basicfit)}" style="max-width:80px"> %</label>
        <label class="ligne"><span class="texte">Déclaration</span><select class="saisie" name="urssaf_periodicite"><option value="mensuelle" ${c.periodicite === 'mensuelle' ? 'selected' : ''}>Mensuelle</option><option value="trimestrielle" ${c.periodicite === 'trimestrielle' ? 'selected' : ''}>Trimestrielle</option></select></label>
        <label class="ligne"><span class="texte">Seuil TVA</span><input class="saisie" name="seuil_tva" inputmode="numeric" value="${c.seuil_tva_cents / 100}" style="max-width:100px"> €</label>
        <label class="ligne"><span class="texte">Plafond micro</span><input class="saisie" name="plafond_micro" inputmode="numeric" value="${c.plafond_micro_cents / 100}" style="max-width:100px"> €</label>
        <button class="ligne action">Enregistrer</button>
      </form>
      <div class="section-pied">Seuils 2026 des prestations de services, vérifiés le 15/10/2026 sur <a href="https://www.autoentrepreneur.urssaf.fr/portail/accueil/sinformer-sur-le-statut/toutes-les-actualites/2026--modification-des-seuils-de.html" target="_blank" rel="noopener">autoentrepreneur.urssaf.fr</a> ; certaines fiches officielles affichent encore 77 700 € : à revérifier chaque année. Les espèces sont du chiffre d’affaires comme le reste.</div>
    </details></div>`;

  // la courbe est dessinée à la largeur réelle (pas de déformation)
  const heros = $('.heros', el);
  const teinte = c.lieu ? COULEURS_LIEUX[c.lieu] : null;
  const { svg, pts, pas } = courbe(c.historique.map((h) => h.base), heros.clientWidth, teinte ? [teinte, teinte, teinte] : undefined);
  $('.courbe-zone', heros).innerHTML = svg;
  const lib = $('#c-lib', el), montant = $('#c-montant', el), detail = $('#c-detail', el), detailHtml = detail.innerHTML;
  brancherCourbe(heros, c, pts, pas, (h) => {
    lib.textContent = h ? `${majuscule(nomMois(h.mois))}${c.lieu ? ` · ${nomLieu}` : ''}` : libHeros;
    montant.innerHTML = eurRiche(h ? h.base : t.base);
    detail.innerHTML = h ? `Net estimé <b>${eur(h.net)}</b>` : detailHtml;
  });
  // à l'arrivée sur l'écran (ou en changeant de mois), les montants défilent jusqu'à leur valeur
  if (el.classList.contains('entree') || el.dataset.vue !== `${c.mois}|${c.lieu || ''}`) {
    for (const n of $$('[data-compte]', el)) { const v = Number(n.dataset.compte); compter(n, v, (x) => eurRiche(x, { centimes: v % 100 !== 0 })); }
  }
  el.dataset.vue = `${c.mois}|${c.lieu || ''}`;

  $('[data-reglages]', el).onclick = () => { vibrer(); appli.aller('reglages'); };
  for (const b of $$('[data-lieu]', el)) b.onclick = () => { if (b.dataset.lieu !== (c.lieu || '')) choisirLieu(b.dataset.lieu); };
  for (const b of $$('[data-choisir-lieu]', el)) {
    b.onclick = () => { choisirLieu(b.dataset.choisirLieu); $('[data-vue="compta"]').scrollTo({ top: 0, behavior: 'smooth' }); };
  }
  for (const b of $$('[data-m]', el)) b.onclick = () => { vibrer(); mois = decalerMois(mois, Number(b.dataset.m)); rendreCompta(); };
  $('[data-vers-encaisser]', el).onclick = () => { vibrer(); $('#liste-a-encaisser', el).scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const paiements = [...c.a_encaisser, ...c.encaisses];
  for (const b of $$('[data-paiement]', el)) b.onclick = () => modifierPaiement(paiements.find((f) => f.id === Number(b.dataset.paiement)), c);
  for (const b of $$('[data-abo]', el)) {
    b.onclick = async () => {
      if (await choisir('Abonnement', [['arreter', 'Arrêter l’abonnement', true]]) !== 'arreter') return;
      changer((s) => arreterAbonnement(s, b.dataset.abo), 'Abonnement arrêté');
    };
  }
  for (const b of $$('[data-nouveau]', el)) b.onclick = () => formulaireCompta(b.dataset.nouveau, c);
  $('[data-declarer]', el)?.addEventListener('click', async (e) => {
    const periode = e.currentTarget.dataset.declarer;
    changer((s) => marquerDeclaree(s, periode), 'Déclaration notée');
  });
  for (const b of $$('[data-sauvegarder]', el)) b.onclick = () => sauvegarderMaintenant();
  $('[data-vers-urssaf]', el)?.addEventListener('click', () => { vibrer(); $('[data-ancre="urssaf"]', el).scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $('[data-livre]', el).onclick = (e) => {
    const an = e.currentTarget.dataset.livre;
    partagerFichier(`livre-recettes-${an}${c.lieu ? `-${c.lieu}` : ''}.csv`, livreCSV(lire(), `${an}-01-01`, `${an}-12-31`, c.lieu), 'text/csv').catch((er) => toast(er.message));
  };
  $('#f-reglages-compta', el).onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const num = (v) => Number(String(v).replace(',', '.'));
    try {
      await changer((s) => reglerCalculs(s, { taux_urssaf: num(f.taux_urssaf), taux_basicfit: num(f.taux_basicfit), urssaf_periodicite: f.urssaf_periodicite,
        seuil_tva_cents: Math.round(num(f.seuil_tva) * 100), plafond_micro_cents: Math.round(num(f.plafond_micro) * 100) }), 'Réglages compta enregistrés');
    } catch (er) { toast(er.message); }
  };
}

// une ligne de paiement (en attente ou encaissé) ; sans client, c'est le libellé qui sert de titre
const nomPaiement = (f) => (f.passage ? esc(f.libelle) : `${esc(f.prenom)} ${esc(f.nom)}`);
function lignePaiement(f, classeMontant) {
  const detail = [f.passage ? 'Sans client' : f.abonnement_id ? 'Abonnement' : f.libelle, f.lieu_nom,
    f.paiement ? `${dateCourte(f.paye_le)} · ${MODES_PAIEMENT[f.paiement] || f.paiement}` : `depuis le ${dateCourte(f.attribue_le)}`];
  return `<button class="ligne" data-paiement="${f.id}"><div class="texte">${nomPaiement(f)}<div class="sous">${esc(detail.join(' · '))}</div></div>
    <span class="valeur chiffre ${classeMontant}">${eur(f.montant_cents)}</span>${chevron}</button>`;
}

// modifier un paiement, encaissé ou en attente ; en attente, encaisser se fait en un geste
function modifierPaiement(f, c) {
  if (!f) return;
  const LIEUX_COMPTA = { valras: 'Valras Body Fitness', basicfit: 'Basic-Fit Béziers', domicile: 'À domicile', exterieur: 'Extérieur' };
  const option = (v, l, choisi) => `<option value="${esc(v)}" ${choisi ? 'selected' : ''}>${esc(l)}</option>`;
  const envoyer = (corps, message) => changer((s) => majPaiement(s, f.id, corps), message);
  feuille({
    titre: f.paiement ? 'Paiement encaissé' : 'Paiement en attente',
    contenu: `${f.paiement ? '' : `<div class="section-pied" style="margin:0 4px">Encaisser ${esc(eur(f.montant_cents))} maintenant :</div>
        <div class="puces-choix" data-encaisser-vite>${Object.entries(MODES_PAIEMENT).map(([k, v]) => `<button type="button" data-mode="${k}">${esc(v)}</button>`).join('')}</div>`}
      <form class="groupe" id="f-paiement">
        ${f.abonnement_id ? `<div class="ligne"><span class="texte">Client</span><span class="valeur">${nomPaiement(f)}</span></div>`
          : `<label class="ligne"><span class="texte">Client</span><select class="saisie" name="client_id">${option('passage', 'Aucun (de passage)', f.passage)}${c.clients.map((x) => option(x.id, `${x.prenom} ${x.nom}`, x.id === f.client_id)).join('')}</select></label>`}
        <label class="ligne"><span class="texte">Offre</span><input class="saisie" name="libelle" value="${esc(f.libelle)}" maxlength="80"></label>
        <label class="ligne"><span class="texte">Montant</span><input class="saisie" name="montant" inputmode="decimal" value="${String(f.montant_cents / 100).replace('.', ',')}" style="max-width:100px"> €</label>
        <label class="ligne"><span class="texte">Lieu</span><select class="saisie" name="lieu">${Object.entries(LIEUX_COMPTA).map(([k, v]) => option(k, v, k === f.lieu)).join('')}</select></label>
        <label class="ligne"><span class="texte">Statut</span><select class="saisie" name="paiement">${option('', 'En attente', !f.paiement)}${Object.entries(MODES_PAIEMENT).map(([k, v]) => option(k, `Encaissé · ${v}`, k === f.paiement)).join('')}</select></label>
        <label class="ligne" data-date${f.paiement ? '' : ' hidden'}><span class="texte">Encaissé le</span><input class="saisie" type="date" name="paye_le" value="${f.paye_le || dateIso(new Date())}"></label>
      </form>
      ${f.abonnement_id ? '<div class="section-pied" style="margin:0 4px">Mois d’un abonnement : le modifier ne change pas les mois suivants.</div>' : ''}
      <button class="bouton primaire large" id="f-ok">Enregistrer</button>
      <button class="bouton large discret danger" id="f-suppr" type="button">Supprimer ce paiement</button>`,
    brancher: (feuilleEl, fermer) => {
      const form = $('#f-paiement', feuilleEl);
      form.elements.paiement.onchange = () => { $('[data-date]', form).hidden = !form.elements.paiement.value; };
      for (const b of $$('[data-mode]', feuilleEl)) {
        b.onclick = async () => { if (await envoyer({ paiement: b.dataset.mode, paye_le: dateIso(new Date()) }, `Encaissé · ${MODES_PAIEMENT[b.dataset.mode]}`)) fermer(); };
      }
      $('#f-ok', feuilleEl).onclick = async () => {
        const d = Object.fromEntries(new FormData(form));
        if (!d.libelle.trim()) return toast('Indique l’offre ou un libellé');
        if (!String(d.montant).trim()) return toast('Indique le montant');
        d.montant = String(d.montant).replace(',', '.');
        if (await envoyer(d, 'Paiement modifié')) fermer();
      };
      $('#f-suppr', feuilleEl).onclick = async () => {
        if (await choisir(`Supprimer ce paiement de ${eur(f.montant_cents)} ?`, [['oui', 'Supprimer définitivement', true]]) !== 'oui') return;
        if (await changer((s) => supprimerPaiement(s, f.id), 'Paiement supprimé')) fermer();
      };
    },
  });
}

function formulaireCompta(type, c) {
  const abo = type === 'abonnement';
  const lieux = ['valras', 'basicfit', 'domicile', ...(c.lieu === 'exterieur' ? ['exterieur'] : [])]
    .map((k) => `<option value="${k}" ${k === c.lieu ? 'selected' : ''}>${esc({ valras: 'Valras Body Fitness', basicfit: 'Basic-Fit Béziers', domicile: 'À domicile', exterieur: 'Extérieur' }[k])}</option>`).join('');
  const modes = Object.entries(MODES_PAIEMENT).map(([k, v]) => `<option value="${k}">${abo ? 'Payé · ' : ''}${v}</option>`).join('');
  feuille({
    titre: abo ? 'Nouvel abonnement' : 'Encaissement ponctuel',
    contenu: `<form class="groupe" id="f-compta">
        <label class="ligne"><span class="texte">Client</span><select class="saisie" name="client_id">
          ${abo ? '' : '<option value="passage" selected>Aucun (paiement de passage)</option>'}<option value="">Nouveau client</option>${c.clients.map((x) => `<option value="${x.id}">${esc(x.prenom)} ${esc(x.nom)}</option>`).join('')}</select></label>
        <div data-nouveau-client${abo ? '' : ' hidden'}><label class="ligne"><input class="saisie gauche" name="prenom" placeholder="Prénom" autocomplete="off"></label>
          <label class="ligne"><input class="saisie gauche" name="nom" placeholder="Nom" autocomplete="off"></label>
          <label class="ligne"><input class="saisie gauche" name="telephone" type="tel" inputmode="tel" placeholder="Téléphone (facultatif)" autocomplete="off"></label>
          <label class="ligne"><input class="saisie gauche" name="email" type="email" inputmode="email" placeholder="E-mail (facultatif)" autocomplete="off" autocapitalize="off"></label></div>
        <label class="ligne"><span class="texte">Lieu</span><select class="saisie" name="lieu">${lieux}</select></label>
        ${abo ? '<label class="ligne"><span class="texte">Offre</span><input class="saisie" name="libelle" placeholder="Ex. 2 séances / semaine" maxlength="80"></label>' : ''}
        <label class="ligne"><span class="texte">${abo ? 'Montant par mois' : 'Montant'}</span><input class="saisie" name="montant" inputmode="decimal" placeholder="${abo ? '160' : '45'}" style="max-width:100px"> €</label>
        ${abo ? `<label class="ligne"><span class="texte">Engagement</span><input class="saisie" name="engagement_mois" inputmode="numeric" placeholder="sans" style="max-width:70px"> mois</label>
          <label class="ligne"><span class="texte">Début</span><input class="saisie" type="date" name="debut" value="${dateIso(new Date())}"></label>
          <label class="ligne"><span class="texte">Premier mois</span><select class="saisie" name="paiement"><option value="">Pas encore payé</option>${modes}</select></label>`
        : `<label class="ligne"><span class="texte">Payé en</span><select class="saisie" name="paiement">${modes}</select></label>
          <label class="ligne"><span class="texte">Date</span><input class="saisie" type="date" name="date" value="${dateIso(new Date())}"></label>
          <label class="ligne"><span class="texte">Libellé</span><input class="saisie" name="libelle" placeholder="Séance, séance découverte…" maxlength="80"></label>`}
      </form>
      ${abo ? '' : '<div class="section-pied" style="margin:0 4px">Sans client, le paiement compte bien dans le chiffre d’affaires et le livre des recettes (sous « Client de passage »), sans créer de fiche.</div>'}
      <button class="bouton primaire large" id="f-ok">${abo ? 'Créer l’abonnement' : 'Enregistrer'}</button>`,
    brancher: (f, fermer) => {
      const form = $('#f-compta', f), sel = form.querySelector('[name=client_id]');
      sel.onchange = () => { $('[data-nouveau-client]', f).hidden = !!sel.value; };
      $('#f-ok', f).onclick = async () => {
        const d = Object.fromEntries(new FormData(form));
        if (!d.client_id) delete d.client_id;
        if (!d.client_id && (!d.prenom?.trim() || !d.nom?.trim())) { toast('Indique le prénom et le nom du nouveau client'); form.elements.prenom.focus(); return; }
        if (!String(d.montant || '').trim()) { toast('Indique le montant'); form.elements.montant.focus(); return; }
        d.montant = String(d.montant || '').replace(',', '.');
        const message = abo ? (d.paiement ? 'Abonnement créé et premier mois encaissé' : 'Abonnement créé · le premier mois est dans « À encaisser »') : 'Encaissement enregistré';
        if (await changer((s) => (abo ? nouvelAbonnement(s, d) : encaisser(s, d)), message)) fermer();
      };
    },
  });
}


// ======================================================================= RÉGLAGES
const icone = (nom, fond) => `<span class="icone-ligne" style="background:${fond}">${ICONES[nom]}</span>`;
export async function rendreReglages() {
  const el = $('#reglages');
  const s = lire();
  const derniere = s.sauvegarde_le;
  const nbPaiements = s.paiements.length, nbClients = s.clients.filter((x) => !x.passage).length;
  el.innerHTML = `${titre('Réglages', { retour: 'compta' })}
    ${section('Sauvegarde', `<div class="groupe">
      <div class="ligne avec-icone">${icone('cadenas', derniere && joursDepuis(derniere) < 7 ? '#32d74b' : '#ff9f0a')}<div class="texte">Dernière sauvegarde<div class="sous">${derniere ? `le ${esc(dateCourte(derniere))}${joursDepuis(derniere) >= 7 ? ' · pense à en refaire une' : ''}` : 'Jamais'}</div></div></div>
      <button class="ligne action gauche" type="button" data-sauvegarder>Sauvegarder maintenant</button>
      <label class="ligne action gauche">Restaurer une sauvegarde<input type="file" accept="application/json,.json" data-restaurer hidden></label>
    </div>`, { ancre: 'sauvegarde', pied: 'La sauvegarde est un fichier : range-le dans iCloud Drive (« Enregistrer dans Fichiers »). Si tu perds ou changes de téléphone, ou si tu supprimes l’app, c’est lui qui te rend ta compta. Fais-en une chaque semaine.' })}

    ${section('Cet iPhone', `<div class="groupe">
      <div class="ligne avec-icone">${icone('appareil', '#59b8ff')}<div class="texte">Ta compta<div class="sous">${nbPaiements} paiement${nbPaiements > 1 ? 's' : ''} · ${nbClients} client${nbClients > 1 ? 's' : ''}</div></div></div>
      <div class="ligne avec-icone">${icone('bouclier', '#32d74b')}<div class="texte">Stockage protégé<div class="sous" id="r-protege">…</div></div></div>
    </div>`, { pied: 'Tout reste dans ce téléphone : rien n’est envoyé nulle part, et l’app marche sans réseau. Le code de ton iPhone (ou Face ID) protège l’accès.' })}

    ${section('', `<div class="groupe"><button class="ligne action danger" type="button" data-effacer>Effacer toute la compta</button></div>`)}`;

  $('[data-retour]', el).onclick = () => { vibrer(); appli.aller('compta'); };
  $('[data-sauvegarder]', el).onclick = () => sauvegarderMaintenant();
  $('[data-restaurer]', el).onchange = async (e) => {
    const fichier = e.target.files[0];
    e.target.value = '';
    if (!fichier) return;
    if (await choisir('Remplacer toute la compta de cet iPhone par cette sauvegarde ?', [['oui', 'Restaurer', true]]) !== 'oui') return;
    try { await restaurer(fichier); vibrer(); toast('Sauvegarde restaurée', 'ok'); rendreReglages(); } catch (er) { toast(er.message); }
  };
  $('[data-effacer]', el).onclick = async () => {
    if (await choisir('Effacer toute la compta de cet iPhone ?', [['oui', 'Effacer', true]]) !== 'oui') return;
    if (await choisir('Sans sauvegarde, elle sera perdue pour de bon. Vraiment tout effacer ?', [['oui', 'Tout effacer définitivement', true]]) !== 'oui') return;
    try { await toutEffacer(); vibrer(); toast('Compta effacée'); rendreReglages(); } catch (er) { toast(er.message); }
  };
  const ok = await protege();
  const p = $('#r-protege', el);
  if (p) p.textContent = ok ? 'Oui : l’iPhone ne l’effacera pas de lui-même' : 'Ouvre l’app depuis son icône sur l’écran d’accueil pour protéger le stockage';
}
