/* ratio. — pc 3d fotorealistico (three.js vendorizzato in ./vendor/)
 *
 * Integrazione (coordinatore): basta includere questo file dopo catalog.js
 *   <script src="catalog.js"></script>
 *   <script src="pc3d.js"></script>
 * nessun importmap richiesto: three.js e gli exporter sono caricati con
 * import() dinamico da ./vendor/ (import interni già riscritti relativi).
 *
 * API globale window.RatioPC3D:
 *   mount(container, build, options?) -> Promise<instance>
 *   update(build)                     -> Promise<void>  (ricostruisce la scena)
 *   dispose()
 *   setAirflow(on), setExploded(pct 0..100), setAutoRotate(on), setRGB(on)
 *   setWorkshop(on), toggleGlass(), resetWorkshop(), getWorkshopState()
 *     officina: click preleva, trascina sul tappetino, destro tenuto ruota il
 *     pezzo, rotella+destro avvicina, snap vicino al case rimonta.
 *     options.onWorkshopChange(state,msg): state.removed[] per ricalcoli.
 *   toggleFullscreen()                -> Promise<void>
 *   exportGLB()                       -> Promise<{name,size}>  (scarica .glb)
 *   exportUSDZ()                      -> Promise<{name,size}>  (scarica .usdz)
 *   exportWallpaper('horizontal'|'vertical')
 *                                     -> Promise<{name,size}>  (webm 1920x1080 / 1080x1920, loop 6s)
 *   exportGIF()                       -> Promise<{name,size}>  (gif 640x360, loop)
 *
 * Forme di `build` accettate:
 *   1) quella di app.js: { sel:{cpus:id,...}, extras:{ram:[id]}, mount,
 *        fanGroups:[{fanId,qty,position,direction}] }  (lookup in RATIO_CATALOG)
 *   2) oggetti risolti (es. risultato di analyze()):
 *        { cpu, gpu, mobo, kase|case, psu, cooler, rams:[], storages:[],
 *          mount:'horizontal'|'vertical', fanGroups:[{fan|fanId,qty,position,direction}] }
 * options: { airflow, exploded (0..100), autoRotate, rgb, ui (default true),
 *            onStatus(msg, kind) }
 * Un solo mount attivo alla volta: mount() successivo dispone il precedente.
 */
(function () {
  'use strict';

  // ---------- base path vendor ----------
  var SCRIPT_BASE = './';
  try {
    var cs = typeof document !== 'undefined' && document.currentScript;
    if (cs && cs.src) SCRIPT_BASE = cs.src.replace(/[^/]*$/, '');
  } catch (e) { /* fallback: cartella corrente (percorso relativo) */ }
  var VENDOR = SCRIPT_BASE + 'vendor/';

  var libs = null, libsPromise = null;
  function loadLibs() {
    if (libs) return Promise.resolve(libs);
    if (!libsPromise) {
      libsPromise = Promise.all([
        import(VENDOR + 'three.module.js'),
        import(VENDOR + 'OrbitControls.js'),
        import(VENDOR + 'RoundedBoxGeometry.js'),
        import(VENDOR + 'RoomEnvironment.js'),
        import(VENDOR + 'GLTFExporter.js'),
        import(VENDOR + 'USDZExporter.js'),
        import(VENDOR + 'BufferGeometryUtils.js'),
      ]).then(function (m) {
        libs = {
          THREE: m[0], OrbitControls: m[1].OrbitControls,
          RoundedBoxGeometry: m[2].RoundedBoxGeometry,
          RoomEnvironment: m[3].RoomEnvironment,
          GLTFExporter: m[4].GLTFExporter, USDZExporter: m[5].USDZExporter,
          mergeGeometries: m[6].mergeGeometries, mergeVertices: m[6].mergeVertices,
        };
        return libs;
      }).catch(function (err) { libsPromise = null; throw err; });
    }
    return libsPromise;
  }

  // ---------- normalizzazione build ----------
  function normalizeBuild(build) {
    build = build || {};
    var CAT = (typeof window !== 'undefined' && window.RATIO_CATALOG) || {};
    var byId = function (cat, id) { return (CAT[cat] || []).find(function (x) { return x.id === id; }); };
    var out = { mount: build.mount === 'vertical' ? 'vertical' : 'horizontal', fanGroups: [], custom: build.custom || {}, rgb: build.rgb || null };
    if (build.sel) {
      var pick = function (cat) {
        return [build.sel[cat]].concat((build.extras && build.extras[cat]) || [])
          .filter(Boolean).map(function (id) { return byId(cat, id); }).filter(Boolean);
      };
      out.cpu = pick('cpus')[0]; out.gpus = pick('gpus');
      out.mobo = pick('motherboards')[0]; out.ramKits = pick('ram');
      out.psu = pick('psus')[0]; out.kase = pick('cases')[0];
      out.cooler = pick('coolers')[0]; out.storages = pick('storage');
    } else {
      out.cpu = build.cpu || (build.cpus || [])[0];
      out.gpus = build.gpus || (build.gpu ? [build.gpu] : []);
      out.mobo = build.mobo || build.motherboard || (build.motherboards || [])[0];
      out.ramKits = build.rams || build.ramKits || (build.ram ? [].concat(build.ram) : []);
      out.psu = build.psu || (build.psus || [])[0];
      out.kase = build.kase || build.case_ || build['case'] || (build.cases || [])[0];
      out.cooler = build.cooler || (build.coolers || [])[0];
      out.storages = build.storages || (build.storage ? [].concat(build.storage) : []);
    }
    out.gpu = out.gpus[0];
    out.fanGroups = (build.fanGroups || []).map(function (g) {
      return {
        fan: g.fan || byId('fans', g.fanId) || { name: 'fan 120', size: 120, cfm: 60, rpm: 1500 },
        qty: Math.max(1, Math.min(10, g.qty || 1)),
        position: ['front', 'rear', 'top', 'bottom', 'side'].indexOf(g.position) >= 0 ? g.position : 'front',
        direction: g.direction === 'exhaust' ? 'exhaust' : 'intake',
      };
    });
    return out;
  }

  // ---------- encoder GIF (mediana + LZW, nessuna dipendenza) ----------
  function quantizeFrame(rgba, w, h) {
    // campiona per la palette
    var samples = [];
    var step = Math.max(1, Math.floor((w * h) / 20000));
    for (var i = 0; i < w * h; i += step) {
      var o = i * 4;
      samples.push([rgba[o], rgba[o + 1], rgba[o + 2]]);
    }
    var boxes = [samples];
    while (boxes.length < 256) {
      var bi = -1, bestRange = -1, bestCh = 0;
      for (var b = 0; b < boxes.length; b++) {
        if (boxes[b].length < 2) continue;
        var mn = [255, 255, 255], mx = [0, 0, 0];
        for (var p = 0; p < boxes[b].length; p++) {
          for (var c = 0; c < 3; c++) {
            if (boxes[b][p][c] < mn[c]) mn[c] = boxes[b][p][c];
            if (boxes[b][p][c] > mx[c]) mx[c] = boxes[b][p][c];
          }
        }
        for (var c2 = 0; c2 < 3; c2++) {
          if (mx[c2] - mn[c2] > bestRange) { bestRange = mx[c2] - mn[c2]; bi = b; bestCh = c2; }
        }
      }
      if (bi < 0 || bestRange <= 0) break;
      var box = boxes.splice(bi, 1)[0];
      box.sort(function (a, b2) { return a[bestCh] - b2[bestCh]; });
      var mid = box.length >> 1;
      boxes.push(box.slice(0, mid), box.slice(mid));
    }
    var palette = boxes.map(function (box) {
      var s = [0, 0, 0];
      box.forEach(function (px) { s[0] += px[0]; s[1] += px[1]; s[2] += px[2]; });
      var n = Math.max(1, box.length);
      return [Math.round(s[0] / n), Math.round(s[1] / n), Math.round(s[2] / n)];
    });
    while (palette.length < 256) palette.push([0, 0, 0]);
    // mappa pixel -> indice (cache 5bit/canale)
    var cache = new Int16Array(32768).fill(-1);
    var idx = new Uint8Array(w * h);
    for (var j = 0; j < w * h; j++) {
      var q = j * 4, r = rgba[q], g = rgba[q + 1], bl = rgba[q + 2];
      var key = ((r >> 3) << 10) | ((g >> 3) << 5) | (bl >> 3);
      var v = cache[key];
      if (v < 0) {
        var bd = 1e12; v = 0;
        for (var k = 0; k < 256; k++) {
          var dr = r - palette[k][0], dg = g - palette[k][1], db = bl - palette[k][2];
          var d = dr * dr + dg * dg + db * db;
          if (d < bd) { bd = d; v = k; }
        }
        cache[key] = v;
      }
      idx[j] = v;
    }
    return { palette: palette, idx: idx };
  }
  function lzwEncode(idx) {
    var CLEAR = 256, EOI = 257;
    var out = [], cur = 0, curBits = 0, codeSize = 9, next = 258;
    var dict = new Map();
    function emit(code) {
      cur |= code << curBits; curBits += codeSize;
      while (curBits >= 8) { out.push(cur & 255); cur >>= 8; curBits -= 8; }
    }
    emit(CLEAR);
    var prefix = idx[0];
    for (var i = 1; i < idx.length; i++) {
      var k = idx[i], key = (prefix << 8) | k, hit = dict.get(key);
      if (hit !== undefined) { prefix = hit; continue; }
      emit(prefix);
      if (next < 4096) {
        dict.set(key, next++);
        if (next - 1 >= (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(CLEAR); dict.clear(); next = 258; codeSize = 9;
      }
      prefix = k;
    }
    emit(prefix); emit(EOI);
    if (curBits > 0) out.push(cur & 255);
    return out;
  }
  function gifEncode(frames, w, h, delayCs) {
    var bytes = [];
    var push = function () { for (var i = 0; i < arguments.length; i++) bytes.push(arguments[i] & 255); };
    'GIF89a'.split('').forEach(function (ch) { bytes.push(ch.charCodeAt(0)); });
    push(w & 255, w >> 8, h & 255, h >> 8, 0x70, 0, 0);
    // loop infinito
    push(0x21, 0xff, 11);
    'NETSCAPE2.0'.split('').forEach(function (ch) { bytes.push(ch.charCodeAt(0)); });
    push(3, 1, 0, 0, 0);
    frames.forEach(function (rgba) {
      var q = quantizeFrame(rgba, w, h);
      push(0x21, 0xf9, 4, 0, delayCs & 255, delayCs >> 8, 0, 0);
      push(0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0x87);
      q.palette.forEach(function (c) { push(c[0], c[1], c[2]); });
      push(8);
      var data = lzwEncode(q.idx);
      for (var i = 0; i < data.length; i += 255) {
        var chunk = data.slice(i, i + 255);
        push(chunk.length);
        chunk.forEach(function (b) { bytes.push(b); });
      }
      push(0);
    });
    push(0x3b);
    return new Uint8Array(bytes);
  }

  // ---------- stato istanza ----------
  var S = null; // istanza attiva

  function status(msg, kind) {
    // v43: nessun toast in alto nel 3D; solo callback dedicata.
    if (!S) return;
    if (S.opts.onStatus) { try { S.opts.onStatus(msg, kind || 'info'); } catch (e) {} }
  }

  async function download(blob, name) {
    var file = null;
    try { file = new File([blob], name, { type: blob.type }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad/.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: name });
    } else {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 6000);
    }
    return { name: name, size: blob.size };
  }

  // ---------- helper materiali / texture (richiedono libs caricate) ----------
  var T = null; // = libs dopo loadLibs()
  function mat(color, rough, metal, extra) {
    var m = new T.THREE.MeshStandardMaterial(Object.assign(
      { color: color, roughness: rough == null ? 0.55 : rough, metalness: metal == null ? 0.35 : metal }, extra || {}));
    m.envMapIntensity = 0.9;
    return m;
  }
  var MAT = {};
  function initMats() {
    MAT = {
      blackMetal: mat(0x11151c, 0.38, 0.82),
      darkPlastic: mat(0x1a1f27, 0.62, 0.15),
      plastic: mat(0x232a34, 0.55, 0.1),
      alu: mat(0xb8c0c8, 0.28, 0.96),
      aluDark: mat(0x3a424c, 0.38, 0.9),
      copper: mat(0xb87333, 0.3, 1),
      gold: mat(0xd4af37, 0.28, 1),
      pcb: mat(0x10151c, 0.6, 0.2),
      rubber: mat(0x0c0e11, 0.92, 0),
      white: mat(0xe8edf2, 0.5, 0.05),
    };
  }
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new T.THREE.CanvasTexture(c);
    t.colorSpace = T.THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  function textTex(lines, opts) {
    opts = opts || {};
    return canvasTex(opts.w || 512, opts.h || 256, function (x, w, h) {
      x.fillStyle = opts.bg || '#141920'; x.fillRect(0, 0, w, h);
      if (opts.accent) { x.fillStyle = opts.accent; x.fillRect(0, h - 10, w, 10); }
      x.textAlign = opts.align || 'left';
      var tx = opts.align === 'center' ? w / 2 : 26;
      lines.forEach(function (ln, i) {
        x.fillStyle = ln.color || '#e8edf2';
        x.font = (ln.bold ? '700 ' : '') + (ln.size || 34) + 'px system-ui, sans-serif';
        x.fillText(ln.text, tx, (opts.y || 64) + i * (ln.gap || 46), w - 40);
      });
    });
  }
  // texture mesh perforata (alpha) per griglie reali del case
  var _meshTex = null;
  function meshTex() {
    if (_meshTex) return _meshTex;
    _meshTex = canvasTex(256, 256, function (x, w, h) {
      x.fillStyle = '#20262f'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#05070a';
      for (var ry = 0; ry < 16; ry++) for (var rx = 0; rx < 16; rx++) {
        x.beginPath();
        x.arc(rx * 16 + (ry % 2 ? 12 : 4), ry * 16 + 8, 4.6, 0, Math.PI * 2);
        x.fill();
      }
      x.fillStyle = 'rgba(255,255,255,.06)';
      for (var ry2 = 0; ry2 < 16; ry2++) for (var rx2 = 0; rx2 < 16; rx2++) {
        x.beginPath(); x.arc(rx2 * 16 + (ry2 % 2 ? 12 : 4), ry2 * 16 + 6, 4.6, Math.PI, Math.PI * 1.6); x.fill();
      }
    });
    _meshTex.wrapS = _meshTex.wrapT = T.THREE.RepeatWrapping;
    return _meshTex;
  }
  function meshPanel(w, h, thick, name) {
    var t = meshTex().clone();
    t.needsUpdate = true;
    t.repeat.set(Math.max(2, w / 90), Math.max(2, h / 90));
    var m = new T.THREE.Mesh(
      new T.THREE.BoxGeometry(w, h, thick),
      mat(0xffffff, 0.5, 0.7, { map: t }));
    m.castShadow = m.receiveShadow = true;
    if (name) m.name = name;
    return m;
  }
  function box(w, h, d, material, x, y, z, rounded) {
    var geo = rounded
      ? new T.RoundedBoxGeometry(w, h, d, 3, Math.min(6, Math.min(w, h, d) / 4))
      : new T.THREE.BoxGeometry(w, h, d);
    var m = new T.THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  function cyl(r1, r2, h, material, x, y, z, seg) {
    var m = new T.THREE.Mesh(new T.THREE.CylinderGeometry(r1, r2, h, seg || 32), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  function tube(points, radius, material) {
    var curve = new T.THREE.CatmullRomCurve3(points.map(function (p) {
      return new T.THREE.Vector3(p[0], p[1], p[2]);
    }));
    var m = new T.THREE.Mesh(new T.THREE.TubeGeometry(curve, 40, radius, 10), material);
    m.castShadow = true;
    return m;
  }
  function plane(w, h, material, x, y, z) {
    var m = new T.THREE.Mesh(new T.THREE.PlaneGeometry(w, h), material);
    m.position.set(x || 0, y || 0, z || 0);
    m.receiveShadow = true;
    return m;
  }
  function rgbMat(offset, intensity, zone) {
    var m = new T.THREE.MeshStandardMaterial({
      color: 0x111111, roughness: 0.4, metalness: 0,
      emissive: 0x22d3ee, emissiveIntensity: intensity || 2.2,
    });
    m.userData.rgbOffset = offset || 0;
    m.userData.rgbZone = zone || 'fans';
    m.userData.rgbBase = intensity || 2.2;
    S.rgbMats.push(m);
    return m;
  }
  function rgbRegister(m, zone, base, textured) {
    m.userData.rgbOffset = Math.random() * 0.15;
    m.userData.rgbZone = zone; m.userData.rgbBase = base || 1;
    m.userData.rgbTextured = !!textured;
    S.rgbMats.push(m); return m;
  }
  // ---------- cavi sleeved ultra realistici ----------
  var _braidTex = null;
  function braidTex() {
    if (_braidTex) return _braidTex;
    _braidTex = canvasTex(128, 128, function (x, w, h) {
      x.fillStyle = '#3a4048'; x.fillRect(0, 0, w, h);
      for (var i = -8; i < 16; i++) {
        x.strokeStyle = i % 2 ? 'rgba(210,220,232,.75)' : 'rgba(70,78,90,.95)';
        x.lineWidth = 5;
        x.beginPath(); x.moveTo(i * 16, h + 4); x.lineTo(i * 16 + 64, -4); x.stroke();
        x.strokeStyle = i % 2 ? 'rgba(55,62,72,.95)' : 'rgba(190,200,214,.6)';
        x.beginPath(); x.moveTo(i * 16, -4); x.lineTo(i * 16 + 64, h + 4); x.stroke();
      }
    });
    _braidTex.wrapS = _braidTex.wrapT = T.THREE.RepeatWrapping;
    _braidTex.repeat.set(14, 2);
    return _braidTex;
  }
  function sleevedMat(tint) {
    var t = braidTex().clone(); t.needsUpdate = true;
    return mat(tint || 0xffffff, 0.82, 0.04, { map: t, bumpMap: t, bumpScale: 0.6 });
  }
  // fascio di singoli fili sleeved paralleli (come le prolunghe reali con comb),
  // non un tubo unico: ogni filo segue la stessa curva con offset proprio,
  // convergendo ai connettori alle estremita'.
  function cableBundle(points, opts) {
    opts = opts || {};
    var strands = opts.strands || 8, r = opts.radius || 1.9;
    var cols = opts.cols || Math.ceil(Math.sqrt(strands));
    var rows = Math.ceil(strands / cols);
    var gap = (r * 2 + 0.7);
    var g = new T.THREE.Group(); g.name = opts.name || 'cable-bundle';
    var material = sleevedMat(opts.tint);
    var n = points.length;
    for (var i = 0; i < strands; i++) {
      var ox = ((i % cols) - (cols - 1) / 2) * gap;
      var oy = (Math.floor(i / cols) - (rows - 1) / 2) * gap;
      var pts = points.map(function (pt, j) {
        var k = (j === 0 || j === n - 1) ? 0.45 : 1; // converge ai connettori
        return [pt[0] + ox * k, pt[1] + oy * k * 0.6, pt[2] + oy * k];
      });
      var curve = new T.THREE.CatmullRomCurve3(pts.map(function (q) {
        return new T.THREE.Vector3(q[0], q[1], q[2]);
      }), false, 'catmullrom', 0.35);
      var mesh = new T.THREE.Mesh(new T.THREE.TubeGeometry(curve, 56, r, 7), material);
      mesh.castShadow = true;
      g.add(mesh);
    }
    // fascette / comb nei punti indicati (frazione lungo il percorso)
    (opts.combs || []).forEach(function (frac) {
      var idx = Math.min(n - 1, Math.max(0, Math.round(frac * (n - 1))));
      var pt = points[idx];
      var comb = box(cols * gap + 5, 7, rows * gap + 5, MAT.rubber, pt[0], pt[1], pt[2], true);
      comb.rotation.z = opts.combRotZ || 0;
      g.add(comb);
    });
    return g;
  }
  // connettore alimentazione reale: housing nero, latch, celle pin
  function powerConnector(w, h, d, pins) {
    var g = new T.THREE.Group();
    g.add(box(w, h, d, mat(0x0d0f12, 0.6, 0.1), 0, 0, 0, true));
    g.add(box(w * 0.5, 3.5, d * 0.7, mat(0x1a1e24, 0.55, 0.1), 0, h / 2 + 1.5, 0, true)); // latch
    var cols = Math.max(2, Math.round(pins / 2));
    for (var i = 0; i < cols; i++) for (var j = 0; j < 2; j++) {
      g.add(box(w / cols - 2.4, 2.2, d / 2 - 2.4, MAT.rubber,
        -w / 2 + (i + 0.5) * (w / cols), h / 2 + 0.4, -d / 4 + j * d / 2));
    }
    return g;
  }
  // logo ROG (occhio) disegnato su canvas, come nella realta'
  function drawRogEye(x, cx, cy, s, color) {
    x.save(); x.translate(cx, cy); x.scale(s / 100, s / 100);
    x.strokeStyle = color; x.lineWidth = 11; x.lineJoin = 'round';
    x.beginPath();
    x.moveTo(-58, 26); x.quadraticCurveTo(-30, -34, 34, -44);
    x.quadraticCurveTo(8, -14, 44, 22); x.quadraticCurveTo(6, 34, -58, 26);
    x.stroke();
    x.beginPath();
    x.moveTo(-34, 16); x.quadraticCurveTo(-14, -16, 22, -24);
    x.quadraticCurveTo(4, -4, 24, 14); x.quadraticCurveTo(-4, 22, -34, 16);
    x.stroke();
    x.fillStyle = color;
    x.beginPath(); x.moveTo(30, -46); x.lineTo(62, -52); x.lineTo(40, -28); x.closePath(); x.fill();
    x.restore();
  }
  // lato lungo GPU come nella realta': marchio grande + logo illuminato,
  // niente nome modello lungo inventato.
  function gpuSideTextures(gpu) {
    var name = gpu.name || '';
    var isRog = /ROG|Strix/i.test(name), isMsi = /MSI/i.test(name),
      isAorus = /Aorus/i.test(name), isSapphire = /Sapphire|Nitro/i.test(name),
      isRadeon = /Radeon|RX \d/i.test(name);
    var main = /AI PRO R9700/i.test(name) ? 'RADEON AI PRO'
      : /Radeon PRO/i.test(name) ? 'RADEON PRO'
      : /RTX PRO/i.test(name) ? 'RTX PRO'
      : /Ada Generation|RTX A6000/i.test(name) ? 'NVIDIA RTX'
      : /TITAN RTX/i.test(name) ? 'TITAN RTX'
      : /Arc Pro/i.test(name) ? 'ARC PRO'
      : /Arc [AB]\d/i.test(name) ? 'INTEL ARC'
      : isRadeon ? 'RADEON' : 'GEFORCE RTX';
    var sub = isRog ? 'REPUBLIC OF GAMERS' : isMsi ? 'MSI' : isAorus ? 'AORUS'
      : isSapphire ? 'SAPPHIRE' : /Gigabyte/i.test(name) ? 'GIGABYTE'
      : /Zotac/i.test(name) ? 'ZOTAC GAMING' : /Palit/i.test(name) ? 'PALIT'
      : /XFX/i.test(name) ? 'XFX' : /PowerColor/i.test(name) ? 'POWERCOLOR'
      : /ASRock/i.test(name) ? 'ASRock'
      : /AI PRO|Radeon PRO/i.test(name) ? 'AMD'
      : /RTX PRO|Ada Generation|RTX A6000|TITAN/i.test(name) ? 'NVIDIA'
      : /Arc/i.test(name) ? 'intel' : '';
    var subColor = isRog || isMsi || isRadeon ? '#ff1a1a' : isAorus ? '#f58220'
      : isSapphire ? '#00a0e3' : '#d7dee6';
    var lightShell = /white|ice|pure/i.test(name);
    function draw(x, w, h, emissiveOnly) {
      x.fillStyle = emissiveOnly ? '#000000' : (lightShell ? '#dfe6ec' : '#0c0e12'); x.fillRect(0, 0, w, h);
      if (!emissiveOnly) {
        // shroud angolare: tagli diagonali e alette heatsink a vista
        var gr = x.createLinearGradient(0, 0, 0, h);
        if (lightShell) { gr.addColorStop(0, '#f4f7fa'); gr.addColorStop(0.5, '#d7dee6'); gr.addColorStop(1, '#aeb9c4'); }
        else { gr.addColorStop(0, '#232933'); gr.addColorStop(0.5, '#141920'); gr.addColorStop(1, '#0a0c10'); }
        x.fillStyle = gr; x.fillRect(0, 0, w, h);
        x.strokeStyle = 'rgba(150,165,185,.28)'; x.lineWidth = 3;
        for (var i = 0; i < 46; i++) { // alette
          var fx = w * 0.40 + i * 13;
          x.beginPath(); x.moveTo(fx, 14); x.lineTo(fx - 18, h - 14); x.stroke();
        }
        x.fillStyle = 'rgba(0,0,0,.45)';
        x.beginPath(); x.moveTo(0, h); x.lineTo(w * 0.34, h); x.lineTo(w * 0.46, 0); x.lineTo(w * 0.2, 0); x.closePath(); x.fill();
        x.strokeStyle = subColor; x.lineWidth = 5;
        x.beginPath(); x.moveTo(w * 0.03, h - 16); x.lineTo(w * 0.97, h - 16); x.stroke();
      }
      x.textAlign = 'left'; x.textBaseline = 'middle';
      if (!emissiveOnly) {
        x.fillStyle = lightShell ? '#4b5764' : '#8b95a1';
        x.font = '800 ' + (main.length > 12 ? 82 : 104) + 'px system-ui, sans-serif';
        try { x.letterSpacing = '6px'; } catch (e) {}
        x.fillText(main, 44, h / 2 - 6);
      }
      if (sub) {
        var sx = w * 0.60; var drawColor = emissiveOnly ? '#ffffff' : subColor;
        if (isRog) drawRogEye(x, sx + 52, h / 2, 118, drawColor);
        x.fillStyle = drawColor;
        x.font = '800 ' + (isRog ? 58 : 76) + 'px system-ui, sans-serif';
        try { x.letterSpacing = '3px'; } catch (e) {}
        x.fillText(sub, sx + (isRog ? 122 : 10), h / 2 + 2, w - sx - 140);
        if (emissiveOnly) { // alone rosso attorno al logo
          x.shadowColor = drawColor; x.shadowBlur = 34;
          x.fillText(sub, sx + (isRog ? 122 : 10), h / 2 + 2, w - sx - 140);
          if (isRog) drawRogEye(x, sx + 52, h / 2, 118, drawColor);
        }
      }
    }
    return {
      map: canvasTex(2048, 256, function (x, w, h) { draw(x, w, h, false); }),
      emissive: canvasTex(2048, 256, function (x, w, h) { draw(x, w, h, true); }),
    };
  }
  function screw(x, y, z, r) {
    var s = cyl(r || 3.2, r || 3.2, 2.4, MAT.alu, x, y, z, 16);
    s.rotation.x = Math.PI / 2;
    return s;
  }

  // ---------- porte posteriori reali (faccia -X, asse lungo Y, corto Z) ----------
  // Le porte note per modello sono esatte; per gli altri modelli si usa una
  // configurazione tipica dichiarata per generazione/brand (userData.portSpec),
  // mai conteggi casuali.
  function portShell(w, h, depth, material) {
    return box(depth, w, h, material || MAT.alu, -depth / 2 + 1.5, 0, 0, true);
  }
  function portCavity(w, h, depth) {
    return box(2.2, w, h, MAT.rubber, -depth + 0.6, 0, 0, true);
  }
  function rearPort(type, opts) {
    opts = opts || {};
    var g = new T.THREE.Group();
    g.name = 'rear-port-' + type;
    g.userData.portType = type;
    var steel = mat(0x9aa3ad, 0.34, 0.94);
    var darkSteel = mat(0x565f69, 0.42, 0.9);
    if (type === 'ps2') {
      var ps = cyl(7.2, 7.2, 10, mat(0x5b2a86, 0.55, 0.15), -3, 0, 0, 28);
      ps.rotation.z = Math.PI / 2; g.add(ps);
      var psIn = cyl(5.4, 5.4, 2, MAT.rubber, -8.2, 0, 0, 28);
      psIn.rotation.z = Math.PI / 2; g.add(psIn);
      for (var pi = 0; pi < 6; pi++) {
        var pa = pi * Math.PI / 3;
        var pin = cyl(0.55, 0.55, 2.4, MAT.gold, -8.8, Math.cos(pa) * 2.7, Math.sin(pa) * 2.7, 8);
        pin.rotation.z = Math.PI / 2; g.add(pin);
      }
    } else if (type === 'dvi') {
      g.add(portShell(25, 9, 11, mat(0xd8dde2, 0.45, 0.55)));
      g.add(portCavity(21.5, 6.2, 11));
      for (var dy = 0; dy < 3; dy++) for (var dx = 0; dx < 8; dx++) {
        g.add(box(1.4, 1.15, 1.15, MAT.gold, -10.2, -8.4 + dx * 2.4, -2 + dy * 2));
      }
      g.add(box(1.6, 5.5, 1.2, MAT.alu, -10.3, 9.2, 0)); // lama flat-link
    } else if (type === 'hdmi' || type === 'dp') {
      var vw = type === 'hdmi' ? 15.5 : 17;
      g.add(portShell(vw, 6.4, 10, steel));
      g.add(portCavity(vw - 3.2, 3.8, 10));
      g.add(box(3.2, vw - 5.5, 1.7, MAT.darkPlastic, -8.4, 0, -0.4, true)); // linguetta contatti
      if (type === 'dp') g.add(box(3, 3.4, 3.4, MAT.rubber, -9.4, -vw / 2 + 1.2, -2.4)); // angolo smussato DP
    } else if (type === 'usbA' || type === 'usbA2') {
      var stack = type === 'usbA2';
      g.add(portShell(14.2, stack ? 15.8 : 7.4, 12, steel));
      var rows = stack ? [-4.1, 4.1] : [0];
      rows.forEach(function (rz) {
        var cav = portCavity(11.6, 5.2, 12); cav.position.z = rz; g.add(cav);
        g.add(box(4.5, 10.4, 2.1, mat(opts.color || 0x1455d9, 0.5, 0.1), -9.2, 0, rz - 1.15, true));
        for (var uc = 0; uc < 4; uc++) {
          g.add(box(1.2, 1.5, 0.8, MAT.gold, -11.2, -3.9 + uc * 2.6, rz + 0.65));
        }
      });
    } else if (type === 'usbC') {
      g.add(portShell(10.4, 4.6, 9, steel));
      g.add(portCavity(8.2, 2.7, 9));
      g.add(box(3.6, 6.6, 1.15, MAT.darkPlastic, -7.6, 0, 0, true));
    } else if (type === 'lan') {
      g.add(portShell(16.5, 14.5, 13, steel));
      g.add(portCavity(13.6, 11.6, 13));
      for (var lc = 0; lc < 8; lc++) {
        g.add(box(4.2, 0.9, 3.4, MAT.gold, -11.2, -5.25 + lc * 1.5, 4.2));
      }
      // LED ACT/LINK e SPEED ai due angoli superiori
      [[-6.2, 0x39ff6a], [6.2, 0xffb020]].forEach(function (led) {
        g.add(box(1.6, 2.6, 2.2, mat(0x111111, 0.4, 0, {
          emissive: led[1], emissiveIntensity: 1.5,
        }), -12.4, led[0], 6.1, true));
      });
    } else if (type === 'audio') {
      var ring = cyl(4.4, 4.4, 7, mat(opts.color || 0x2fae4e, 0.5, 0.2), -2.2, 0, 0, 24);
      ring.rotation.z = Math.PI / 2; g.add(ring);
      var hole = cyl(2.55, 2.55, 2.2, MAT.rubber, -6.2, 0, 0, 24);
      hole.rotation.z = Math.PI / 2; g.add(hole);
    } else if (type === 'spdif') {
      g.add(box(9, 11, 11, MAT.darkPlastic, -3, 0, 0, true));
      g.add(box(2, 7.4, 7.4, mat(0x2a313b, 0.6, 0.1), -8, 0, 0, true));
      g.add(box(1.4, 4.6, 4.6, mat(0x111111, 0.4, 0, { emissive: 0xff2a2a, emissiveIntensity: 0.55 }), -9.2, 0, 0));
    } else if (type === 'cmos') {
      var btn = cyl(4.6, 4.6, 5, MAT.darkPlastic, -1.5, 0, 0, 24);
      btn.rotation.z = Math.PI / 2; g.add(btn);
      var btnFace = cyl(3.4, 3.4, 1.6, mat(0xb02020, 0.5, 0.2), -4.4, 0, 0, 24);
      btnFace.rotation.z = Math.PI / 2; g.add(btnFace);
    } else if (type === 'wifi') {
      var sma = cyl(3.6, 3.6, 11, MAT.gold, -4, 0, 0, 18);
      sma.rotation.z = Math.PI / 2; g.add(sma);
      var cap = cyl(4.6, 4.6, 13, MAT.rubber, -13, 0, 0, 18);
      cap.rotation.z = Math.PI / 2; g.add(cap);
      for (var wr = 0; wr < 4; wr++) {
        var wring = new T.THREE.Mesh(new T.THREE.TorusGeometry(4.65, 0.55, 6, 20), MAT.darkPlastic);
        wring.rotation.y = Math.PI / 2; wring.position.x = -9 - wr * 2.6; g.add(wring);
      }
    } else { // generica dichiarata: guscio metallico + cavita'
      g.add(portShell(opts.w || 14, opts.h || 7, 10, darkSteel));
      g.add(portCavity((opts.w || 14) - 3, (opts.h || 7) - 2.6, 10));
    }
    return g;
  }
  function placeRearPort(parent, type, y, z, opts) {
    var p = rearPort(type, opts);
    p.position.set(opts && opts.x != null ? opts.x : 0, y, z);
    parent.add(p);
    return p;
  }
  // Specifiche porte scheda madre: esatte dove note, altrimenti tipiche per era.
  function moboPortSpec(mobo) {
    var name = (mobo && mobo.name) || '';
    if (/Z170 Extreme4/i.test(name)) {
      return { source: 'exact-model', label: 'ASRock Z170 Extreme4 rear I/O (specifiche ASRock)',
        ports: ['ps2', 'dvi', 'hdmi', 'dp', 'spdif', 'usb31a', 'usbC', 'usb30x6', 'lan', 'cmos', 'audio5'] };
    }
    if (/X870M AORUS ELITE WIFI7/i.test(name)) {
      return { source: 'exact-model', label: 'Gigabyte X870M AORUS ELITE WIFI7: CMOS/Q-Flash, HDMI, 4xUSB2, 4xUSB3 Gen1, 2xUSB3 Gen2 A rosse, 2xUSB4 C, RJ45, 2 antenne Wi-Fi, 2 audio, SPDIF',
        ports: ['cmos', 'qflash', 'hdmi', 'usbA2', 'usbA2', 'usbA2', 'usbA2', 'usbC', 'usbC', 'lan', 'wifi2', 'audio2', 'spdif'] };
    }
    var chip = ((mobo && mobo.chipset) || '').toUpperCase();
    if (/^(TRX50|WRX90|WRX80|W790|X299)/.test(chip)) return { source: 'workstation-typical-declared',
      label: 'I/O tipico dichiarato workstation: USB, doppia LAN, audio, pulsanti servizio',
      ports: ['usbA2', 'usbA2', 'usbC', 'lan', 'lan', 'cmos', 'audio3'] };
    var modern = /^(X870|B850|B840|X670|B650|A620|X570|B550|Z790|B760|H770|Z690|B660|H670|Z890|B860|H810|Q870|W880)/.test(chip);
    var mid = /^(Z490|B460|H470|Z590|B560|H570|X470|B450|Z390|B365|H370|Z370|B360|H310|X370|B350)/.test(chip);
    var wifi = /wi-?fi|wireless/i.test(name);
    if (modern) return { source: 'era-typical-declared', label: 'I/O tipico dichiarato piattaforma moderna',
      ports: ['hdmi', 'dp', 'usbA2', 'usbA2', 'usbC', 'lan', wifi ? 'wifi2' : 'usbA2', 'audio3'] };
    if (mid) return { source: 'era-typical-declared', label: 'I/O tipico dichiarato piattaforma 2017-2021',
      ports: ['ps2', 'hdmi', 'dp', 'usbA2', 'usbA2', 'usbC', 'lan', 'audio3'] };
    return { source: 'era-typical-declared', label: 'I/O tipico dichiarato piattaforma legacy',
      ports: ['ps2', 'dvi', 'hdmi', 'usbA2', 'usbA2', 'lan', 'audio3'] };
  }
  // Specifiche uscite GPU: esatte dove note, altrimenti tipiche per generazione.
  function gpuPortSpec(gpu) {
    var name = (gpu && gpu.name) || '';
    if (/ROG Strix GeForce RTX 2070 Super/i.test(name)) {
      return { source: 'exact-model', label: 'ASUS ROG Strix RTX 2070 Super: 2xDP 1.4, 2xHDMI 2.0b, USB-C VirtualLink',
        ports: ['dp', 'dp', 'hdmi', 'hdmi', 'usbC'] };
    }
    if (/AI PRO R9700/i.test(name)) {
      return { source: 'exact-model', label: 'Radeon AI PRO R9700: 3x DisplayPort 2.1a, 1x HDMI 2.1b',
        ports: ['dp', 'dp', 'dp', 'hdmi'] };
    }
    if (/^AMD Radeon RX 9070 XT$/i.test(name)) {
      return { source: 'exact-model', label: 'Radeon RX 9070 XT reference: 3x DisplayPort 2.1, 1x HDMI 2.1',
        ports: ['dp', 'dp', 'dp', 'hdmi'] };
    }
    if (/RTX PRO|Ada Generation|RTX A6000|Radeon PRO W7|Arc Pro/i.test(name)) {
      return { source: 'workstation-typical-declared', label: 'uscite tipiche dichiarate workstation: 4x DisplayPort',
        ports: ['dp', 'dp', 'dp', 'dp'] };
    }
    if (/RTX (20|30)/i.test(name) && /ROG|Strix|Aorus|Suprim|Gaming X Trio/i.test(name)) {
      return { source: 'brand-typical-declared', label: 'uscite tipiche dichiarate AIB RTX 20/30',
        ports: ['dp', 'dp', 'dp', 'hdmi', 'hdmi'] };
    }
    if (/RTX (40|50)/i.test(name)) {
      return { source: 'generation-typical-declared', label: 'uscite tipiche dichiarate RTX 40/50',
        ports: ['dp', 'dp', 'dp', 'hdmi'] };
    }
    if (/RX (7|9)\d{3}/i.test(name)) {
      return { source: 'generation-typical-declared', label: 'uscite tipiche dichiarate Radeon RX 7000/9000 AIB: 2xDP, 2xHDMI',
        ports: ['dp', 'dp', 'hdmi', 'hdmi'] };
    }
    if (/RX [56]\d{3}/i.test(name)) {
      return { source: 'generation-typical-declared', label: 'uscite tipiche dichiarate Radeon RX 5000/6000',
        ports: ['dp', 'dp', 'dp', 'hdmi'] };
    }
    if (/GTX 10|RX [45]\d{2}/i.test(name)) {
      return { source: 'generation-typical-declared', label: 'uscite tipiche dichiarate GTX 10 / RX 400-500',
        ports: ['dvi', 'dp', 'hdmi', 'dp'] };
    }
    return { source: 'generation-typical-declared', label: 'uscite tipiche dichiarate GPU moderna',
      ports: ['dp', 'dp', 'dp', 'hdmi'] };
  }
  // Griglia esagonale traforata vera: alphaTest, si vede la ventola dietro.
  var _hexTex = null;
  function hexGrilleTex() {
    if (_hexTex) return _hexTex;
    _hexTex = canvasTex(512, 512, function (x, w, h) {
      x.clearRect(0, 0, w, h);
      x.strokeStyle = '#2b323c'; x.lineWidth = 7;
      var r = 17, dx = r * 1.5, dy = r * Math.sqrt(3);
      for (var row = -1; row < h / dy + 1; row++) {
        for (var col = -1; col < w / dx + 1; col++) {
          var cx = col * dx, cy = row * dy + (col % 2 ? dy / 2 : 0);
          x.beginPath();
          for (var k = 0; k < 6; k++) {
            var a = Math.PI / 3 * k;
            var px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
            if (k === 0) x.moveTo(px, py); else x.lineTo(px, py);
          }
          x.closePath(); x.stroke();
        }
      }
    });
    _hexTex.wrapS = _hexTex.wrapT = T.THREE.RepeatWrapping;
    return _hexTex;
  }
  function hexGrillePanel(w, h, name) {
    var t = hexGrilleTex().clone(); t.needsUpdate = true;
    t.repeat.set(Math.max(1, w / 150), Math.max(1, h / 150));
    var m = new T.THREE.Mesh(new T.THREE.PlaneGeometry(w, h),
      new T.THREE.MeshStandardMaterial({
        map: t, transparent: true, alphaTest: 0.32, side: T.THREE.DoubleSide,
        roughness: 0.58, metalness: 0.62, color: 0xffffff,
      }));
    m.castShadow = m.receiveShadow = true;
    if (name) m.name = name;
    return m;
  }
  function thumbscrew(r, len) {
    var g = new T.THREE.Group();
    g.name = 'thumbscrew';
    var head = cyl(r || 7, r || 7, len || 8, MAT.aluDark, 0, 0, 0, 28);
    head.rotation.z = Math.PI / 2; g.add(head);
    for (var i = 0; i < 12; i++) {
      var a = i * Math.PI / 6;
      g.add(box(len || 8, 1.5, 1.5, MAT.blackMetal, 0, Math.cos(a) * (r || 7), Math.sin(a) * (r || 7)));
    }
    g.add(box(1.6, (r || 7) * 1.35, 1.8, MAT.rubber, -(len || 8) / 2 - 0.6, 0, 0)); // taglio cacciavite
    var shaft = cyl(2.4, 2.4, 7, MAT.alu, (len || 8) / 2 + 3, 0, 0, 14);
    shaft.rotation.z = Math.PI / 2; g.add(shaft);
    return g;
  }

  // ---------- ventola realistica (faccia +Z, rotore su asse Z) ----------
  // Pale a falce estruse con passo vero, mozzo bombato con tappo/logo,
  // anello esterno e razze statoriche dietro il rotore. Case: telaio
  // quadrato arrotondato con foro circolare vero. GPU: niente telaio
  // quadrato, solo incasso circolare nello shroud (style:'gpu').
  function bladeGeometry(s) {
    var sh = new T.THREE.Shape();
    sh.moveTo(s * 0.155, -s * 0.055);
    sh.bezierCurveTo(s * 0.27, -s * 0.10, s * 0.40, -s * 0.045, s * 0.455, s * 0.075);
    sh.bezierCurveTo(s * 0.475, s * 0.14, s * 0.435, s * 0.225, s * 0.345, s * 0.245);
    sh.bezierCurveTo(s * 0.26, s * 0.255, s * 0.185, s * 0.175, s * 0.155, s * 0.075);
    sh.bezierCurveTo(s * 0.145, s * 0.03, s * 0.145, -s * 0.02, s * 0.155, -s * 0.055);
    var geo = new T.THREE.ExtrudeGeometry(sh, {
      depth: Math.max(1.6, s * 0.018), bevelEnabled: true,
      bevelThickness: 0.7, bevelSize: 0.7, bevelSegments: 1, curveSegments: 14,
    });
    geo.translate(0, 0, -Math.max(1.6, s * 0.018) / 2);
    return geo;
  }
  function roundedRectShape(w, h, r) {
    var sh = new T.THREE.Shape(), x = -w / 2, y = -h / 2;
    sh.moveTo(x + r, y);
    sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r);
    sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
    sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
    return sh;
  }
  var _fanBlurTex = null;
  function fanBlurTex() {
    if (_fanBlurTex) return _fanBlurTex;
    _fanBlurTex = canvasTex(256, 256, function (x) {
      x.clearRect(0, 0, 256, 256);
      for (var i = 0; i < 9; i++) {
        var a0 = i * Math.PI * 2 / 9;
        x.beginPath();
        x.arc(128, 128, 104, a0, a0 + 0.52);
        x.arc(128, 128, 34, a0 + 0.52, a0, true);
        x.closePath();
        var gr = x.createRadialGradient(128, 128, 30, 128, 128, 112);
        gr.addColorStop(0, 'rgba(120,135,150,.10)');
        gr.addColorStop(0.75, 'rgba(140,155,170,.34)');
        gr.addColorStop(1, 'rgba(140,155,170,0)');
        x.fillStyle = gr; x.fill();
      }
    });
    return _fanBlurTex;
  }
  function makeFan(size, opts) {
    opts = opts || {};
    var g = new T.THREE.Group();
    if (opts.name) g.name = opts.name;
    var s = size || 120, half = s / 2;
    var thick = opts.thick || 25;
    var isGpu = opts.style === 'gpu';
    var frameMat = opts.frameMat || MAT.darkPlastic;
    var bladeMat = opts.bladeMat || mat(0x39434f, 0.42, 0.28, { side: T.THREE.DoubleSide });
    var innerR = half - (isGpu ? 3 : 8);
    if (isGpu) {
      // incasso circolare: anello shroud + cavita' scura con lamelle dietro
      var cavity = cyl(innerR, innerR, 3, mat(0x0b0e13, 0.7, 0.35), 0, 0, -thick / 2 + 2, 56);
      cavity.rotation.x = Math.PI / 2; g.add(cavity);
      for (var fi = 0; fi < 13; fi++) {
        var fin = box(1.7, innerR * 1.72, 2.4, MAT.aluDark, -innerR + 6 + fi * (innerR * 2 - 12) / 12, 0, -thick / 2 + 4.5);
        g.add(fin);
      }
      var lip = new T.THREE.Mesh(new T.THREE.TorusGeometry(innerR + 1.5, 3.4, 12, 64), frameMat);
      lip.position.z = thick / 2 - 3; lip.castShadow = true; g.add(lip);
      var lipIn = new T.THREE.Mesh(new T.THREE.TorusGeometry(innerR - 1, 1.7, 10, 64),
        mat(0x2c343f, 0.38, 0.65));
      lipIn.position.z = thick / 2 - 6; g.add(lipIn);
    } else {
      // telaio quadrato arrotondato con foro circolare vero (estruso)
      var frameShape = roundedRectShape(s, s, Math.min(18, s * 0.14));
      var hole = new T.THREE.Path();
      hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
      frameShape.holes.push(hole);
      var frameGeo = new T.THREE.ExtrudeGeometry(frameShape, {
        depth: thick - 4, bevelEnabled: true, bevelThickness: 2, bevelSize: 2,
        bevelSegments: 1, curveSegments: 48,
      });
      frameGeo.translate(0, 0, -(thick - 4) / 2);
      var frame = new T.THREE.Mesh(frameGeo, frameMat);
      frame.castShadow = frame.receiveShadow = true;
      g.add(frame);
      // pads angolari antivibrazione + fori vite
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
        var pad = box(19, 19, 3.5, MAT.rubber, c[0] * (half - 11), c[1] * (half - 11), thick / 2 - 1, true);
        g.add(pad);
        var holeM = cyl(3.1, 3.1, 4.5, mat(0x05070a, 0.8, 0.1),
          c[0] * (half - 11), c[1] * (half - 11), thick / 2 + 0.5, 18);
        holeM.rotation.x = Math.PI / 2; g.add(holeM);
      });
    }
    // anello RGB (solo dove ha senso: ventole case/cooler, non GPU)
    if (opts.rgb !== false && !isGpu) {
      var rgb = new T.THREE.Mesh(new T.THREE.TorusGeometry(innerR + 2.5, 2.4, 10, 64),
        rgbMat(opts.rgbOffset, 2.2, opts.rgbZone || 'fans'));
      rgb.position.z = thick / 2 - 2;
      g.add(rgb);
      var rgb2 = rgb.clone();
      rgb2.position.z = -thick / 2 + 2;
      g.add(rgb2);
    }
    // razze statoriche dietro il rotore: hub -> anello, come nelle ventole vere
    for (var st = 0; st < 4; st++) {
      var spoke = box(innerR - s * 0.13, Math.max(4, s * 0.045), 3,
        frameMat, (innerR + s * 0.13) / 2, 0, -thick / 2 + 5, true);
      var sp = new T.THREE.Group();
      sp.add(spoke); sp.rotation.z = st * Math.PI / 2 + 0.4;
      g.add(sp);
    }
    // rotore: mozzo bombato + tappo con logo + pale a falce con passo
    var rotor = new T.THREE.Group();
    rotor.name = 'fan-rotor';
    var hubR = s * (isGpu ? 0.175 : 0.185);
    var hub = cyl(hubR * 0.94, hubR, thick - 7, bladeMat, 0, 0, -1, 40);
    hub.rotation.x = Math.PI / 2;
    hub.castShadow = true;
    rotor.add(hub);
    var dome = new T.THREE.Mesh(new T.THREE.SphereGeometry(hubR * 0.96, 36, 18), bladeMat);
    dome.scale.set(1, 1, 0.22);
    dome.position.z = thick / 2 - 6.5;
    dome.castShadow = true;
    rotor.add(dome);
    var capTex = canvasTex(256, 256, function (x, w, h) {
      x.clearRect(0, 0, w, h);
      x.beginPath(); x.arc(128, 128, 118, 0, Math.PI * 2);
      x.fillStyle = opts.hubBg || '#171c24'; x.fill();
      x.lineWidth = 7; x.strokeStyle = opts.hubRing || 'rgba(200,212,224,.5)'; x.stroke();
      if (/ROG/i.test(opts.hubLabel || '')) drawRogEye(x, 128, 122, 132, '#d7dee6');
      else {
        x.fillStyle = '#c8d2dc'; x.textAlign = 'center';
        x.font = '800 ' + (opts.hubLabel && opts.hubLabel.length > 7 ? 40 : 52) + 'px system-ui, sans-serif';
        x.fillText(opts.hubLabel || 'ratio.', 128, 146);
      }
    });
    var cap = new T.THREE.Mesh(new T.THREE.CircleGeometry(hubR * 0.82, 40),
      new T.THREE.MeshStandardMaterial({ map: capTex, transparent: true, roughness: 0.45, metalness: 0.35 }));
    cap.position.z = thick / 2 - 2.4;
    rotor.add(cap);
    var bladeGeo = bladeGeometry(s * (innerR / half) * 1.02);
    var nBlades = opts.blades || (isGpu ? 11 : 9);
    for (var b2 = 0; b2 < nBlades; b2++) {
      var pivot = new T.THREE.Group();
      var blade = new T.THREE.Mesh(bladeGeo, bladeMat);
      blade.rotation.x = isGpu ? 0.58 : 0.5; // passo pala: spinge aria verso -Z
      blade.position.z = 1;
      blade.castShadow = true;
      pivot.add(blade);
      pivot.rotation.z = b2 * Math.PI * 2 / nBlades;
      rotor.add(pivot);
    }
    // anello di giunzione pale (axial-tech): lega le punte, molto realistico
    if (isGpu) {
      var tipRing = new T.THREE.Mesh(new T.THREE.TorusGeometry(innerR - 4.5, 2.1, 8, 64), bladeMat);
      tipRing.position.z = 2.5;
      rotor.add(tipRing);
    }
    g.add(rotor);
    // disco motion-blur: strisce traslucide che ruotano piano col rotore,
    // la rotazione si legge sinuosa e continua, mai a scatti/strobo
    var blur = new T.THREE.Mesh(new T.THREE.CircleGeometry(innerR - 2, 48),
      new T.THREE.MeshBasicMaterial({ map: fanBlurTex(), transparent: true, opacity: 0.34,
        depthWrite: false, side: T.THREE.DoubleSide }));
    blur.position.z = thick / 2 - 7.5;
    blur.renderOrder = 3;
    blur.name = 'fan-blur';
    g.add(blur);
    g.userData.rotor = rotor;
    g.userData.innerR = innerR;
    // 1500rpm reali = aliasing a 60fps (pale che saltano all'indietro):
    // velocita' visiva ~1/24 del reale, proporzionale agli rpm veri
    S.fans.push({ rotor: rotor, blur: blur,
      speed: (opts.rpm || 1500) / 60 * Math.PI * 2 * 0.042 * (opts.spin || 1) });
    return g;
  }

  // ---------- GPU dettagliata ----------
  function gpuBrandColor(name) {
    if (/ROG|Strix/i.test(name)) return '#e60012';
    if (/MSI|Gaming/i.test(name)) return '#ff2a2a';
    if (/Aorus|Gigabyte/i.test(name)) return '#f58220';
    if (/Sapphire|Nitro/i.test(name)) return '#00a0e3';
    if (/Radeon|AMD/i.test(name)) return '#ed1c24';
    return '#76b900'; // NVIDIA-ish
  }
  function makeGPU(gpu, maxLen) {
    // locale: lunghezza X (bracket a -X), altezza Y, spessore Z; ventole su faccia +Z
    // len reale del modello, clampata solo se nel case scelto non ci sta
    // (niente clipping attraverso pannello frontale / ventole frontali)
    var len = Math.max(150, Math.min(400, gpu.length || 270, maxLen || 400));
    var gname = gpu.name || '';
    var lowProfile = /4000 SFF Ada|2000 Ada|Arc Pro B50/i.test(gname);
    var workstation = /AI PRO|RTX PRO|Ada Generation|RTX A6000|Radeon PRO|Arc Pro|TITAN RTX/i.test(gname);
    var height = gpu.height || (lowProfile ? 69 : workstation ? 111
      : /9070|7900|4090|4080|5090|5080/i.test(gname) ? 132
      : /5050|6500 XT|3050 6GB/i.test(gname) ? 110 : 118);
    var thick = Math.round((gpu.slots || 2.5) * 20.3);
    var g = new T.THREE.Group();
    var accent = gpuBrandColor(gname);
    var lightShell = /white|ice|pure/i.test(gname);
    var shroudMat = mat(lightShell ? 0xd7dee6 : 0x1c2129, 0.42, 0.55);
    g.userData.workstation = workstation;
    g.userData.lowProfile = lowProfile;
    // dissipatore a lamelle (visibile sui bordi)
    for (var i = 0; i < Math.floor(len / 7); i++) {
      g.add(box(2.2, height - 16, thick - 14, MAT.aluDark, -len / 2 + 12 + i * 7, 0, -2));
    }
    // heatpipe rame sul bordo superiore
    [height / 2 - 12, height / 2 - 22].forEach(function (yy) {
      var hp = cyl(3.4, 3.4, len - 40, MAT.copper, 0, yy, 0, 16);
      hp.rotation.z = Math.PI / 2;
      g.add(hp);
    });
    // shroud frontale con fori circolari veri per le ventole: le pale si
    // vedono dentro l'incasso, niente pannello pieno sopra il rotore
    var nf = Math.max(0, Math.min(3, gpu.fans == null ? 2 : gpu.fans));
    var blower = workstation && nf === 1;
    var fanSize = nf ? Math.min(height - 14, (len - 36) / nf - 10, blower ? 84 : 999) : 0;
    var fanCenters = [];
    if (blower) fanCenters.push(len / 2 - 64);
    else for (var fc = 0; fc < nf; fc++) fanCenters.push(-len / 2 + (fc + 0.5) * (len / nf));
    g.userData.blower = blower;
    g.userData.fanCenters = fanCenters;
    g.userData.fanSize = fanSize;
    var shroudDepth = Math.max(14, thick * 0.42);
    var shroudShape = roundedRectShape(len, height, 14);
    fanCenters.forEach(function (cx) {
      var fh = new T.THREE.Path();
      fh.absarc(cx, 0, fanSize / 2 + 1.5, 0, Math.PI * 2, true);
      shroudShape.holes.push(fh);
    });
    var shroudGeo = new T.THREE.ExtrudeGeometry(shroudShape, {
      depth: shroudDepth, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.6,
      bevelSegments: 1, curveSegments: 48,
    });
    var shroud = new T.THREE.Mesh(shroudGeo, shroudMat);
    shroud.position.z = thick / 2 - shroudDepth;
    shroud.castShadow = shroud.receiveShadow = true;
    g.add(shroud);
    if (!nf) { // passiva workstation: lamelle longitudinali a vista, niente ventola finta
      for (var pf2 = 0; pf2 < 9; pf2++) {
        g.add(box(len - 34, 4.5, 5, MAT.aluDark, 0, -height / 2 + 14 + pf2 * ((height - 28) / 8), thick / 2 + 1.5, true));
      }
    }
    if (blower) { // anello aspirazione centrifuga sul lato frontale
      var intakeRing = new T.THREE.Mesh(new T.THREE.TorusGeometry(fanSize / 2 + 3, 3.2, 10, 56),
        mat(0x39434f, 0.38, 0.72));
      intakeRing.position.set(fanCenters[0], 0, thick / 2 + 1.2);
      intakeRing.name = 'blower-intake-ring';
      g.add(intakeRing);
    }
    // inserti angolari accent sottili ai bordi, mai sopra le ventole
    if (!workstation) [-1, 1].forEach(function (sgn) {
      var ins = box(10, height - 30, 3, mat(new T.THREE.Color(accent).getHex(), 0.35, 0.6,
        { emissive: new T.THREE.Color(accent).getHex(), emissiveIntensity: 0.22 }),
        sgn * (len / 2 - 9), 0, thick / 2 + 0.5, true);
      ins.rotation.z = sgn * 0.06;
      g.add(ins);
    });
    // ventole a filo shroud, pale/hub/anello ben visibili
    var hubLabel = /ROG|Strix/i.test(gname) ? 'ROG'
      : /MSI/i.test(gname) ? 'MSI'
      : /Aorus/i.test(gname) ? 'AORUS'
      : /Sapphire/i.test(gname) ? 'SAPPHIRE'
      : /AI PRO|Radeon PRO/i.test(gname) ? 'AMD'
      : /RTX PRO|Ada Generation|RTX A6000/i.test(gname) ? 'NVIDIA'
      : /Arc/i.test(gname) ? 'intel'
      : /Radeon|RX \d/i.test(gname) ? 'RADEON' : 'GEFORCE';
    for (var f = 0; f < nf; f++) {
      var fan = makeFan(fanSize, {
        style: 'gpu', thick: Math.max(16, thick * 0.5), rpm: 1800,
        name: 'gpu-fan-' + (f + 1), blades: blower ? 17 : (/ROG|Strix|Aorus|Suprim/i.test(gname) ? 11 : 9), hubLabel: hubLabel, hubRing: accent,
        bladeMat: mat(0x2e3642, 0.4, 0.32, { side: T.THREE.DoubleSide }),
        frameMat: mat(0x151a21, 0.42, 0.55),
      });
      fan.position.set(fanCenters[f], 0, thick / 2 - Math.max(16, thick * 0.5) / 2 + 1);
      g.add(fan);
    }
    // backplate nero con logo del brand (come nella realta', niente nome lungo)
    var bpTex = canvasTex(1024, 256, function (x, w, h) {
      x.fillStyle = lightShell ? '#d7dee6' : '#14181f'; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(150,165,185,.25)'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(0, h - 26); x.lineTo(w * 0.55, 26); x.lineTo(w, 26); x.stroke();
      x.fillStyle = accent; x.fillRect(0, h - 10, w, 10);
      if (/ROG|Strix/i.test(gpu.name || '')) drawRogEye(x, w - 130, h / 2, 150, '#c8d2dc');
      x.fillStyle = lightShell ? '#46525f' : '#aeb9c4'; x.font = '800 54px system-ui, sans-serif'; x.textAlign = 'left';
      x.fillText(/AI PRO R9700/i.test(gname) ? 'RADEON AI PRO' : /Radeon PRO/i.test(gname) ? 'RADEON PRO'
        : /RTX PRO/i.test(gname) ? 'RTX PRO' : /Ada Generation|RTX A6000/i.test(gname) ? 'NVIDIA RTX'
        : /Arc Pro/i.test(gname) ? 'ARC PRO' : /Radeon|RX \d/i.test(gname) ? 'RADEON' : 'GEFORCE RTX', 40, h / 2 + 18);
      x.fillStyle = lightShell ? '#667482' : '#6d7885'; x.font = '30px system-ui, sans-serif';
      x.fillText((gpu.vram || '') + 'GB GDDR · ' + (gpu.tdp || '') + 'W', 42, h / 2 + 66);
    });
    var bp = box(len - 4, height - 6, 4, mat(0x232a34, 0.38, 0.8), 0, 0, -thick / 2 + 2, true);
    g.add(bp);
    var bpLabel = plane(len - 24, height - 28, new T.THREE.MeshStandardMaterial({
      map: bpTex, roughness: 0.42, metalness: 0.55,
    }), 0, 0, -thick / 2 - 0.6);
    bpLabel.rotation.y = Math.PI;
    g.add(bpLabel);
    [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]].forEach(function (c) {
      var sc = screw(c[0] * (len / 2 - 16), c[1] * (height / 2 - 14), -thick / 2 - 1);
      g.add(sc);
    });
    // lato lungo (+Y, verso il vetro da montata): GEFORCE RTX + logo illuminato
    var sideT = gpuSideTextures(gpu);
    var sideMat = new T.THREE.MeshStandardMaterial({
      map: sideT.map, emissive: 0xffffff, emissiveMap: sideT.emissive,
      emissiveIntensity: 1.35, roughness: 0.42, metalness: 0.45,
    });
    rgbRegister(sideMat, 'gpu', 1.35, true);
    var side = plane(len - 6, thick - 2, sideMat, 0, height / 2 + 0.6, 0);
    side.rotation.x = -Math.PI / 2;
    g.add(side);
    // alette heatsink a vista sul bordo, tra shroud e backplate
    for (var fi = 0; fi < Math.floor(len / 6); fi++) {
      g.add(box(2, 7, thick - 16, MAT.aluDark, -len / 2 + 10 + fi * 6, height / 2 - 3, -3));
    }
    if (!workstation) {
      var strip = box(len - 90, 3, 3, rgbMat(0.35, 2.2, 'gpu'), -14, height / 2 - 8, thick / 2 - 3);
      g.add(strip);
    }
    // connettori alimentazione reali sul bordo superiore, verso destra:
    // housing neri 8/6 pin con latch (2070S ROG: 8+6), 12VHPWR singolo
    var connSpec = String(gpu.connectors || '1x8pin').toLowerCase();
    var connList = /12vhpwr|12v-2x6|16pin/.test(connSpec) ? [16]
      : /none/.test(connSpec) ? []
      : connSpec.split('+').flatMap(function (part) {
          var m = part.match(/(\d+)x(\d+)pin/); if (m) return Array(+m[1]).fill(+m[2]);
          var m2 = part.match(/(\d+)pin/); return m2 ? [+m2[1]] : [8];
        });
    if (/rog strix geforce rtx 2070 super/i.test(gpu.name || '')) connList = [8, 6];
    g.userData.connList = connList;
    connList.forEach(function (pins, cn) {
      var cw = pins >= 16 ? 34 : pins >= 8 ? 30 : 23;
      var conn = powerConnector(cw, 13, 15, pins);
      conn.position.set(len / 2 - 58 - cn * 40, height / 2 + 5, -4);
      g.add(conn);
    });
    // Bracket IO posteriore (-X): telaio metallico con feritoie traforate vere
    // e uscite reali del modello (ROG Strix 2070S: 2xDP, 2xHDMI, USB-C).
    var bracketH = Math.min(62, thick + 10);
    var bracketCz = -thick / 2 + bracketH / 2;
    var bracketMat = mat(0x2a3038, 0.42, 0.88);
    // montanti e traverse del bracket (il centro resta aperto sulle feritoie)
    g.add(box(3, height + 4, 7, bracketMat, -len / 2 - 2, 0, -thick / 2 + 3.5));
    g.add(box(3, height + 4, 7, bracketMat, -len / 2 - 2, 0, -thick / 2 + bracketH - 3.5));
    [-1, 1].forEach(function (sgn) {
      g.add(box(3, 8, bracketH, bracketMat, -len / 2 - 2, sgn * (height / 2 - 2), bracketCz));
    });
    var bracketVent = hexGrillePanel(bracketH - 12, height - 18, 'gpu-bracket-vent');
    bracketVent.rotation.y = -Math.PI / 2;
    bracketVent.position.set(-len / 2 - 3.4, 0, bracketCz - 5);
    g.add(bracketVent);
    // linguetta superiore con foro vite (fissaggio al case)
    g.add(box(3, 18, bracketH - 8, bracketMat, -len / 2 + 5, height / 2 + 9, bracketCz)); // linguetta dentro il case
    var tabHole = cyl(3.4, 3.4, 4.5, MAT.rubber, -len / 2 + 5, height / 2 + 11, bracketCz, 18);
    tabHole.rotation.z = Math.PI / 2; g.add(tabHole);
    var gpuSpec = gpuPortSpec(gpu);
    g.userData.portSpec = gpuSpec;
    var portPitch = Math.min(23, (height - 24) / Math.max(1, gpuSpec.ports.length));
    gpuSpec.ports.forEach(function (pt, pi) {
      var py = height / 2 - 16 - pi * portPitch;
      var pz = bracketCz + bracketH * 0.18;
      // piastra di montaggio dietro ogni uscita, come stampata sul bracket
      g.add(box(2.4, 20, 15, bracketMat, -len / 2 - 2.6, py, pz));
      placeRearPort(g, pt, py, pz, { x: -len / 2 - 3.4 });
    });
    // connettore PCIe dorato reale (bordo -Y): dita segmentate, tacca di
    // separazione, gancio di ritenzione in fondo — visibile da smontata
    var pcbEdge = box(92, 14, 2.6, MAT.pcb, -len / 2 + 66, -height / 2 - 5, -thick / 2 + 8);
    pcbEdge.name = 'pcie-edge'; g.add(pcbEdge);
    for (var pf = 0; pf < 34; pf++) {
      if (pf === 7) continue; // tacca x16
      var finger = box(1.9, 10.5, 3.1, MAT.gold, -len / 2 + 24 + pf * 2.55, -height / 2 - 6.5, -thick / 2 + 8);
      finger.name = 'pcie-finger'; g.add(finger);
    }
    var hook = box(12, 9, 2.6, MAT.pcb, -len / 2 + 116, -height / 2 - 8, -thick / 2 + 8, true);
    hook.name = 'pcie-retention-hook'; g.add(hook);
    g.userData.dims = { len: len, height: height, thick: thick };
    g.userData.fanCount = nf; g.userData.fanSizeMm = Math.round(fanSize);
    return g;
  }

  // ---------- banco RAM (lungo asse Y, sporge +Z) ----------
  function makeRAMStick(kit, idx) {
    var g = new T.THREE.Group();
    var bareRdimm = kit.ramKind === 'RDIMM' && /WS ECC|ECC RDIMM/i.test(kit.name || '');
    var H = 133, W = bareRdimm ? 31 : 42; // RDIMM ECC nuda: PCB basso, chip a vista, niente RGB
    var ramCol = CUSTOM.ramColor ? new T.THREE.Color(CUSTOM.ramColor).getHex() : (idx % 2 ? 0x232a34 : 0x2b333f);
    var hsMat = mat(ramCol, CUSTOM.ramFinish === 'matte' ? 0.62 : 0.32, CUSTOM.ramFinish === 'matte' ? 0.25 : 0.85);
    g.add(box(7, H, W - 10, bareRdimm ? mat(0x14532d, 0.58, 0.18) : MAT.pcb, 0, 0, 0)); // pcb
    if (bareRdimm) {
      [-1, 1].forEach(function (sgn) {
        for (var ci = 0; ci < 8; ci++) {
          g.add(box(2.2, 12.5, 16, MAT.blackMetal, sgn * 4.6, -52 + ci * 14.8, 1, true));
        }
        g.add(box(2.4, 10, 10, MAT.aluDark, sgn * 4.7, 0, -8, true)); // RCD/register
      });
    } else [-1, 1].forEach(function (sgn) {
      var plate = box(3.4, H - 8, W - 6, hsMat, sgn * 5, 0, 1, true);
      g.add(plate);
      // scanalature heatspreader
      for (var i = 0; i < 5; i++) {
        g.add(box(1.6, H - 26, 3, MAT.aluDark, sgn * 6.4, 0, -12 + i * 7));
      }
    });
    var label = plane(H - 30, 20, new T.THREE.MeshStandardMaterial({
      map: textTex([
        { text: (kit.brand || 'RAM'), size: 40, bold: true, gap: 44 },
        { text: (kit.gen || '') + '-' + (kit.speed || '') + ' cl' + (kit.cl || ''), size: 32, color: '#9aa7b4' },
      ], { w: 512, h: 128, bg: '#171c24', y: 52, accent: '#22d3ee' }),
      roughness: 0.55,
    }), 7.2, 0, 2);
    label.geometry.rotateZ(Math.PI / 2);
    label.rotation.y = Math.PI / 2;
    g.add(label);
    // diffusore RGB superiore (bordo +Z); assente sulle RDIMM ECC nude
    if (!bareRdimm && CUSTOM.ramRgb !== false) g.add(box(9, H - 6, 7, rgbMat(idx * 0.06, 2.4, 'ram'), 0, 0, W / 2 - 2, true));
    else if (!bareRdimm) g.add(box(9, H - 6, 7, hsMat, 0, 0, W / 2 - 2, true));
    // contatti dorati reali (bordo -Z): dita su entrambe le facce + tacca
    // di riferimento DDR4/DDR5 sfalsata dal centro, come sul banco vero
    g.add(box(4.6, H - 12, 4.5, MAT.pcb, 0, 0, -W / 2 + 1.5));
    var notchY = (kit.gen === 'DDR5' ? 6 : -12);
    for (var rc = 0; rc < 44; rc++) {
      var ry = -H / 2 + 10 + rc * ((H - 20) / 43);
      if (Math.abs(ry - notchY) < 4.5) continue; // tacca
      [-2.6, 2.6].forEach(function (rx) {
        var contact = box(0.9, 2.1, 4.6, MAT.gold, rx, ry, -W / 2 + 1.2);
        contact.name = 'ram-contact'; g.add(contact);
      });
    }
    return g;
  }

  // ---------- scheda madre (piano XY, faccia +Z) ----------
  function pcbTexture(mobo, bw, bh) {
    return canvasTex(1024, Math.round(1024 * bh / bw), function (x, w, h) {
      var mn = mobo.name || '';
      var lightPcb = /ICE|white/i.test(mn), serverPcb = /Supermicro/i.test(mn);
      x.fillStyle = lightPcb ? '#dfe6ec' : serverPcb ? '#123d24' : '#12161e'; x.fillRect(0, 0, w, h);
      // tracce
      var seed = 42;
      var rnd = function () { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
      x.strokeStyle = lightPcb ? 'rgba(90,115,140,.42)' : 'rgba(70,110,140,.35)'; x.lineWidth = 2;
      for (var i = 0; i < 260; i++) {
        var sx = rnd() * w, sy = rnd() * h;
        x.beginPath(); x.moveTo(sx, sy);
        x.lineTo(sx + (rnd() - 0.5) * 220, sy);
        x.lineTo(sx + (rnd() - 0.5) * 220, sy + (rnd() - 0.5) * 160);
        x.stroke();
        x.fillStyle = 'rgba(180,160,90,.8)';
        x.beginPath(); x.arc(sx, sy, 3, 0, Math.PI * 2); x.fill();
      }
      // serigrafie
      x.fillStyle = lightPcb ? 'rgba(42,54,66,.95)' : 'rgba(232,237,242,.95)';
      x.font = '800 52px system-ui, sans-serif';
      x.fillText(mobo.name || 'Motherboard', 34, h - 36, w - 68);
      var brandMark = /AORUS/i.test(mn) ? 'AORUS' : /ROG/i.test(mn) ? 'ROG'
        : /MSI|MAG|MPG|MEG/i.test(mn) ? 'MSI' : /ASRock/i.test(mn) ? 'ASRock'
        : /Supermicro/i.test(mn) ? 'SUPERMICRO' : /ASUS/i.test(mn) ? 'ASUS'
        : /Gigabyte/i.test(mn) ? 'GIGABYTE' : '';
      if (brandMark) {
        x.fillStyle = /AORUS/i.test(mn) ? '#f58220' : /ROG/i.test(mn) ? '#e60012'
          : lightPcb ? '#46525f' : 'rgba(200,212,224,.9)';
        x.font = '900 64px system-ui, sans-serif';
        x.fillText(brandMark, 34, h - 104);
      }
      if (/extreme/i.test(mobo.name || '')) { // scritta verticale come sulla Z170 Extreme4 vera
        x.save(); x.translate(w - 44, h / 2); x.rotate(-Math.PI / 2);
        x.fillStyle = 'rgba(200,210,220,.75)'; x.font = '800 44px system-ui, sans-serif';
        x.textAlign = 'center'; x.fillText('EXTREME', 0, 0); x.restore(); x.textAlign = 'left';
      }
      x.font = '30px system-ui, sans-serif'; x.fillStyle = lightPcb ? 'rgba(70,85,98,.95)' : 'rgba(154,167,180,.95)';
      x.fillText((mobo.chipset || '') + ' · ' + (mobo.socket || '') + ' · ' + (mobo.ramGen || '') + ' · pcie ' + (mobo.pcie || ''), 34, 52);
      
      ['cpu_fan', 'sys_fan1', 'atx_24pin', 'sata6g', 'm.2_1', 'pciex16_1', 'usb3.2', 'audio'].forEach(function (s, i2) {
        x.fillText(s, 40 + (i2 % 4) * (w / 4), h * 0.32 + Math.floor(i2 / 4) * 90);
      });
    });
  }
  function finnedHeatsink(w, h, d, material) {
    var g = new T.THREE.Group();
    g.add(box(w, h, d * 0.45, material || MAT.aluDark, 0, 0, 0, true));
    var n = Math.max(3, Math.floor(w / 7));
    for (var i = 0; i < n; i++) {
      g.add(box(2.4, h - 6, d * 0.55, material || MAT.aluDark, -w / 2 + 5 + i * (w - 10) / (n - 1), 0, d * 0.28));
    }
    return g;
  }
  function cpuPackageDims(socket) {
    var s = String(socket || '');
    if (/sTR5|sWRX8|sTRX4|TR4/i.test(s)) return { w: 75.4, h: 58.5 };
    if (/LGA4677|LGA3647/i.test(s)) return { w: 77.5, h: 56.5 };
    if (/LGA2066/i.test(s)) return { w: 52.5, h: 45 };
    if (/AM5|AM4/i.test(s)) return { w: 40, h: 40 };
    if (/LGA1851|LGA1700/i.test(s)) return { w: 45, h: 37.5 };
    return { w: 40, h: 40 };
  }
  function makeMotherboard(mobo, bw, bh, layout) {
    var g = new T.THREE.Group();
    var pcb = box(bw, bh, 4, mat(0xffffff, 0.58, 0.25, { map: pcbTexture(mobo, bw, bh) }), 0, 0, 0);
    g.add(pcb);
    var F = 4; // z faccia
    // socket CPU + ritenzione
    var sx = layout.socket.x, sy = layout.socket.y;
    var pkg = cpuPackageDims(mobo.socket);
    g.add(box(pkg.w + 12, pkg.h + 12, 5, MAT.plastic, sx, sy, F + 2, true));
    // campo pin LGA / contatti socket: visibile quando la CPU e' tolta (officina)
    var pinTex = canvasTex(256, 256, function (x, w, h) {
      x.fillStyle = '#20262f'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#d8b45a';
      for (var py = 14; py < h - 10; py += 9) for (var px = 14; px < w - 10; px += 9) {
        if (px > w * 0.42 && px < w * 0.58 && py > h * 0.42 && py < h * 0.58) continue;
        x.fillRect(px, py, 4.4, 4.4);
      }
      x.strokeStyle = 'rgba(232,237,242,.8)'; x.lineWidth = 5; x.strokeRect(8, 8, w - 16, h - 16);
      x.fillStyle = '#e8edf2'; x.beginPath();
      x.moveTo(18, 18); x.lineTo(44, 18); x.lineTo(18, 44); x.closePath(); x.fill();
    });
    var pinField = plane(pkg.w, pkg.h, new T.THREE.MeshStandardMaterial({ map: pinTex, roughness: 0.45, metalness: 0.75 }), sx, sy, F + 5.2);
    pinField.name = 'cpu-socket-pins';
    g.add(pinField);
    // telaio ritenzione socket con leva (ILM)
    [[0, pkg.h / 2 + 7, pkg.w + 16, 5], [0, -pkg.h / 2 - 7, pkg.w + 16, 5]].forEach(function (b) { g.add(box(b[2], b[3], 3.4, MAT.alu, sx + b[0], sy + b[1], F + 6, true)); });
    [[-pkg.w / 2 - 7, 0], [pkg.w / 2 + 7, 0]].forEach(function (b) { g.add(box(5, pkg.h + 16, 3.4, MAT.alu, sx + b[0], sy + b[1], F + 6, true)); });
    var ilmLever = cyl(1.7, 1.7, Math.max(40, pkg.h), MAT.alu, sx + pkg.w / 2 + 11, sy - 4, F + 8, 12);
    ilmLever.rotation.z = 0.22; ilmLever.name = 'cpu-socket-lever'; g.add(ilmLever);
    // VRM heatsink a L attorno al socket (entro i bordi scheda, prima degli slot RAM,
    // profondita' ridotta: non deve toccare le lamelle del dissipatore a torre)
    var hsMat = /ICE|white/i.test(mobo.name || '') ? mat(0xc8d2dc, 0.34, 0.82)
      : /AORUS/i.test(mobo.name || '') ? mat(0x39434f, 0.36, 0.82) : undefined;
    var vrm1H = Math.min(150, bh - 70);
    if ((layout.slots || 4) <= 4) {
      var vrm1 = finnedHeatsink(28, vrm1H, 24, hsMat);
      vrm1.position.set(Math.max(sx - 62, -bw / 2 + 24),
        Math.max(-bh / 2 + vrm1H / 2 + 6, Math.min(sy + 6, bh / 2 - vrm1H / 2 - 6)), F + 10); g.add(vrm1);
    }
    var vrm2End = (layout.slots || 4) > 4 ? sx + pkg.w / 2 + 18 : layout.ramX - 14;
    var vrm2Start = Math.max(sx - pkg.w / 2 - 18, -bw / 2 + 8);
    var vrm2 = finnedHeatsink(Math.max(60, vrm2End - vrm2Start), 32, 24, hsMat);
    vrm2.position.set((vrm2Start + vrm2End) / 2, Math.min(sy + 74, bh / 2 - 18), F + 10); g.add(vrm2);
    // condensatori (colonna fuori dal footprint del blocco AIO, riga prima degli slot RAM)
    for (var i = 0; i < ((layout.slots || 4) > 4 ? 0 : 9); i++) {
      var cap = cyl(5, 5, 14, i % 3 ? MAT.aluDark : MAT.blackMetal, sx - 48, sy - 58 + i * 15, F + 7, 16);
      cap.rotation.x = Math.PI / 2; g.add(cap);
      if (sx - 58 + i * 15 < layout.ramX - 14) {
        var cap2 = cyl(5, 5, 14, MAT.aluDark, sx - 58 + i * 15, sy + 46, F + 7, 16);
        cap2.rotation.x = Math.PI / 2; g.add(cap2);
      }
    }
    // slot RAM (stesso centro Y dei banchi: layout.ramY)
    var slots = layout.slots || Math.min(8, mobo.ramSlots || 4);
    for (var r = 0; r < slots; r++) {
      var slotX = layout.ramXs && layout.ramXs[r] != null ? layout.ramXs[r] : layout.ramX + r * 15;
      g.add(box(9, 140, 12, MAT.darkPlastic, slotX, layout.ramY, F + 6));
      // clip di ritenzione RAM ai due estremi (si aprono in officina)
      [74, -74].forEach(function (dy, ci) {
        var clip = box(11, 13, 14, MAT.plastic, slotX, layout.ramY + dy, F + 7, true);
        clip.name = 'ram-clip-' + r + '-' + ci;
        clip.userData.clipDy = dy;
        g.add(clip);
      });
    }
    // slot PCIe x16 rinforzato + secondo slot solo se sta sulla scheda
    [layout.gpuSlotY, layout.gpuSlotY - 42].forEach(function (yy, i2) {
      if (yy < -bh / 2 + 10) return;
      g.add(box(112, 11, 13, i2 ? MAT.darkPlastic : MAT.aluDark, -bw / 2 + 78, yy, F + 6));
      if (!i2) { // latch di ritenzione PCIe x16 in fondo allo slot
        var latch = box(16, 9, 10, MAT.plastic, -bw / 2 + 140, yy, F + 8, true);
        latch.name = 'pcie-latch'; latch.rotation.z = -0.18; g.add(latch);
      }
    });
    // chipset heatsink con logo (basso: sotto il blocco AIO senza toccarlo)
    var accentMat = CUSTOM.moboAccent ? mat(new T.THREE.Color(CUSTOM.moboAccent).getHex(), 0.35, 0.8) : null;
    var chip = finnedHeatsink(64, 64, 14, accentMat || hsMat);
    chip.position.set(bw / 2 - 62, -bh / 2 + 74, F + 6); g.add(chip);
    var chipLabel = plane(52, 52, new T.THREE.MeshStandardMaterial({
      map: textTex([{ text: (mobo.chipset || ''), size: 52, bold: true, color: '#b6f09c' }],
        { w: 256, h: 256, bg: '#1a2029', align: 'center', y: 146 }),
      roughness: 0.5, metalness: 0.6,
    }), bw / 2 - 62, -bh / 2 + 74, F + 15);
    g.add(chipLabel);
    // I/O shield + porte reali (bordo posteriore -X, in alto).
    // Z170 Extreme4: conteggi esatti ASRock. Altri modelli: layout tipico
    // dichiarato per generazione in moboPortSpec(), mai numeri casuali.
    var ioCy = bh / 2 - 70, ioCz = F + 20;
    var ioSpec = moboPortSpec(mobo);
    g.userData.portSpec = ioSpec;
    var ioTex = canvasTex(256, 1024, function (x, w, h) {
      var gr = x.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#20262f'); gr.addColorStop(0.5, '#313a45'); gr.addColorStop(1, '#1a2029');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(200,212,224,.35)'; x.lineWidth = 4; x.strokeRect(5, 5, w - 10, h - 10);
      x.save(); x.translate(34, h / 2); x.rotate(-Math.PI / 2);
      x.fillStyle = 'rgba(232,237,242,.92)'; x.font = '800 44px system-ui, sans-serif'; x.textAlign = 'center';
      x.fillText((mobo.brand || '').toUpperCase() + '  ' + (mobo.chipset || ''), 0, 0);
      x.restore();
      x.fillStyle = 'rgba(200,212,224,.8)'; x.font = '700 25px system-ui, sans-serif'; x.textAlign = 'center';
      ['USB', 'HDMI', 'DP', 'LAN', 'AUDIO'].forEach(function (t, i) {
        x.save(); x.translate(w - 28, 110 + i * 205); x.rotate(-Math.PI / 2); x.fillText(t, 0, 0); x.restore();
      });
    });
    var io = box(16, 118, 46, mat(0xffffff, 0.42, 0.72, { map: ioTex }), -bw / 2 + 2, ioCy, ioCz, true);
    g.add(io);
    var ioFace = plane(46, 118, new T.THREE.MeshStandardMaterial({
      map: ioTex, roughness: 0.42, metalness: 0.72,
    }), -bw / 2 - 6.4, ioCy, ioCz);
    ioFace.rotation.y = -Math.PI / 2;
    g.add(ioFace);
    var ioX = -bw / 2 + 1; // punte porte ~4mm fuori dal pannello
    var audioCols = [0x1c1f24, 0xf58220, 0x2a7fff, 0x2fae4e, 0xff7ab0];
    if (/X870M AORUS ELITE WIFI7/i.test(mobo.name || '')) {
      // Gigabyte X870M AORUS ELITE WIFI7: conteggi esatti da specifica ufficiale.
      placeRearPort(g, 'cmos', ioCy + 50, ioCz + 12, { x: ioX });
      placeRearPort(g, 'cmos', ioCy + 50, ioCz - 2, { x: ioX }); // Q-Flash Plus
      placeRearPort(g, 'hdmi', ioCy + 50, ioCz - 15, { x: ioX });
      placeRearPort(g, 'usbA2', ioCy + 34, ioCz + 10, { x: ioX, color: 0x22262e }); // USB2 x2
      placeRearPort(g, 'usbA2', ioCy + 34, ioCz - 11, { x: ioX, color: 0x22262e }); // USB2 x2
      placeRearPort(g, 'usbA2', ioCy + 17, ioCz + 10, { x: ioX }); // USB3 Gen1 x2
      placeRearPort(g, 'usbA2', ioCy + 17, ioCz - 11, { x: ioX }); // USB3 Gen1 x2
      placeRearPort(g, 'usbA', ioCy + 2, ioCz + 10, { x: ioX, color: 0xd92323 }); // Gen2 A rossa
      placeRearPort(g, 'usbA', ioCy + 2, ioCz - 8, { x: ioX, color: 0xd92323 }); // Gen2 A rossa
      placeRearPort(g, 'usbC', ioCy - 12, ioCz + 10, { x: ioX }); // USB4
      placeRearPort(g, 'usbC', ioCy - 12, ioCz - 8, { x: ioX }); // USB4
      placeRearPort(g, 'lan', ioCy - 28, ioCz + 8, { x: ioX });
      placeRearPort(g, 'wifi', ioCy - 24, ioCz - 13, { x: ioX });
      placeRearPort(g, 'wifi', ioCy - 40, ioCz - 13, { x: ioX });
      placeRearPort(g, 'spdif', ioCy - 44, ioCz + 10, { x: ioX });
      placeRearPort(g, 'audio', ioCy - 44, ioCz - 4, { x: ioX, color: 0x2fae4e });
      placeRearPort(g, 'audio', ioCy - 52, ioCz + 8, { x: ioX, color: 0xff7ab0 });
    } else if (ioSpec.source === 'exact-model') {
      // ASRock Z170 Extreme4: PS/2, DVI-D, HDMI, DP 1.2, SPDIF ottico,
      // USB 3.1 Gen2 A + C, 6x USB 3.0, RJ45, Clear CMOS, 5 jack audio.
      placeRearPort(g, 'ps2', ioCy + 47, ioCz + 10, { x: ioX });
      placeRearPort(g, 'usbA2', ioCy + 47, ioCz - 11, { x: ioX });            // USB 3.0 x2
      placeRearPort(g, 'dvi', ioCy + 30, ioCz + 8, { x: ioX });
      placeRearPort(g, 'hdmi', ioCy + 30, ioCz - 13, { x: ioX });
      placeRearPort(g, 'dp', ioCy + 14, ioCz + 8, { x: ioX });
      placeRearPort(g, 'spdif', ioCy + 14, ioCz - 12, { x: ioX });
      placeRearPort(g, 'usbA2', ioCy - 2, ioCz + 9, { x: ioX });              // USB 3.0 x2
      placeRearPort(g, 'usbA2', ioCy - 2, ioCz - 11, { x: ioX });             // USB 3.0 x2 (totale 6)
      placeRearPort(g, 'lan', ioCy - 20, ioCz + 7, { x: ioX });
      placeRearPort(g, 'usbA', ioCy - 14, ioCz - 13, { x: ioX, color: 0xd92323 }); // USB 3.1 Gen2 A
      placeRearPort(g, 'usbC', ioCy - 24, ioCz - 13, { x: ioX });             // USB 3.1 Gen2 C
      placeRearPort(g, 'cmos', ioCy - 33, ioCz + 12, { x: ioX });
      // 5 jack: rear / central-bass / line-in / front / mic
      [[-38, 12], [-38, -1], [-38, -14], [-50, 5], [-50, -8]].forEach(function (a, ai) {
        placeRearPort(g, 'audio', ioCy + a[0], ioCz + a[1], { x: ioX, color: audioCols[ai] });
      });
    } else {
      var rows = [47, 30, 13, -4, -21];
      var slotIdx = 0;
      ioSpec.ports.forEach(function (tok) {
        if (tok === 'audio3') {
          [[-40, 10], [-40, -3], [-40, -16]].forEach(function (a, ai) {
            placeRearPort(g, 'audio', ioCy + a[0], ioCz + a[1], { x: ioX, color: [0x2a7fff, 0x2fae4e, 0xff7ab0][ai] });
          });
          return;
        }
        if (tok === 'wifi2') {
          placeRearPort(g, 'wifi', ioCy - 18, ioCz + 9, { x: ioX });
          placeRearPort(g, 'wifi', ioCy - 34, ioCz + 9, { x: ioX });
          return;
        }
        var ry = rows[Math.floor(slotIdx / 2)] != null ? rows[Math.floor(slotIdx / 2)] : -38;
        var rz = slotIdx % 2 ? -11 : 9;
        placeRearPort(g, tok, ioCy + ry, ioCz + rz, { x: ioX });
        slotIdx++;
      });
    }
    // connettore 24pin + EPS 8pin + SATA + header
    g.add(box(14, 58, 16, MAT.white, bw / 2 - 14, sy + 18, F + 8, true));
    g.add(box(30, 13, 15, MAT.white, sx - 66, bh / 2 - 14, F + 8, true));
    if (/TRX50|WRX90|WRX80|W790|X299/i.test(mobo.chipset || '')) {
      var eps2 = box(30, 13, 15, MAT.white, sx - 30, bh / 2 - 14, F + 8, true);
      eps2.name = 'eps-2-connector'; g.add(eps2);
    }
    for (var s2 = 0; s2 < 3; s2++) {
      g.add(box(16, 11, 12, MAT.darkPlastic, bw / 2 - 16, -bh / 2 + 40 + s2 * 22, F + 6));
    }
    g.add(box(70, 12, 12, MAT.darkPlastic, -bw / 2 + 60, -bh / 2 + 14, F + 6));
    // striscia RGB bordo inferiore
    g.add(box(bw - 30, 3.2, 3.2, rgbMat(0.55, 1.8, 'logo'), 0, -bh / 2 + 5, F + 4));
    if (/extreme|taichi|aorus|rog/i.test(mobo.name || '')) { // display debug LED rosso (AA)
      var dbg = plane(34, 20, new T.THREE.MeshStandardMaterial({
        map: canvasTex(128, 80, function (x, w, h) {
          x.fillStyle = '#0a0505'; x.fillRect(0, 0, w, h);
          x.fillStyle = '#ff2020'; x.font = '800 56px monospace'; x.textAlign = 'center';
          x.shadowColor = '#ff2020'; x.shadowBlur = 14; x.fillText('AA', w / 2, h - 16);
        }), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.5,
      }), bw / 2 - 42, layout.gpuSlotY + 34, F + 8);
      g.add(dbg);
    }
    // viti
    [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].forEach(function (c) {
      g.add(screw(c[0] * (bw / 2 - 14), c[1] * (bh / 2 - 14), F + 2));
    });
    return g;
  }

  // ---------- dissipatore CPU ----------
  function makeAirCooler(cooler, caseW, ramClearZ) {
    var g = new T.THREE.Group();
    g.name = 'cooler';
    // protrude = altezza reale sopra la scheda (asse Z), clampata al vetro
    var protrude = Math.max(34, Math.min(cooler.height || 155, caseW - 58));
    g.userData.protrude = protrude;
    if ((cooler.height || 155) < 85) {
      // low-profile: pacco lamelle piatto sul socket, ventola sopra che soffia in giu'
      var fs = protrude < 50 ? 92 : 120;
      for (var li = 0; li < 9; li++) {
        g.add(box(104, 104, 1.8, MAT.alu, 0, 0,
          -protrude / 2 + 10 + li * Math.max(2, (protrude - 38)) / 8));
      }
      [-30, 0, 30].forEach(function (yy) {
        var lp = cyl(3, 3, 100, MAT.copper, 0, yy, -protrude / 2 + 8, 12);
        lp.rotation.z = Math.PI / 2; g.add(lp);
      });
      g.add(box(52, 52, 10, MAT.copper, 0, 0, -protrude / 2 + 3, true));
      var lfan = makeFan(fs, { rpm: 1800, rgbOffset: 0.15, name: 'cooler-fan' });
      lfan.position.set(0, 0, protrude / 2 - 13); // faccia +Z verso il vetro, scarico sul socket
      g.add(lfan);
      return g;
    }
    var dual = (cooler.fans || 1) >= 2;
    var W = dual ? 132 : 104, H = 128; // profondita' X (dual tower piu' profondo) / larghezza Y
    // lamelle: piastre XY perpendicolari agli heatpipe (asse Z), impilate su Z;
    // l'aria le attraversa front->rear lungo X
    var finZ0 = -protrude / 2 + 22, finZ1 = protrude / 2 - 10;
    var fins = Math.max(10, Math.floor((finZ1 - finZ0) / 6));
    for (var i = 0; i < fins; i++) {
      g.add(box(W - 28, H, 1.8, mat(0x8f99a3,0.34,0.95), 0, 0, finZ0 + i * (finZ1 - finZ0) / (fins - 1)));
    }
    // heatpipe rame visibili sui bordi superiore/inferiore
    for (var hp = 0; hp < 5; hp++) {
      var zz = finZ0 + 8 + hp * (finZ1 - finZ0 - 16) / 4;
      var pipe = cyl(3.2, 3.2, W - 16, MAT.copper, 0, H / 2 + 3, zz, 14);
      pipe.rotation.z = Math.PI / 2; g.add(pipe);
      var pipe2 = cyl(3.2, 3.2, W - 16, MAT.copper, 0, -H / 2 - 3, zz, 14);
      pipe2.rotation.z = Math.PI / 2; g.add(pipe2);
    }
    // top plate alluminio spazzolato con 4 heatpipe rame a vista (Hyper 212 vero)
    var coverD = protrude - 32, coverZ = (finZ0 + finZ1) / 2;
    var coolerCol = CUSTOM.coolerColor ? new T.THREE.Color(CUSTOM.coolerColor).getHex() : null;
    var topMat = coolerCol ? mat(coolerCol, 0.34, 0.9) : MAT.alu;
    g.add(box(W - 8, 7, coverD, topMat, 0, H / 2 + 7, coverZ, true));
    for (var cap = 0; cap < 4; cap++) {
      var capZ = coverZ - coverD / 2 + 14 + cap * (coverD - 28) / 3;
      var capMesh = cyl(6.5, 7.5, 9, MAT.copper, 0, H / 2 + 13, capZ, 20);
      g.add(capMesh);
      var capPipe = cyl(3.2, 3.2, H - 6, MAT.copper, 0, 0, capZ, 12);
      g.add(capPipe);
    }
    // faccia lamelle verso il vetro: alluminio con righe verticali reali
    var finFace = plane(W - 30, H - 4, new T.THREE.MeshStandardMaterial({
      map: canvasTex(512, 512, function (x, w, h) {
        var gr = x.createLinearGradient(0, 0, w, 0);
        gr.addColorStop(0, '#7e8894'); gr.addColorStop(0.5, '#c3ccd4'); gr.addColorStop(1, '#79838f');
        x.fillStyle = gr; x.fillRect(0, 0, w, h);
        x.strokeStyle = 'rgba(60,68,78,.5)'; x.lineWidth = 2;
        for (var i = 0; i < w; i += 7) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); }
        x.fillStyle = 'rgba(40,46,54,.85)'; x.font = '800 34px system-ui, sans-serif'; x.textAlign = 'center';
        x.fillText((cooler.brand || '').toUpperCase(), w / 2, 48);
      }), roughness: 0.38, metalness: 0.92,
    }), 0, 0, finZ1 + 1.2);
    g.add(finFace);
    var logo = plane(W - 40, 44, new T.THREE.MeshStandardMaterial({
      map: textTex([{ text: (cooler.brand || 'Cooler'), size: 52, bold: true, color: '#e8edf2' }],
        { w: 512, h: 160, bg: '#141920', align: 'center', y: 100 }),
      roughness: 0.5,
    }), 0, H / 2 + 11.4, coverZ);
    logo.rotation.x = -Math.PI / 2;
    g.add(logo);
    g.add(box(W - 8, 8, coverD, coolerCol ? mat(coolerCol,0.4,0.85) : MAT.blackMetal, 0, -H / 2 - 7, coverZ, true));
    // base + coldplate
    g.add(box(56, 56, 12, MAT.copper, 0, 0, -protrude / 2 + 4, true));
    // staffa + 4 viti di montaggio visibili (si svitano in officina)
    g.add(box(84, 10, 5, MAT.aluDark, 0, 38, -protrude / 2 + 12, true));
    g.add(box(84, 10, 5, MAT.aluDark, 0, -38, -protrude / 2 + 12, true));
    [[-38, -38], [38, -38], [-38, 38], [38, 38]].forEach(function (c) {
      var ms = screw(c[0], c[1], -protrude / 2 + 16, 4.6);
      ms.name = 'cooler-screw'; g.add(ms);
      g.add(cyl(2.2, 2.2, 12, MAT.alu, c[0], c[1], -protrude / 2 + 8, 10)).children;
      var post = g.children[g.children.length - 1]; post.rotation.x = Math.PI / 2;
    });
    // ventole: frontale (+X) e, sul dual tower, posteriore (-X); scarico verso il retro.
    // Alzate su Z finche' il bordo inferiore sta sopra la cima delle RAM
    // (ramClearZ = cima RAM in mm dalla faccia scheda): niente overlap fan/RAM alte.
    var fanZ = Math.max(4, (ramClearZ || 51) + 51 - protrude / 2);
    var nf = dual ? 2 : 1;
    for (var f = 0; f < nf; f++) {
      var fan = makeFan(120, { rpm: 1600, rgbOffset: 0.15 + f * 0.07, name: 'cooler-fan' });
      fan.rotation.y = -Math.PI / 2; // faccia/sticker verso il posteriore, aspirazione dal fronte
      fan.position.set(W / 2 - 2 - f * (W - 6), 0, fanZ);
      g.add(fan);
    }
    // clip metalliche ai lati della ventola frontale, sopra il piano RAM
    [-1, 1].forEach(function (sgn) {
      g.add(box(3, H, 3, MAT.alu, W / 2 - 2, 0, fanZ + sgn * 62));
    });
    return g;
  }
  function makeAIOBlock(cooler) {
    var g = new T.THREE.Group();
    var block = cyl(30, 33, 34, MAT.blackMetal, 0, 0, 0, 40);
    block.rotation.x = Math.PI / 2; g.add(block);
    var ringM = new T.THREE.Mesh(new T.THREE.TorusGeometry(25, 3.2, 12, 56), rgbMat(0.2, 2.8, 'logo'));
    ringM.position.z = 18; g.add(ringM);
    var cap = cyl(22, 22, 4, mat(0x1c2129, 0.3, 0.7), 0, 0, 18, 40);
    cap.rotation.x = Math.PI / 2; g.add(cap);
    var logo = plane(38, 38, new T.THREE.MeshStandardMaterial({
      map: textTex([{ text: (cooler.brand || 'aio').toLowerCase(), size: 40, bold: true }],
        { w: 256, h: 256, bg: '#141920', align: 'center', y: 146 }),
      roughness: 0.5, transparent: true,
    }), 0, 0, 20.5);
    g.add(logo);
    // anello ritenzione + 4 viti blocco AIO
    var retRing = new T.THREE.Mesh(new T.THREE.TorusGeometry(37, 3.4, 10, 48), MAT.aluDark);
    retRing.position.z = -8; g.add(retRing);
    [[-30, -30], [30, -30], [-30, 30], [30, 30]].forEach(function (c) {
      var ms2 = screw(c[0], c[1], -4, 4.2); ms2.name = 'cooler-screw'; g.add(ms2);
    });
    // raccordi tubi
    [-14, 14].forEach(function (xx) {
      var fit = cyl(7, 7, 20, MAT.aluDark, xx, 32, 2, 18);
      g.add(fit);
    });
    return g;
  }
  function makeRadiator(cooler, maxLen, direction) {
    var len = Math.max(140, Math.min(450, (cooler.radiator || 240) + 30, maxLen || 450));
    var g = new T.THREE.Group();
    g.name = 'radiator';
    // n. ventole dalla taglia radiatore (il campo fans del catalogo e' inaffidabile:
    // es. 360 con fans=2); 280/420 = ventole da 140
    var nf = Math.max(1, Math.min(3, Math.round((cooler.radiator || 240) / 120)));
    var fs = Math.min(140, (len - 40) / nf - 4);
    var depth = Math.max(122, fs + 6);
    var finTex = canvasTex(512, 128, function (x, w, h) {
      x.fillStyle = '#161b23'; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(160,175,190,.55)'; x.lineWidth = 1.4;
      for (var i = 0; i < w; i += 5) { x.beginPath(); x.moveTo(i, 4); x.lineTo(i + 8, h - 4); x.stroke(); }
    });
    finTex.wrapS = T.THREE.RepeatWrapping; finTex.repeat.x = len / 130;
    g.add(box(len, 28, depth, mat(0xffffff, 0.45, 0.8, { map: finTex }), 0, 0, 0, true));
    [-1, 1].forEach(function (sgn) {
      g.add(box(16, 28, depth + 4, MAT.blackMetal, sgn * (len / 2 - 6), 0, 0, true));
    });
    for (var f = 0; f < nf; f++) {
      var fan = makeFan(fs, { rpm: 1900, rgbOffset: 0.22 + f * 0.07, name: 'radiator-fan' });
      // exhaust (default top): faccia/sticker in alto contro il radiatore, pale visibili da sotto;
      // intake: faccia in giu', soffia dentro il case
      fan.rotation.x = direction === 'intake' ? Math.PI / 2 : -Math.PI / 2;
      fan.position.set(-len / 2 + 20 + (f + 0.5) * ((len - 40) / nf), -27, 0);
      g.add(fan);
    }
    g.userData.len = len;
    g.userData.fanSize = fs;
    return g;
  }

  // ---------- case / psu / storage ----------
  function formDims(form, kase) {
    var base;
    switch (form) {
      case 'EEB': base = { L: 560, H: 560, W: 260, bw: 330, bh: 305 }; break;
      case 'CEB': base = { L: 530, H: 530, W: 245, bw: 267, bh: 305 }; break;
      case 'E-ATX': base = { L: 530, H: 530, W: 245, bw: 330, bh: 305 }; break;
      case 'mATX': base = { L: 440, H: 440, W: 215, bw: 244, bh: 244 }; break;
      case 'ITX': base = { L: 390, H: 390, W: 205, bw: 170, bh: 170 }; break;
      default: base = { L: 475, H: 485, W: 222, bw: 244, bh: 305 }; // ATX
    }
    if (kase && kase.dims) { // dimensioni reali dichiarate in catalogo (es. WARTHOG)
      base.L = kase.dims.L || base.L; base.H = kase.dims.H || base.H; base.W = kase.dims.W || base.W;
    } else if (kase && kase.maxGpu) {
      // proporzioni dal modello: profondita' da GPU max, larghezza da cooler max
      // (P300A: 360+115=475, 160+62=222 = misure di partenza, invariato)
      base.L = Math.max(base.L - 45, Math.min(base.L + 70, kase.maxGpu + 115));
      if (kase.maxCooler) base.W = Math.max(195, Math.min(300, kase.maxCooler + 62));
    }
    return base;
  }
  // Stile reale per modello/famiglia: non sempre lo stesso Phanteks nero.
  // front: mesh|solid|glass|wood|open ; side: glass|solid|mesh ;
  // top: mesh (inserto con cornice) | solid | vent (piccola griglia)
  function caseStyle(kase) {
    var name = String((kase && kase.name) || '');
    var n = name.toLowerCase();
    var st = { color: 0x14181f, front: (kase && kase.grilles && kase.grilles.front) ? 'mesh' : 'solid',
      side: 'glass', top: (kase && kase.grilles && kase.grilles.top) ? 'mesh' : 'solid',
      handles: false, shroud: true, wood: false };
    if (/white|bianco/.test(n)) st.color = 0xe8edf2;
    if (/olive drab/.test(n)) st.color = 0x556b2f;
    if (/charcoal/.test(n)) st.color = 0x23272e;
    // acquario doppia vetrata: fronte vetro, niente mesh frontale
    if (/o11|h9 flow|y60|y70|nv5|nv7|nv9|view 71|view 37|tower (200|300|500)|gt502|king 95|sky two|c5 argb|c8|panorama|pano|xt view|rev300|divider|crystal 570x|6500x|3500x|vision/.test(n)) {
      st.front = 'glass'; st.shroud = false;
    }
    if (/north|terra/.test(n)) { st.front = 'wood'; st.wood = true; }
    if (/core p3|core p8|paean|h frame|alice/.test(n)) { st.front = 'open'; st.side = 'glass'; st.top = 'open'; }
    // silenziosi: pannello laterale pieno, top chiuso (buchi solo se reali)
    if (/define|pure base (500|600)(?!dx|fx)|silent base|silencio|quietude|pop silent|carbide 275q|macube|suppressor|vampiric/.test(n)) {
      st.side = 'solid'; st.top = 'solid'; if (st.front === 'mesh' && /define|pure base|silencio/.test(n)) st.front = 'solid';
    }
    if (/h510(?! flow)|h500|h700|h710|s340/.test(n)) st.top = 'vent'; // una sola ventola top
    if (/meshlicious|meshroom/.test(n)) { st.side = 'mesh'; st.front = 'mesh'; }
    if (/rm600|rackmount/.test(n)) { st.side = 'solid'; st.top = 'solid'; }
    if (/node 202|ridge|ml08|rvz01|sg13|revolt 3/.test(n)) { st.side = 'solid'; st.top = 'vent'; }
    if (/warthog|cosmos|tu150|helios|haf 700/.test(n)) st.handles = true;
    if (/warthog/.test(n)) { st.front = 'mesh'; st.top = 'mesh'; st.side = 'glass'; }
    if (CUSTOM && CUSTOM.caseColor) st.color = new T.THREE.Color(CUSTOM.caseColor).getHex();
    return st;
  }
  function regExplode(obj, dx, dy, dz) {
    S.parts.push({ obj: obj, base: obj.position.clone(), dir: new T.THREE.Vector3(dx, dy, dz) });
    return obj;
  }
  function makePSU(psu, D, shroudTop) {
    var g = new T.THREE.Group();
    var w = 165, h = 86, d = 150;
    // corpo arretrato di 14mm sul retro: la ventola sta DAVANTI alla faccia
    // posteriore del corpo, visibile attraverso l'honeycomb (prima era
    // chiusa dentro scatole solide e non si vedeva girare)
    var body = box(w - 14, h, d, MAT.blackMetal, 7, 0, 0, true);
    g.add(body);
    var rearX = -w / 2;
    // cornice posteriore attorno all'apertura ventola (86x68 a z=-22):
    // segmenti, mai un pannello pieno sopra le pale
    var rearMat = mat(0x141920, 0.62, 0.55);
    g.add(box(3, 6, d - 6, rearMat, rearX - 0.5, h / 2 - 6, 0, true));
    g.add(box(3, 6, d - 6, rearMat, rearX - 0.5, -h / 2 + 6, 0, true));
    g.add(box(3, h - 6, 7, rearMat, rearX - 0.5, 0, -d / 2 + 6.5, true));
    g.add(box(3, h - 6, 52, rearMat, rearX - 0.5, 0, 46, true));
    g.add(box(3, h - 6, 10, rearMat, rearX - 0.5, 0, -60, true));
    // fondo scuro della cavita' DIETRO la ventola
    var psuCavity = new T.THREE.Mesh(new T.THREE.CircleGeometry(34, 40), MAT.rubber);
    psuCavity.rotation.y = -Math.PI / 2;
    psuCavity.position.set(rearX + 8, 0, -22);
    g.add(psuCavity);
    // Ventola PSU moderna 120mm sulla faccia grande superiore: pale a falce,
    // mozzo con brand, anelli/griglia e rotore registrato in S.fans (gira
    // sempre da installata; in officina si vede chiaramente da smontata).
    // Il retro resta honeycomb di scarico, come negli ATX reali.
    var psuFan = makeFan(120, { style: 'gpu', thick: 18, blades: 9, rpm: 1350, rgb: false,
      hubLabel: ((psu && psu.brand) || 'PSU').slice(0, 10),
      bladeMat: mat(0x2e3642, 0.42, 0.3, { side: T.THREE.DoubleSide }),
      frameMat: mat(0x151a21, 0.45, 0.55) });
    psuFan.name = 'psu-top-fan-120';
    psuFan.rotation.x = -Math.PI / 2; // faccia +Y, aspira dal basso e scarica dal retro
    psuFan.position.set(2, h / 2 + 1, 0);
    g.add(psuFan);
    [58, 46, 34].forEach(function (rr) {
      var grilleRing = new T.THREE.Mesh(new T.THREE.TorusGeometry(rr, 1.15, 6, 64), MAT.aluDark);
      grilleRing.rotation.x = Math.PI / 2;
      grilleRing.position.set(2, h / 2 + 10.5, 0);
      grilleRing.name = 'psu-fan-grille-ring';
      g.add(grilleRing);
    });
    for (var gs = 0; gs < 8; gs++) {
      var ga = gs * Math.PI / 4;
      var spoke = box(112, 1.6, 2.2, MAT.aluDark, 2, h / 2 + 10.5, 0);
      spoke.rotation.y = ga; spoke.name = 'psu-fan-grille-spoke'; g.add(spoke);
    }
    g.userData.psuFanSize = 120;
    var honey = hexGrillePanel(86, 68, 'psu-honeycomb');
    honey.rotation.y = -Math.PI / 2;
    honey.position.set(rearX - 4.6, 0, -22);
    g.add(honey);
    // presa C14: housing, recess, 3 pin
    g.add(box(10, 30, 24, MAT.darkPlastic, rearX - 3, 17, 52, true));
    g.add(box(3, 23, 17, MAT.rubber, rearX - 8.4, 17, 52, true));
    [[0, 5], [-6, -3.5], [6, -3.5]].forEach(function (pin) {
      g.add(box(4, 2.2, 5.5, MAT.alu, rearX - 9.4, 17 + pin[0], 52 + pin[1]));
    });
    var acLabel = plane(34, 13, new T.THREE.MeshStandardMaterial({
      map: textTex([{ text: 'AC INPUT 100-240V', size: 34, bold: true, color: '#c8d2dc' }],
        { w: 512, h: 128, bg: '#141920', align: 'center', y: 80 }),
      roughness: 0.6,
    }), rearX - 2.6, 36, 52);
    acLabel.rotation.y = -Math.PI / 2;
    g.add(acLabel);
    // interruttore a bilanciere I/O
    var rocker = box(9, 24, 17, mat(0x1a1e24, 0.5, 0.15), rearX - 3.4, -17, 52, true);
    rocker.rotation.y = 0.1; g.add(rocker);
    var ioTex2 = plane(15, 22, new T.THREE.MeshStandardMaterial({
      map: canvasTex(128, 192, function (x, ww, hh) {
        x.fillStyle = '#1a1e24'; x.fillRect(0, 0, ww, hh);
        x.fillStyle = '#e8edf2'; x.font = '800 62px system-ui, sans-serif'; x.textAlign = 'center';
        x.fillText('I', ww / 2, 62); x.fillText('O', ww / 2, hh - 34);
        x.fillStyle = '#d92323'; x.fillRect(18, 8, ww - 36, 7);
      }), roughness: 0.55,
    }), rearX - 8.2, -17, 52);
    ioTex2.rotation.y = -Math.PI / 2;
    g.add(ioTex2);
    // viti retro PSU
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      var ps = screw(0, 0, 0, 3.4);
      ps.rotation.set(0, Math.PI / 2, 0);
      ps.position.set(rearX - 2.6, c[1] * (h / 2 - 9), c[0] * (d / 2 - 10));
      g.add(ps);
    });
    // etichetta laterale (visibile dalla finestra dello shroud)
    var label = plane(w - 18, h - 16, new T.THREE.MeshStandardMaterial({
      map: textTex([
        { text: (psu.name || 'PSU').toUpperCase(), size: 38, bold: true, gap: 46 },
        { text: (psu.watts || '') + 'w · ' + (psu.efficiency || '') + ' · ' + (psu.modular || ''), size: 32, color: '#b6f09c' },
      ], { w: 768, h: 320, bg: '#141920', y: 110, accent: '#b6f09c' }),
      roughness: 0.55,
    }), 0, 0, d / 2 + 1);
    g.add(label);
    // connettori modulari sul fronte
    for (var c = 0; c < 6; c++) {
      g.add(box(4, 16, 24, MAT.darkPlastic, w / 2 + 1, -24 + Math.floor(c / 3) * 34, -40 + (c % 3) * 36));
    }
    g.position.set(-D.L / 2 + 9 + w / 2, -D.H / 2 + h / 2 + 8, -D.W / 2 + 18 + d / 2);
    return g;
  }
  function makeStorage(dev, kind) {
    var g = new T.THREE.Group();
    if (kind === 'nvme') {
      g.add(box(80, 22, 2.6, mat(0x14202c, 0.55, 0.3), 0, 0, 0, true));
      for (var i = 0; i < 3; i++) g.add(box(18, 16, 2.4, MAT.rubber, -26 + i * 22, 0, 2.4, true));
      var lab = plane(52, 17, new T.THREE.MeshStandardMaterial({
        map: textTex([
          { text: (dev.name || 'NVMe').slice(0, 30), size: 30, bold: true, gap: 34 },
          { text: (dev.capacity || '') + 'gb · ' + (dev.read || '') + '/' + (dev.write || '') + ' mb/s', size: 26, color: '#9aa7b4' },
        ], { w: 640, h: 160, bg: '#101820', y: 56, accent: '#22d3ee' }),
        roughness: 0.5,
      }), 6, 0, 3.8);
      g.add(lab);
      g.add(box(10, 22, 2, MAT.gold, -43, 0, 0));
      g.add(screw(42, 0, 3, 3));
    } else if (kind === 'hdd') {
      g.add(box(147, 26, 102, MAT.aluDark, 0, 0, 0, true));
      var top = plane(128, 84, new T.THREE.MeshStandardMaterial({
        map: textTex([
          { text: (dev.name || 'HDD').slice(0, 28), size: 36, bold: true, gap: 44 },
          { text: (dev.capacity || '') + 'gb · 3.5"', size: 32, color: '#9aa7b4' },
        ], { w: 768, h: 448, bg: '#1a2029', y: 120, accent: '#f59e0b' }),
        roughness: 0.5, metalness: 0.5,
      }), 0, 13.4, 0);
      top.rotation.x = -Math.PI / 2; g.add(top);
      var motor = cyl(30, 30, 4, MAT.alu, -30, 13, 0, 36); g.add(motor);
    } else { // sata-ssd 2.5"
      g.add(box(100, 7, 70, MAT.blackMetal, 0, 0, 0, true));
      var top2 = plane(90, 60, new T.THREE.MeshStandardMaterial({
        map: textTex([
          { text: (dev.name || 'SSD').slice(0, 26), size: 36, bold: true, gap: 44 },
          { text: (dev.capacity || '') + 'gb · sata 2.5"', size: 30, color: '#9aa7b4' },
        ], { w: 640, h: 400, bg: '#141920', y: 130, accent: '#22d3ee' }),
        roughness: 0.5,
      }), 0, 3.9, 0);
      top2.rotation.x = -Math.PI / 2; g.add(top2);
    }
    return g;
  }

  function makeCase(kase, D, shroudTop, boardRight, anchors) {
    anchors = anchors || {};
    var g = new T.THREE.Group();
    var grilles = (kase && kase.grilles) || {};
    var style = caseStyle(kase);
    g.userData.caseStyle = style;
    var frame = mat(style.color, 0.42, 0.7);
    // vassoio scheda madre + pannello lato cavi: un unico gruppo che in exploded
    // arretra piu' della scheda madre (mai attraversamenti tray/mobo).
    // Griglia SIDE solo se kase.grilles.side: colonna mesh sul tray + pannello esterno
    // in corrispondenza delle ventole side; altrimenti tray e pannello pieni.
    var sideAsm = new T.THREE.Group();
    sideAsm.name = 'case-side';
    var trayMat = mat(0x181e27, 0.6, 0.5);
    var colX = D.L / 2 - 104, colW = 132, colH = D.H - 90;
    if (grilles.side) {
      var trayW = (colX - colW / 2) - (-D.L / 2 + 12);
      sideAsm.add(box(trayW, D.H - 24, 4, trayMat, -D.L / 2 + 12 + trayW / 2, 0, -D.W / 2 + 20));
      var panelW = (colX - colW / 2) - (-D.L / 2 + 5);
      sideAsm.add(box(panelW, D.H - 10, 4, frame, -D.L / 2 + 5 + panelW / 2, 0, -D.W / 2 + 2, true));
      [1, -1].forEach(function (sgn) {
        sideAsm.add(box(colW, 45, 4, trayMat, colX, sgn * (D.H / 2 - 34), -D.W / 2 + 20));
        sideAsm.add(box(colW, 45, 4, frame, colX, sgn * (D.H / 2 - 27), -D.W / 2 + 2, true));
      });
      var sm1 = meshPanel(colW, colH, 3, 'grille-side');
      sm1.position.set(colX, 0, -D.W / 2 + 20); sideAsm.add(sm1);
      var sm2 = meshPanel(colW, colH, 3, 'grille-side');
      sm2.position.set(colX, 0, -D.W / 2 + 2); sideAsm.add(sm2);
      // striscia piena oltre la colonna, verso il frontale
      var tailW = (D.L / 2 - 5) - (colX + colW / 2);
      if (tailW > 4) {
        sideAsm.add(box(tailW, D.H - 24, 4, trayMat, colX + colW / 2 + tailW / 2, 0, -D.W / 2 + 20));
        sideAsm.add(box(tailW, D.H - 10, 4, frame, colX + colW / 2 + tailW / 2, 0, -D.W / 2 + 2, true));
      }
    } else {
      sideAsm.add(box(D.L - 24, D.H - 24, 4, trayMat, 0, 0, -D.W / 2 + 20));
      sideAsm.add(box(D.L - 10, D.H - 10, 4, frame, 0, 0, -D.W / 2 + 2, true));
    }
    // passacavi gomma sul tray (non sopra la colonna mesh side)
    for (var i = 0; i < 3; i++) {
      if (grilles.side && boardRight + 34 > colX - colW / 2 - 20) break;
      sideAsm.add(box(26, 74, 6, MAT.rubber, boardRight + 34, D.H / 2 - 110 - i * 110, -D.W / 2 + 24, true));
    }
    sideAsm.add(box(120, 24, 6, MAT.rubber, boardRight - 40, shroudTop + 16, -D.W / 2 + 24, true));
    g.add(regExplode(sideAsm, 0, 0, -150));
    // telaio perimetrale (montanti)
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      g.add(box(14, D.H, 14, frame, c[0] * (D.L / 2 - 7), 0, c[1] * (D.W / 2 - 7)));
    });
    [[-1], [1]].forEach(function (c) {
      g.add(box(D.L, 14, 14, frame, 0, c[0] * (D.H / 2 - 7), D.W / 2 - 7));
      g.add(box(D.L, 14, 14, frame, 0, c[0] * (D.H / 2 - 7), -D.W / 2 + 7));
    });
    // --- frontale secondo il modello reale: mesh / pieno / vetro / legno ---
    var front = new T.THREE.Group();
    var modelLabel = ((kase && kase.name) || '').replace(new RegExp('^' + ((kase && kase.brand) || '') + '\\s*', 'i'), '');
    if (style.front === 'mesh') {
      var fm = meshPanel(D.W - 22, D.H - 22, 5, 'grille-front');
      fm.rotation.y = Math.PI / 2;
      front.add(fm);
      front.add(box(5, D.H - 14, 10, frame, 0, 0, D.W / 2 - 12));
      front.add(box(5, D.H - 14, 10, frame, 0, 0, -D.W / 2 + 12));
    } else if (style.front === 'glass') {
      var fg = new T.THREE.Mesh(new T.RoundedBoxGeometry(4, D.H - 20, D.W - 20, 2, 3),
        new T.THREE.MeshPhysicalMaterial({ color: 0x5f7484, roughness: 0.05, metalness: 0, transparent: true,
          opacity: 0.16, clearcoat: 1, envMapIntensity: 1.35, depthWrite: false, side: T.THREE.DoubleSide }));
      fg.name = 'front-glass'; fg.renderOrder = 19; front.add(fg);
      front.add(box(6, 12, D.W - 14, frame, 0, D.H / 2 - 13, 0));
      front.add(box(6, 12, D.W - 14, frame, 0, -D.H / 2 + 13, 0));
    } else if (style.front === 'wood') {
      front.add(box(5, D.H - 18, D.W - 18, mat(0x10151c, 0.7, 0.3), -2, 0, 0, true));
      for (var wi = 0; wi < 9; wi++) {
        front.add(box(6, D.H - 44, 13, mat(wi % 2 ? 0x8a6844 : 0x9c7850, 0.72, 0.05),
          2, 0, -D.W / 2 + 30 + wi * ((D.W - 60) / 8), true));
      }
    } else if (style.front === 'open') {
      front.add(box(8, 16, D.W - 16, frame, 0, -D.H / 2 + 18, 0, true));
      front.add(box(8, 16, D.W - 16, frame, 0, D.H / 2 - 18, 0, true));
    } else {
      front.add(box(6, D.H - 18, D.W - 18, mat(style.color, 0.34, 0.65), 0, 0, 0, true));
      front.add(box(3, D.H - 120, 5, rgbMat(0.05, 2.2, 'logo'), 4, 10, D.W / 2 - 34));
    }
    if (style.front !== 'open') {
      var flogo = plane(150, 42, new T.THREE.MeshStandardMaterial({
        map: textTex([
          { text: ((kase && kase.brand) || '').toUpperCase(), size: 46, bold: true, color: '#e8edf2', gap: 44 },
          { text: modelLabel, size: 34, color: '#9aa7b4' },
        ], { w: 640, h: 160, bg: 'rgba(0,0,0,0)', align: 'center', y: 62 }),
        transparent: true, roughness: 0.5,
      }), 5, -D.H / 2 + 58, 0);
      flogo.rotation.y = Math.PI / 2;
      flogo.name = 'case-front-logo';
      front.add(flogo);
    }
    if (style.handles) { // maniglie vere (WARTHOG/Cosmos/TU150): archi sopra il top
      [-D.L / 4, D.L / 4].forEach(function (hx) {
        var handle = new T.THREE.Mesh(new T.THREE.TorusGeometry(52, 7, 10, 28, Math.PI), frame);
        handle.rotation.y = Math.PI / 2;
        handle.position.set(hx, D.H / 2 - 2, 0);
        handle.name = 'case-handle';
        g.add(handle);
        g.add(box(16, 14, 20, frame, hx, D.H / 2 - 4, -52, true));
        g.add(box(16, 14, 20, frame, hx, D.H / 2 - 4, 52, true));
      });
    }
    front.position.set(D.L / 2 - 3, 0, 0);
    g.add(regExplode(front, 170, 0, 0));
    // --- top: pannello intero con cornice; griglia solo se il modello la ha.
    // Prima c'era solo la mesh spostata: restava un buco enorme sopra. ---
    var top = new T.THREE.Group();
    if (style.top === 'open') {
      top.add(box(90, 6, 44, MAT.darkPlastic, D.L / 2 - 80, 3, 0, true));
    } else {
      top.add(box(D.L - 14, 5, D.W - 14, frame, 0, 0, 0, true)); // cornice/pannello pieno
      if (style.top === 'mesh') {
        var tm = meshPanel(D.L - 190, D.W - 64, 4, 'grille-top');
        tm.rotation.x = Math.PI / 2;
        tm.position.set(-42, 3.2, 0);
        top.add(tm);
        // bordo rialzato attorno alla griglia: si legge come inserto, non buco
        top.add(box(D.L - 182, 3, 6, frame, -42, 3, (D.W - 64) / 2 + 3));
        top.add(box(D.L - 182, 3, 6, frame, -42, 3, -(D.W - 64) / 2 - 3));
        top.add(box(6, 3, D.W - 58, frame, -42 + (D.L - 190) / 2 + 3, 3, 0));
        top.add(box(6, 3, D.W - 58, frame, -42 - (D.L - 190) / 2 - 3, 3, 0));
      } else if (style.top === 'vent') {
        var tv = meshPanel(128, 128, 4, 'grille-top-vent');
        tv.rotation.x = Math.PI / 2;
        tv.position.set(-D.L / 2 + 120, 3.2, 0);
        top.add(tv);
      }
      // cluster IO superiore frontale, sulla parte piena davanti alla griglia
      top.add(box(90, 6, 44, MAT.darkPlastic, D.L / 2 - 80, 3, 0, true));
      var pwr = cyl(9, 9, 5, MAT.aluDark, D.L / 2 - 108, 6, 0, 24); top.add(pwr);
      var pwrRing = new T.THREE.Mesh(new T.THREE.TorusGeometry(10, 1.8, 8, 32), rgbMat(0.1, 2, 'logo'));
      pwrRing.rotation.x = Math.PI / 2; pwrRing.position.set(D.L / 2 - 108, 7, 0); top.add(pwrRing);
      [-16, 8].forEach(function (dz) { top.add(box(16, 5, 8, MAT.rubber, D.L / 2 - 66, 6, dz)); });
      top.add(cyl(5, 5, 5, MAT.rubber, D.L / 2 - 44, 6, 0, 18));
    }
    top.position.set(0, D.H / 2 - 3, 0);
    g.add(regExplode(top, 0, 150, 0));
    // --- posteriore realistico: pannello nero opaco con FORI VERI ---
    // Shape con aperture (I/O, ventola, slot PCIe, vent laterale, PSU):
    // niente pannello piatto ciano, niente cerchi disegnati. Dietro i fori
    // si vedono I/O shield, ventola, bracket GPU e retro PSU veri.
    var rear = new T.THREE.Group();
    rear.name = 'case-rear';
    var rearMat = CUSTOM.caseColor
      ? mat(new T.THREE.Color(CUSTOM.caseColor).getHex(), 0.78, 0.28)
      : mat(0x0c0f13, 0.8, 0.26);
    rearMat.envMapIntensity = 0.28; // opaco: niente riflessi ciano da studio
    var ioY = anchors.ioY != null ? anchors.ioY : D.H / 2 - 102;
    var ioZ = -D.W / 2 + 50;
    var fanSizeR = anchors.rearFanSize || 120;
    var fanR = fanSizeR / 2 - 3;
    var fanZ = anchors.rearFanZ != null ? anchors.rearFanZ : D.W / 2 - 84;
    fanZ = Math.max(fanZ, ioZ + 24 + fanR + 2);          // mai sopra l'I/O shield
    fanZ = Math.min(fanZ, D.W / 2 - fanR - 10);
    var fanCenters = (anchors.rearFanCenters && anchors.rearFanCenters.length)
      ? anchors.rearFanCenters
      : [anchors.rearFanY != null ? anchors.rearFanY : D.H / 2 - 105];
    var slotY = anchors.slotY != null ? anchors.slotY : 28;
    var slotZ = anchors.slotZ != null ? anchors.slotZ : -10;
    var slotCount = kase && kase.form === 'ITX' ? 2 : kase && kase.form === 'mATX' ? 4
      : kase && (kase.form === 'E-ATX' || kase.form === 'EEB' || kase.form === 'CEB') ? 8 : 7;
    var psuTopY = -D.H / 2 + 97;
    while (slotCount > 1 && slotY + 20 - (slotCount * 21 + 8) < psuTopY + 10) slotCount--;
    var slotTop = slotY + 20, slotH = slotCount * 21 + 8;
    var ventZ = slotZ + 82, ventW = 34;
    var hasVent = ventZ + ventW / 2 < D.W / 2 - 12;
    // forma pannello (coordinate shape: x = Z case, y = Y case)
    var pw = D.W - 18, ph = D.H - 18, pr = 9;
    var shape = new T.THREE.Shape();
    shape.moveTo(-pw / 2 + pr, -ph / 2);
    shape.lineTo(pw / 2 - pr, -ph / 2); shape.quadraticCurveTo(pw / 2, -ph / 2, pw / 2, -ph / 2 + pr);
    shape.lineTo(pw / 2, ph / 2 - pr); shape.quadraticCurveTo(pw / 2, ph / 2, pw / 2 - pr, ph / 2);
    shape.lineTo(-pw / 2 + pr, ph / 2); shape.quadraticCurveTo(-pw / 2, ph / 2, -pw / 2, ph / 2 - pr);
    shape.lineTo(-pw / 2, -ph / 2 + pr); shape.quadraticCurveTo(-pw / 2, -ph / 2, -pw / 2 + pr, -ph / 2);
    function rectHole(cz, cy, w, h) {
      var p = new T.THREE.Path();
      p.moveTo(cz - w / 2, cy - h / 2); p.lineTo(cz + w / 2, cy - h / 2);
      p.lineTo(cz + w / 2, cy + h / 2); p.lineTo(cz - w / 2, cy + h / 2);
      p.closePath(); shape.holes.push(p);
    }
    rectHole(ioZ, ioY, 48, 122);                                   // I/O shield
    if (grilles.rear) fanCenters.forEach(function (cy) {           // foro ventola vero
      var p = new T.THREE.Path();
      p.absarc(fanZ, cy, fanR, 0, Math.PI * 2, true);
      shape.holes.push(p);
    });
    rectHole(slotZ, slotTop - slotH / 2, 124, slotH);              // slot PCIe
    if (hasVent) rectHole(ventZ, slotTop - slotH / 2, ventW, slotH); // vent laterale
    rectHole(-D.W / 2 + 93, -D.H / 2 + 51, 156, 92);               // PSU
    var panelGeo = new T.THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false, curveSegments: 56 });
    var panel = new T.THREE.Mesh(panelGeo, rearMat);
    panel.rotation.y = -Math.PI / 2; // shape X -> Z, estrusione -> -X (fuori)
    panel.position.x = 2;
    panel.castShadow = panel.receiveShadow = true;
    panel.name = 'rear-panel-with-holes';
    rear.add(panel);
    rear.userData.holes = {
      io: { y: ioY, z: ioZ }, fan: { centers: fanCenters, z: fanZ, r: fanR },
      slots: { top: slotTop, z: slotZ, count: slotCount }, psu: { y: -D.H / 2 + 51, z: -D.W / 2 + 93 },
    };
    // cornici/garnizioni attorno alle aperture rettangolari
    function apertureFrame(cz, cy, w, h) {
      var fm = mat(0x171c23, 0.66, 0.45);
      rear.add(box(2.4, 3.2, w + 5, fm, -1.4, cy + h / 2 + 1, cz));
      rear.add(box(2.4, 3.2, w + 5, fm, -1.4, cy - h / 2 - 1, cz));
      rear.add(box(2.4, h + 5, 3.2, fm, -1.4, cy, cz - w / 2 - 1));
      rear.add(box(2.4, h + 5, 3.2, fm, -1.4, cy, cz + w / 2 + 1));
    }
    apertureFrame(ioZ, ioY, 48, 122);
    apertureFrame(slotZ, slotTop - slotH / 2, 124, slotH);
    apertureFrame(-D.W / 2 + 93, -D.H / 2 + 51, 156, 92);
    // griglia ventola posteriore: esagonale traforata + anelli + raggi,
    // ventola vera visibile dietro; l'exhaust esce da questo foro
    if (grilles.rear) fanCenters.forEach(function (cy) {
      var grille = new T.THREE.Mesh(new T.THREE.CircleGeometry(fanR, 56),
        new T.THREE.MeshStandardMaterial({
          map: (function () { var t = hexGrilleTex().clone(); t.needsUpdate = true; t.repeat.set(1.15, 1.15); return t; })(),
          transparent: true, alphaTest: 0.32, side: T.THREE.DoubleSide,
          roughness: 0.58, metalness: 0.62,
        }));
      grille.rotation.y = -Math.PI / 2;
      grille.position.set(-1.6, cy, fanZ);
      grille.name = 'grille-rear-hex';
      rear.add(grille);
      [1, 0.86, 0.62, 0.36].forEach(function (k) {
        var ring = new T.THREE.Mesh(new T.THREE.TorusGeometry(fanR * k, k === 1 ? 2.6 : 1.5, 8, 64),
          mat(0x232a33, 0.55, 0.65));
        ring.rotation.y = Math.PI / 2;
        ring.position.set(-2.2, cy, fanZ);
        ring.name = 'grille-rear-ring';
        rear.add(ring);
      });
      for (var sp = 0; sp < 8; sp++) {
        var spoke = box(1.7, fanR * 2 - 4, 1.7, mat(0x232a33, 0.55, 0.65), -2.2, cy, fanZ);
        spoke.rotation.x = sp * Math.PI / 8;
        rear.add(spoke);
      }
      var hub = cyl(11, 11, 3.4, MAT.darkPlastic, -2.4, cy, fanZ, 28);
      hub.rotation.z = Math.PI / 2; rear.add(hub);
      // viti ventola ai 4 angoli del foro
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
        var fs = screw(0, 0, 0, 3.1);
        fs.rotation.set(0, Math.PI / 2, 0);
        fs.position.set(-2.6, cy + c[1] * (fanR + 6), fanZ + c[0] * (fanR + 6));
        rear.add(fs);
      });
    });
    // cover slot PCIe forate (solo slot liberi: quelli occupati dalla GPU
    // mostrano il bracket vero con le sue uscite)
    var occupied = Math.max(0, Math.min(slotCount, anchors.gpuSlotsOccupied || 0));
    for (var sl = occupied; sl < slotCount; sl++) {
      var coverY = slotTop - 13 - sl * 21;
      var cover = new T.THREE.Group(); cover.name = 'pcie-slot-cover';
      cover.add(box(2.4, 17, 118, mat(0x1d232c, 0.52, 0.78), 0, 0, 0, true));
      var perf = hexGrillePanel(108, 12, 'pcie-cover-perforated');
      perf.rotation.y = -Math.PI / 2;
      perf.position.x = -1.7;
      cover.add(perf);
      cover.add(box(2.6, 17, 9, mat(0x2a313b, 0.5, 0.8), 0, 0, 55)); // linguetta vite
      var cs = screw(0, 0, 0, 3);
      cs.rotation.set(0, Math.PI / 2, 0);
      cs.position.set(-2.2, 0, 55);
      cover.add(cs);
      cover.position.set(0.6, coverY, slotZ);
      rear.add(cover);
    }
    // vent laterale esagonale accanto agli slot (dove il case lo prevede)
    if (hasVent) {
      var vent = hexGrillePanel(ventW, slotH, 'grille-rear-side-vent');
      vent.rotation.y = -Math.PI / 2;
      vent.position.set(-1.4, slotTop - slotH / 2, ventZ);
      rear.add(vent);
    }
    // thumbscrew pannelli laterali (vetro e lato cavi) + viti angoli
    [-1, 1].forEach(function (sz) {
      [-1, 1].forEach(function (sy) {
        var ts = thumbscrew(7.5, 9);
        ts.position.set(-5.5, sy * (D.H / 2 - 42), sz * (D.W / 2 - 15));
        rear.add(ts);
      });
    });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      var cs2 = screw(0, 0, 0, 3.2);
      cs2.rotation.set(0, Math.PI / 2, 0);
      cs2.position.set(-1.8, c[1] * (D.H / 2 - 18), c[0] * (D.W / 2 - 18));
      rear.add(cs2);
    });
    rear.position.set(-D.L / 2 + 3, 0, 0);
    g.add(regExplode(rear, -170, 0, 0));
    // --- fondo + piedini (+ mesh bottom se reale) ---
    var bottom = new T.THREE.Group();
    bottom.add(box(D.L - 18, 5, D.W - 18, frame, 0, 0, 0, true));
    if (grilles.bottom) {
      var bm = meshPanel(190, 150, 3, 'grille-bottom');
      bm.rotation.x = Math.PI / 2;
      bm.position.set(-D.L / 2 + 120, -3, -10);
      bottom.add(bm);
    }
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      var foot = new T.THREE.Group(); foot.name = 'case-foot';
      foot.add(box(58, 13, 36, mat(0x141920, 0.6, 0.35), 0, 0, 0, true));
      foot.add(box(50, 5, 29, MAT.rubber, 0, -8.5, 0, true)); // pad antiscivolo
      foot.position.set(c[0] * (D.L / 2 - 58), -9, c[1] * (D.W / 2 - 40));
      bottom.add(foot);
    });
    bottom.position.set(0, -D.H / 2 + 3, 0);
    g.add(regExplode(bottom, 0, -110, 0));
    // --- pannello vetro temperato ---
    var glass = new T.THREE.Group();
    glass.name = 'case-glass';
    if (style.side === 'solid') {
      var sp = box(D.L - 22, D.H - 22, 4, frame, 0, 0, 0, true);
      sp.name = 'side-panel-solid'; glass.add(sp);
      var slog = plane(210, 46, new T.THREE.MeshStandardMaterial({
        map: textTex([{ text: ((kase && kase.brand) || '').toUpperCase(), size: 52, bold: true, color: '#c8d2dc' }],
          { w: 768, h: 160, bg: 'rgba(0,0,0,0)', align: 'center', y: 100 }),
        transparent: true, roughness: 0.5 }), 0, -D.H / 2 + 64, 3);
      glass.add(slog);
    } else if (style.side === 'mesh') {
      var smp = meshPanel(D.L - 30, D.H - 30, 3, 'grille-side-panel');
      glass.add(smp);
    } else {
      var pane = new T.THREE.Mesh(
        new T.RoundedBoxGeometry(D.L - 22, D.H - 22, 4, 2, 3),
        new T.THREE.MeshPhysicalMaterial({
          color: 0x5f7484, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.16,
          clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.35, depthWrite: false, side: T.THREE.DoubleSide,
        }));
      pane.renderOrder = 20;
      glass.add(pane);
    }
    // cornice vetro + viti a brugola
    [[0, D.H / 2 - 16, D.L - 22, 12], [0, -D.H / 2 + 16, D.L - 22, 12]].forEach(function (b) {
      glass.add(box(b[2], b[3], 6, frame, b[0], b[1], 0));
    });
    [[-D.L / 2 + 16, 0], [D.L / 2 - 16, 0]].forEach(function (b) {
      glass.add(box(12, D.H - 22, 6, frame, b[0], b[1], 0));
    });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      glass.add(screw(c[0] * (D.L / 2 - 30), c[1] * (D.H / 2 - 30), 5, 5));
    });
    glass.position.set(0, 0, D.W / 2 - 2);
    g.add(regExplode(glass, 0, 0, 380));
    // --- shroud PSU con finestra etichetta ---
    var shroud = new T.THREE.Group();
    var shTopY = shroudTop;
    shroud.add(box(D.L - 66, 5, D.W - 52, mat(0x1a2029, 0.45, 0.6), -18, shTopY, 14, true));
    var faceZ = D.W / 2 - 16;
    var winX0 = -D.L / 2 + 26, winX1 = -D.L / 2 + 196;
    var faceH = shTopY - (-D.H / 2 + 10);
    var faceCy = (shTopY + (-D.H / 2 + 10)) / 2;
    // faccia frontale shroud in segmenti attorno alla finestra
    shroud.add(box(winX0 - (-D.L / 2 + 14), faceH, 5, MAT.blackMetal, (-D.L / 2 + 14 + winX0) / 2, faceCy, faceZ));
    shroud.add(box((D.L / 2 - 14) - winX1, faceH, 5, MAT.blackMetal, (winX1 + D.L / 2 - 14) / 2, faceCy, faceZ));
    shroud.add(box(winX1 - winX0, 12, 5, MAT.blackMetal, (winX0 + winX1) / 2, shTopY - 6, faceZ));
    shroud.add(box(winX1 - winX0, 10, 5, MAT.blackMetal, (winX0 + winX1) / 2, -D.H / 2 + 15, faceZ));
    var shLogo = plane(190, 44, new T.THREE.MeshStandardMaterial({
      map: textTex([{ text: (((kase && kase.brand) || '') + ' ' + modelLabel).trim().toUpperCase(), size: 44, bold: true, color: '#c8d2dc' }],
        { w: 900, h: 160, bg: '#141920', y: 100, align: 'center' }),
      roughness: 0.5, metalness: 0.5,
    }), (winX1 + D.L / 2 - 14) / 2, faceCy + 8, faceZ + 3);
    shroud.add(shLogo);
    shroud.add(box(150, 3.2, 3.2, rgbMat(0.45, 2, 'logo'), (winX1 + D.L / 2 - 14) / 2, faceCy - 26, faceZ + 3));
    g.add(regExplode(shroud, 0, 0, 300)); // avanti col vetro, in armonia
    return g;
  }

  // ---------- CPU rimovibile (officina): substrato, IHS inciso, contatti veri ----------
  function makeCPU(cpu, mobo) {
    var g = new T.THREE.Group();
    g.name = 'cpu';
    var socket = String((cpu && cpu.socket) || (mobo && mobo.socket) || '');
    var amd = /AM[345]|FM2|sTR|TR4/i.test(socket);
    var threadripper = /sTR|TR4/i.test(socket);
    var xeon = /LGA4677|LGA3647|LGA2066/i.test(socket) || /Xeon/i.test((cpu && cpu.name) || '');
    var pkg = cpuPackageDims(socket); // mm reali package: TR/Xeon rettangolari grandi
    var pcbCol = amd ? (/AM5/i.test(socket) ? 0x10251c : 0x14532d) : (/LGA1700|LGA1851/i.test(socket) ? 0x123a5c : 0x14532d);
    g.add(box(pkg.w, pkg.h, 2.2, mat(pcbCol, 0.55, 0.2), 0, 0, 0, true)); // substrato
    // IHS nichelato con incisione modello/socket
    var ihsTex = canvasTex(512, 512, function (x, w, h) {
      var gr = x.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#c9d1d9'); gr.addColorStop(0.5, '#9aa5b1'); gr.addColorStop(1, '#b7c0c9');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(70,80,92,.65)'; x.lineWidth = 6; x.strokeRect(26, 26, w - 52, h - 52);
      x.fillStyle = 'rgba(52,60,70,.92)'; x.textAlign = 'center';
      x.font = '800 54px system-ui, sans-serif';
      var nm = String((cpu && cpu.name) || 'CPU').replace(/^(Intel|AMD)\s+/i, '');
      x.fillText(nm, w / 2, h / 2 - 28, w - 90);
      x.font = '600 40px system-ui, sans-serif'; x.fillStyle = 'rgba(70,80,92,.9)';
      x.fillText(socket + ((cpu && cpu.cores) ? ' · ' + cpu.cores + 'C/' + (cpu.threads || cpu.cores) + 'T' : ''), w / 2, h / 2 + 34);
      x.fillText((amd ? 'AMD' : 'intel'), w / 2, 96);
      x.beginPath(); x.moveTo(40, 40); x.lineTo(86, 40); x.lineTo(40, 86); x.closePath();
      x.fillStyle = 'rgba(52,60,70,.95)'; x.fill(); // triangolo pin-1
    });
    var ihsW = threadripper || xeon ? pkg.w - 5 : /AM5/i.test(socket) ? pkg.w - 13 : pkg.w - 9;
    var ihsH = threadripper || xeon ? pkg.h - 5 : /AM5/i.test(socket) ? pkg.h - 13 : pkg.h - 9;
    var ihs = box(ihsW, ihsH, 3.4, mat(0xffffff, 0.32, 0.92, { map: ihsTex }), 0, 0, 2.6, true);
    ihs.name = threadripper ? 'cpu-ihs-threadripper' : xeon ? 'cpu-ihs-xeon' : /AM5/i.test(socket) ? 'cpu-ihs-am5-cutout' : amd ? 'cpu-ihs-amd' : 'cpu-ihs-intel';
    g.add(ihs);
    if (/AM5/i.test(socket)) { // incavi laterali AM5 con condensatori a vista
      [-1, 1].forEach(function (sgn) {
        for (var ac = 0; ac < 5; ac++) g.add(box(3.2, 2.2, 1.8, MAT.aluDark, sgn * (pkg.w / 2 - 3.6), -12 + ac * 6, 2.2));
      });
    }
    if (/LGA1700|LGA1851/i.test(socket)) { // tacche laterali package Intel rettangolare
      [-1, 1].forEach(function (sgn) { g.add(box(3.5, 9, 2.8, MAT.rubber, sgn * (pkg.w / 2 - 1.2), 0, 1.4)); });
    }
    g.userData.cpuFamily = threadripper ? 'Threadripper' : xeon ? 'Xeon' : amd ? 'AMD Ryzen/AM' : 'Intel Core/LGA';
    g.userData.cpuSocket = socket;
    // retro: LGA = pad dorati piatti; AM4 PGA = pin veri; AM5 = pad
    var pga = /AM4/i.test(socket);
    var padTex = canvasTex(512, 512, function (x, w, h) {
      x.fillStyle = '#123d24'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#d8b45a';
      var step = pga ? 17 : 13;
      for (var py = 26; py < h - 20; py += step) for (var px = 26; px < w - 20; px += step) {
        if (px > w * 0.4 && px < w * 0.6 && py > h * 0.4 && py < h * 0.6) continue;
        if (pga) { x.beginPath(); x.arc(px, py, 3.4, 0, Math.PI * 2); x.fill(); }
        else x.fillRect(px - 4, py - 4, 8, 8);
      }
      x.strokeStyle = 'rgba(232,237,242,.75)'; x.lineWidth = 5; x.strokeRect(12, 12, w - 24, h - 24);
    });
    var back = plane(pkg.w - 3, pkg.h - 3, new T.THREE.MeshStandardMaterial({ map: padTex, roughness: 0.5, metalness: 0.6 }), 0, 0, -1.25);
    back.rotation.y = Math.PI; back.name = pga ? 'cpu-pins-pga' : 'cpu-pads-lga'; g.add(back);
    if (pga) { // pin AM4 in rilievo (griglia ridotta ma reale)
      for (var gy = -6; gy <= 6; gy++) for (var gx = -6; gx <= 6; gx++) {
        if (Math.abs(gx) < 2 && Math.abs(gy) < 2) continue;
        var pin = cyl(0.32, 0.32, 3.4, MAT.gold, gx * 2.7, gy * 2.7, -2.8, 6);
        pin.rotation.x = Math.PI / 2; pin.name = 'cpu-pin'; g.add(pin);
      }
    }
    // condensatori SMD attorno all'IHS
    for (var ci = 0; ci < 12; ci++) {
      var a = ci / 12 * Math.PI * 2;
      g.add(box(2.6, 1.8, 1.4, MAT.aluDark, Math.cos(a) * (pkg.w / 2 - 4.5), Math.sin(a) * (pkg.h / 2 - 4.5), 1.6));
    }
    g.userData.cpuSize = pkg;
    return g;
  }

  // ---------- assemblaggio PC ----------
  var CUSTOM = {};
  function buildPC(b) {
    CUSTOM = b.custom || {};
    S.fans = []; S.rgbMats = []; S.parts = []; S.emitters = [];
    var kase = b.kase || { name: 'case atx', brand: 'ratio.', form: 'ATX', grilles: { front: true, top: true, rear: true, bottom: true, side: false }, panelGap: 30 };
    var mobo = b.mobo || { name: 'motherboard', brand: '', chipset: '', socket: '', ramGen: 'DDR4', ramSlots: 4, pcie: 4, form: kase.form };
    var D = formDims(kase.form || mobo.form || 'ATX', kase);
    var md = formDims(mobo.form || kase.form || 'ATX');
    var bw = Math.min(md.bw, D.L - 150), bh = Math.min(md.bh, D.H - 150);
    var shroudTop = -D.H / 2 + 102;
    var boardLeft = -D.L / 2 + 10; // bordo scheda a filo I/O posteriore
    // scheda ancorata in alto, ma mai cosi' in alto da far toccare RAM/radiatore
    // o dissipatore/ventole top nei case compatti (ITX/mATX)
    var boardTop = Math.min(D.H / 2 - (D.H < 440 ? 64 : D.H < 470 ? 38 : 32), shroudTop + bh + 110);
    var boardCx = boardLeft + bw / 2, boardCy = boardTop - bh / 2;
    var boardZ = -D.W / 2 + 26;
    // Layout ancorato al socket (vale per ATX/mATX/ITX/E-ATX):
    // slot GPU 92mm sotto il socket => backplate GPU sempre sotto il bordo
    // inferiore delle RAM (socket-74) con ~9mm di luce, anche GPU 3.5 slot.
    var slotsCount = Math.min(8, mobo.ramSlots || 4);
    var socketLocal = { x: slotsCount > 4 ? -12 : -bw / 2 + Math.min(112, bw * 0.46),
      y: bh / 2 - Math.min(98, bh * 0.36) };
    var ramXLocal = Math.min(socketLocal.x + 70, bw / 2 - 8 - (slotsCount - 1) * 15);
    var ramXsLocal = null;
    if (slotsCount > 4) { // workstation/HEDT: DIMM ai due lati del socket, come sulle schede vere
      ramXsLocal = [];
      for (var ri = 0; ri < slotsCount; ri++) {
        ramXsLocal.push(ri < 4 ? socketLocal.x - 72 - ri * 14 : socketLocal.x + 72 + (ri - 4) * 14);
      }
      ramXLocal = ramXsLocal[4];
    }
    var ramYLocal = socketLocal.y - 8;
    var gpuSlotLocalY = Math.max(socketLocal.y - 92, -bh / 2 + 20);
    var socketW = { x: boardCx + socketLocal.x, y: boardCy + socketLocal.y };
    var slotWY = boardCy + gpuSlotLocalY;

    var pc = new T.THREE.Group();
    pc.name = 'ratio-pc';
    pc.userData.build = {
      cpu: b.cpu && b.cpu.name, gpu: b.gpu && b.gpu.name, case: kase.name,
      motherboard: mobo.name, mount: b.mount,
    };

    var rearGrp = (b.fanGroups || []).filter(function (g) { return g.position === 'rear'; })[0];
    var rearFanSize = rearGrp ? Math.max(80, Math.min(200, rearGrp.fan.size || 120)) : 120;
    var rearFanR = rearFanSize / 2 - 3;
    var rearFanZ = Math.min(D.W / 2 - rearFanR - 10,
      Math.max(D.W / 2 - 84, -D.W / 2 + 50 + 24 + rearFanR + 2));
    var rearQty = rearGrp ? rearGrp.qty : 1;
    var rearPitch = rearFanSize + 4;
    var rearSpan = rearQty * rearFanSize + (rearQty - 1) * 4;
    var rearLo = Math.max(shroudTop + 4, slotWY + 14), rearHi = D.H / 2 - 58;
    var rearStart = Math.max(rearLo, Math.min(socketW.y - rearSpan / 2, rearHi - rearSpan));
    var rearFanCenters = [];
    for (var rfi = 0; rfi < rearQty; rfi++) rearFanCenters.push(rearStart + rearFanSize / 2 + rfi * rearPitch);
    pc.add(makeCase(kase, D, shroudTop, boardLeft + bw, {
      rearFanY: socketW.y, rearFanZ: rearFanZ, rearFanSize: rearFanSize,
      rearFanCenters: rearFanCenters, ioY: boardTop - 70, slotY: slotWY,
      slotZ: boardZ + 75,
      gpuSlotsOccupied: Math.ceil((b.gpu && b.gpu.slots) || 2.5),
    }));
    // illuminazione interna realistica: strip LED superiore + luce puntuale
    // che segue colore/effetto RGB scelto (come il glow rosso in foto)
    var ledStrip = box(D.L - 130, 3.5, 3.5, rgbMat(0.02, 2.4, 'logo'), -16, D.H / 2 - 24, D.W / 2 - 30);
    ledStrip.name = 'interior-led-strip';
    pc.add(ledStrip);
    S.interiorLight = new T.THREE.PointLight(0xff2a2a, 150000, 1050, 2);
    S.interiorLight.position.set(-30, D.H / 2 - 70, 34);
    S.interiorLight.name = 'interior-rgb-light';
    pc.add(S.interiorLight);

    // scheda madre
    var moboG = makeMotherboard(mobo, bw, bh, {
      socket: socketLocal, ramX: ramXLocal, ramXs: ramXsLocal, ramY: ramYLocal, gpuSlotY: gpuSlotLocalY, slots: slotsCount,
    });
    moboG.name = 'motherboard';
    moboG.position.set(boardCx, boardCy, boardZ);
    pc.add(regExplode(moboG, 0, 0, -55));

    // CPU nel socket (sotto il dissipatore; si toglie dopo il cooler)
    var cpuG = makeCPU(b.cpu, mobo);
    cpuG.position.set(socketW.x, socketW.y, boardZ + 13);
    pc.add(regExplode(cpuG, 0, 0, 190));

    // RAM: somma banchi dai kit, cap slot scheda
    var sticks = [];
    (b.ramKits || []).forEach(function (kit) {
      for (var i = 0; i < (kit.sticks || 1); i++) sticks.push(kit);
    });
    if (!sticks.length) sticks = [{ brand: 'ram', gen: mobo.ramGen, speed: 3200, cl: 16 }, { brand: 'ram', gen: mobo.ramGen, speed: 3200, cl: 16 }];
    sticks = sticks.slice(0, slotsCount);
    sticks.forEach(function (kit, i) {
      var stick = makeRAMStick(kit, i);
      stick.name = 'ram-' + i;
      stick.userData.gb = kit.capacity ? Math.round(kit.capacity / (kit.sticks || 1)) : 8;
      stick.userData.kitName = kit.name || ((kit.brand || 'ram') + ' ' + (kit.gen || ''));
      stick.position.set(boardCx + (ramXsLocal ? ramXsLocal[i] : ramXLocal + i * 15), boardCy + ramYLocal, boardZ + 30);
      pc.add(regExplode(stick, 0, 30, 140 + i * 18));
    });

    // dissipatore CPU
    var cooler = b.cooler || { name: 'air cooler', brand: '', type: 'air', height: 155, fans: 1 };
    var coolerObjs = [];
    var radiatorTopY = null;
    var topGrp = (b.fanGroups || []).filter(function (g) { return g.position === 'top'; })[0];
    if (cooler.type === 'aio') {
      var block = makeAIOBlock(cooler);
      block.name = 'aio-block';
      block.position.set(socketW.x, socketW.y, boardZ + 36);
      pc.add(regExplode(block, 0, 0, 230)); coolerObjs.push(block);
      // radiatore top a filo pannello: ventole sopra la cima RAM anche in mATX/ITX.
      // Direzione dal gruppo ventole top se l'utente l'ha scelto, altrimenti exhaust.
      var radDir = topGrp ? topGrp.direction : 'exhaust';
      var rad = makeRadiator(cooler, D.L - 64, radDir);
      var radLen = rad.userData.len;
      rad.position.set(-D.L / 2 + radLen / 2 + 18, D.H / 2 - 20, 0);
      radiatorTopY = rad.position.y;
      pc.add(regExplode(rad, 0, 120, 0)); coolerObjs.push(rad);
      S.emitters.push({
        pos: new T.THREE.Vector3(rad.position.x, rad.position.y - 40, 0),
        dir: new T.THREE.Vector3(0, radDir === 'intake' ? -1 : 1, 0),
        type: radDir, size: rad.userData.fanSize, cfm: 65, wsId: 'cooler',
      });
      // tubi AIO blocco -> radiatore
      [-14, 14].forEach(function (dx, i) {
        var tubeM = tube([
          [socketW.x + dx, socketW.y + 40, boardZ + 38],
          [socketW.x + dx + 56, socketW.y + 100, boardZ + 70],
          [rad.position.x + radLen / 2 - 30, rad.position.y - 34, i ? 26 : -26],
          [rad.position.x + radLen / 2 - 14, rad.position.y - 6, i ? 30 : -30],
        ], 8.5, sleevedMat(0x2a2f36));
        tubeM.name = 'aio-tube'; pc.add(tubeM); coolerObjs.push(tubeM);
      });
    } else {
      // cima RAM a boardZ+51: la ventola del dissipatore viene alzata sopra quel piano
      var tower = makeAirCooler(cooler, D.W, 51);
      var protrude = tower.userData.protrude;
      tower.position.set(socketW.x, socketW.y, boardZ + 12 + protrude / 2);
      pc.add(regExplode(tower, 0, 0, 230)); coolerObjs.push(tower);
    }

    // GPU (principale + eventuale secondaria orizzontale)
    var gpu = b.gpu || { name: 'gpu', length: 270, fans: 2, slots: 2.5, vram: 8, tdp: 200, connectors: '1x8pin' };
    var gpuG = makeGPU(gpu, D.L - 70);
    gpuG.name = 'gpu';
    var gd = gpuG.userData.dims;
    var gpuConnWorld = null, gpu2G = null, gpu2ConnWorld = null;
    var gpuBottomY = slotWY + 8 - gd.thick - 3;
    if (b.mount === 'vertical') {
      var gap = kase.panelGap > 0 ? kase.panelGap : 18;
      var gz = Math.max(boardZ + gd.thick / 2 + 44, D.W / 2 - gap - gd.thick / 2);
      // alzata sopra le ventole bottom (connettore PCIe incluso), ma mai contro
      // il dissipatore a torre nei case compatti
      var coolerBottomY = (cooler.type !== 'aio' && (cooler.height || 155) >= 85)
        ? socketW.y - 75 : socketW.y - 40;
      var gpuY = Math.min(shroudTop + gd.height / 2 + 42, coolerBottomY - 4 - gd.height / 2);
      gpuY = Math.max(gpuY, shroudTop + gd.height / 2 + 14);
      gpuBottomY = gpuY - gd.height / 2 - 11;
      gpuG.position.set(-D.L / 2 + 11 + gd.len / 2, gpuY, gz); // bracket a filo retro, uscite fuori
      pc.add(regExplode(gpuG, 0, 10, 300));
      // riser PCIe flessibile: slot scheda -> retro GPU
      var riser = cableBundle([
        [boardLeft + 80, slotWY, boardZ + 16],
        [boardLeft + 92, slotWY - 56, boardZ + 58],
        [gpuG.position.x - gd.len / 2 + 74, gpuG.position.y - gd.height / 2 + 8, gz - gd.thick / 2 - 8],
      ], { strands: 10, cols: 10, radius: 1.6, tint: 0x24344a, name: 'riser-pcie' });
      pc.add(riser);
      var riserFlat = box(88, 4, 34, mat(0x1c2a3a, 0.6, 0.3),
        gpuG.position.x - gd.len / 2 + 74, gpuG.position.y - gd.height / 2 - 2, gz - gd.thick / 2 + 6, true);
      pc.add(riserFlat);
      // staffa supporto verticale + piede sullo shroud
      var supH = Math.max(20, gpuG.position.y - gd.height / 2 - shroudTop + 16);
      pc.add(box(6, supH, 6, MAT.aluDark, gpuG.position.x + gd.len / 2 - 26,
        shroudTop + supH / 2, gz + gd.thick / 2 - 8));
      pc.add(box(64, 6, 44, MAT.blackMetal, gpuG.position.x + gd.len / 2 - 26, shroudTop + 6, gz));
      gpuConnWorld = [gpuG.position.x + gd.len / 2 - 58, gpuG.position.y + gd.height / 2 + 10, gz - 4];
    } else {
      gpuG.rotation.x = Math.PI / 2; // ventole in basso, backplate in alto, lato RGB verso vetro
      // bracket a filo pannello posteriore: massima luce verso ventole frontali
      gpuG.position.set(-D.L / 2 + 11 + gd.len / 2, slotWY - gd.thick / 2 + 8, boardZ + 16 + gd.height / 2);
      pc.add(regExplode(gpuG, 0, 10, 60));
      gpuConnWorld = [gpuG.position.x + gd.len / 2 - 58, gpuG.position.y + 6, gpuG.position.z + gd.height / 2 + 10];
      if (b.gpus && b.gpus[1]) {
        gpu2G = makeGPU(b.gpus[1], D.L - 70);
        var gd2 = gpu2G.userData.dims;
        var gpuPitch = Math.max(42, (gd.thick + gd2.thick) / 2 + 18);
        if (gpuG.position.y - gpuPitch - gd2.thick / 2 > shroudTop + 4) {
          gpu2G.name = 'gpu-2';
          gpu2G.rotation.x = Math.PI / 2;
          // bracket a filo retro anche con lunghezze diverse; passo anti-sovrapposizione
          gpu2G.position.set(-D.L / 2 + 11 + gd2.len / 2, gpuG.position.y - gpuPitch,
            boardZ + 16 + gd2.height / 2);
          pc.add(regExplode(gpu2G, 0, 10, 130));
          gpu2ConnWorld = [gpu2G.position.x + gd2.len / 2 - 58, gpu2G.position.y + 6,
            gpu2G.position.z + gd2.height / 2 + 10];
          gpuBottomY = gpu2G.position.y - gd2.thick / 2 - 3;
        } else gpu2G = null;
      }
    }

    // Airflow GPU sensato in entrambi i montaggi: le ventole aspirano
    // dalla faccia (orizzontale: da sotto; verticale: dal lato vetro),
    // spingono sul dissipatore e l'aria calda esce dai bordi lunghi e
    // dal bracket posteriore. CFM proporzionali al TDP reale.
    (function gpuAirflow() {
      var centers = gpuG.userData.fanCenters || [0];
      var fSize = gpuG.userData.fanSize || 92;
      var cfmEach = Math.max(14, Math.min(46, (gpu.tdp || 200) / centers.length * 0.16));
      var gp = gpuG.position;
      centers.forEach(function (fx) {
        if (b.mount === 'vertical') {
          S.emitters.push({
            pos: new T.THREE.Vector3(gp.x + fx, gp.y, gp.z + gd.thick / 2 + 2),
            dir: new T.THREE.Vector3(0, 0, -1), type: 'intake', kind: 'gpu-intake',
            size: fSize, cfm: cfmEach, wsId: 'gpu', spawnBack: Math.max(10, Math.min(30, (kase.panelGap || 18) + 6)),
          });
        } else {
          S.emitters.push({
            pos: new T.THREE.Vector3(gp.x + fx, gp.y - gd.thick / 2 - 2, gp.z),
            dir: new T.THREE.Vector3(0, 1, 0), type: 'intake', kind: 'gpu-intake',
            size: fSize, cfm: cfmEach, wsId: 'gpu', spawnBack: 42,
          });
        }
      });
      if (b.mount === 'vertical') {
        // scarico bordo superiore verso l'alto, bordo inferiore verso lo
        // shroud e poi retro, bracket posteriore fuori dal case
        S.emitters.push(
          { pos: new T.THREE.Vector3(gp.x + gd.len * 0.18, gp.y + gd.height / 2 + 3, gp.z),
            dir: new T.THREE.Vector3(-0.25, 1, 0.12).normalize(), type: 'exhaust', kind: 'gpu-exhaust',
            size: fSize, cfm: cfmEach * 0.9, wsId: 'gpu', spawnBack: 6 },
          { pos: new T.THREE.Vector3(gp.x + gd.len * 0.18, gp.y - gd.height / 2 - 3, gp.z),
            dir: new T.THREE.Vector3(-0.55, -0.75, 0.1).normalize(), type: 'exhaust', kind: 'gpu-exhaust',
            size: fSize, cfm: cfmEach * 0.55, wsId: 'gpu', spawnBack: 6 },
          { pos: new T.THREE.Vector3(gp.x - gd.len / 2 - 4, gp.y, gp.z),
            dir: new T.THREE.Vector3(-1, 0.18, 0).normalize(), type: 'exhaust', kind: 'gpu-exhaust',
            size: fSize * 0.7, cfm: cfmEach * 0.7, wsId: 'gpu', spawnBack: 8 });
      } else {
        // scarico dai bordi lunghi: lato vetro e lato scheda madre, poi
        // l'aria calda sale verso exhaust posteriore/top; bracket fuori
        S.emitters.push(
          { pos: new T.THREE.Vector3(gp.x + gd.len * 0.18, gp.y, gp.z + gd.height / 2 + 3),
            dir: new T.THREE.Vector3(-0.2, 0.55, 1).normalize(), type: 'exhaust', kind: 'gpu-exhaust',
            size: fSize, cfm: cfmEach * 0.85, wsId: 'gpu', spawnBack: 6 },
          { pos: new T.THREE.Vector3(gp.x + gd.len * 0.18, gp.y, gp.z - gd.height / 2 - 3),
            dir: new T.THREE.Vector3(-0.25, 0.7, -0.65).normalize(), type: 'exhaust', kind: 'gpu-exhaust',
            size: fSize, cfm: cfmEach * 0.6, wsId: 'gpu', spawnBack: 6 },
          { pos: new T.THREE.Vector3(gp.x - gd.len / 2 - 4, gp.y, gp.z),
            dir: new T.THREE.Vector3(-1, 0.22, 0).normalize(), type: 'exhaust', kind: 'gpu-exhaust',
            size: fSize * 0.7, cfm: cfmEach * 0.7, wsId: 'gpu', spawnBack: 8 });
      }
    })();

    // PSU + storage
    if (b.psu) {
      var psuG = makePSU(b.psu, D, shroudTop);
      psuG.name = 'psu';
      pc.add(regExplode(psuG, -120, -30, 0));
    }
    var counters = {};
    (b.storages || []).slice(0, 5).forEach(function (dev) {
      var kind = dev.type === 'nvme' ? 'nvme' : dev.type === 'hdd' ? 'hdd' : 'sata-ssd';
      var idx = counters[kind] = (counters[kind] || 0) + 1;
      var st = makeStorage(dev, kind);
      st.name = 'storage-' + kind;
      st.userData.storageKind = kind;
      st.userData.devName = dev.name || kind;
      if (kind === 'nvme') {
        st.position.set(boardLeft + 128, slotWY + (idx === 1 ? 48 : -64), boardZ + 9);
        pc.add(regExplode(st, 0, 20, 110));
      } else if (kind === 'hdd') {
        if (shroudTop + 31 + (idx - 1) * 30 > gpuBottomY - 4) {
          st.position.set(D.L / 2 - 128, shroudTop - 24 - (idx - 1) * 30, -6);
          pc.add(regExplode(st, 60, -20, 40));
        } else {
          st.position.set(D.L / 2 - 128, shroudTop + 18 + (idx - 1) * 30, -6);
          pc.add(regExplode(st, 60, 70, 40));
        }
      } else if (shroudTop + 13 + (idx - 1) * 12 > gpuBottomY - 4) {
        st.position.set(D.L / 2 - 118, shroudTop - 6 - (idx - 1) * 12, 44);
        pc.add(regExplode(st, 40, -20, 60));
      } else {
        st.position.set(D.L / 2 - 118, shroudTop + 9 + (idx - 1) * 12, 44);
        pc.add(regExplode(st, 40, 90, 60));
      }
    });

    // ventole case per gruppi (quantita'/posizione/direzione).
    // Passo fisso size+4 centrato sull'ancora: le ventole non si sovrappongono mai;
    // se la quantita' scelta non sta fisicamente nella posizione, ne vengono
    // piazzate solo quante ce ne stanno (emitter coerenti con quelle piazzate).
    var layoutAxis = function (qty, size, lo, hi, anchor) {
      var pitch = size + 4;
      var fit = Math.max(1, Math.floor((hi - lo + 4) / pitch));
      var n = Math.min(qty, fit);
      var span = n * size + (n - 1) * 4;
      var start = Math.max(lo, Math.min(anchor - span / 2, hi - span));
      var centers = [];
      for (var i = 0; i < n; i++) centers.push(start + size / 2 + i * pitch);
      return centers;
    };
    var hasFrontStorage = (b.storages || []).some(function (d) { return d.type === 'hdd' || d.type === 'sata-ssd'; });
    (b.fanGroups || []).forEach(function (grp, gi) {
      // il radiatore AIO occupa gia' il top: niente doppie ventole top sovrapposte
      // (la direzione del gruppo top e' stata applicata al radiatore + emitter)
      if (grp.position === 'top' && radiatorTopY) return;
      var size = Math.max(80, Math.min(200, grp.fan.size || 120));
      var inward = { front: [-1, 0, 0], rear: [1, 0, 0], top: [0, -1, 0], bottom: [0, 1, 0], side: [0, 0, 1] }[grp.position];
      var outward = inward.map(function (v) { return -v; });
      var dir = grp.direction === 'intake' ? inward : outward;
      var centers, fixed;
      if (grp.position === 'front') {
        centers = layoutAxis(grp.qty, size, -D.H / 2 + 22, D.H / 2 - 22, 0);
        fixed = function (c) { return [D.L / 2 - 20, c, 0]; };
      } else if (grp.position === 'rear') {
        // allineata al socket/dissipatore, sotto il radiatore top se presente
        centers = layoutAxis(grp.qty, size, Math.max(shroudTop + 4, slotWY + 14),
          radiatorTopY ? radiatorTopY - 46 : D.H / 2 - 58, socketW.y);
        fixed = function (c) { return [-D.L / 2 + 20, c, rearFanZ]; };
      } else if (grp.position === 'top') {
        centers = layoutAxis(grp.qty, size, -D.L / 2 + 22, D.L / 2 - 82, -30);
        fixed = function (c) { return [c, D.H / 2 - 20, 0]; };
      } else if (grp.position === 'bottom') {
        // appoggiate sullo shroud; se la GPU (spessa, case compatto) non lascia
        // luce sopra lo shroud, li' fisicamente non ci stanno: non piazzarle
        if (gpuBottomY < shroudTop + 29) return;
        // se davanti c'e' il cage dischi, restano dietro di esso
        centers = layoutAxis(grp.qty, size, -D.L / 2 + 14,
          hasFrontStorage ? Math.min(24, D.L / 2 - 207) : D.L / 2 - 70, -24);
        fixed = function (c) { return [c, shroudTop + 13, 6]; };
      } else { // side: colonna sul tray, arretrata dietro il bordo GPU e le frontali
        centers = layoutAxis(grp.qty, size, -D.H / 2 + 22, D.H / 2 - 22, 0);
        fixed = function (c) { return [D.L / 2 - 104, c, -D.W / 2 + 28]; };
      }
      centers.forEach(function (c, i) {
        // spin sempre uguale nel frame locale: intake/exhaust si ottiene girando
        // la ventola (quaternion su dir), invertire anche lo spin la farebbe
        // ruotare contro il passo delle pale
        var fan = makeFan(size, {
          rgb: CUSTOM.fansRgb !== false,
          rpm: grp.fan.rpm || 1500, rgbOffset: gi * 0.13 + i * 0.05,
          name: 'case-fan-' + grp.position,
        });
        var p = fixed(c);
        fan.userData.wsFan = { position: grp.position, direction: grp.direction,
          cfm: grp.fan.cfm || 55, size: size, rpm: grp.fan.rpm || 1500, name: grp.fan.name || 'ventola' };
        fan.position.set(p[0], p[1], p[2]);
        fan.quaternion.setFromUnitVectors(
          new T.THREE.Vector3(0, 0, 1), new T.THREE.Vector3(dir[0], dir[1], dir[2]));
        // exploded: fuori dal pannello di montaggio; le bottom (sullo shroud)
        // escono verso il vetro, non attraverso shroud/fondo
        if (grp.position === 'bottom') pc.add(regExplode(fan, 0, 0, 140));
        else pc.add(regExplode(fan, outward[0] * 110, outward[1] * 110, outward[2] * 110));
        S.emitters.push({
          pos: new T.THREE.Vector3(p[0], p[1], p[2]),
          dir: new T.THREE.Vector3(dir[0], dir[1], dir[2]),
          type: grp.direction, size: size, cfm: grp.fan.cfm || 55,
        });
      });
    });
    if (!S.emitters.length) {
      S.emitters.push(
        { pos: new T.THREE.Vector3(D.L / 2 - 20, 40, 0), dir: new T.THREE.Vector3(-1, 0, 0), type: 'intake', size: 140, cfm: 65 },
        { pos: new T.THREE.Vector3(-D.L / 2 + 20, rearFanCenters[0], rearFanZ), dir: new T.THREE.Vector3(-1, 0, 0), type: 'exhaust', size: rearFanSize, cfm: 55 });
    } else if (!S.emitters.some(function (e) { return e.pos.x < -D.L / 2 + 60; })) {
      // nessuna ventola posteriore scelta: l'aria calda esce comunque dal
      // foro posteriore (exhaust passivo dalla griglia esagonale)
      S.emitters.push({
        pos: new T.THREE.Vector3(-D.L / 2 + 20, rearFanCenters[0], rearFanZ),
        dir: new T.THREE.Vector3(-1, 0, 0), type: 'exhaust', size: rearFanSize, cfm: 32,
      });
    }

    // ---------- cavi ultra realistici: singoli fili sleeved intrecciati,
    // routing pulito da grommet/shroud, comb e fascette, niente diagonali a caso
    var cableTint = CUSTOM.cableColor ? new T.THREE.Color(CUSTOM.cableColor).getHex() : 0x2a2f36;
    var grommetX = Math.min(boardLeft + bw + 34, D.L / 2 - 46);
    // 24pin ATX: 24 fili, esce dal bordo scheda, curva dolce nel passacavo
    pc.add(cableBundle([
      [boardLeft + bw - 12, socketW.y + 18, boardZ + 24],
      [boardLeft + bw + 16, socketW.y + 14, boardZ + 38],
      [grommetX, socketW.y - 34, boardZ + 42],
      [grommetX - 2, shroudTop + 92, boardZ + 40],
      [grommetX - 8, shroudTop + 6, 26],
    ], { strands: 24, cols: 12, radius: 1.75, tint: cableTint, name: 'cable-24pin', combs: [0.5] }));
    var conn24 = powerConnector(16, 58, 18, 24);
    conn24.rotation.z = Math.PI / 2;
    conn24.position.set(boardLeft + bw - 13, socketW.y + 18, boardZ + 16);
    pc.add(conn24);
    // EPS CPU 8pin: dal connettore in alto, dietro il tray
    pc.add(cableBundle([
      [socketW.x - 66, boardTop - 13, boardZ + 24],
      [socketW.x - 88, boardTop + 2, boardZ + 30],
      [-D.L / 2 + 52, boardTop - 6, boardZ + 22],
      [-D.L / 2 + 34, boardTop - 70, boardZ + 14],
    ], { strands: 8, cols: 4, radius: 1.8, tint: cableTint, name: 'cable-eps' }));
    if (/TRX50|WRX90|WRX80|W790|X299/i.test(mobo.chipset || '')) {
      pc.add(cableBundle([
        [socketW.x - 30, boardTop - 13, boardZ + 24],
        [socketW.x - 52, boardTop + 2, boardZ + 32],
        [-D.L / 2 + 66, boardTop - 6, boardZ + 24],
        [-D.L / 2 + 46, boardTop - 70, boardZ + 16],
      ], { strands: 8, cols: 4, radius: 1.8, tint: cableTint, name: 'cable-eps-2' }));
    }
    // PCIe GPU: come nella foto vera — escono a destra dai connettori,
    // fascio ordinato con comb, scendono puliti nel foro dello shroud
    function addGpuCables(connWorld, group, prefix, dropOffset) {
      if (!connWorld || !group) return;
      var connList2 = group.userData.connList || [8];
      var dropX = Math.min(connWorld[0] + 78 + dropOffset, D.L / 2 - 58);
      connList2.forEach(function (pins, ci) {
        var sx = connWorld[0] - ci * 40, sy = connWorld[1], sz = connWorld[2];
        pc.add(cableBundle([
          [sx, sy, sz],
          [sx + 30, sy - 4, sz + 14],
          [dropX - 12 + ci * 10, sy - 34, sz + 8],
          [dropX + ci * 10, (sy + shroudTop) / 2, 46],
          [dropX + ci * 10, shroudTop + 34, 42],
          [dropX - 4 + ci * 10, shroudTop + 2, 38],
        ], { strands: pins >= 16 ? 12 : pins, cols: pins >= 8 ? 4 : 3, radius: 1.85,
          tint: cableTint, name: prefix + ci, combs: ci === 0 ? [0.62] : [] }));
      });
      pc.add(box(64, 4, 30, MAT.rubber, dropX + 4, shroudTop + 3, 40, true));
    }
    addGpuCables(gpuConnWorld, gpuG, 'cable-pcie-', 0);
    addGpuCables(gpu2ConnWorld, gpu2G, 'cable-pcie2-', 24);
    // SATA dati (piatto) + alimentazione verso storage frontale basso
    pc.add(cableBundle([
      [boardLeft + bw - 16, shroudTop + 52, boardZ + 20],
      [grommetX - 6, shroudTop + 40, boardZ + 34],
      [D.L / 2 - 120, shroudTop + 26, 30],
      [D.L / 2 - 96, shroudTop + 16, 40],
    ], { strands: 5, cols: 5, radius: 1.5, tint: 0x181c22, name: 'cable-sata' }));
    // front panel / USB: fili sottili ordinati lungo il fondo scheda
    pc.add(cableBundle([
      [boardLeft + 62, boardCy - bh / 2 + 15, boardZ + 20],
      [boardLeft + 130, shroudTop + 24, boardZ + 36],
      [D.L / 2 - 130, shroudTop + 16, 34],
      [D.L / 2 - 72, shroudTop + 8, 30],
    ], { strands: 6, cols: 6, radius: 1.05, tint: 0x22262e, name: 'cable-frontpanel' }));
    // cavi ventole: sottili, verso header scheda (niente fili volanti)
    (b.fanGroups || []).slice(0, 4).forEach(function (grp, gi) {
      var fx = grp.position === 'front' ? D.L / 2 - 34 : grp.position === 'rear' ? -D.L / 2 + 34 : 0;
      var fy = grp.position === 'top' ? D.H / 2 - 34 : grp.position === 'bottom' ? shroudTop + 20 : socketW.y - 60 - gi * 26;
      pc.add(cableBundle([
        [fx, fy, -30],
        [(fx + boardLeft + bw) / 2, fy - 26, boardZ + 34],
        [boardLeft + bw - 30 - gi * 18, shroudTop + 64 + gi * 10, boardZ + 22],
      ], { strands: 3, cols: 3, radius: 0.95, tint: 0x1c2026, name: 'cable-fan-' + gi }));
    });

    S.dims = D;
    S.shroudTop = shroudTop;
    registerWorkshopParts(pc, b, D, { coolerObjs: coolerObjs, socketW: socketW, boardZ: boardZ });
    return pc;
  }

  // ---------- airflow particellare ----------
  function makeAirflow(D) {
    var N = window.innerWidth < 820 ? 520 : 800;
    var geo = new T.THREE.BufferGeometry();
    var posArr = new Float32Array(N * 3);
    var colArr = new Float32Array(N * 3);
    geo.setAttribute('position', new T.THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('color', new T.THREE.BufferAttribute(colArr, 3));
    var sprite = canvasTex(64, 64, function (x) {
      var gr = x.createRadialGradient(32, 32, 2, 32, 32, 30);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.4, 'rgba(255,255,255,.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    });
    var material = new T.THREE.PointsMaterial({
      size: 8.5, map: sprite, vertexColors: true, transparent: true, opacity: 0.8,
      depthWrite: false, blending: T.THREE.AdditiveBlending, sizeAttenuation: true,
    });
    var points = new T.THREE.Points(geo, material);
    points.name = 'ratio-airflow';
    points.frustumCulled = false;
    var parts = [];
    var cyan = new T.THREE.Color(0x22d3ee), amber = new T.THREE.Color(0xf59e0b), tmpC = new T.THREE.Color();
    // peso emitter proporzionale ai CFM reali
    var EMIT = (S.activeEmitters && S.activeEmitters.length) ? S.activeEmitters : S.emitters;
    var weights = EMIT.map(function(e){return Math.max(12, e.cfm||55);});
    var wTot = weights.reduce(function(a,b){return a+b;},0);
    function pickEmitter(){ var r=Math.random()*wTot; for(var i=0;i<weights.length;i++){ r-=weights[i]; if(r<=0) return EMIT[i]; } return EMIT[0]; }
    function spawn(p, randomAge) {
      var e = pickEmitter(); p.emitter = e;
      p.type = e.type;
      var r = (Math.random() * 0.42) * e.size, a = Math.random() * Math.PI * 2;
      // offset nel piano della ventola
      var up = Math.abs(e.dir.y) > 0.9 ? new T.THREE.Vector3(1, 0, 0) : new T.THREE.Vector3(0, 1, 0);
      var side = new T.THREE.Vector3().crossVectors(e.dir, up).normalize();
      var up2 = new T.THREE.Vector3().crossVectors(side, e.dir).normalize();
      p.pos.copy(e.pos)
        .addScaledVector(side, Math.cos(a) * r)
        .addScaledVector(up2, Math.sin(a) * r)
        .addScaledVector(e.dir, -(e.spawnBack != null ? e.spawnBack : (e.type === 'exhaust' ? 30 : 34)));
      p.speed = (e.kind && e.kind.indexOf('gpu') === 0 ? 42 : 55) + (e.cfm||55) * 1.55;
      p.life = e.kind === 'gpu-intake' ? 0.85 + Math.random() * 0.5
        : e.kind === 'gpu-exhaust' ? 1.5 + Math.random() * 0.9
        : 3.2 + Math.random() * 2.4; p.vel.copy(e.dir).multiplyScalar(p.speed * (0.85 + Math.random()*0.3));
      p.age = randomAge ? Math.random() * p.life : 0;
      p.seed = Math.random() * 100;
    }
    for (var i = 0; i < N; i++) {
      var p = {
        pos: new T.THREE.Vector3(), vel: new T.THREE.Vector3(),
        age: 0, life: 3.2 + Math.random() * 2.4, type: 'intake', seed: 0, speed: 120, emitter: null,
      };
      spawn(p, true);
      parts.push(p);
    }
    var exhaustCentroid = new T.THREE.Vector3();
    var nEx = 0;
    EMIT.forEach(function (e) {
      if (e.type === 'exhaust') { exhaustCentroid.add(e.pos); nEx++; }
    });
    if (nEx) exhaustCentroid.divideScalar(nEx);
    else exhaustCentroid.set(-D.L / 2, D.H / 2 - 90, 0);
    var tmpV = new T.THREE.Vector3();
    function step(dt, time) {
      for (var i = 0; i < N; i++) {
        var p = parts[i];
        p.age += dt;
        if (p.age > p.life) spawn(p, false);
        if (p.emitter && p.emitter.kind === 'gpu-intake') {
          // dritta nella faccia della ventola GPU, poi respawn: niente
          // traiettorie che attraversano scheda/backplate
          tmpV.copy(p.emitter.dir).multiplyScalar(p.speed);
          p.vel.lerp(tmpV, Math.min(1, dt * 3.2));
          if (p.pos.distanceTo(p.emitter.pos) < 9 && p.age > 0.12) spawn(p, false);
        } else if (p.emitter && p.emitter.kind === 'gpu-exhaust') {
          // esce dal bordo GPU e sale verso gli exhaust del case
          tmpV.copy(p.emitter.dir).multiplyScalar(p.speed * 0.92);
          tmpV.y += 34 * Math.min(1, p.age);
          tmpV.x -= 16 * Math.min(1, p.age);
          p.vel.lerp(tmpV, Math.min(1, dt * 1.7));
        } else if (p.type === 'intake') {
          // traiettoria curva smooth: davanti -> dentro -> verso exhaust, scalda
          tmpV.copy(exhaustCentroid).sub(p.pos).normalize().multiplyScalar(p.speed);
          tmpV.y += 18;
          p.vel.lerp(tmpV, Math.min(1, dt * 0.85));
        } else if (p.emitter) {
          tmpV.copy(p.emitter.dir).multiplyScalar(p.speed * 1.15);
          p.vel.lerp(tmpV, Math.min(1, dt * 2.2));
        }
        // turbolenza minima, fluida
        p.vel.x += Math.sin(time * 1.3 + p.seed + p.pos.y * 0.015) * 7 * dt;
        p.vel.y += Math.cos(time * 1.1 + p.seed + p.pos.x * 0.015) * 6 * dt;
        p.vel.z += Math.sin(time * 1.2 + p.seed * 2) * 5 * dt;
        p.pos.addScaledVector(p.vel, dt);
        // vetro +Z mai oltre; fuori dal case solo in linea con intake/exhaust, poi respawn
        p.pos.z = Math.max(-D.W / 2 - 70, Math.min(D.W / 2 - 8, p.pos.z));
        if (p.pos.x < -D.L/2 - 85 || p.pos.x > D.L/2 + 85 || p.pos.y < -D.H/2 - 70 || p.pos.y > D.H/2 + 85) spawn(p,false);
        posArr[i * 3] = p.pos.x; posArr[i * 3 + 1] = p.pos.y; posArr[i * 3 + 2] = p.pos.z;
        var k = Math.min(1, p.age / p.life);
        if (p.emitter && p.emitter.kind === 'gpu-intake') tmpC.copy(cyan).lerp(amber, Math.max(0, k - 0.55) / 0.45);
        else if (p.type === 'intake') tmpC.copy(cyan).lerp(amber, Math.max(0, k - 0.35) / 0.65);
        else tmpC.copy(amber);
        var fade = Math.sin(Math.min(1, k) * Math.PI);
        colArr[i * 3] = tmpC.r * fade; colArr[i * 3 + 1] = tmpC.g * fade; colArr[i * 3 + 2] = tmpC.b * fade;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
    return { points: points, step: step };
  }


  // ---------- modalità officina: smonta, tappetino, ispezione, rimonta ----------
  // Click sinistro su un componente lo preleva (viti/clip/cavi animati),
  // trascina sul tappetino accanto al case, tasto destro tenuto ruota il pezzo,
  // rotella col destro tenuto lo avvicina/allontana. Avvicinando al case
  // (snap) si rimonta. Ordine fisico obbligatorio. I pezzi restano sulla
  // tappetino finche' non vengono rimessi; airflow/FPS si aggiornano via
  // onWorkshopChange (app.js ricalcola da removed[]).
  function wsState() {
    if (!S.workshop) S.workshop = { on: false, glassOff: false, removed: {}, selected: null };
    return S.workshop;
  }
  function wsPublicState() {
    var w = wsState();
    return {
      on: !!w.on, glassOff: !!w.glassOff,
      removed: Object.keys(w.removed).map(function (id) {
        var p = S.wsById && S.wsById[id];
        return p ? Object.assign({ id: p.id, kind: p.kind, label: p.label }, p.detail || {})
          : Object.assign({ id: id }, w.removed[id] || {});
      }),
    };
  }
  function wsNotify(msg) {
    if (msg) status(msg);
    if (S.opts && typeof S.opts.onWorkshopChange === 'function') {
      try { S.opts.onWorkshopChange(wsPublicState(), msg || null); } catch (e) { /* app */ }
    }
  }
  var WS_EXTRACT = {
    glass: [0, 0, 240], gpu: [0, 26, 230], gpu2: [0, 26, 230], ram: [0, 10, 150],
    cpu: [0, 60, 170], cooler: [0, 30, 260], mobo: [0, 20, 280], psu: [-190, 40, 120],
    storage: [30, 60, 150],
  };
  var WS_REST_EULER = {
    glass: [-0.16, 0, 0], gpu: [-Math.PI / 2, 0, 0], gpu2: [-Math.PI / 2, 0, 0],
    ram: [Math.PI / 2, 0, 0], cpu: [-Math.PI / 2, 0, 0], cooler: [0, 0, Math.PI / 2],
    mobo: [-Math.PI / 2, 0, 0], psu: [0, 0, 0], storage: [-Math.PI / 2, 0, 0],
    fan: [-Math.PI / 2, 0, 0],
  };
  // Piano opaco esistente sotto il case (disco studio): il tappetino ci
  // sta SOPRA, base a filo, niente geometria sotto quel piano.
  function wsFloorY() { return -S.dims.H / 2 - 19; }
  var WS_MAT = { size: 740, thick: 7, gap: 36 };
  function wsMat() {
    var D = S.dims, half = WS_MAT.size / 2;
    return { cx: D.L / 2 + WS_MAT.gap + half, cz: 0, half: half,
      size: WS_MAT.size, floorY: wsFloorY(), topY: wsFloorY() + WS_MAT.thick };
  }
  function wsMatY() { return wsMat().topY; }
  // 12 zone componenti stampate sul tappetino: 3 colonne x 4 righe
  function wsSlots() {
    var P = wsMat(), slots = [];
    [-210, -55, 100, 255].forEach(function (dz) {
      [-240, 0, 240].forEach(function (dx) { slots.push([P.cx + dx, P.cz + dz]); });
    });
    return slots;
  }
  function wsMatTexture() {
    var P = wsMat();
    return canvasTex(1024, 1024, function (x, w, h) {
      var u = function (dx) { return (dx + P.half) / P.size * w; };
      var v = function (dz) { return (dz + P.half) / P.size * h; };
      var sc = w / P.size;
      var gr = x.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#173845'); gr.addColorStop(0.55, '#122c38'); gr.addColorStop(1, '#0e2530');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(159,232,255,.07)';
      for (var gy = 18; gy < h; gy += 26) for (var gx = 18; gx < w; gx += 26) {
        x.beginPath(); x.arc(gx, gy, 1.6, 0, Math.PI * 2); x.fill();
      }
      var rr = function (a, b, rw, rh, r) {
        x.beginPath();
        x.moveTo(a + r, b); x.arcTo(a + rw, b, a + rw, b + rh, r);
        x.arcTo(a + rw, b + rh, a, b + rh, r); x.arcTo(a, b + rh, a, b, r);
        x.arcTo(a, b, a + rw, b, r); x.closePath();
      };
      x.strokeStyle = 'rgba(46,230,255,.55)'; x.lineWidth = 3;
      rr(14, 14, w - 28, h - 28, 26); x.stroke();
      // striscia posteriore: scomparti viti a sinistra, logo a destra
      x.strokeStyle = 'rgba(159,232,255,.28)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(24, v(-285)); x.lineTo(w - 24, v(-285)); x.stroke();
      for (var i = 0; i < 4; i++) {
        x.strokeStyle = 'rgba(159,232,255,.4)';
        rr(u(-345 + i * 58), v(-362), 50 * sc, 62 * sc, 10); x.stroke();
      }
      x.fillStyle = '#9fe8ff'; x.textAlign = 'right';
      x.font = '700 40px system-ui, sans-serif';
      var matLang = (document.documentElement && document.documentElement.lang) || 'it';
      var matLabels = {
        it: ['officina ratio.', 'tappetino antistatico'],
        en: ['ratio. workshop', 'antistatic work mat'],
        de: ['ratio. werkstatt', 'antistatische arbeitsmatte'],
        fr: ['atelier ratio.', 'tapis de travail antistatique'],
        es: ['taller ratio.', 'alfombrilla antiestática'],
        ar: ['ورشة ratio.', 'بساط عمل مضاد للكهرباء الساكنة'],
        ru: ['мастерская ratio.', 'антистатический коврик'],
        nl: ['ratio. werkplaats', 'antistatische werkmat']
      };
      var matText = matLabels[matLang] || matLabels.it;
      x.fillText(matText[0], w - 36, v(-318));
      x.fillStyle = 'rgba(159,232,255,.55)';
      x.font = '500 21px system-ui, sans-serif';
      x.fillText(matText[1], w - 36, v(-292) + 24);
      // zone componenti (stesse coordinate di wsSlots)
      [-210, -55, 100, 255].forEach(function (dz) {
        [-240, 0, 240].forEach(function (dx) {
          x.strokeStyle = 'rgba(46,230,255,.42)'; x.lineWidth = 2.4;
          rr(u(dx - 107), v(dz - 67), 214 * sc, 134 * sc, 16); x.stroke();
          x.fillStyle = 'rgba(46,230,255,.65)';
          x.beginPath(); x.arc(u(dx), v(dz), 4, 0, Math.PI * 2); x.fill();
        });
      });
      // righello sul bordo anteriore
      x.strokeStyle = 'rgba(159,232,255,.5)'; x.fillStyle = 'rgba(159,232,255,.6)';
      x.lineWidth = 2; x.font = '500 17px system-ui, sans-serif'; x.textAlign = 'center';
      for (var cm = 0; cm <= 70; cm += 5) {
        var rx = u(-350 + cm * 10), tall = cm % 10 === 0;
        x.beginPath(); x.moveTo(rx, h - 16); x.lineTo(rx, h - (tall ? 42 : 30)); x.stroke();
        if (tall) x.fillText(String(cm), rx, h - 50);
      }
    });
  }
  function buildWorkbench(pc, D) {
    // Niente tavolo, niente sfera: tappetino quadrato pulito tipo repair
    // mat, appoggiato sul piano opaco di fianco al case. La base e' a
    // filo col piano (floorY), lo spessore sta tutto sopra.
    var g = new T.THREE.Group();
    g.name = 'workshop-mat';
    var P = wsMat();
    var base = box(P.size, WS_MAT.thick, P.size, mat(0x10262f, 0.85, 0.05),
      P.cx, P.floorY + WS_MAT.thick / 2, P.cz, true);
    base.castShadow = false; base.receiveShadow = true;
    g.add(base);
    var top = plane(P.size - 4, P.size - 4,
      new T.THREE.MeshStandardMaterial({ map: wsMatTexture(), roughness: 0.88, metalness: 0.02 }),
      P.cx, P.topY + 0.6, P.cz);
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    g.add(top);
    // vaschetta viti magnetica bassa nella striscia posteriore
    var trayPos = wsTrayPos();
    var tray = box(224, 4, 66, mat(0x1b2b36, 0.5, 0.55), trayPos.x, P.topY + 2, trayPos.z, true);
    tray.name = 'screw-tray'; g.add(tray);
    g.add(box(208, 2, 52, mat(0x39424e, 0.42, 0.8), trayPos.x, P.topY + 4.4, trayPos.z, true));
    g.visible = !!wsState().on;
    pc.add(g);
    S.workbench = g;
    return g;
  }
  function wsTrayPos() {
    var P = wsMat();
    return new T.THREE.Vector3(P.cx - 240, P.topY + 8, P.cz - 327);
  }
  function wsBounds(part, quat) {
    var holder = part.holder;
    var savedQ = holder.quaternion.clone(), savedP = holder.position.clone();
    holder.quaternion.copy(quat || part.restQuat);
    holder.position.set(0, 0, 0);
    holder.updateMatrixWorld(true);
    var bb = new T.THREE.Box3().setFromObject(holder);
    holder.quaternion.copy(savedQ);
    holder.position.copy(savedP);
    holder.updateMatrixWorld(true);
    return bb;
  }
  function wsRestY(part, quat) {
    return wsMatY() + 1.5 - wsBounds(part, quat).min.y;
  }
  // Posa stabile: il centro viene clampato con l'ingombro vero del pezzo
  // in orientamento di riposo (prima margini fissi 110/85: GPU/scheda
  // madre/vetro sporgevano dal tappetino, i pezzi piccoli non ci arrivavano).
  function wsClampToMat(part, pos) {
    var P = wsMat(), bb = wsBounds(part, part.restQuat);
    var hx = Math.min(P.half - 6, Math.max(18, (bb.max.x - bb.min.x) / 2));
    var hz = Math.min(P.half - 6, Math.max(18, (bb.max.z - bb.min.z) / 2));
    // il bbox puo' non essere centrato sull'holder: compensa lo scostamento
    var ox = (bb.max.x + bb.min.x) / 2, oz = (bb.max.z + bb.min.z) / 2;
    return new T.THREE.Vector3(
      Math.max(P.cx - P.half + hx + 6 - ox, Math.min(P.cx + P.half - hx - 6 - ox, pos.x)),
      wsRestY(part, part.restQuat),
      Math.max(P.cz - P.half + hz + 6 - oz, Math.min(P.cz + P.half - hz - 6 - oz, pos.z)));
  }
  function wsNearestFreeSlot(part, pos) {
    var used = {};
    S.wsParts.forEach(function (p) {
      if (p !== part && p.slot >= 0 && (p.state === 'removed' || p.state === 'held')) used[p.slot] = true;
    });
    var slots = wsSlots(), best = -1, bestD = Infinity;
    slots.forEach(function (sl, i) {
      if (used[i]) return;
      var d = Math.hypot(sl[0] - pos.x, sl[1] - pos.z);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best >= 0 ? best : wsFreeSlot(part);
  }
  // Destinazione di posa: dove l'hai lasciato, dentro il tappetino e
  // senza sovrapporsi a un pezzo gia' appoggiato (in quel caso zona
  // libera piu' vicina). Lo slot segue la posa: niente salti al rebuild.
  function wsDropTarget(part, pos) {
    var target = wsClampToMat(part, pos);
    var bb = wsBounds(part, part.restQuat);
    var hx = (bb.max.x - bb.min.x) / 2, hz = (bb.max.z - bb.min.z) / 2;
    var ox = (bb.max.x + bb.min.x) / 2, oz = (bb.max.z + bb.min.z) / 2;
    var overlaps = S.wsParts.some(function (p) {
      if (p === part || (p.state !== 'removed' && p.state !== 'held')) return false;
      var ob = wsBounds(p, p.restQuat);
      var ohx = (ob.max.x - ob.min.x) / 2, ohz = (ob.max.z - ob.min.z) / 2;
      var oox = (ob.max.x + ob.min.x) / 2, ooz = (ob.max.z + ob.min.z) / 2;
      return Math.abs((target.x + ox) - (p.holder.position.x + oox)) < hx + ohx + 8
        && Math.abs((target.z + oz) - (p.holder.position.z + ooz)) < hz + ohz + 8;
    });
    part.slot = wsNearestFreeSlot(part, target);
    if (overlaps) {
      var sl = wsSlots()[part.slot];
      target = wsClampToMat(part, new T.THREE.Vector3(sl[0], target.y, sl[1]));
    }
    return target;
  }
  function wsSettleOnMat(part, pos) {
    var w = wsState();
    part.state = 'removed';
    part.animKind = 'dropping';
    w.removed[part.id] = Object.assign({ kind: part.kind, label: part.label }, part.detail || {});
    if (part.kind === 'glass') w.glassOff = true;
    var target = wsDropTarget(part, pos || part.holder.position);
    wsArcTo(part, target, part.restQuat, 0.42, function () {
      part.animKind = null;
      wsRefreshAirflow();
      wsNotify(part.label + ' sul tappetino');
    }, 34);
  }
  function registerWorkshopParts(pc, b, D, ctx) {
    var w = wsState();
    S.wsDrag = null; S.wsPendingDrop = null; S.wsPointerDown = false;
    if (S.controls) S.controls.enabled = true;
    S.wsParts = []; S.wsById = {};
    buildWorkbench(pc, D);
    var byName = function (name) {
      var found = null;
      pc.traverse(function (o) { if (!found && o.name === name) found = o; });
      return found;
    };
    var allByPrefix = function (prefix) {
      var out = [];
      pc.traverse(function (o) { if (o.name && o.name.indexOf(prefix) === 0) out.push(o); });
      return out;
    };
    var cables = {};
    pc.children.forEach(function (o) {
      if (o.name && o.name.indexOf('cable-') === 0) cables[o.name] = o;
      if (o.name === 'riser-pcie') cables['riser-pcie'] = o;
    });
    S.wsCables = cables;
    var defs = [];
    var glass = byName('case-glass');
    if (glass) defs.push({ id: 'glass', kind: 'glass', label: 'vetro temperato', objs: [glass] });
    var gpu = byName('gpu');
    if (gpu) defs.push({ id: 'gpu', kind: 'gpu', label: (b.gpu && b.gpu.name) || 'scheda video', objs: [gpu],
      cables: Object.keys(cables).filter(function (k) { return k.indexOf('cable-pcie-') === 0 || k === 'riser-pcie'; }) });
    var gpu2 = byName('gpu-2');
    if (gpu2) defs.push({ id: 'gpu2', kind: 'gpu2', label: (b.gpus[1] && b.gpus[1].name) || 'seconda scheda video', objs: [gpu2],
      cables: Object.keys(cables).filter(function (k) { return k.indexOf('cable-pcie2-') === 0; }) });
    allByPrefix('ram-').filter(function (o) { return /^ram-\d+$/.test(o.name); }).forEach(function (o, i) {
      defs.push({ id: 'ram-' + i, kind: 'ram', label: 'RAM ' + (i + 1) + ' · ' + (o.userData.kitName || ''),
        objs: [o], detail: { gb: o.userData.gb || 8 } });
    });
    if (ctx.coolerObjs && ctx.coolerObjs.length) {
      defs.push({ id: 'cooler', kind: 'cooler', label: (b.cooler && b.cooler.name) || 'dissipatore',
        objs: ctx.coolerObjs, cables: [] });
    }
    var cpu = byName('cpu');
    if (cpu) defs.push({ id: 'cpu', kind: 'cpu', label: (b.cpu && b.cpu.name) || 'CPU', objs: [cpu] });
    allByPrefix('storage-').forEach(function (o, i) {
      defs.push({ id: 'storage-' + i, kind: 'storage', label: o.userData.devName || o.name,
        objs: [o], detail: { storageKind: o.userData.storageKind },
        cables: o.userData.storageKind === 'nvme' ? [] : ['cable-sata'] });
    });
    var fanCounters = {};
    pc.children.filter(function (o) { return o.userData && o.userData.wsFan; }).forEach(function (o) {
      var f = o.userData.wsFan;
      var n = fanCounters[f.position] = (fanCounters[f.position] || 0) + 1;
      var id = 'fan-' + f.position + '-' + (n - 1);
      defs.push({ id: id, kind: 'fan',
        label: 'ventola ' + f.position + ' ' + n + ' · ' + f.name, objs: [o],
        detail: { position: f.position, direction: f.direction, cfm: f.cfm, size: f.size, rpm: f.rpm } });
      // emitter collegato a questa ventola (posizione coincidente)
      S.emitters.forEach(function (e) {
        if (!e.wsId && e.pos.distanceTo(o.position) < 2) e.wsId = id;
      });
    });
    var psu = byName('psu');
    if (psu) defs.push({ id: 'psu', kind: 'psu', label: (b.psu && b.psu.name) || 'alimentatore', objs: [psu],
      cables: Object.keys(cables).filter(function (k) { return /24pin|eps|pcie|sata/.test(k); }) });
    var mobo = byName('motherboard');
    if (mobo) defs.push({ id: 'mobo', kind: 'mobo', label: (b.mobo && b.mobo.name) || 'scheda madre', objs: [mobo],
      cables: ['cable-24pin', 'cable-eps', 'cable-eps-2', 'cable-frontpanel', 'cable-sata'] });

    defs.forEach(function (def) {
      var main = def.objs[0];
      var holder = new T.THREE.Group();
      holder.name = 'ws-' + def.id;
      holder.position.copy(main.position);
      pc.add(holder);
      def.objs.forEach(function (o) {
        o.userData.wsManaged = true;
        holder.attach(o);
        o.traverse(function (m) { m.userData.wsId = def.id; });
      });
      var part = {
        id: def.id, kind: def.kind, label: def.label, holder: holder, objs: def.objs,
        detail: def.detail || {}, cableNames: def.cables || [],
        homePos: holder.position.clone(), homeQuat: holder.quaternion.clone(),
        state: 'installed', slot: -1,
      };
      part.restQuat = new T.THREE.Quaternion().setFromEuler(
        new T.THREE.Euler().fromArray(WS_REST_EULER[def.kind] || [0, 0, 0]));
      // materiali RGB e rotori di questo pezzo: spenti da smontato (niente corrente)
      part.rgbMats = [];
      holder.traverse(function (m) {
        var mats = Array.isArray(m.material) ? m.material : (m.material ? [m.material] : []);
        mats.forEach(function (mt) { if (S.rgbMats.indexOf(mt) >= 0) { mt.userData.wsId = def.id; part.rgbMats.push(mt); } });
      });
      S.fans.forEach(function (f) {
        var inside = false;
        holder.traverse(function (m) { if (m === f.rotor) inside = true; });
        if (inside) f.wsId = def.id;
      });
      S.wsParts.push(part);
      S.wsById[def.id] = part;
    });
    // riapplica stato officina dopo rebuild (cambio componenti a pezzi sul tappetino)
    Object.keys(w.removed).forEach(function (id) {
      var part = S.wsById[id];
      if (!part) { delete w.removed[id]; return; }
      part.state = 'removed';
      wsPlaceOnTable(part, true);
      wsSetCables(part, false);
    });
    if (w.glassOff && S.wsById.glass && !w.removed.glass) {
      w.removed.glass = { kind: 'glass' };
      S.wsById.glass.state = 'removed';
      if (w.on) wsPlaceOnTable(S.wsById.glass, true);
      else wsLeanGlass(S.wsById.glass, true); // fuori officina: appoggiato di fianco
    }
    wsRefreshAirflow();
  }
  function wsSetCables(part, visible) {
    (part.cableNames || []).forEach(function (name) {
      var c = S.wsCables && S.wsCables[name];
      if (!c) return;
      // il cavo torna solo se anche l'altro capo e' montato
      if (visible) {
        var w = wsState();
        if (/cable-pcie2-/.test(name) && (w.removed.gpu2 || w.removed.psu)) return;
        if (/cable-pcie-|riser/.test(name) && (w.removed.gpu || w.removed.psu)) return;
        if (/24pin|eps|frontpanel/.test(name) && (w.removed.mobo || w.removed.psu)) return;
        if (/sata/.test(name) && w.removed.psu) return;
      }
      c.visible = visible;
    });
  }
  function wsRefreshAirflow() {
    var w = wsState();
    S.activeEmitters = (S.emitters || []).filter(function (e) {
      return !e.wsId || !w.removed[e.wsId];
    });
    if (S.airflowObj && S.scene && S.dims) {
      var wasVisible = S.airflowOn;
      S.scene.remove(S.airflowObj.points);
      disposeObject(S.airflowObj.points);
      S.airflowObj = makeAirflow(S.dims);
      S.airflowObj.points.visible = wasVisible;
      S.scene.add(S.airflowObj.points);
    }
  }
  function wsFreeSlot(part) {
    var used = {};
    S.wsParts.forEach(function (p) { if (p !== part && p.slot >= 0 && p.state === 'removed') used[p.slot] = true; });
    var slots = wsSlots();
    for (var i = 0; i < slots.length; i++) if (!used[i]) return i;
    return slots.length - 1;
  }
  function wsTablePos(part) {
    if (part.kind === 'glass') {
      var P = wsMat();
      return new T.THREE.Vector3(P.cx + 185, wsRestY(part, part.restQuat), P.cz - 55);
    }
    if (part.slot < 0) part.slot = wsFreeSlot(part);
    var s = wsSlots()[part.slot];
    return new T.THREE.Vector3(s[0], wsRestY(part, part.restQuat), s[1]);
  }
  function wsPlaceOnTable(part, instant) {
    var target = wsTablePos(part);
    if (instant) {
      part.holder.position.copy(target);
      part.holder.quaternion.copy(part.restQuat);
    }
    return target;
  }
  // --- tween semplici guidati dal render loop ---
  function wsTween(dur, update, done, part) {
    if (!S.tweens) S.tweens = [];
    var tw = { t: 0, dur: Math.max(0.05, dur), update: update, done: done, part: part || null };
    S.tweens.push(tw);
    return tw;
  }
  // Afferrare un pezzo mentre un arco precedente lo muove ancora faceva
  // combattere drag e tween (scatti, poi teletrasporto a fine arco).
  function wsCancelTweens(part) {
    if (!S.tweens) return;
    S.tweens = S.tweens.filter(function (tw) { return tw.part !== part; });
  }
  function wsEase(k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }
  function wsStepTweens(dt) {
    if (!S.tweens || !S.tweens.length) return;
    var list = S.tweens.slice();
    list.forEach(function (tw) {
      tw.t += dt;
      var k = Math.min(1, tw.t / tw.dur);
      try { tw.update(wsEase(k), k); } catch (e) { /* tween */ }
      if (k >= 1) {
        S.tweens.splice(S.tweens.indexOf(tw), 1);
        if (tw.done) try { tw.done(); } catch (e) { /* done */ }
      }
    });
  }
  // Il pezzo in mano insegue il puntatore con smoothing esponenziale
  // indipendente dal frame rate: niente set diretto a ogni pointermove
  // (scatti/jitter), niente salto all'aggancio, orientamento che si
  // assesta da solo in posa sul tappetino.
  function wsStepDrag(dt) {
    var drag = S.wsDrag;
    if (!drag || !drag.moved || !drag.target) return;
    var part = drag.part;
    if (part.state !== 'held' && part.state !== 'removed') return;
    var k = 1 - Math.exp(-dt * 13);
    var delta = drag.target.clone().sub(part.holder.position).multiplyScalar(k);
    var maxStep = 1500 * dt; // tetto velocita': anche se il mouse e' scappato durante l'estrazione, il pezzo lo raggiunge volando, non teletrasportandosi
    if (delta.length() > maxStep) delta.setLength(maxStep);
    part.holder.position.add(delta);
    part.holder.quaternion.slerp(part.restQuat, 1 - Math.exp(-dt * 7));
  }
  function wsArcTo(part, targetPos, targetQuat, dur, done, lift) {
    var p0 = part.holder.position.clone(), q0 = part.holder.quaternion.clone();
    var mid = p0.clone().add(targetPos).multiplyScalar(0.5);
    mid.y = Math.max(p0.y, targetPos.y) + (lift == null ? 150 : lift);
    wsTween(dur, function (e) {
      var a = p0.clone().lerp(mid, e), b = mid.clone().lerp(targetPos, e);
      part.holder.position.copy(a.lerp(b, e));
      part.holder.quaternion.copy(q0).slerp(targetQuat, e);
    }, done, part);
  }
  // viti che si svitano, cadono sul tappetino e restano nella vaschetta
  function wsAnimateScrews(part, installing, done) {
    var screws = [];
    part.holder.traverse(function (m) {
      if (m.name === 'cooler-screw' || (part.kind === 'fan' && m.geometry && m.geometry.type === 'CylinderGeometry' && m.position.length() > 30)) {
        screws.push(m);
      }
    });
    if (!screws.length && (part.kind === 'gpu' || part.kind === 'gpu2' || part.kind === 'psu' || part.kind === 'storage' || part.kind === 'glass')) {
      // vite bracket/retro generica animata a parte
      screws = [null, null];
    }
    if (!screws.length) { done(); return; }
    var D = S.dims;
    var trayPos = wsTrayPos();
    var clones = screws.map(function (m, i) {
      var c;
      if (m) {
        c = m.clone();
        var wp = new T.THREE.Vector3();
        m.getWorldPosition(wp);
        // coordinate pc (il gruppo pc e' all'origine)
        c.position.copy(wp);
        c.quaternion.setFromEuler(new T.THREE.Euler(Math.PI / 2, 0, 0));
        m.visible = installing ? m.visible : false;
      } else {
        c = screw(part.homePos.x - 40 + i * 80, part.homePos.y + 60, part.homePos.z + 70, 4.4);
      }
      c.name = 'ws-falling-screw';
      S.pc.add(c);
      return { mesh: c, from: c.position.clone(), orig: m,
        to: trayPos.clone().add(new T.THREE.Vector3((Math.random() - 0.5) * 44, 4 + i * 1.6, (Math.random() - 0.5) * 44)) };
    });
    var phase = installing ? clones.map(function (c) { return { mesh: c.mesh, from: c.to, to: c.from, orig: c.orig }; }) : clones;
    phase.forEach(function (c) { c.mesh.position.copy(c.from); });
    wsTween(0.85, function (e, raw) {
      phase.forEach(function (c, i) {
        var local = Math.max(0, Math.min(1, raw * 1.25 - i * 0.06));
        var ee = wsEase(local);
        c.mesh.position.lerpVectors(c.from, c.to, ee);
        c.mesh.position.y += Math.sin(ee * Math.PI) * 46 - ee * ee * 18; // svita, sale, cade
        c.mesh.rotation.y += 0.55; // rotazione svitamento
        c.mesh.rotation.x = Math.PI / 2 + Math.sin(ee * Math.PI) * 0.7;
      });
    }, function () {
      phase.forEach(function (c) {
        S.pc.remove(c.mesh);
        if (c.orig) c.orig.visible = true;
      });
      done();
    });
  }
  function wsAnimateClips(part, opening, done) {
    if (part.kind === 'ram') {
      var idx = Number(part.id.split('-')[1] || 0);
      var clips = [];
      if (S.wsById.mobo) S.wsById.mobo.holder.traverse(function (m) {
        if (m.name === 'ram-clip-' + idx + '-0' || m.name === 'ram-clip-' + idx + '-1') clips.push(m);
      });
      clips.forEach(function (c) { if (c.userData.homeRotX == null) c.userData.homeRotX = c.rotation.x; });
      wsTween(0.45, function (e) {
        clips.forEach(function (c) {
          var sgn = c.userData.clipDy > 0 ? 1 : -1;
          c.rotation.x = c.userData.homeRotX + (opening ? e : 1 - e) * sgn * 0.85;
        });
      }, done);
      return;
    }
    if (part.kind === 'gpu' || part.kind === 'gpu2') {
      var latch = null;
      if (S.wsById.mobo) S.wsById.mobo.holder.traverse(function (m) { if (m.name === 'pcie-latch') latch = m; });
      if (latch) {
        wsTween(0.4, function (e) { latch.rotation.z = -0.18 + (opening ? e : 1 - e) * -0.75; }, done);
        return;
      }
    }
    if (part.kind === 'cpu') {
      var lever = null;
      if (S.wsById.mobo) S.wsById.mobo.holder.traverse(function (m) { if (m.name === 'cpu-socket-lever') lever = m; });
      if (lever) {
        wsTween(0.5, function (e) { lever.rotation.z = 0.22 + (opening ? e : 1 - e) * 1.15; }, done);
        return;
      }
    }
    done();
  }
  function wsCanRemove(part) {
    var w = wsState();
    if (part.state !== 'installed') return 'già sul tappetino';
    if (part.kind !== 'glass' && !w.glassOff) return 'prima togli il vetro';
    if (part.kind === 'cpu' && !w.removed.cooler) return 'prima smonta il dissipatore, poi la CPU';
    if (part.kind === 'mobo') {
      var blockers = S.wsParts.filter(function (p) {
        return (['gpu', 'gpu2', 'ram', 'cooler', 'cpu'].indexOf(p.kind) >= 0
          || (p.kind === 'storage' && p.detail.storageKind === 'nvme')) && p.state === 'installed';
      });
      if (blockers.length) return 'prima togli: ' + blockers.map(function (p) { return p.label; }).join(', ');
    }
    return null;
  }
  function wsCanInstall(part) {
    var w = wsState();
    if (part.kind === 'cpu' && w.removed.cooler !== undefined && !w.removed.cooler) return 'la CPU va messa prima del dissipatore';
    if (part.kind === 'cooler' && w.removed.cpu) return 'prima rimetti la CPU, poi il dissipatore';
    if (['gpu', 'gpu2', 'ram', 'cpu'].indexOf(part.kind) >= 0 && w.removed.mobo) return 'prima rimetti la scheda madre';
    if (part.kind === 'storage' && part.detail.storageKind === 'nvme' && w.removed.mobo) return 'prima rimetti la scheda madre';
    return null;
  }
  function wsExtractPos(part) {
    var off = WS_EXTRACT[part.kind] || [0, 40, 200];
    if (part.kind === 'fan') {
      var pos = part.detail.position;
      off = { front: [-190, 30, 60], rear: [190, 30, 60], top: [40, -190, 60],
        bottom: [40, 190, 60], side: [40, 30, 210] }[pos] || [0, 40, 200];
    }
    return part.homePos.clone().add(new T.THREE.Vector3(off[0], off[1], off[2]));
  }
  function wsRemovePart(part, opts) {
    opts = opts || {};
    var w = wsState();
    var err = wsCanRemove(part);
    if (err) { wsNotify(err); return false; }
    wsCancelTweens(part);
    part.state = 'animating';
    part.animKind = 'removing';
    wsAnimateScrews(part, false, function () {
      wsAnimateClips(part, true, function () {
        wsSetCables(part, false);
        var extract = wsExtractPos(part);
        wsArcTo(part, extract, part.holder.quaternion.clone(), 0.65, function () {
          var finish = function () {
            part.state = 'removed';
            part.animKind = null;
            w.removed[part.id] = Object.assign({ kind: part.kind, label: part.label }, part.detail || {});
            if (part.kind === 'glass') w.glassOff = true;
            wsRefreshAirflow();
            wsNotify(part.label + ' sul tappetino' + (part.kind === 'fan' ? ' · airflow aggiornato' : ''));
            if (opts.done) opts.done(part);
          };
          if (opts.hold && S.wsPointerDown && S.wsDrag && S.wsDrag.part === part) {
            // in mano: da qui segue il puntatore con smoothing (wsStepDrag),
            // niente salto dal punto di estrazione al cursore
            part.state = 'held'; part.animKind = null;
            w.removed[part.id] = Object.assign({ kind: part.kind, label: part.label }, part.detail || {});
            if (part.kind === 'glass') w.glassOff = true;
            wsRefreshAirflow();
            wsNotify(part.label + ' in mano · trascina sul tappetino o rimettilo avvicinandolo al case');
            if (opts.done) opts.done(part);
          } else if (S.wsPendingDrop && S.wsPendingDrop.part === part) {
            // rilasciato durante l'estrazione: posa dove ha lasciato il
            // mouse, non in uno slot a caso
            var dropPos = S.wsPendingDrop.pos;
            S.wsPendingDrop = null;
            part.animKind = 'dropping';
            wsArcTo(part, wsDropTarget(part, dropPos), part.restQuat, 0.7, finish, 150);
          } else {
            part.animKind = 'dropping';
            wsArcTo(part, wsTablePos(part), part.restQuat, 0.9, finish, 190);
          }
        }, 60);
      });
    });
    return true;
  }
  function wsInstallPart(part, opts) {
    opts = opts || {};
    var w = wsState();
    var err = wsCanInstall(part);
    if (err) { wsNotify(err); return false; }
    wsCancelTweens(part);
    if (S.wsPendingDrop && S.wsPendingDrop.part === part) S.wsPendingDrop = null;
    part.state = 'animating';
    part.animKind = 'installing';
    var extract = wsExtractPos(part);
    wsArcTo(part, extract, part.homeQuat, 0.9, function () {
      wsArcTo(part, part.homePos.clone(), part.homeQuat, 0.6, function () {
        wsAnimateClips(part, false, function () {
          wsAnimateScrews(part, true, function () {
            part.state = 'installed';
            part.animKind = null;
            part.slot = -1;
            delete w.removed[part.id];
            if (part.kind === 'glass') { w.glassOff = false; w.glassOutside = false; }
            wsSetCables(part, true);
            wsRefreshAirflow();
            wsNotify(part.label + ' rimontato' + (part.kind === 'fan' ? ' · airflow aggiornato' : ''));
            if (opts.done) opts.done(part);
          });
        });
      }, 30);
    }, 190);
    return true;
  }
  // Vetro tolto fuori officina: appoggiato in piedi di fianco al case,
  // sul piano, leggermente inclinato (niente tappetino, niente galleggiamento).
  function wsGlassLeanPose() {
    var D = S.dims;
    return {
      pos: new T.THREE.Vector3(D.L / 2 + 235, wsFloorY() + D.H / 2 - 4, 150),
      quat: new T.THREE.Quaternion().setFromEuler(new T.THREE.Euler(-0.07, -0.42, 0)),
    };
  }
  function wsLeanGlass(part, instant) {
    var pose = wsGlassLeanPose();
    if (instant) {
      part.holder.position.copy(pose.pos);
      part.holder.quaternion.copy(pose.quat);
    }
    return pose;
  }
  function wsResetAll(done, keepGlass) {
    var w = wsState();
    S.wsDrag = null; S.wsPendingDrop = null; S.wsPointerDown = false;
    if (S.controls) S.controls.enabled = true;
    var order = { mobo: 0, cpu: 1, ram: 2, storage: 3, psu: 4, fan: 5, gpu: 6, gpu2: 6, cooler: 7, glass: 8 };
    var queue = S.wsParts.filter(function (p) {
        return (p.state === 'removed' || p.state === 'held') && !(keepGlass && p.kind === 'glass');
      })
      .sort(function (a, b) { return (order[a.kind] || 5) - (order[b.kind] || 5); });
    var next = function () {
      var part = queue.shift();
      if (!part) { if (done) done(); return; }
      if (!wsInstallPart(part, { done: next })) next();
    };
    next();
  }
  function wsFrameCamera() {
    var D = S.dims;
    var w = wsState();
    var mobile = window.innerWidth <= 820 || (window.matchMedia && window.matchMedia('(pointer:coarse)').matches && window.innerWidth <= 1024);
    var portrait = window.innerHeight > window.innerWidth;
    if (w.on) {
      if (mobile) {
        // v79 smartphone: inquadra PC + tappetino + vetro interi, niente tagli laterali
        S.camera.fov = portrait ? 54 : 46;
        S.controls.target.set(D.L / 2 + 300, -70, 0);
        S.camera.position.set(D.L / 2 + 360, D.H * 1.18, portrait ? 2550 : 2050);
        S.controls.maxDistance = 4600;
      } else {
        S.camera.fov = 38;
        S.controls.target.set(D.L / 2 + 270, -50, 0);
        S.camera.position.set(D.L / 2 + 430, D.H * 1.02, 1420);
        S.controls.maxDistance = window.innerWidth <= 820 ? 4600 : 2200;
      }
      S.controls.minDistance = 90;
    } else {
      S.camera.fov = 38;
      S.controls.target.set(0, -6, 0);
      var dist = Math.max(D.L, D.H) * 1.62;
      S.camera.position.set(dist * 0.72, dist * 0.42, dist * 0.95);
      S.controls.minDistance = 320;
      S.controls.maxDistance = mobile ? 4600 : 2200;
    }
    S.camera.updateProjectionMatrix();
    S.controls.update();
  }
  function wsSetWorkshop(on) {
    var w = wsState();
    on = !!on;
    if (on === w.on) return wsPublicState();
    if (on) {
      w.on = true;
      S.exploded = 0; applyExploded();
      if (S.workbench) S.workbench.visible = true;
      var glassIn = S.wsById && S.wsById.glass;
      if (glassIn && glassIn.state === 'removed') {
        wsArcTo(glassIn, wsTablePos(glassIn), glassIn.restQuat, 0.8, null, 160);
      }
      wsFrameCamera();
      wsNotify('officina attiva · togli il vetro, click su un componente per prelevarlo');
    } else {
      var keepGlass = !!w.glassOutside && !!w.glassOff;
      wsResetAll(function () {
        w.on = false;
        if (S.workbench) S.workbench.visible = false;
        var glassOut = S.wsById && S.wsById.glass;
        if (keepGlass && glassOut && glassOut.state === 'removed') {
          var pose = wsGlassLeanPose();
          wsArcTo(glassOut, pose.pos, pose.quat, 0.8, null, 160);
        }
        wsFrameCamera();
        wsNotify(keepGlass ? 'officina chiusa · vetro resta tolto' : 'officina chiusa · tutto rimontato');
      }, keepGlass);
      // stato immediato per la UI; la chiusura completa arriva a rimontaggio finito
      w.on = false;
      if (S.workbench) setTimeout(function () { if (!wsState().on && S.workbench) S.workbench.visible = false; }, 2600);
    }
    return wsPublicState();
  }
  function wsToggleGlass() {
    var w = wsState();
    var glass = S.wsById && S.wsById.glass;
    if (!glass) return wsPublicState();
    if (w.on) { // in officina: smonta/rimonta sul tappetino come prima
      if (glass.state === 'installed') { w.glassOutside = false; wsRemovePart(glass); }
      else if (glass.state === 'removed' || glass.state === 'held') wsInstallPart(glass);
      return wsPublicState();
    }
    // fuori officina: il vetro si toglie lo stesso, senza aprire l'officina.
    // Scivola in avanti e si appoggia in piedi di fianco al case.
    // Se un'animazione e' in corso il click non va perso: si riparte
    // dallo stato dichiarato (glassOff) cancellando i tween.
    if (glass.state === 'animating') {
      wsCancelTweens(glass);
      glass.state = w.glassOff ? 'removed' : 'installed';
      glass.animKind = null;
    }
    if (glass.state === 'installed') {
      wsCancelTweens(glass);
      glass.state = 'animating'; glass.animKind = 'removing';
      var pose = wsGlassLeanPose();
      var out = glass.homePos.clone(); out.z += 240; // prima dritto in avanti
      wsArcTo(glass, out, glass.homeQuat, 0.55, function () {
        wsArcTo(glass, pose.pos, pose.quat, 0.85, function () {
          glass.state = 'removed'; glass.animKind = null;
          w.glassOff = true; w.glassOutside = true;
          w.removed.glass = { kind: 'glass', label: glass.label };
          wsRefreshAirflow();
          wsNotify('vetro tolto · case aperto');
        }, 120);
      }, 10);
      // stato immediato per la UI (etichetta rimetti vetro, airflow +)
      w.glassOff = true; w.glassOutside = true;
      w.removed.glass = { kind: 'glass', label: glass.label };
    } else if (glass.state === 'removed' || glass.state === 'held') {
      wsCancelTweens(glass);
      glass.state = 'animating'; glass.animKind = 'installing';
      var k = S.exploded / 100;
      var target = glass.homePos.clone(); target.z += 380 * k; // rientra anche in esplosa
      var front = target.clone(); front.z += 240;
      wsArcTo(glass, front, glass.homeQuat, 0.85, function () {
        wsArcTo(glass, target, glass.homeQuat, 0.55, function () {
          glass.state = 'installed'; glass.animKind = null; glass.slot = -1;
          w.glassOff = false; w.glassOutside = false;
          delete w.removed.glass;
          wsRefreshAirflow();
          wsNotify('vetro rimontato');
        }, 10);
      }, 140);
      w.glassOff = false; w.glassOutside = false;
      delete w.removed.glass;
    }
    return wsPublicState();
  }
  // --- interazione puntatore officina ---
  function wsPick(ev) {
    if (!S.renderer || !S.wsParts) return null;
    var rect = S.renderer.domElement.getBoundingClientRect();
    var ndc = new T.THREE.Vector2(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    var ray = new T.THREE.Raycaster();
    ray.setFromCamera(ndc, S.camera);
    var holders = S.wsParts.map(function (p) { return p.holder; });
    var hits = ray.intersectObjects(holders, true);
    for (var i = 0; i < hits.length; i++) {
      var id = hits[i].object.userData.wsId;
      if (id && S.wsById[id]) return { part: S.wsById[id], point: hits[i].point };
    }
    return null;
  }
  function wsPointerPlane(ev, planeY) {
    var rect = S.renderer.domElement.getBoundingClientRect();
    var ndc = new T.THREE.Vector2(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    var ray = new T.THREE.Raycaster();
    ray.setFromCamera(ndc, S.camera);
    var plane = new T.THREE.Plane(new T.THREE.Vector3(0, 1, 0), -planeY);
    var out = new T.THREE.Vector3();
    return ray.ray.intersectPlane(plane, out) ? out : null;
  }
  function installWorkshopPointer() {
    var el = S.renderer.domElement;
    var drag = null, rightDrag = null;
    // Altezza di volo sopra il tappetino e offset di presa: il pezzo
    // resta sotto il punto afferrato, il centro non salta sul cursore.
    var liftY = function (part) { return wsRestY(part, part.restQuat) + 72; };
    var dragTarget = function (ev, d) {
      var pt = wsPointerPlane(ev, d.planeY);
      if (!pt) return null;
      var P = wsMat();
      return new T.THREE.Vector3(
        Math.max(-S.dims.L / 2 - 90, Math.min(P.cx + P.half, pt.x + d.offX)),
        d.planeY,
        Math.max(P.cz - P.half - 50, Math.min(P.cz + P.half + 50, pt.z + d.offZ)));
    };
    el.addEventListener('contextmenu', function (e) { if (wsState().on) e.preventDefault(); });
    el.addEventListener('wheel', function (e) {
      // tasto destro tenuto + rotella: avvicina/allontana il pezzo in mano
      // (solo pezzi smontati: prima si poteva spostare anche da montato)
      if (wsState().on && rightDrag && rightDrag.part
          && (rightDrag.part.state === 'removed' || rightDrag.part.state === 'held')) {
        e.preventDefault(); e.stopPropagation();
        var dir = new T.THREE.Vector3();
        S.camera.getWorldDirection(dir);
        rightDrag.part.holder.position.addScaledVector(dir, e.deltaY > 0 ? 26 : -26);
      }
    }, { passive: false, capture: true });
    // Capture: decidiamo PRIMA di OrbitControls. Se il puntatore e' su un
    // pezzo, la camera non parte proprio (prima partiva e poi veniva
    // disabilitata a meta': rotazioni fantasma e stato incastrato).
    el.addEventListener('pointerdown', function (ev) {
      if (!wsState().on || drag || rightDrag) return;
      var hit = wsPick(ev);
      if (!hit) return; // spazio vuoto: orbita libera
      var part = hit.part;
      if (ev.button === 2) {
        // rotazione libera solo da smontato: da montato restava storto nel case
        if (part.state !== 'removed' && part.state !== 'held') return;
        ev.preventDefault(); ev.stopPropagation();
        wsCancelTweens(part);
        if (part.state === 'removed') part.state = 'held';
        part.animKind = null;
        rightDrag = { part: part, x: ev.clientX, y: ev.clientY, pointerId: ev.pointerId };
        wsState().selected = part.id;
        S.controls.enabled = false;
        el.style.cursor = 'grabbing';
        try { el.setPointerCapture(ev.pointerId); } catch (e) { /* capture */ }
        return;
      }
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault(); ev.stopPropagation();
      wsState().selected = part.id;
      S.wsPointerDown = true;
      var wasInstalled = part.state === 'installed';
      var extracting = false;
      if (part.state === 'animating' && part.animKind === 'removing') {
        wasInstalled = true; extracting = true; // estrazione gia' in corso
      } else if (part.state === 'animating') {
        // afferrato mentre si appoggiava/rimontava: ferma l'arco e tienilo
        wsCancelTweens(part);
        part.animKind = null;
        part.state = 'held';
        wasInstalled = false;
      } else if (part.state === 'removed') {
        wsCancelTweens(part);
        part.state = 'held';
      }
      var planeY = liftY(part);
      var pt = wsPointerPlane(ev, planeY);
      drag = { part: part, pointerId: ev.pointerId, x0: ev.clientX, y0: ev.clientY,
        moved: false, wasInstalled: wasInstalled, extracting: extracting,
        planeY: planeY,
        offX: pt ? part.holder.position.x - pt.x : 0,
        offZ: pt ? part.holder.position.z - pt.z : 0,
        target: new T.THREE.Vector3(part.holder.position.x, planeY, part.holder.position.z) };
      S.wsDrag = drag;
      S.controls.enabled = false;
      el.style.cursor = 'grabbing';
      try { el.setPointerCapture(ev.pointerId); } catch (e) { /* capture */ }
    }, { capture: true });
    el.addEventListener('pointermove', function (ev) {
      if (!wsState().on) return;
      if (rightDrag) {
        if (ev.pointerId !== rightDrag.pointerId) return;
        ev.preventDefault(); ev.stopPropagation();
        var dx = ev.clientX - rightDrag.x, dy = ev.clientY - rightDrag.y;
        rightDrag.x = ev.clientX; rightDrag.y = ev.clientY;
        var up = new T.THREE.Vector3(0, 1, 0).applyQuaternion(S.camera.quaternion);
        var right = new T.THREE.Vector3(1, 0, 0).applyQuaternion(S.camera.quaternion);
        var q = new T.THREE.Quaternion().setFromAxisAngle(up, dx * 0.012)
          .multiply(new T.THREE.Quaternion().setFromAxisAngle(right, dy * 0.012));
        rightDrag.part.holder.quaternion.premultiply(q);
        return;
      }
      if (!drag || ev.pointerId !== drag.pointerId) return;
      ev.preventDefault(); ev.stopPropagation();
      if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) > 6) drag.moved = true;
      if (!drag.moved) return;
      var part = drag.part;
      // aggiorna la destinazione anche durante l'estrazione: quando il
      // pezzo arriva in mano sta gia' inseguendo il puntatore
      var target = dragTarget(ev, drag);
      if (target) drag.target.copy(target);
      if (drag.wasInstalled && part.state === 'installed' && !drag.extracting) {
        drag.extracting = true;
        if (!wsRemovePart(part, { hold: true })) {
          // ordine fisico vietato: molla la presa, niente drag fantasma
          drag = null; S.wsDrag = null; S.wsPointerDown = false;
          S.controls.enabled = true; el.style.cursor = 'grab';
        }
      }
    }, { capture: true });
    var finish = function (ev, cancelled) {
      if (rightDrag) {
        if (ev.pointerId !== rightDrag.pointerId) return;
        var rPart = rightDrag.part;
        rightDrag = null;
        S.controls.enabled = true; el.style.cursor = 'grab';
        // dopo l'ispezione il pezzo si riappoggia in posa stabile
        if (rPart.state === 'held') wsSettleOnMat(rPart, rPart.holder.position);
        return;
      }
      if (!drag || ev.pointerId !== drag.pointerId) return;
      var part = drag.part, wasInstalled = drag.wasInstalled, moved = drag.moved;
      var dropPos = drag.target ? drag.target.clone() : part.holder.position.clone();
      drag = null; S.wsDrag = null;
      S.wsPointerDown = false;
      S.controls.enabled = true; el.style.cursor = 'grab';
      if (!moved) {
        if (cancelled) { // un pointercancel non e' un click
          if (part.state === 'held') wsSettleOnMat(part, part.holder.position);
          return;
        }
        // click secco: preleva sul tappetino / rimonta dal tappetino
        if (part.state === 'installed') wsRemovePart(part);
        else if (part.state === 'removed' || part.state === 'held') {
          if (!wsInstallPart(part) && part.state === 'held') wsSettleOnMat(part, part.holder.position);
        }
        return;
      }
      if (part.state === 'animating') {
        // rilasciato durante l'estrazione: posa dove ha lasciato il mouse
        S.wsPendingDrop = { part: part, pos: dropPos };
        return;
      }
      if (part.state !== 'held' && part.state !== 'removed') return;
      // snap rimontaggio solo se davvero sopra/vicino al case; se l'ordine
      // fisico lo vieta, il pezzo si appoggia sul tappetino invece di perdersi
      var nearHome = dropPos.x < S.dims.L / 2 + 10
        || part.holder.position.distanceTo(part.homePos) < 170;
      if (!cancelled && nearHome && wsInstallPart(part)) return;
      wsSettleOnMat(part, dropPos);
    };
    el.addEventListener('pointerup', function (ev) { finish(ev, false); }, { capture: true });
    el.addEventListener('pointercancel', function (ev) { finish(ev, true); }, { capture: true });
    el.addEventListener('dblclick', function (ev) {
      if (!wsState().on) return;
      var hit = wsPick(ev);
      if (!hit) return;
      // ispezione ravvicinata: camera sul pezzo, pin/contatti leggibili
      var target = hit.part.holder.position.clone();
      S.controls.target.copy(target);
      var dir = S.camera.position.clone().sub(target).normalize();
      S.camera.position.copy(target).addScaledVector(dir, 340);
      S.controls.minDistance = 70;
      S.controls.update();
      status('ispezione ' + hit.part.label + ' · tasto destro tenuto ruota il pezzo, rotella avvicina');
    });
  }


  // ---------- mount / update / dispose ----------
  function disposeObject(root) {
    root.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      var mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      mats.forEach(function (m) {
        ['map', 'emissiveMap', 'alphaMap', 'roughnessMap', 'metalnessMap'].forEach(function (k) {
          if (m[k]) m[k].dispose();
        });
        m.dispose();
      });
    });
    _meshTex = null;
  }
  function applyExploded() {
    var k = S.exploded / 100;
    var movedHolders = {};
    S.parts.forEach(function (p) {
      if (p.obj.userData.wsManaged) {
        // pezzi officina montati: si muove l'holder (vetro compreso, prima
        // restava bloccato mentre shroud/pannelli si spostavano). Vale
        // anche in officina: i pezzi montati esplodono, quelli sul
        // tappetino restano dove sono.
        var part = S.wsById && S.wsById[p.obj.userData.wsId];
        if (!part) { p.obj.position.copy(p.base).addScaledVector(p.dir, k); return; }
        if (part.state !== 'installed') return;
        if (movedHolders[part.id]) return;
        movedHolders[part.id] = true;
        part.holder.position.copy(part.homePos).addScaledVector(p.dir, k);
        return;
      }
      p.obj.position.copy(p.base).addScaledVector(p.dir, k);
    });
    if (S.explodedSlider) S.explodedSlider.value = String(S.exploded);
    if (S.explodedVal) S.explodedVal.textContent = Math.round(S.exploded) + '%';
  }
  function normalizeRgb(cfg) {
    cfg = cfg || {};
    return {
      on: cfg.on !== false,
      color: cfg.color || '#22d3ee',
      gpuLogoColor: cfg.gpuLogoColor || null,
      effect: ['static', 'breathing', 'wave', 'rainbow'].indexOf(cfg.effect) >= 0 ? cfg.effect : 'rainbow',
      speed: Math.max(0.1, Math.min(3, cfg.speed == null ? 1 : cfg.speed)),
      brightness: Math.max(0, Math.min(1.6, cfg.brightness == null ? 1 : cfg.brightness)),
      zones: Object.assign({ gpu: true, ram: true, fans: true, logo: true }, cfg.zones || {}),
    };
  }
  function applyRgbFrame(elapsed) {
    var cfg = S.rgbCfg || normalizeRgb(null);
    S.rgbMats.forEach(function (m) {
      var zone = m.userData.rgbZone || 'fans';
      var unplugged = m.userData.wsId && wsState().removed[m.userData.wsId];
      var active = cfg.on && S.rgbOn && cfg.zones[zone] !== false && !unplugged;
      if (!active) { m.emissiveIntensity = 0; return; }
      var t = elapsed * cfg.speed, off = m.userData.rgbOffset || 0;
      var bright = cfg.brightness;
      if (cfg.effect === 'breathing') bright *= 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.2 + off * 6));
      m.emissiveIntensity = (m.userData.rgbBase || 2) * bright;
      if (cfg.effect === 'rainbow') m.emissive.setHSL((t * 0.06 + off) % 1, 0.92, 0.58);
      else if (cfg.effect === 'wave') m.emissive.setHSL((0.52 + 0.38 * Math.sin(t * 1.4 + off * 9)) % 1, 0.9, 0.58);
      else if (zone === 'gpu' && cfg.gpuLogoColor) m.emissive.set(cfg.gpuLogoColor);
      else if (m.userData.rgbTextured && zone === 'gpu' && !cfg.gpuLogoColor && cfg.effect === 'static' && cfg.color === '#22d3ee') m.emissive.set('#ff1a1a');
      else m.emissive.set(cfg.color);
    });
    if (S.interiorLight) {
      var lightOn = cfg.on && S.rgbOn;
      S.interiorLight.intensity = lightOn ? 150000 * cfg.brightness : 0;
      if (cfg.effect === 'rainbow') S.interiorLight.color.setHSL((elapsed * cfg.speed * 0.06) % 1, 0.92, 0.58);
      else if (cfg.gpuLogoColor && cfg.effect === 'static') S.interiorLight.color.set(cfg.gpuLogoColor);
      else S.interiorLight.color.set(cfg.color);
    }
  }
  function rebuild(build) {
    S.buildNorm = normalizeBuild(build);
    if (S.buildNorm.rgb) S.rgbCfg = normalizeRgb(S.buildNorm.rgb);
    if (S.pc) { S.scene.remove(S.pc); disposeObject(S.pc); }
    if (S.airflowObj) { S.scene.remove(S.airflowObj.points); disposeObject(S.airflowObj.points); }
    initMats();
    S.pc = buildPC(S.buildNorm);
    S.scene.add(S.pc);
    S.airflowObj = makeAirflow(S.dims);
    S.airflowObj.points.visible = S.airflowOn;
    S.scene.add(S.airflowObj.points);
    applyExploded();
    // inquadra in base alle dimensioni case
    var D = S.dims;
    S.controls.target.set(0, -6, 0);
    if (!S.cameraFramed) {
      var dist = Math.max(D.L, D.H) * 1.62;
      S.camera.position.set(dist * 0.72, dist * 0.42, dist * 0.95);
      S.cameraFramed = true;
    }
  }
  function resize() {
    if (!S || S.capturing) return;
    var fs = typeof document !== 'undefined' && document.fullscreenElement === S.container;
    var w = fs ? window.innerWidth : (S.container.clientWidth || 960);
    var h = fs ? window.innerHeight : (S.container.clientHeight || 600);
    S.renderer.setSize(w, h, false);
    S.camera.aspect = w / h;
    S.camera.updateProjectionMatrix();
  }
  function buildUI(container) {
    var ui = document.createElement('div');
    ui.setAttribute('data-ratio-pc3d-ui', '');
    ui.style.cssText = 'position:absolute;inset:0;pointer-events:none;font-family:system-ui,sans-serif;z-index:5';
    if (S.opts.ui === false) { container.appendChild(ui); return; }
    var bar = document.createElement('div');
    bar.style.cssText = 'position:absolute;left:10px;right:10px;bottom:10px;display:flex;flex-wrap:wrap;gap:6px;' +
      'align-items:center;pointer-events:none';
    var btn = function (label, fn) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.style.cssText = 'pointer-events:auto;background:rgba(13,17,23,.88);color:#f2f5f7;' +
        'border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:6px 13px;font-size:12.5px;cursor:pointer';
      b.addEventListener('click', fn);
      bar.appendChild(b);
      return b;
    };
    S.airflowBtn = btn('airflow', function () { api.setAirflow(!S.airflowOn); });
    btn('rotazione', function () { api.setAutoRotate(!S.controls.autoRotate); });
    var lab = document.createElement('label');
    lab.style.cssText = 'pointer-events:auto;display:flex;gap:6px;align-items:center;background:rgba(13,17,23,.88);' +
      'color:#f2f5f7;border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:5px 12px;font-size:12.5px';
    lab.innerHTML = '<span>esplosa</span>';
    var slider = document.createElement('input');
    slider.type = 'range'; slider.min = '0'; slider.max = '100'; slider.value = String(S.exploded);
    slider.style.width = '96px';
    slider.setAttribute('aria-label', 'vista esplosa %');
    slider.addEventListener('input', function () { api.setExploded(Number(slider.value)); });
    var val = document.createElement('b'); val.textContent = Math.round(S.exploded) + '%';
    lab.appendChild(slider); lab.appendChild(val);
    bar.appendChild(lab);
    S.explodedSlider = slider; S.explodedVal = val;
    btn('schermo intero', function () { api.toggleFullscreen(); });
    btn('.glb', function () { api.exportGLB().catch(function () {}); });
    btn('.usdz', function () { api.exportUSDZ().catch(function () {}); });
    btn('sfondo 16:9', function () { api.exportWallpaper('horizontal').catch(function () {}); });
    btn('sfondo 9:16', function () { api.exportWallpaper('vertical').catch(function () {}); });
    btn('gif', function () { api.exportGIF().catch(function () {}); });
    ui.appendChild(bar);
    container.appendChild(ui);
  }

  async function mount(container, build, options) {
    if (!container) throw new Error('RatioPC3D.mount: container mancante');
    if (S) api.dispose();
    options = options || {};
    S = {
      container: container, opts: options, fans: [], rgbMats: [], parts: [], emitters: [],
      exploded: Math.max(0, Math.min(100, options.exploded || 0)),
      airflowOn: !!options.airflow, rgbOn: options.rgb !== false,
      rgbCfg: normalizeRgb(options.rgb && typeof options.rgb === 'object' ? options.rgb : (build && build.rgb)),
      capturing: false, busy: false, cameraFramed: false, toast: null, tweens: [],
      workshop: { on: !!(options.workshop && options.workshop.on),
        glassOff: !!(options.workshop && options.workshop.glassOff),
        removed: {}, selected: null },
    };
    if (options.workshop && Array.isArray(options.workshop.removed)) {
      options.workshop.removed.forEach(function (id) { S.workshop.removed[id] = {}; });
    }
    var prevPosition = container.style.position;
    if (!prevPosition || prevPosition === 'static') container.style.position = 'relative';
    var loading = document.createElement('div');
    loading.textContent = 'caricamento pc 3d…';
    loading.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;color:#9aa7b4;' +
      'background:#080b0f;font-family:system-ui,sans-serif;font-size:14px;z-index:4';
    S.loading = loading;
    if (container.clientHeight < 80) container.style.height = 'min(72vh, 640px)';
    S.prevHeight = container.style.height;
    container.appendChild(loading);
    try {
      T = await loadLibs();
    } catch (e) {
      loading.textContent = 'pc 3d non disponibile: impossibile caricare three.js da vendor/ (controlla la connessione o i file statici).';
      throw e;
    }
    var THREE = T.THREE;
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
      renderer.setClearColor(0x05070a, 1);
    } catch (e) {
      loading.textContent = 'pc 3d non disponibile: WebGL non supportato da questo browser/dispositivo.';
      throw e;
    }
    S.renderer = renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 820 ? 1.6 : 2));
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab;background:#05070a;color-scheme:dark';
    container.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    S.scene = scene;
    scene.background = new THREE.Color(0x080b0f);
    scene.fog = new THREE.Fog(0x080b0f, 1600, 3400);
    var pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
    S.pmrem = pmrem;

    S.camera = new THREE.PerspectiveCamera(38, 1.6, 5, 6000);
    S.camera.position.set(620, 330, 820);
    S.controls = new T.OrbitControls(S.camera, renderer.domElement);
    S.controls.enableDamping = true;
    S.controls.dampingFactor = 0.07;
    S.controls.minDistance = 320;
    S.controls.maxDistance = 2200;
    S.controls.maxPolarAngle = Math.PI * 0.56;
    S.controls.autoRotate = !!options.autoRotate;
    S.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    installWorkshopPointer();
    S.controls.autoRotateSpeed = 1.1;

    // luci studio
    var key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(650, 900, 750);
    key.castShadow = true;
    key.shadow.mapSize.set(window.innerWidth < 820 ? 1024 : 2048, window.innerWidth < 820 ? 1024 : 2048);
    key.shadow.camera.left = -560; key.shadow.camera.right = 560;
    key.shadow.camera.top = 560; key.shadow.camera.bottom = -560;
    key.shadow.camera.far = 3000;
    key.shadow.bias = -0.0004;
    scene.add(key);
    var rim = new THREE.PointLight(0x22d3ee, 850000, 3200, 2);
    rim.position.set(-800, 320, -500);
    scene.add(rim);
    var warm = new THREE.PointLight(0xf59e0b, 480000, 2800, 2);
    warm.position.set(760, -160, -420);
    scene.add(warm);
    scene.add(new THREE.AmbientLight(0x8fa3b8, 0.32));

    // pavimento studio con alone radiale + ombra
    var floorTex = canvasTex(1024, 1024, function (x, w, h) {
      var gr = x.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w / 2);
      gr.addColorStop(0, '#1c2733'); gr.addColorStop(0.55, '#10161f'); gr.addColorStop(1, '#080b0f');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
    });
    var floor = new THREE.Mesh(new THREE.CircleGeometry(1150, 64),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.25 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'ratio-floor';
    S.floor = floor;
    scene.add(floor);

    buildUI(container);
    rebuild(build);
    floor.position.y = -S.dims.H / 2 - 19;
    resize();
    // v81: primo frame scuro gia' disegnato prima di scoprire il canvas,
    // cosi' entrando in #pc3d non si vede il flash bianco del buffer vuoto.
    renderer.setClearColor(0x05070a, 1);
    renderer.render(scene, S.camera);
    loading.remove();
    if (S.airflowBtn) S.airflowBtn.style.borderColor = S.airflowOn ? 'rgba(34,211,238,.9)' : 'rgba(255,255,255,.22)';

    if (typeof ResizeObserver !== 'undefined') {
      S.ro = new ResizeObserver(function () { resize(); });
      S.ro.observe(container);
    }
    S.onFsChange = function () {
      // in fullscreen il container deve coprire lo schermo anche se l'app gli
      // ha dato un'altezza inline (es. min(72vh,640px) impostata al mount)
      if (document.fullscreenElement === S.container) {
        S.container.style.width = '100%';
        S.container.style.height = '100%';
        S.container.style.background = '#080b0f';
      } else {
        S.container.style.width = '';
        S.container.style.height = S.prevHeight || '';
        S.container.style.background = '';
      }
      setTimeout(resize, 60);
    };
    document.addEventListener('fullscreenchange', S.onFsChange);

    var clock = new THREE.Clock();
    var elapsed = 0;
    var fanDt = 1 / 60;
    renderer.setAnimationLoop(function () {
      var dt = Math.min(0.05, clock.getDelta());
      elapsed += dt;
      wsStepTweens(dt);
      wsStepDrag(dt);
      // dt ammorbidito (media mobile): un frame lungo/corto non fa
      // scattare le ventole, la rotazione resta sinuosa e continua
      fanDt += (Math.min(dt, 1 / 30) - fanDt) * 0.18;
      S.fans.forEach(function (f) {
        if (f.wsId && wsState().removed[f.wsId]) return; // smontata: niente corrente
        f.rotor.rotation.z -= f.speed * fanDt;
        if (f.blur) f.blur.rotation.z -= f.speed * 0.38 * fanDt;
      });
      applyRgbFrame(elapsed);
      if (S.airflowOn && S.airflowObj) S.airflowObj.step(dt, elapsed);
      if (!S.capturing) S.controls.update();
      renderer.render(scene, S.camera);
    });
    if (wsState().on) wsFrameCamera();
    status('pc 3d pronto · trascina per ruotare, rotella/pinch per zoom');
    return api;
  }

  function requireMounted() {
    if (!S || !S.renderer) throw new Error('pc 3d non montato: chiama prima RatioPC3D.mount(...)');
  }
  function slug() {
    var b = S.buildNorm || {};
    var name = ((b.gpu && b.gpu.name) || 'pc').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 42);
    return 'ratio-' + (name || 'pc');
  }
  function exportClone() {
    var THREE = T.THREE;
    var clone = S.pc.clone(true);
    clone.rotation.y = 0;
    clone.updateMatrixWorld(true);
    // fondi le geometrie per materiale: file molto piu' leggeri (specie .usdz)
    try {
      var byMat = new Map();
      var skipRoots = [];
      clone.traverse(function (o) { if (o.name === 'workshop-mat' || o.name === 'ws-falling-screw') skipRoots.push(o); });
      skipRoots.forEach(function (o) { if (o.parent) o.parent.remove(o); });
      clone.traverse(function (o) {
        if (!o.isMesh || Array.isArray(o.material)) return;
        var geo = o.geometry.clone();
        if (!geo.index) geo = T.mergeVertices(geo);
        Object.keys(geo.attributes).forEach(function (k) {
          if (['position', 'normal', 'uv'].indexOf(k) < 0) geo.deleteAttribute(k);
        });
        if (!geo.attributes.uv) {
          var n = geo.attributes.position.count;
          geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        }
        geo.applyMatrix4(o.matrixWorld);
        var key = o.material.uuid;
        if (!byMat.has(key)) byMat.set(key, { material: o.material, geos: [] });
        byMat.get(key).geos.push(geo);
      });
      var merged = new THREE.Group();
      merged.name = 'ratio-pc';
      merged.userData = clone.userData;
      byMat.forEach(function (entry) {
        var geo = entry.geos.length === 1 ? entry.geos[0] : T.mergeGeometries(entry.geos, false);
        if (!geo) return;
        var mesh = new THREE.Mesh(geo, entry.material);
        merged.add(mesh);
      });
      merged.scale.setScalar(0.001); // mm -> metri (convenzione glTF/USDZ)
      return merged;
    } catch (e) {
      var toRemove = [];
      clone.traverse(function (o) { if (o.isPoints || o.name === 'workshop-mat' || o.name === 'ws-falling-screw') toRemove.push(o); });
      toRemove.forEach(function (o) { o.parent && o.parent.remove(o); });
      clone.scale.setScalar(0.001);
      return clone;
    }
  }
  function guardBusy() {
    requireMounted();
    if (S.busy) throw new Error('export già in corso');
    S.busy = true;
  }

  // compositing sfondo/gif: render webgl + marchio ratio. + specifiche
  function compositeFrame(w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d');
    return {
      canvas: c,
      draw: function () {
        x.fillStyle = '#080b0f'; x.fillRect(0, 0, w, h);
        x.drawImage(S.renderer.domElement, 0, 0, w, h);
        var gr = x.createLinearGradient(0, h * 0.72, 0, h);
        gr.addColorStop(0, 'rgba(8,11,15,0)'); gr.addColorStop(1, 'rgba(8,11,15,.88)');
        x.fillStyle = gr; x.fillRect(0, h * 0.72, w, h * 0.28);
        var b = S.buildNorm || {};
        var pad = Math.round(w * 0.045);
        x.textAlign = 'left';
        x.fillStyle = '#f2f5f7';
        x.font = '700 ' + Math.round(Math.min(w, h) * 0.052) + 'px system-ui, sans-serif';
        x.fillText('ratio.', pad, h - pad - Math.round(Math.min(w, h) * 0.085));
        x.fillStyle = '#b6f09c';
        x.beginPath();
        x.arc(pad + x.measureText('ratio').width + Math.round(Math.min(w, h) * 0.016),
          h - pad - Math.round(Math.min(w, h) * 0.095), Math.round(Math.min(w, h) * 0.011), 0, Math.PI * 2);
        x.fill();
        x.fillStyle = '#c7d2dc';
        x.font = Math.round(Math.min(w, h) * 0.026) + 'px system-ui, sans-serif';
        var spec = [b.cpu && b.cpu.name, b.gpu && b.gpu.name].filter(Boolean).join(' · ').toLowerCase();
        x.fillText(spec, pad, h - pad, w - pad * 2);
      },
    };
  }
  function beginCapture(w, h) {
    S.capturing = true;
    S.savedCam = {
      aspect: S.camera.aspect, pos: S.camera.position.clone(),
      target: S.controls.target.clone(), rotY: S.pc.rotation.y,
    };
    S.renderer.setPixelRatio(1);
    S.renderer.setSize(w, h, false);
    S.camera.aspect = w / h;
    var dist = Math.max(S.dims.L, S.dims.H) * (h > w ? 2.15 : 1.72);
    S.camera.position.set(dist * 0.62, dist * 0.36, dist * 0.92);
    S.camera.lookAt(0, -6, 0);
    S.camera.updateProjectionMatrix();
  }
  function endCapture() {
    S.pc.rotation.y = S.savedCam.rotY;
    S.camera.aspect = S.savedCam.aspect;
    S.camera.position.copy(S.savedCam.pos);
    S.controls.target.copy(S.savedCam.target);
    S.camera.updateProjectionMatrix();
    S.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    S.capturing = false;
    resize();
  }
  var nextFrame = function () { return new Promise(function (r) { requestAnimationFrame(r); }); };

  var api = {
    mount: mount,
    update: async function (build) {
      requireMounted();
      rebuild(build);
      if (S.floor) S.floor.position.y = -S.dims.H / 2 - 19;
    },
    dispose: function () {
      if (!S) return;
      var s = S; S = null;
      try {
        if (s.renderer) s.renderer.setAnimationLoop(null);
        if (s.ro) s.ro.disconnect();
        if (s.onFsChange) document.removeEventListener('fullscreenchange', s.onFsChange);
        if (s.controls) s.controls.dispose();
        if (s.scene) disposeObject(s.scene);
        if (s.pmrem) s.pmrem.dispose();
        if (s.renderer) { s.renderer.dispose(); s.renderer.domElement.remove(); }
        if (s.loading) s.loading.remove();
        var ui = s.container.querySelector('[data-ratio-pc3d-ui]');
        if (ui) ui.remove();
      } catch (e) { /* dispose best-effort */ }
    },
    setAirflow: function (on) {
      requireMounted();
      S.airflowOn = !!on;
      if (S.airflowObj) S.airflowObj.points.visible = S.airflowOn;
      if (S.airflowBtn) S.airflowBtn.style.borderColor = S.airflowOn ? 'rgba(34,211,238,.9)' : 'rgba(255,255,255,.22)';
      status(S.airflowOn ? 'airflow attivo · ciano intake, ambra exhaust' : 'airflow spento');
    },
    setExploded: function (pct) {
      requireMounted();
      if (wsState().on && Number(pct) > 0) { status('vista esplosa disattivata in officina: smonta i pezzi a mano'); return; }
      S.exploded = Math.max(0, Math.min(100, Number(pct) || 0));
      applyExploded();
    },
    setWorkshop: function (on) { requireMounted(); return wsSetWorkshop(on); },
    toggleGlass: function () { requireMounted(); return wsToggleGlass(); },
    resetWorkshop: function () {
      requireMounted();
      wsResetAll(function () { wsNotify('tutto rimontato'); });
      return wsPublicState();
    },
    getWorkshopState: function () { requireMounted(); return wsPublicState(); },
    removePart: function (id) {
      requireMounted();
      var part = S.wsById && S.wsById[id];
      return part ? wsRemovePart(part) : false;
    },
    installPart: function (id) {
      requireMounted();
      var part = S.wsById && S.wsById[id];
      return part ? wsInstallPart(part) : false;
    },
    resize: function () { if (S && S.renderer) resize(); },
    setAutoRotate: function (on) {
      requireMounted();
      S.controls.autoRotate = !!on;
      status(on ? 'rotazione automatica attiva' : 'rotazione automatica spenta');
    },
    setRGB: function (cfg) {
      requireMounted();
      if (typeof cfg === 'boolean') { S.rgbOn = cfg; S.rgbCfg.on = cfg; }
      else if (cfg && typeof cfg === 'object') {
        S.rgbCfg = normalizeRgb(Object.assign({}, S.rgbCfg, cfg,
          { zones: Object.assign({}, S.rgbCfg.zones, cfg.zones || {}) }));
        S.rgbOn = S.rgbCfg.on;
      }
      applyRgbFrame(0);
      return S.rgbCfg;
    },
    toggleFullscreen: async function () {
      requireMounted();
      try {
        if (document.fullscreenElement === S.container) await document.exitFullscreen();
        else if (S.container.requestFullscreen) await S.container.requestFullscreen();
        else if (S.container.webkitRequestFullscreen) S.container.webkitRequestFullscreen();
        else status('schermo intero non supportato su questo browser (iPhone Safari)', 'error');
      } catch (e) {
        status('schermo intero non riuscito: ' + e.message, 'error');
      }
      setTimeout(resize, 80);
    },
    exportGLB: async function () {
      guardBusy();
      try {
        status('genero file 3d .glb…');
        var buf = await new T.GLTFExporter().parseAsync(exportClone(), { binary: true });
        var out = await download(new Blob([buf], { type: 'model/gltf-binary' }), slug() + '.glb');
        status('scaricato ' + out.name + ' (' + Math.round(out.size / 1024) + ' kb)');
        return out;
      } catch (e) {
        status('export .glb fallito: ' + e.message, 'error');
        throw e;
      } finally { if (S) S.busy = false; }
    },
    exportUSDZ: async function () {
      guardBusy();
      try {
        status('genero file 3d .usdz (ar ios)…');
        var bytes = await new T.USDZExporter().parse(exportClone());
        var out = await download(new Blob([bytes], { type: 'model/vnd.usdz+zip' }), slug() + '.usdz');
        status('scaricato ' + out.name + ' (' + Math.round(out.size / 1024) + ' kb)');
        return out;
      } catch (e) {
        status('export .usdz fallito: ' + e.message, 'error');
        throw e;
      } finally { if (S) S.busy = false; }
    },
    exportWallpaper: async function (orient) {
      guardBusy();
      var vertical = orient === 'vertical';
      var w = vertical ? 1080 : 1920, h = vertical ? 1920 : 1080;
      try {
        var comp = compositeFrame(w, h);
        beginCapture(w, h);
        var mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
          .find(function (m) { return window.MediaRecorder && MediaRecorder.isTypeSupported(m); });
        if (!mime || !comp.canvas.captureStream) {
          // fallback onesto: still png alla risoluzione richiesta
          S.pc.rotation.y = 0.5;
          S.renderer.render(S.scene, S.camera);
          comp.draw();
          var blobPng = await new Promise(function (r) { comp.canvas.toBlob(r, 'image/png'); });
          var outPng = await download(blobPng, slug() + '-sfondo-' + w + 'x' + h + '.png');
          status('questo browser non registra webm: scaricato sfondo png ' + w + '×' + h);
          return outPng;
        }
        status('registro sfondo animato ' + w + '×' + h + ' (6s, loop)…');
        var stream = comp.canvas.captureStream(30);
        var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12000000 });
        var chunks = [];
        rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
        var done = new Promise(function (r) { rec.onstop = r; });
        rec.start(200);
        var DUR = 6000, t0 = performance.now();
        while (performance.now() - t0 < DUR) {
          var k = (performance.now() - t0) / DUR;
          S.pc.rotation.y = k * Math.PI * 2;
          await nextFrame();
          comp.draw();
          if (Math.round(k * 10) !== Math.round((k - 0.016) * 10)) {
            status('registro sfondo animato ' + w + '×' + h + ' · ' + Math.round(k * 100) + '%');
          }
        }
        rec.stop();
        await done;
        var blob = new Blob(chunks, { type: 'video/webm' });
        var out = await download(blob, slug() + '-sfondo-' + w + 'x' + h + '.webm');
        status('scaricato ' + out.name + ' (' + (out.size / 1048576).toFixed(1) + ' mb) · loop 6s');
        return out;
      } catch (e) {
        status('export sfondo fallito: ' + e.message, 'error');
        throw e;
      } finally {
        if (S && S.capturing) endCapture();
        if (S) S.busy = false;
      }
    },
    exportGIF: async function () {
      guardBusy();
      var w = 640, h = 360, FRAMES = 36;
      try {
        status('genero gif animata…');
        var comp = compositeFrame(w, h);
        beginCapture(w, h);
        var frames = [];
        for (var i = 0; i < FRAMES; i++) {
          S.pc.rotation.y = i / FRAMES * Math.PI * 2;
          S.renderer.render(S.scene, S.camera);
          comp.draw();
          frames.push(comp.canvas.getContext('2d').getImageData(0, 0, w, h).data);
          if (i % 6 === 5) {
            status('genero gif · frame ' + (i + 1) + '/' + FRAMES);
            await nextFrame();
          }
        }
        endCapture();
        var bytes = gifEncode(frames, w, h, 8); // 12,5 fps, loop
        var out = await download(new Blob([bytes], { type: 'image/gif' }), slug() + '.gif');
        status('scaricata ' + out.name + ' (' + Math.round(out.size / 1024) + ' kb)');
        return out;
      } catch (e) {
        status('export gif fallito: ' + e.message, 'error');
        throw e;
      } finally {
        if (S && S.capturing) endCapture();
        if (S) S.busy = false;
      }
    },
    _internals: { normalizeBuild: normalizeBuild, gifEncode: gifEncode, vendorBase: VENDOR,
      // hook per test headless (non usare in produzione)
      _test: {
        setLibs: function (l) { T = l; },
        setState: function (v) { S = v; },
        getState: function () { return S; },
        initMats: initMats, buildPC: buildPC, makeAirflow: makeAirflow, exportClone: exportClone,
        wsRemovePart: wsRemovePart, wsInstallPart: wsInstallPart, wsStepTweens: wsStepTweens,
        wsPublicState: wsPublicState, wsCanRemove: wsCanRemove, wsCanInstall: wsCanInstall,
        wsStepDrag: wsStepDrag, wsDropTarget: wsDropTarget, wsClampToMat: wsClampToMat, wsSettleOnMat: wsSettleOnMat,
      } },
  };

  if (typeof window !== 'undefined') window.RatioPC3D = api;
})();
