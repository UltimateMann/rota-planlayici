/* Rota Planlayıcı v2 · küçük SVG grafik kitaplığı (dış bağımlılık yok) */
(function (kok) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, at = {}, ust) {
    const e = document.createElementNS(NS, tag);
    for (const k in at) { if (at[k] == null) continue; if (k === 'metin') e.textContent = at[k]; else e.setAttribute(k === 'stil' ? 'style' : k, at[k]); }
    if (ust) ust.appendChild(e);
    return e;
  }
  const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–';
  function adimlar(min, max, n = 4) {
    if (max === min) max = min + 1;
    const ham = (max - min) / n, us = Math.pow(10, Math.floor(Math.log10(ham)));
    const a = [1, 2, 2.5, 5, 10].map(k => k * us).find(k => k >= ham) || ham;
    const l = [], ust = Math.ceil(max / a - 1e-9) * a; for (let v = Math.floor(min / a + 1e-9) * a; v <= ust + a * 0.001; v += a) l.push(+v.toFixed(10));
    return l;
  }
  // ortak ipucu
  let ip;
  function ipucu(html, x, y) {
    if (!ip) { ip = document.createElement('div'); ip.className = 'ipucu'; document.body.appendChild(ip); }
    if (html == null) { ip.classList.remove('acik'); return; }
    ip.innerHTML = html; ip.classList.add('acik');
    const w = ip.offsetWidth, h = ip.offsetHeight;
    ip.style.left = Math.min(window.innerWidth - w - 8, x + 14) + 'px';
    ip.style.top = Math.max(8, y - h - 10) + 'px';
  }
  function temizle(svg) { while (svg.firstChild) svg.removeChild(svg.firstChild); }

  // Çizgi grafik: seriler [{ad, renk, d:[...], kalin, kesik}], x etiketi fonksiyonu
  function cizgi(svg, o) {
    temizle(svg);
    const W = o.w || 640, H = o.h || 240, m = Object.assign({ s: 44, sa: 14, u: 12, a: 28 }, o.kenar || {});
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const n = Math.max(...o.seriler.map(s => s.d.length));
    let ymax = o.ymax ?? Math.max(1e-9, ...o.seriler.flatMap(s => s.d.filter(Number.isFinite)));
    let ymin = o.ymin ?? Math.min(0, ...o.seriler.flatMap(s => s.d.filter(Number.isFinite)));
    const t = adimlar(ymin, ymax, o.adim || 4); ymax = t[t.length - 1]; ymin = t[0];
    const X = i => m.s + (W - m.s - m.sa) * (n <= 1 ? 0.5 : i / (n - 1));
    const Y = v => H - m.a - (H - m.a - m.u) * (v - ymin) / (ymax - ymin || 1);
    const g = el('g', {}, svg);
    const cid = 'kp' + Math.random().toString(36).slice(2, 9);
    el('rect', { x: m.s - 2, y: m.u - 6, width: W - m.s - m.sa + 8, height: H - m.a - m.u + 8 }, el('clipPath', { id: cid }, el('defs', {}, svg)));
    for (const v of t) {
      el('line', { x1: m.s, x2: W - m.sa, y1: Y(v), y2: Y(v), stil: 'stroke:var(--cizgi);stroke-width:1' }, g);
      el('text', { x: m.s - 8, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 11, stil: 'fill:var(--soluk)', metin: (o.yBicim || fmt)(v) }, g);
    }
    el('line', { x1: m.s, x2: W - m.sa, y1: Y(ymin), y2: Y(ymin), stil: 'stroke:var(--cizgi2);stroke-width:1' }, g);
    const xe = o.xEtiket || (i => i + 1);
    const her = Math.max(1, Math.ceil(n / (o.xSay || 8)));
    for (let i = 0; i < n; i += her) el('text', { x: X(i), y: H - m.a + 17, 'text-anchor': 'middle', 'font-size': 11, stil: 'fill:var(--soluk)', metin: xe(i) }, g);
    if (o.yBaslik) el('text', { x: m.s, y: m.u - 2, 'font-size': 11, stil: 'fill:var(--soluk)', metin: o.yBaslik }, g);
    if (o.bant) {   // [{alt:[], ust:[], renk}]
      for (const b of o.bant) {
        let d = ''; b.ust.forEach((v, i) => d += (i ? 'L' : 'M') + X(i) + ',' + Y(v));
        for (let i = b.alt.length - 1; i >= 0; i--) d += 'L' + X(i) + ',' + Y(b.alt[i]);
        el('path', { d: d + 'Z', stil: `fill:${b.renk};opacity:${b.op ?? 0.18}` }, g);
      }
    }
    if (o.yatay) for (const h of o.yatay) {
      el('line', { x1: m.s, x2: W - m.sa, y1: Y(h.v), y2: Y(h.v), stil: `stroke:${h.renk};stroke-width:1.5;stroke-dasharray:5 4` }, g);
      el('text', { x: W - m.sa, y: Y(h.v) - 5, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 600, stil: `fill:${h.renk}`, metin: h.ad }, g);
    }
    for (const s of o.seriler) {
      let d = ''; s.d.forEach((v, i) => { if (Number.isFinite(v)) d += (d ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); });
      el('path', { d, 'clip-path': `url(#${cid})`, stil: `fill:none;stroke:${s.renk};stroke-width:${s.kalin || 2};stroke-linejoin:round;stroke-linecap:round;${s.kesik ? 'stroke-dasharray:6 5;' : ''}` }, g);
      if (s.etiket !== false && s.d.length) {
        const i = s.d.length - 1;
        if (o.sonEtiket) el('text', { x: X(i) + 6, y: Y(s.d[i]) + 4, 'font-size': 11.5, 'font-weight': 650, stil: `fill:${s.renk}`, metin: o.sonEtiket(s) }, g);
      }
    }
    // etkileşim: dikey imleç
    const imlec = el('line', { y1: m.u, y2: H - m.a, stil: 'stroke:var(--soluk);stroke-width:1;opacity:0' }, g);
    const yakala = el('rect', { x: m.s, y: m.u, width: W - m.s - m.sa, height: H - m.a - m.u, stil: 'fill:transparent' }, g);
    yakala.addEventListener('mousemove', ev => {
      const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W;
      const i = Math.max(0, Math.min(n - 1, Math.round((px - m.s) / ((W - m.s - m.sa) / Math.max(1, n - 1)))));
      imlec.setAttribute('x1', X(i)); imlec.setAttribute('x2', X(i)); imlec.style.opacity = .5;
      const sat = o.seriler.map(s => `<div><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${s.renk};margin-right:6px"></span>${s.ad}: <b>${(o.ipBicim || fmt)(s.d[i])}</b></div>`).join('');
      ipucu(`<div style="opacity:.75;margin-bottom:3px">${(o.ipX || xe)(i)}</div>${sat}`, ev.clientX, ev.clientY);
    });
    yakala.addEventListener('mouseleave', () => { imlec.style.opacity = 0; ipucu(null); });
  }

  // Yatay çubuk grafik: satirlar [{ad, v, renk, alt, ust (hata çubuğu), etiket}]
  function cubuk(svg, o) {
    temizle(svg);
    const W = o.w || 520, sh = o.satir || 30, m = Object.assign({ s: o.sol || 150, sa: 110, u: 6, a: 6 }, o.kenar || {});
    const H = m.u + m.a + sh * o.satirlar.length;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const max = o.max ?? Math.max(1e-9, ...o.satirlar.map(r => Math.max(r.v, r.ust ?? 0)));
    const min = Math.min(0, ...o.satirlar.map(r => Math.min(r.v, r.alt ?? 0)));
    const X = v => m.s + (W - m.s - m.sa) * (v - min) / (max - min || 1);
    if (min < 0) el('line', { x1: X(0), x2: X(0), y1: m.u, y2: H - m.a, stil: 'stroke:var(--cizgi2);stroke-width:1' }, svg);
    o.satirlar.forEach((r, k) => {
      const y = m.u + k * sh;
      el('text', { x: m.s - 10, y: y + sh / 2 + 4, 'text-anchor': 'end', 'font-size': 12.5, 'font-weight': r.kalin ? 700 : 500, stil: 'fill:var(--murekkep2)', metin: r.ad }, svg);
      el('rect', { x: Math.min(X(0), X(r.v)), y: y + 5, width: Math.max(2, Math.abs(X(r.v) - X(0))), height: sh - 10, rx: 4, stil: `fill:${r.renk}` }, svg);
      if (r.alt != null && r.ust != null) {
        el('line', { x1: X(r.alt), x2: X(r.ust), y1: y + sh / 2, y2: y + sh / 2, stil: 'stroke:var(--murekkep);stroke-width:1.5;opacity:.6' }, svg);
        for (const v of [r.alt, r.ust]) el('line', { x1: X(v), x2: X(v), y1: y + sh / 2 - 5, y2: y + sh / 2 + 5, stil: 'stroke:var(--murekkep);stroke-width:1.5;opacity:.6' }, svg);
      }
      el('text', { x: Math.max(X(0), X(Math.max(r.v, r.ust ?? r.v))) + 8, y: y + sh / 2 + 4, 'font-size': 12.5, 'font-weight': 650, stil: 'fill:var(--murekkep)', metin: r.etiket ?? fmt(r.v) }, svg);
    });
  }

  // Dolum yelpazesi: P10–P90 bandı, P50 çizgisi, kapasite çizgisi, taşma olasılığı
  function yelpaze(svg, y, o = {}) {
    const n = y.p50.length;
    cizgi(svg, {
      w: o.w || 380, h: o.h || 170, kenar: { s: 38, sa: 10, u: 14, a: 24 },
      seriler: [{ ad: 'Beklenen (P50)', renk: 'var(--mavi)', d: y.p50, kalin: 2.2 }],
      bant: [{ alt: y.p10, ust: y.p90, renk: 'var(--mavi)', op: 0.18 }],
      yatay: [{ v: y.kap, ad: `kapasite ${fmt(y.kap)} L`, renk: 'var(--kirmizi)' }],
      ymax: Math.max(y.kap * 1.15, ...y.p90), ymin: 0, xSay: 7,
      xEtiket: i => i === 0 ? 'bugün' : '+' + i,
      ipX: i => (i === 0 ? 'Bugün' : `${i} gün sonra`) + ` · taşma olasılığı %${fmt(y.tasma[i] * 100)}`,
      ipBicim: v => fmt(v) + ' L', yBicim: v => fmt(v)
    });
  }

  kok.Grafik = { el, fmt, cizgi, cubuk, yelpaze, ipucu, temizle, adimlar };
})(typeof self !== 'undefined' ? self : this);
