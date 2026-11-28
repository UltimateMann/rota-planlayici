/* Rota Planlayıcı v2 · çevrimdışı SVG şehir haritası, rotalar ve tanker animasyonu */
(function (kok) {
  'use strict';
  const el = kok.Grafik.el, fmt = kok.Grafik.fmt;
  const SEFER_RENK = ['#2a78d6', '#6250d6', '#1baf7a', '#eb6834', '#c2185b'];
  const dolRenk = p => (p >= 0.85 ? '#e34948' : p >= 0.5 ? '#eda100' : '#1baf7a');

  function olcekPoligon(q, k) {
    const cx = q.reduce((a, p) => a + p.x, 0) / q.length, cy = q.reduce((a, p) => a + p.y, 0) / q.length;
    return q.map(p => `${(cx + (p.x - cx) * k).toFixed(1)},${(cy + (p.y - cy) * k).toFixed(1)}`).join(' ');
  }

  function kur(svg, sehir, ayar = {}) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute('viewBox', `0 0 ${sehir.W} ${sehir.H}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const defs = el('defs', {}, svg);
    const f = el('filter', { id: 'golge' + (ayar.sade ? 'm' : ''), x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    el('feDropShadow', { dx: 0, dy: 1.5, stdDeviation: 2.2, 'flood-color': '#000', 'flood-opacity': 0.22 }, f);
    const g = {};
    for (const k of ['zemin', 'blok', 'nehir', 'yol', 'rota', 'etiket', 'nokta', 'depo', 'tanker']) g[k] = el('g', { 'data-katman': k }, svg);
    el('rect', { x: -400, y: -400, width: sehir.W + 800, height: sehir.H + 800, stil: 'fill:var(--kara)' }, g.zemin);
    // bloklar
    const renk = { konut: 'var(--blok)', ticaret: 'var(--ticaret)', sanayi: 'var(--sanayi)', park: 'var(--park)' };
    for (const b of sehir.bloklar) {
      if (b.tur === 'nehir') continue;
      const st = `fill:${renk[b.tur]};stroke:${renk[b.tur]};stroke-width:8;stroke-linejoin:round`;
      if (b.capraz) {
        el('polygon', { points: olcekPoligon([b.q[0], b.q[1], b.q[2]], 0.7), stil: st }, g.blok);
        el('polygon', { points: olcekPoligon([b.q[0], b.q[2], b.q[3]], 0.7), stil: st }, g.blok);
      } else el('polygon', { points: olcekPoligon(b.q, 0.8), stil: st }, g.blok);
      if (b.tur === 'park' && !ayar.sade) {
        const cx = b.q.reduce((a, p) => a + p.x, 0) / 4, cy = b.q.reduce((a, p) => a + p.y, 0) / 4;
        for (const [dx, dy] of [[-14, -8], [10, -12], [-4, 10], [16, 8]]) el('circle', { cx: cx + dx, cy: cy + dy, r: 6, stil: 'fill:#1baf7a;opacity:.18' }, g.blok);
      }
    }
    // nehir
    let sol = '', sag = '';
    const yl = []; for (let y = -40; y <= sehir.H + 40; y += 10) yl.push(y);
    yl.forEach((y, k) => { sol += (k ? 'L' : 'M') + (sehir.nehirX(y) - 26).toFixed(1) + ',' + y; });
    for (let k = yl.length - 1; k >= 0; k--) sag += 'L' + (sehir.nehirX(yl[k]) + 26).toFixed(1) + ',' + yl[k];
    el('path', { d: sol + sag + 'Z', stil: 'fill:var(--nehir);stroke:var(--nehir-kenar);stroke-width:2' }, g.nehir);
    // yollar (tür başına tek path)
    const tip = { sokak: [6, 2.6], cevre: [8, 3], ana: [11, 3.2], bulvar: [11, 3.2], kopru: [11, 5] };
    const yolD = {};
    for (const k of sehir.kenarlar) {
      if (k.kapali) continue;
      const A = sehir.dugum[k.a], B = sehir.dugum[k.b];
      yolD[k.tur] = (yolD[k.tur] || '') + `M${A.x.toFixed(1)},${A.y.toFixed(1)}L${B.x.toFixed(1)},${B.y.toFixed(1)}`;
    }
    const sira = ['sokak', 'cevre', 'ana', 'bulvar', 'kopru'];
    const olc = ayar.sade ? 0.7 : 1;
    for (const t of sira) if (yolD[t]) {
      const anaMi = t !== 'sokak' && t !== 'cevre';
      el('path', { d: yolD[t], stil: `fill:none;stroke:${t === 'kopru' ? '#8e98a6' : anaMi ? 'var(--ana-kenar)' : 'var(--yol-kenar)'};stroke-width:${(tip[t][0] + tip[t][1]) * olc};stroke-linecap:round` }, g.yol);
    }
    for (const t of sira) if (yolD[t]) {
      const anaMi = t !== 'sokak' && t !== 'cevre';
      el('path', { d: yolD[t], stil: `fill:none;stroke:${anaMi ? 'var(--ana)' : 'var(--yol)'};stroke-width:${tip[t][0] * olc};stroke-linecap:round` }, g.yol);
    }
    if (!ayar.sade) {
      // mahalle adı: noktalardan ve dereden uzak en yakın yere yerleştir
      const yer = m => {
        const yari = m.ad.length * 9.6; let en = { x: m.x, y: m.y, s: -Infinity };
        for (let dx = -200; dx <= 200; dx += 20) for (let dy = -100; dy <= 100; dy += 20) {
          const x = m.x + dx, y = m.y + dy;
          if (Math.abs(x - sehir.nehirX(y)) < yari + 34 || x - yari < 70 || x + yari > sehir.W - 70 || y < 70 || y > sehir.H - 50) continue;
          let d = Infinity;
          for (const p of sehir.konum) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(p.x - x) - yari), Math.max(0, Math.abs(p.y - (y - 7)) - 11)));
          const skor = Math.min(d, 46) - 0.06 * Math.hypot(dx, dy);
          if (skor > en.s) en = { x, y, s: skor };
        }
        return en;
      };
      for (const m0 of sehir.mahalle) { const m = Object.assign({}, m0, yer(m0)); el('text', { x: m.x, y: m.y, 'text-anchor': 'middle', 'font-size': 21, 'font-weight': 700, 'letter-spacing': 5, stil: 'fill:var(--etiket);paint-order:stroke;stroke:var(--kara);stroke-width:6px;stroke-linejoin:round;opacity:.92;pointer-events:none', metin: m.ad.toLocaleUpperCase('tr-TR') }, g.etiket); }
      const ry = 760, rx = sehir.nehirX(ry);
      el('text', { x: rx + 5, y: ry, 'text-anchor': 'middle', 'font-size': 14, 'font-style': 'italic', transform: `rotate(-84 ${rx + 5} ${ry})`, stil: 'fill:var(--nehir-kenar);font-weight:600;letter-spacing:2px', metin: 'Değirmen Deresi' }, g.etiket);
    }
    // depo
    const d = sehir.konum[0];
    const dg = el('g', { transform: `translate(${d.x},${d.y})`, filter: `url(#golge${ayar.sade ? 'm' : ''})` }, g.depo);
    el('rect', { x: -17, y: -17, width: 34, height: 34, rx: 9, stil: 'fill:var(--lacivert)' }, dg);
    el('path', { d: 'M-9,6 L-9,-3 L0,-9 L9,-3 L9,6 Z M-4,6 L-4,0 L4,0 L4,6', stil: 'fill:none;stroke:var(--yuzey);stroke-width:2.2;stroke-linejoin:round' }, dg);
    if (!ayar.sade) el('text', { x: 0, y: 34, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, stil: 'fill:var(--murekkep);paint-order:stroke;stroke:var(--kara);stroke-width:4px', metin: 'Depo' }, dg);
    return { svg, sehir, g, ayar };
  }

  // noktalar: [{i, dol, yanDol, durum:'zorunlu'|'rota'|'bekle', sefer, sira, ad}]
  function noktalariCiz(h, veri, secili, olay = {}) {
    const G = h.g.nokta; while (G.firstChild) G.removeChild(G.firstChild);
    const C = 2 * Math.PI * 15;
    for (const v of veri) {
      const p = h.sehir.konum[v.i];
      const g = el('g', { class: 'nokta', transform: `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`, 'data-i': v.i }, G);
      const tr = v.sefer >= 0 ? SEFER_RENK[v.sefer % SEFER_RENK.length] : null;
      if (secili === v.i) el('circle', { r: 26, class: 'nabiz', stil: 'fill:none;stroke:var(--mavi);stroke-width:3' }, g);
      if (tr) el('circle', { r: 22, class: 'halo', stil: `fill:${tr};fill-opacity:.16;stroke:${tr};stroke-width:2.6` }, g);
      else el('circle', { r: 21, class: 'halo', stil: 'fill:var(--yuzey);opacity:0' }, g);
      const ic = el('g', { filter: 'url(#golge)', stil: v.durum === 'bekle' ? 'opacity:.6' : '' }, g);
      el('circle', { r: 16.5, stil: 'fill:var(--yuzey);stroke:var(--cizgi2);stroke-width:1' }, ic);
      el('circle', { r: 15, stil: 'fill:none;stroke:var(--yuzey3);stroke-width:4.5' }, ic);
      const halka = el('circle', { r: 15, transform: 'rotate(-90)', class: 'dolum', stil: `fill:none;stroke:${dolRenk(v.dol)};stroke-width:4.5;stroke-dasharray:${(Math.max(0.02, v.dol) * C).toFixed(1)} ${C.toFixed(1)};stroke-linecap:round;transition:stroke-dasharray .5s` }, ic);
      halka.dataset.c = C;
      el('text', { y: 4.3, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 750, stil: 'fill:var(--murekkep)', metin: v.i }, ic);
      if (v.durum === 'zorunlu') {
        el('circle', { cx: -15, cy: -15, r: 7.5, stil: 'fill:#e34948;stroke:var(--yuzey);stroke-width:1.6' }, g);
        el('text', { x: -15, y: -11.3, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 800, stil: 'fill:#fff', metin: '!' }, g);
      }
      if (v.yanDol >= 0.3) {
        const yr = v.yanDol >= 0.8 ? '#e34948' : '#6250d6';
        el('rect', { x: 12, y: -24, width: 10, height: 14, rx: 2.5, stil: 'fill:var(--yuzey);stroke:var(--murekkep2);stroke-width:1.2' }, g);
        el('rect', { x: 13.5, y: -11.5 - 11 * v.yanDol, width: 7, height: 11 * v.yanDol, rx: 1.2, class: 'yan', stil: `fill:${yr}` }, g);
      }
      if (tr && v.sira) {
        el('circle', { cx: 16, cy: 15, r: 8.5, stil: `fill:${tr};stroke:var(--yuzey);stroke-width:1.6` }, g);
        el('text', { x: 16, y: 18.6, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 750, stil: 'fill:#fff', metin: v.sira }, g);
      }
      g.addEventListener('click', () => olay.sec && olay.sec(v.i));
      g.addEventListener('mousemove', ev => kok.Grafik.ipucu(`<b>${v.i} · ${v.ad}</b><br>Ana bidon %${fmt(v.dol * 100)} · yan tank %${fmt(v.yanDol * 100)}<br>${v.ozet || ''}`, ev.clientX, ev.clientY));
      g.addEventListener('mouseleave', () => kok.Grafik.ipucu(null));
    }
  }

  // sefer çizgisi noktaları (yol ağı üzerinden)
  function seferCizgisi(sehir, rota) {
    const dur = [0, ...rota, 0]; const parca = [];
    for (let k = 0; k + 1 < dur.length; k++) parca.push(kok.Sehir.yol(sehir, dur[k], dur[k + 1]));
    return parca;
  }
  function rotalariCiz(h, seferler, ayar = {}) {
    const G = h.g.rota; while (G.firstChild) G.removeChild(G.firstChild);
    const out = [];
    seferler.forEach((s, t) => {
      const parca = seferCizgisi(h.sehir, s.rota);
      let d = ''; parca.forEach(p => p.forEach(([x, y], k) => { d += (d && k === 0 ? 'L' : d ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1); }));
      const renk = ayar.renk ? ayar.renk[t] : SEFER_RENK[t % SEFER_RENK.length];
      const g = el('g', { stil: ayar.soluk ? 'opacity:.35' : '' }, G);
      el('path', { d, stil: `fill:none;stroke:var(--yuzey);stroke-width:${ayar.ince ? 7 : 11};stroke-linejoin:round;stroke-linecap:round;opacity:.9` }, g);
      el('path', { d, stil: `fill:none;stroke:${renk};stroke-width:${ayar.ince ? 3.5 : 5.5};stroke-linejoin:round;stroke-linecap:round;${ayar.kesik ? 'stroke-dasharray:10 8;' : ''}` }, g);
      if (!ayar.ince) el('path', { d, class: 'rota-akis', stil: 'fill:none;stroke:#fff;stroke-width:2;stroke-dasharray:2 14;stroke-linecap:round;opacity:.9' }, g);
      out.push({ parca, renk });
    });
    return out;
  }

  // Tanker animasyonu. seferler: [{rota, bacak:[{yuk, km, yakit}]}]
  function animasyon(h, seferler, c, cb = {}) {
    const G = h.g.tanker; while (G.firstChild) G.removeChild(G.firstChild);
    const bacaklar = [];
    seferler.forEach((s, t) => {
      const parca = seferCizgisi(h.sehir, s.rota);
      parca.forEach((pts, k) => {
        let L = 0; const kum = [0];
        for (let j = 1; j < pts.length; j++) { L += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]); kum.push(L); }
        bacaklar.push({ t, pts, kum, L, hedef: k < s.rota.length ? s.rota[k] : 0, bacak: s.bacak[k] });
      });
    });
    const toplamL = bacaklar.reduce((a, b) => a + b.L, 0) || 1;
    const sure = Math.max(7000, Math.min(16000, toplamL * 3.2)) * (cb.hizCarpan || 1);
    const bekle = 380;
    const tk = el('g', { filter: 'url(#golge)' }, G);
    const govde = el('g', {}, tk);
    el('rect', { x: -15, y: -7, width: 22, height: 14, rx: 6, stil: 'fill:var(--yag);stroke:var(--yag-kenar);stroke-width:1.5' }, govde);
    const kabin = el('rect', { x: 7, y: -6.5, width: 9, height: 13, rx: 3, stil: 'fill:var(--lacivert)' }, govde);
    el('rect', { x: 11.5, y: -4.5, width: 3, height: 9, rx: 1, stil: 'fill:var(--yuzey);opacity:.85' }, govde);
    let b = 0, s0 = performance.now(), dur = false, bekl = 0, gecen = 0, km = 0, yakit = 0, yuk = 0, iptal = false;
    const hizPx = toplamL / sure;
    function konum(bk, s) {
      const { pts, kum } = bk; let j = 1; while (j < kum.length - 1 && kum[j] < s) j++;
      const a = pts[j - 1], z = pts[j], seg = kum[j] - kum[j - 1] || 1, u = Math.min(1, Math.max(0, (s - kum[j - 1]) / seg));
      return [a[0] + (z[0] - a[0]) * u, a[1] + (z[1] - a[1]) * u, Math.atan2(z[1] - a[1], z[0] - a[0])];
    }
    function kare(t) {
      if (iptal) return;
      const dt = t - s0; s0 = t;
      if (bekl > 0) { bekl -= dt; requestAnimationFrame(kare); return; }
      const bk = bacaklar[b]; if (!bk) { cb.bitti && cb.bitti(); return; }
      kabin.style.fill = SEFER_RENK[bk.t % SEFER_RENK.length];
      gecen += dt * hizPx;
      const s = Math.min(bk.L, gecen);
      const [x, y, a] = konum(bk, s);
      const derece = a * 180 / Math.PI, ters = Math.abs(derece) > 90;
      tk.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${(ters ? derece + 180 : derece).toFixed(1)}) scale(${ters ? -1 : 1},1)`);
      const oran = bk.L ? s / bk.L : 1;
      cb.ilerle && cb.ilerle({ km: km + bk.bacak.km * oran, yakit: yakit + bk.bacak.yakit * oran, yuk, sefer: bk.t });
      if (s >= bk.L - 1e-6) {
        km += bk.bacak.km; yakit += bk.bacak.yakit; gecen = 0; b++;
        if (bk.hedef) { yuk += c.q[bk.hedef]; cb.durak && cb.durak(bk.hedef, { km, yakit, yuk, sefer: bk.t }); bekl = bekle; }
        else { cb.depo && cb.depo({ km, yakit, yuk, sefer: bk.t }); yuk = 0; bekl = bacaklar[b] ? 650 : 0; }
      }
      requestAnimationFrame(kare);
    }
    requestAnimationFrame(t => { s0 = t; kare(t); });
    return { durdur() { iptal = true; while (G.firstChild) G.removeChild(G.firstChild); } };
  }

  kok.Harita = { kur, noktalariCiz, rotalariCiz, animasyon, SEFER_RENK, dolRenk, seferCizgisi };
})(typeof self !== 'undefined' ? self : this);
