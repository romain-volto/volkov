// VOLKOV, l'app de compta du coaching : tout se passe dans l'iPhone (ni serveur, ni compte : le code de l'iPhone protège l'accès).
// Démarrage, échéances des abonnements, passage Compta ↔ Réglages, mise à jour de l'app.
import { $, $$, appli, toast } from './base.js';
import { rendreCompta, rendreReglages } from './vues.js';
import { charger, lire, modifier } from './stockage.js';
import { renouvellements } from './compta.js';

// échéances des abonnements : créées à chaque ouverture et à chaque retour dans l'app (enregistrées seulement s'il y en a)
async function echeances() {
  if (renouvellements(structuredClone(lire()))) await modifier((s) => renouvellements(s)).catch((e) => toast(e.message));
}

async function demarrer() {
  try { await charger(); } catch (e) { toast(`Lecture de la compta impossible : ${e.message}`); }
  await echeances();
  $('#app').hidden = false;
  aller('compta', { cascade: true });
}

// ======================================================================= deux écrans : la Compta, et ses Réglages
let vueActive = 'compta';
const TITRES = { compta: 'Compta', reglages: 'Réglages' };
const dessiner = () => (vueActive === 'compta' ? rendreCompta : rendreReglages)();
function aller(v, { cascade = false } = {}) {
  const changer = () => {
    vueActive = v;
    for (const s of $$('[data-vue]')) s.hidden = s.dataset.vue !== v;
    document.body.dataset.ecran = v;
    $('#titre-compact').textContent = TITRES[v];
    const vue = $(`[data-vue="${v}"]`);
    vue.scrollTop = 0;
    majBordHaut(vue);
    // les blocs de l'écran arrivent les uns après les autres
    const contenu = $('.vue-contenu', vue);
    contenu.classList.add('entree');
    clearTimeout(contenu.finEntree);
    contenu.finEntree = setTimeout(() => contenu.classList.remove('entree'), 1100);
    dessiner();
  };
  // transition native entre les écrans (si le navigateur le permet) : les Réglages s'empilent par la droite
  if (!cascade && !document.hidden && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.documentElement.dataset.sens = v === 'reglages' ? 'avant' : 'arriere';
    const t = document.startViewTransition(changer);
    for (const p of [t.ready, t.finished, t.updateCallbackDone]) p?.catch(() => {}); // transition interrompue : sans erreur
  } else changer();
}
appli.aller = aller;
appli.redessiner = dessiner;

// grand titre → titre compact dans le bord supérieur dès qu'on fait défiler (comme les apps d'Apple)
function majBordHaut(vue) {
  document.body.classList.toggle('defile', vue.scrollTop > 46);
}
for (const vue of $$('.vue')) {
  let prevu = 0;
  vue.addEventListener('scroll', () => { prevu ||= requestAnimationFrame(() => { prevu = 0; majBordHaut(vue); }); }, { passive: true });
}

// retour dans l'app (un nouveau jour a pu commencer) : échéances du jour, et l'écran se remet à jour (sauf feuille ouverte)
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || $('#app').hidden || $('.voile')) return;
  await echeances();
  dessiner();
});

// l'app marche sans réseau : ses fichiers sont gardés dans l'appareil (service worker) ; une nouvelle version
// est cherchée à chaque retour dans l'app, puis installée d'elle-même dès que c'est sans risque
if ('serviceWorker' in navigator) {
  const avaitUneVersion = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  let recharge = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!avaitUneVersion || recharge) return;
    recharge = true;
    // jamais pendant une saisie (une feuille ouverte) : au prochain passage en arrière-plan
    if (document.hidden || !$('.voile')) location.reload();
    else document.addEventListener('visibilitychange', () => location.reload(), { once: true });
  });
}
window.volkovDemarre = true; // le filet de sécurité (js/garde.js) sait que l'app a bien démarré
demarrer();
