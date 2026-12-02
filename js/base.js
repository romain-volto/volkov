// Outils communs de l'interface : sélecteurs, formats, icônes, petite notification et feuilles modales (façon iOS).

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// fonctions de l'application (remplies par app.js) utilisées par les vues
export const appli = {};

// ---------------------------------------------------------------- retour haptique
// Android : le vibreur. iPhone (Safari 18 et plus) : basculer un interrupteur natif invisible fait vibrer le moteur haptique.
export function vibrer() {
  if (navigator.vibrate) { navigator.vibrate(8); return; }
  const l = document.createElement('label');
  l.ariaHidden = 'true';
  l.style.display = 'none';
  l.innerHTML = '<input type="checkbox" switch>';
  document.head.append(l);
  l.click();
  l.remove();
}

// ---------------------------------------------------------------- chiffres qui défilent jusqu'à leur valeur
const mouvementReduit = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function compter(el, vers, format, duree = 900) {
  if (!el) return;
  if (mouvementReduit() || !vers) { el.innerHTML = format(vers); return; }
  const t0 = performance.now();
  const pas = (t) => {
    const k = Math.min(1, (t - t0) / duree);
    el.innerHTML = format(vers * (1 - (1 - k) ** 4));
    if (k < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}

// ---------------------------------------------------------------- notification (pilule en haut de l'écran)
// capsule noire qui s'ouvre en haut de l'écran, façon Dynamic Island ; son icône dit si c'est une réussite ou un souci
let minuterie;
const SOUCI = /impossible|erreur|refus|trop de|manqu|expir|pas de connexion|injoignable|indisponible|incorrect|introuvable|annulé|invalide|^indique|^écris|^choisis|maximum|ne répond/i;
const REUSSI = /enregistr|ajouté|copié|créé|activé|encaissé|supprimé|modifié|noté|changé|connecté|relié|choisi|arrêté|corrigé|effacé|déconnecté|vérifié/i;
export function toast(t, type = SOUCI.test(t) ? 'souci' : REUSSI.test(t) ? 'ok' : '') {
  const el = $('#toast');
  el.dataset.type = type;
  el.innerHTML = `${type === 'ok' ? ICONES.coche : type === 'souci' ? ICONES.attention : '<i class="toast-point"></i>'}<span>${esc(t)}</span>`;
  el.classList.remove('visible');
  void el.offsetWidth; // relance l'animation si une notification en remplace une autre
  el.classList.add('visible');
  if (type === 'souci') vibrer();
  clearTimeout(minuterie);
  minuterie = setTimeout(() => el.classList.remove('visible'), Math.max(2600, t.length * 60));
}

// ---------------------------------------------------------------- feuille modale (bas d'écran)
/**
 * Ouvre une feuille. `contenu` : HTML. `brancher(feuille, fermer)` : pour attacher les événements.
 * Renvoie la fonction de fermeture.
 */
export function feuille({ titre = '', contenu, brancher, surFermeture }) {
  const voile = document.createElement('div');
  voile.className = 'voile';
  voile.innerHTML = `<div class="feuille" role="dialog" aria-modal="true" aria-label="${esc(titre)}">
    <div class="poignee"></div>
    ${titre ? `<div class="feuille-tete"><h2>${esc(titre)}</h2><button class="bouton-rond discret" data-fermer aria-label="Fermer">${ICONES.x}</button></div>` : ''}
    <div class="feuille-corps">${contenu}</div></div>`;
  document.body.append(voile);
  // comme sur iPhone : l'app recule derrière la feuille
  feuillesOuvertes++;
  document.body.classList.add('feuille-ouverte');
  requestAnimationFrame(() => voile.classList.add('ouvert'));
  let fermee = false;
  const fermer = () => {
    if (fermee) return;
    fermee = true;
    surFermeture?.();
    voile.classList.remove('ouvert');
    if (--feuillesOuvertes === 0) document.body.classList.remove('feuille-ouverte');
    voile.addEventListener('transitionend', () => voile.remove(), { once: true });
    setTimeout(() => voile.remove(), 400);
  };
  voile.addEventListener('click', (e) => { if (e.target === voile || e.target.closest('[data-fermer]')) fermer(); });
  const f = $('.feuille', voile);
  glisserPourFermer(f, voile, fermer);
  brancher?.(f, fermer);
  setTimeout(() => $('input:not([type=hidden]), textarea', voile)?.focus({ preventScroll: true }), 320);
  return fermer;
}

let feuillesOuvertes = 0;
// la feuille suit le doigt vers le bas ; lâchée assez loin (ou d'un geste vif), elle se ferme
function glisserPourFermer(f, voile, fermer) {
  let y0 = null, dy = 0, t0 = 0;
  f.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.poignee, .feuille-tete') || e.target.closest('button')) return;
    y0 = e.clientY; dy = 0; t0 = e.timeStamp;
    f.style.transition = 'none';
    f.setPointerCapture(e.pointerId);
  });
  f.addEventListener('pointermove', (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    f.style.transform = `translateY(${dy}px)`;
    voile.style.setProperty('--tire', (1 - Math.min(1, dy / f.offsetHeight)).toFixed(3));
  });
  const lacher = (e) => {
    if (y0 === null) return;
    const vitesse = dy / Math.max(1, e.timeStamp - t0);
    y0 = null;
    f.style.transition = ''; f.style.transform = '';
    voile.style.removeProperty('--tire');
    if (dy > f.offsetHeight * 0.28 || (dy > 30 && vitesse > 0.5)) fermer();
  };
  f.addEventListener('pointerup', lacher);
  f.addEventListener('pointercancel', lacher);
}

/** Choix dans une liste (feuille d'actions). Renvoie la valeur choisie, ou null. */
export function choisir(titre, options) {
  return new Promise((ok) => {
    let choix = null;
    feuille({
      titre,
      contenu: `<div class="groupe">${options.map(([v, l, danger]) => `<button class="ligne action ${danger ? 'danger' : ''}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`,
      brancher: (f, fermer) => f.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { choix = b.dataset.v; fermer(); } }),
      surFermeture: () => ok(choix),
    });
  });
}

// ---------------------------------------------------------------- formats
export const eur = (c) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: c % 100 ? 2 : 0 }).format((c || 0) / 100);
/** montant mis en valeur : euros en grand, centimes et symbole en petit (façon Cartes d'Apple) */
export function eurRiche(c, { centimes = c % 100 !== 0 } = {}) {
  const s = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: centimes ? 2 : 0, maximumFractionDigits: centimes ? 2 : 0 })
    .format(Math.round(c || 0) / 100);
  const m = s.match(/^(.*?\d)(,\d+)?(\s*€)$/);
  return m ? `${m[1]}<small>${m[2] || ''}${m[3]}</small>` : esc(s);
}
export const decimal = (n) => (n == null ? '—' : String(n).replace('.', ','));
export const dateIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const depuisIso = (s) => new Date(`${s}T12:00:00`);
export const dateCourte = (s) => (s ? depuisIso(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '');
export const nomMois = (ym) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
export const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------------------------------------------------------------- icônes (trait 1,8, extrémités arrondies)
const ic = (corps) => `<svg viewBox="0 0 24 24" aria-hidden="true">${corps}</svg>`;
export const ICONES = {
  parler: ic('<path d="M20 11.5a8 8 0 0 1-11.6 7.1L4 19.8l1.2-4.1A8 8 0 1 1 20 11.5Z"/>'),
  jour: ic('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.6"/>'),
  resa: ic('<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  compta: ic('<path d="M4 19.5h16"/><path d="M5 15.5l4-4.5 3.2 3 6.3-7"/><path d="M15 7h3.5v3.5"/>'),
  reglages: ic('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
  plus: ic('<path d="M12 5v14M5 12h14"/>'),
  micro: ic('<rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  envoyer: ic('<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>'),
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" stroke="none"/></svg>',
  hautParleur: ic('<path d="M4.5 9.5v5h3.2l4.8 4V5.5l-4.8 4H4.5Z"/><path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
  ondes: ic('<path d="M3.5 12h1.5M7.5 8.5v7M11.5 5.5v13M15.5 8.5v7M19.5 11v2"/>'),
  photo: ic('<rect x="3.5" y="6" width="17" height="13.5" rx="3.5"/><path d="M8.5 6l1.4-2h4.2l1.4 2"/><circle cx="12" cy="12.8" r="3.3"/>'),
  coche: ic('<path d="M5.5 12.5l4.2 4.2L18.5 8"/>'),
  attention: ic('<path d="M12 4 21 19.5H3L12 4Z"/><path d="M12 10v4.2M12 17h.01"/>'),
  chevron: ic('<path d="M9.5 6l6 6-6 6"/>'),
  gauche: ic('<path d="M14.5 6l-6 6 6 6"/>'),
  x: ic('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  telegram: ic('<path d="M20.5 4.5 3.5 11l5.5 2 2 6 3-4 4.5 3.5 2-14Z"/><path d="M9 13l7-5"/>'),
  agenda: ic('<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3"/>'),
  cerveau: ic('<path d="M9 4.5a3 3 0 0 0-3 3v.3A3 3 0 0 0 4.5 13a3 3 0 0 0 2 4.7A3 3 0 0 0 12 18V6a2 2 0 0 0-3-1.5Z"/><path d="M15 4.5a3 3 0 0 1 3 3v.3a3 3 0 0 1 1.5 5.2 3 3 0 0 1-2 4.7A3 3 0 0 1 12 18"/>'),
  horloge: ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  voix: ic('<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>'),
  plume: ic('<path d="M19.5 4.5c-6 0-11 5-11 11v4"/><path d="M8.5 15.5c4 0 7.5-2 9-6"/><path d="M5 19.5h7"/>'),
  visage: ic('<path d="M4 8.5V6.5A2.5 2.5 0 0 1 6.5 4h2M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2"/><path d="M9 9.5v1.5M15 9.5v1.5M12 9.5v3.5h-1M9.5 15.5c1.5 1.2 3.5 1.2 5 0"/>'),
  appareil: ic('<rect x="6.5" y="3" width="11" height="18" rx="2.8"/><path d="M10.5 18h3"/>'),
  cadenas: ic('<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
  memoire: ic('<path d="M12 3.5 4 7.5l8 4 8-4-8-4Z"/><path d="M4 12l8 4 8-4M4 16.5l8 4 8-4"/>'),
  flamme: ic('<path d="M12 21c-3.6 0-6-2.4-6-5.6 0-3.2 2.6-4.8 3.4-8.4 1.6 1.2 2.4 2.8 2.4 4.4 1-1 1.6-2.4 1.6-4 2.8 2 4.6 4.8 4.6 8 0 3.2-2.4 5.6-6 5.6Z"/>'),
  copier: ic('<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6.5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>'),
  crayon: ic('<path d="M15.5 5.5l3 3L8 19H5v-3L15.5 5.5Z"/>'),
  // ciel
  soleil: ic('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
  lune: ic('<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z"/>'),
  nuage: ic('<path d="M7.5 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7.5 18.5Z"/>'),
  pluie: ic('<path d="M7.5 15h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7.5 15Z"/><path d="M8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5"/>'),
  orage: ic('<path d="M7.5 15h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7.5 15Z"/><path d="M12.5 15.5l-2 3.5h3l-2 3"/>'),
  neige: ic('<path d="M7.5 15h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7.5 15Z"/><path d="M9 18.5h.01M12 20.5h.01M15 18.5h.01"/>'),
  brume: ic('<path d="M4 9h16M6 13h12M4 17h16"/>'),
  drapeau: ic('<path d="M5.5 21V4M5.5 4.5c4-2 6.5 2 11 0v8.5c-4.5 2-7-2-11 0"/>'),
  vague: ic('<path d="M3 15c2.2 0 2.2-1.6 4.5-1.6S9.8 15 12 15s2.2-1.6 4.5-1.6S18.8 15 21 15M3 19.5c2.2 0 2.2-1.6 4.5-1.6s2.3 1.6 4.5 1.6 2.2-1.6 4.5-1.6 2.3 1.6 4.5 1.6"/><circle cx="15.5" cy="7.5" r="2.8"/>'),
  puce: ic('<rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/>'),
  bouclier: ic('<path d="M12 3.5 5 6v5.5c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6l-7-2.5Z"/>'),
  anneaux: ic('<circle cx="8.8" cy="12" r="5.6"/><circle cx="15.2" cy="12" r="5.6"/>'),
  couronne: ic('<path d="M4.5 17.5 3.5 8l4.8 3.6L12 5.5l3.7 6.1L20.5 8l-1 9.5h-15Z"/><path d="M5 20.5h14"/>'),
  trophee: ic('<path d="M8 4.5h8v5.5a4 4 0 0 1-8 0V4.5Z"/><path d="M8 6.5H5.6a2.1 2.1 0 0 0 0 4.2H8.4M16 6.5h2.4a2.1 2.1 0 0 1 0 4.2h-2.8M12 14v3.5M8.5 20.5h7M10 17.5h4v3h-4z"/>'),
  tirelire: ic('<path d="M4.5 12a6.8 5.8 0 0 1 11.6-4.1l2.9-1.4v3.6l1.5 1.3v2.8l-1.9.8a6.4 6.4 0 0 1-2.6 2.6V20h-2.6v-1.4a9 9 0 0 1-3 0V20H7.8v-2.3A5.6 5.6 0 0 1 4.5 12Z"/><path d="M9.5 8.3h3.4"/>'),
  agent: ic('<rect x="5" y="8" width="14" height="11" rx="3.6"/><path d="M12 4.6V8M9.6 12.6v1.6M14.4 12.6v1.6M2.8 12.5v3M21.2 12.5v3"/><circle cx="12" cy="3.6" r="1"/>'),
  semaine: ic('<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4M7.5 14h2M11 14h2M14.5 14h2"/>'),
  // services
  grille: ic('<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>'),
  loupe: ic('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>'),
  etincelle: ic('<path d="M11 3.5c.6 4.2 2.3 5.9 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.6 5.9-2.3 6.5-6.5Z"/><path d="M18.5 15c.3 1.6 1 2.3 2.5 2.5-1.5.3-2.2 1-2.5 2.5-.3-1.5-1-2.2-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5Z"/>'),
  haltere: ic('<path d="M6.5 7.5v9M17.5 7.5v9M3.5 10v4M20.5 10v4M6.5 12h11"/>'),
  pas: ic('<path d="M8 3.5c1.8 0 2.8 1.8 2.8 4.2S9.8 12 8 12s-2.6-2-2.6-4.3S6.2 3.5 8 3.5Z"/><path d="M6 14.5h4l-.3 1.6a1.7 1.7 0 0 1-3.4 0L6 14.5Z"/><path d="M16 7c1.8 0 2.6 1.9 2.6 4.3S17.8 15.5 16 15.5s-2.8-1.8-2.8-4.2S14 7 16 7Z"/><path d="M14 18h4l-.3 1.6a1.7 1.7 0 0 1-3.4 0L14 18Z"/>'),
  russe: ic('<path d="M15.5 20V4h-4.2a3.8 3.8 0 0 0 0 7.6h4.2M11.5 11.6 7.5 20"/>'),
  taches: ic('<path d="M4.5 7l1.8 1.8L9.5 5.5M4.5 15l1.8 1.8 3.2-3.3M13 7.5h6.5M13 15.5h6.5"/>'),
  cloche: ic('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
  objectif: ic('<path d="M3.5 19.5l6-10 3.5 5.5 2.5-3.5 5 8h-17Z"/><path d="M9.5 9.5V4l3.5 1.5-3.5 1.5"/>'),
  agendaPlus: ic('<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>'),
  clients: ic('<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 6M17.5 14.3c1.7.6 2.7 2.2 3 4.7"/>'),
  clientPlus: ic('<circle cx="10" cy="8.5" r="3.2"/><path d="M4.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M18.5 8v6M15.5 11h6"/>'),
  partage: ic('<path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M8.5 11H7a2 2 0 0 0-2 2v5.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V13a2 2 0 0 0-2-2h-1.5"/>'),
  lien: ic('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  euro: ic('<path d="M17 6.2a7 7 0 1 0 0 11.6"/><path d="M4 10h9M4 14h9"/>'),
  abonnement: ic('<path d="M4.5 11a7.5 7.5 0 0 1 13-4.5L19.5 9"/><path d="M19.5 4.5V9H15"/><path d="M19.5 13a7.5 7.5 0 0 1-13 4.5L4.5 15"/><path d="M4.5 19.5V15H9"/>'),
  banque: ic('<path d="M3.5 9.5 12 4.5l8.5 5"/><path d="M5.5 10v7.5M10 10v7.5M14 10v7.5M18.5 10v7.5M3.5 20h17"/>'),
  livre: ic('<path d="M5 5.5a2 2 0 0 1 2-2h11.5v14H7a2 2 0 0 0-2 2v-14Z"/><path d="M5 19.5a2 2 0 0 0 2 2h11.5v-4M9 8h6"/>'),
  externe: ic('<path d="M14 4.5h5.5V10M19.5 4.5 11 13"/><path d="M17.5 13.5v4a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h4"/>'),
  journal: ic('<rect x="3.5" y="5" width="13.5" height="14.5" rx="2.5"/><path d="M17 9h2a1.5 1.5 0 0 1 1.5 1.5v7a2 2 0 0 1-4 0M7 9h6M7 12.5h6M7 16h3.5"/>'),
  coeur: ic('<path d="M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10Z"/>'),
  trace: ic('<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a3.2 3.2 0 0 0 0-6.4H9a3.2 3.2 0 0 1 0-6.4h7"/>'),
  chrono: ic('<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M9.5 3.5h5M18 7.5l1.3-1.3"/>'),
  etages: ic('<path d="M3.5 19.5h5v-4.5h4.5v-4.5h4.5V6h3"/>'),
  installer: ic('<path d="M12 4v10.5M7.8 10.3 12 14.5l4.2-4.2"/><path d="M5 15.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2.5"/>'),
};
