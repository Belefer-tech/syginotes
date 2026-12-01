/* SYGINOTES iPhone — remplace le pont Java « Android » par les fonctions de Safari (iOS).
   Safari ne peut pas réécrire un fichier choisi dans « Fichiers » : chaque classeur ouvert est
   gardé dans la mémoire de l'application (IndexedDB). « Enregistrer » met à jour cette copie,
   « Partager » l'envoie vers WhatsApp ou « Enregistrer dans Fichiers ». */
(function () {
  'use strict';
  var cur = { key: '', name: '' };
  var XLS_ACCEPT = '.xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  function b64FromBuf(buf) {
    var u = new Uint8Array(buf), s = '', CH = 0x8000;
    for (var i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
    return btoa(s);
  }
  function bufFromB64(b) {
    var bin = atob(b), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function msg(m, d) { if (window.onNativeError) window.onNativeError(m); else alert(m); }

  /* ---------- Bibliothèque interne des classeurs (IndexedDB) ---------- */
  var dbp = null;
  function db() {
    if (!dbp) dbp = new Promise(function (ok, ko) {
      try {
        var r = indexedDB.open('syginotes_ios', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('f'); };
        r.onsuccess = function () { ok(r.result); };
        r.onerror = function () { ko(r.error); };
      } catch (e) { ko(e); }
    });
    return dbp;
  }
  function idb(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (ok, ko) {
        var t = d.transaction('f', mode), q = fn(t.objectStore('f'));
        t.oncomplete = function () { ok(q && q.result); };
        t.onerror = function () { ko(t.error); };
        t.onabort = function () { ko(t.error); };
      });
    });
  }
  function putFile(key, name, bytes) { return idb('readwrite', function (s) { return s.put({ n: name, b: bytes, t: Date.now() }, key); }); }
  function getFile(key) { return idb('readonly', function (s) { return s.get(key); }); }
  function cleanLibrary() { // ne garder que les classeurs encore listés dans « Fichiers récents »
    var keep = {};
    try { JSON.parse(localStorage.getItem('syg_recent') || '[]').forEach(function (x) { keep[x.u] = 1; }); } catch (e) {}
    return idb('readwrite', function (s) {
      var r = s.openCursor();
      r.onsuccess = function () { var c = r.result; if (!c) return; if (!keep[c.key] && c.key !== cur.key) c.delete(); c.continue(); };
      return null;
    }).catch(function () {});
  }
  // demander à iOS de ne pas effacer les données de l'application
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

  function open(key, name, bytes, fresh) {
    cur = { key: key, name: name };
    window.onNativeFile(name, b64FromBuf(bytes), key, 'Copie gardée dans SYGINOTES (iPhone)', false);
    if (fresh) setTimeout(function () {
      msg('Fichier copié dans SYGINOTES. Après la saisie : 💾 Enregistrer, puis Partager pour l’envoyer ou l’enregistrer dans Fichiers.', 9000);
    }, 600);
    setTimeout(cleanLibrary, 1500);
  }

  function pickInput(accept, cb) {
    var i = document.createElement('input');
    i.type = 'file'; if (accept) i.accept = accept;
    i.style.cssText = 'position:fixed;left:-1000px;top:0;opacity:0';
    i.onchange = function () { var f = i.files && i.files[0]; i.remove(); if (f) cb(f); };
    document.body.appendChild(i); i.click();
  }

  function shareBytes(bytes, name, mime) {
    var f = null;
    try { f = new File([bytes], name, { type: mime || 'application/vnd.ms-excel' }); } catch (e) {}
    if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
      return navigator.share({ files: [f] }).catch(function (e) {
        if (e && e.name === 'NotAllowedError') download(bytes, name, mime);
      });
    }
    download(bytes, name, mime);
    return Promise.resolve();
  }
  function download(bytes, name, mime) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: mime || 'application/vnd.ms-excel' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    msg('Fichier téléchargé : ouvrez l’app Fichiers > Téléchargements (' + name + ').', 8000);
  }

  /* ---------- QR (caméra / photo) avec jsQR ---------- */
  function qrText(r) {
    try { if (r.binaryData && r.binaryData.length) return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(r.binaryData)); } catch (e) {}
    return r.data;
  }
  function decodeCanvas(cv) {
    if (window.jsQR) {
      var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
      var r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' });
      if (r) return Promise.resolve(qrText(r));
    }
    if ('BarcodeDetector' in window) {
      return new window.BarcodeDetector({ formats: ['qr_code'] }).detect(cv)
        .then(function (a) { return a && a.length ? a[0].rawValue : null; }).catch(function () { return null; });
    }
    return Promise.resolve(null);
  }
  function canRead() { return !!window.jsQR || 'BarcodeDetector' in window; }
  var NOLIB = 'Lecteur de code QR non chargé : connectez-vous à Internet puis rouvrez SYGINOTES une fois.';

  function imageToCanvas(file) {
    return new Promise(function (ok, ko) {
      var img = new Image();
      img.onload = function () {
        var s = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(img.src); ok(cv);
      };
      img.onerror = function () { ko(new Error('Image illisible')); };
      img.src = URL.createObjectURL(file);
    });
  }

  var cam = null;
  function stopCam() {
    if (!cam) return;
    cam.stop = true;
    if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); });
    cam.box.remove(); cam = null;
  }
  function startCam() {
    if (!canRead()) { window.onQrFail(NOLIB); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { window.onQrFail('Caméra non disponible : utilisez « Depuis une image »'); return; }
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#fff;font:16px -apple-system,system-ui;padding:env(safe-area-inset-top) 12px env(safe-area-inset-bottom)';
    box.innerHTML = '<div>Visez le code QR du bulletin</div>' +
      '<div style="position:relative;width:100%;max-width:480px"><video playsinline autoplay muted style="width:100%;border-radius:14px;background:#111"></video>' +
      '<div style="position:absolute;inset:18%;border:3px solid #2fb585;border-radius:16px"></div></div>' +
      '<button style="padding:14px 34px;border:0;border-radius:14px;font-size:17px;font-weight:600">Annuler</button>';
    document.body.appendChild(box);
    var v = box.querySelector('video'), cv = document.createElement('canvas');
    cam = { box: box, stop: false, stream: null };
    var me = cam;
    box.querySelector('button').onclick = stopCam;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(function (st) {
      if (me.stop) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
      me.stream = st; v.srcObject = st; v.play().catch(function () {});
      (function loop() {
        if (me.stop) return;
        if (v.videoWidth) {
          var s = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight));
          cv.width = Math.round(v.videoWidth * s); cv.height = Math.round(v.videoHeight * s);
          cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
          decodeCanvas(cv).then(function (t) {
            if (me.stop) return;
            if (t) { try { navigator.vibrate && navigator.vibrate(80); } catch (e) {} stopCam(); window.onQr(t); }
            else setTimeout(loop, 150);
          });
        } else setTimeout(loop, 200);
      })();
    }).catch(function () {
      stopCam();
      window.onQrFail('Accès à la caméra refusé. Réglages > Safari > Caméra > Autoriser, puis réessayez.');
    });
  }

  /* ---------- Aperçu d'impression (iOS imprime mieux depuis un geste de l'utilisateur) ---------- */
  function printView(html, name) {
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:9998;background:#8a948f;display:flex;flex-direction:column;padding-top:env(safe-area-inset-top)';
    box.innerHTML = '<div style="display:flex;gap:10px;padding:10px;background:#0a5c40">' +
      '<button data-x style="padding:12px 16px;border:0;border-radius:12px;font-size:16px">← Retour</button>' +
      '<button data-p style="flex:1;padding:12px;border:0;border-radius:12px;font-size:16px;font-weight:600;background:#2fb585;color:#fff">🖨 Imprimer / PDF</button></div>' +
      '<div style="flex:1;overflow:auto;-webkit-overflow-scrolling:touch"><iframe style="width:100%;height:100%;min-height:100%;border:0;background:#fff"></iframe></div>' +
      '<div style="padding:8px 12px calc(8px + env(safe-area-inset-bottom));font:13px -apple-system,system-ui;color:#fff;background:#0a5c40">Pour un PDF : dans la fenêtre d’impression, touchez Partager puis « Enregistrer dans Fichiers » ou WhatsApp.</div>';
    document.body.appendChild(box);
    var fr = box.querySelector('iframe'), d = fr.contentWindow.document;
    d.open(); d.write(html); d.close();
    try { if (name) d.title = name; } catch (e) {}
    box.querySelector('[data-x]').onclick = function () { box.remove(); };
    box.querySelector('[data-p]').onclick = function () {
      try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { window.print(); }
    };
    printView.box = box;
  }

  /* ---------- Le pont ---------- */
  window.Android = {
    pick: function () {
      pickInput(XLS_ACCEPT, function (f) {
        if (!/\.xlsx?$/i.test(f.name)) { msg('Choisissez un classeur Excel (.xls ou .xlsx)'); return; }
        f.arrayBuffer().then(function (buf) {
          var bytes = new Uint8Array(buf), key = 'ios:' + Date.now().toString(36) + ':' + f.name;
          return putFile(key, f.name, bytes).catch(function () { key = ''; }).then(function () { open(key, f.name, bytes, true); });
        }).catch(function (e) { msg('Lecture impossible : ' + (e && e.message)); });
      });
    },

    openUri: function (key) {
      getFile(key).then(function (r) {
        if (!r) throw 0;
        open(key, r.n, r.b, false);
      }).catch(function () { msg('Copie introuvable : ouvrez de nouveau le fichier depuis « Fichiers ».', 7000); });
    },

    saveBack: function (b64) {
      var bytes = bufFromB64(b64);
      if (!cur.key) { window.onSaved(false); return; }
      putFile(cur.key, cur.name, bytes).then(function () {
        window.onSaved(true);
        setTimeout(function () { msg('Pour envoyer le fichier ou le ranger dans Fichiers : touchez Partager.', 6000); }, 2700);
      }).catch(function () { window.onSaved(false); });
    },

    share: function (b64, name) { shareBytes(bufFromB64(b64), name); },

    openFolder: function () {
      msg(cur.name
        ? '« ' + cur.name + ' » est gardé dans SYGINOTES. Utilisez Partager > « Enregistrer dans Fichiers » pour le ranger dans un dossier.'
        : 'Aucun fichier ouvert', 8000);
    },

    pickLogo: function () {
      pickInput('image/*', function (f) {
        imageToCanvas(f).then(function (cv) {
          var s = Math.min(1, 400 / Math.max(cv.width, cv.height)), c2 = document.createElement('canvas');
          c2.width = Math.round(cv.width * s); c2.height = Math.round(cv.height * s);
          c2.getContext('2d').drawImage(cv, 0, 0, c2.width, c2.height);
          window.onLogo(c2.toDataURL('image/png').split(',')[1]);
        }).catch(function () { msg('Image illisible'); });
      });
    },

    printHtml: printView,
    call: function (n) { location.href = 'tel:+' + n; },
    whatsapp: function (n) { location.href = 'https://wa.me/' + n; },
    quit: function () { /* iOS ne permet pas de fermer une application : retour à l'accueil */ },

    scanQr: startCam,
    pickQrImage: function () {
      if (!canRead()) { window.onQrFail(NOLIB); return; }
      pickInput('image/*', function (f) {
        imageToCanvas(f).then(decodeCanvas).then(function (t) {
          if (t) window.onQr(t); else window.onQrFail('Aucun code QR trouvé dans cette image');
        }).catch(function () { window.onQrFail('Image illisible'); });
      });
    }
  };

  // geste « retour » : fermer la caméra ou l'aperçu avant les écrans de l'application
  window.SYG_iosBack = function () {
    if (cam) { stopCam(); return true; }
    if (printView.box && printView.box.isConnected) { printView.box.remove(); return true; }
    return window.onBackBtn ? window.onBackBtn() : false;
  };

  // service worker : fonctionnement hors ligne après la première ouverture
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  window.SYGINOTES_IOS = true;
})();
