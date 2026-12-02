// Filet de sécurité de l'interface : script classique, chargé avant tout le reste (il fonctionne même si un module est cassé).
// Si l'app n'a pas démarré au bout de 10 secondes (fichier abîmé, ancienne version en cache…), un écran propose de la réparer :
// il vide le cache de l'app (ses fichiers), JAMAIS la compta, qui est gardée à part dans l'appareil.
(function () {
  setTimeout(function () {
    if (window.volkovDemarre) return;
    var d = document.createElement('div');
    d.className = 'secours';
    d.innerHTML = '<b>VOLKOV n’a pas pu démarrer</b><p>Une ancienne version est peut-être restée en mémoire. Réparer la recharge proprement, sans toucher à ta compta.</p>'
      + '<button type="button">Réparer et relancer</button>';
    document.body.appendChild(d);
    d.querySelector('button').onclick = function () {
      var fin = function () { location.reload(); };
      try {
        var etapes = [];
        if (navigator.serviceWorker) etapes.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
        if (window.caches) etapes.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
        Promise.all(etapes).then(fin, fin);
      } catch (e) { fin(); }
    };
  }, 10000);
})();
