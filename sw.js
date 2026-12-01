/* SYGINOTES iPhone — fonctionnement hors ligne.
   Après chaque mise à jour du site, augmentez le numéro de VERSION ci-dessous. */
var VERSION = 'syginotes-v1';
var SHELL = ['./', 'index.html', 'ios_bridge.js', 'guide.html', 'logo.png', 'manifest.webmanifest',
  'apple-touch-icon.png', 'icon-192.png', 'icon-512.png',   "guide/01_accueil.png",  "guide/02_chargement.png",  "guide/03_saisie.png",  "guide/04_erreur.png",  "guide/05_enregistrer.png",  "guide/06_motdepasse.png",  "guide/07_deconnexion.png",  "guide/08_contact.png",  "guide/10_progression.png",  "guide/11_progression_saisie.png",  "guide/12_progression_resultats.png",  "guide/13_fiche_form.png",  "guide/14_fiche_entete.png",  "guide/15_fiche_boutons.png",  "guide/16_fiche_apercu.png",  "guide/17_whatsapp.png",  "guide/18_fiche_pdf.png",  "guide/19_justification.png",  "guide/20_statistiques.png",  "guide/21_absences.png",  "guide/22_securite_creation.png",  "guide/23_code_recuperation.png",  "guide/24_securite_actions.png",  "guide/25_connexion.png",  "guide/26_mot_de_passe_oublie.png",  "guide/28_qr_cle.png",  "guide/29_qr_authentique.png",  "guide/30_qr_ancien.png",  "guide/31_qr_falsifie.png",
  'xlsx.full.min.js', 'jsQR.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    // chaque fichier séparément : un fichier absent (bibliothèque non copiée) ne bloque pas l'installation
    return Promise.all(SHELL.map(function (u) {
      return fetch(u, { mode: u.indexOf('http') === 0 ? 'no-cors' : 'same-origin' })
        .then(function (r) { if (r.ok || r.type === 'opaque') return c.put(u, r); }).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// réseau d'abord (pour recevoir les mises à jour), cache si pas d'Internet
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r && (r.ok || r.type === 'opaque')) { var cp = r.clone(); caches.open(VERSION).then(function (c) { c.put(e.request, cp); }); }
    return r;
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: true }).then(function (m) {
      return m || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error());
    });
  }));
});
