// La compta est gardée dans l'iPhone, nulle part ailleurs : dans la base de l'app (IndexedDB), doublée d'une copie
// dans le stockage local (si l'une des deux manque ou est plus ancienne, l'autre prend le relais).
// Chaque changement se fait « tout ou rien » : sur une copie de l'état, enregistrée seulement si tout s'est bien passé.
// Sauvegarde : un fichier .json à ranger dans iCloud Drive (feuille de partage de l'iPhone) ; restauration depuis ce fichier.
import { etatVide, verifierEtat, isoDate } from './compta.js';

const BASE = 'volkov-compta', MAGASIN = 'etat', CLE = 'compta', MIROIR = 'volkov.compta';
let etat = etatVide();

function base() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(MAGASIN);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function lireBase() {
  const b = await base();
  return new Promise((ok, ko) => {
    const r = b.transaction(MAGASIN).objectStore(MAGASIN).get(CLE);
    r.onsuccess = () => ok(r.result || null);
    r.onerror = () => ko(r.error);
  });
}
async function ecrireBase(valeur) {
  const b = await base();
  return new Promise((ok, ko) => {
    const t = b.transaction(MAGASIN, 'readwrite');
    t.objectStore(MAGASIN).put(valeur, CLE);
    t.oncomplete = () => ok();
    t.onerror = () => ko(t.error);
  });
}
const lireMiroir = () => { try { const t = localStorage.getItem(MIROIR); return t ? JSON.parse(t) : null; } catch { return null; } };

/** Au démarrage : la version la plus récente des deux copies. Demande aussi à l'iPhone de ne jamais effacer ce stockage. */
export async function charger() {
  const [b, m] = await Promise.all([lireBase().catch(() => null), Promise.resolve(lireMiroir())]);
  const plusRecent = [b, m].filter(Boolean).sort((x, y) => (y.maj || 0) - (x.maj || 0))[0];
  etat = plusRecent ? verifierEtat(plusRecent) : etatVide();
  navigator.storage?.persist?.().catch(() => {});
  return etat;
}
export const lire = () => etat;

async function enregistrer() {
  etat.maj = Date.now();
  const txt = JSON.stringify(etat);
  let ecrit = 0;
  try { localStorage.setItem(MIROIR, txt); ecrit++; } catch { /* stockage local plein ou indisponible */ }
  try { await ecrireBase(JSON.parse(txt)); ecrit++; } catch { /* base indisponible */ }
  if (!ecrit) throw new Error('Impossible d’enregistrer sur cet appareil : fais une sauvegarde (Réglages).');
}

/** Applique un changement (fonction du moteur) ; en cas d'erreur de saisie, rien n'est modifié. */
export async function modifier(fn) {
  const copie = structuredClone(etat);
  const r = fn(copie);
  etat = copie;
  await enregistrer();
  return r;
}

/** Le stockage est-il protégé contre l'effacement automatique par l'iPhone ? */
export const protege = async () => !!(await navigator.storage?.persisted?.().catch(() => false));

// ---------------------------------------------------------------- sauvegarde et restauration (fichier)
/** Propose un fichier à enregistrer (iCloud Drive, AirDrop…) ; renvoie false si l'utilisateur a annulé. */
export async function partagerFichier(nom, contenu, type) {
  const fichier = new File([contenu], nom, { type });
  if (navigator.canShare?.({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier], title: nom }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  // sans feuille de partage (ordinateur) : téléchargement classique
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(fichier), download: nom });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
export async function sauvegarder() {
  const jour = isoDate(new Date());
  const copie = { ...etat, sauvegarde_le: jour };
  if (!(await partagerFichier(`compta-volkov-${jour}.json`, JSON.stringify(copie, null, 1), 'application/json'))) return false;
  await modifier((s) => { s.sauvegarde_le = jour; });
  return true;
}
/** Remplace toute la compta par celle du fichier (après vérification). */
export async function restaurer(fichier) {
  let donnees;
  try { donnees = JSON.parse(await fichier.text()); } catch { throw new Error('Ce fichier n’est pas une sauvegarde de la compta VOLKOV.'); }
  etat = verifierEtat(donnees);
  await enregistrer();
}
/** Efface toute la compta de l'appareil (sur demande expresse). */
export async function toutEffacer() {
  etat = etatVide();
  await enregistrer();
}
