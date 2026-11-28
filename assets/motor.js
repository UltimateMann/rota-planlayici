/*
 * Rota Planlayıcı v2 · KARAR VE ROTA MOTORU
 * Akıllı Bitkisel Atık Yağ Toplama ve Dinamik Rota Optimizasyon Sistemi (YTÜ Çok Disiplinli Proje, Grup 2)
 *
 * Saf JavaScript; tarayıcıda (window.Motor) ve Node'da (require) çalışır. Dış kütüphane yok.
 *
 * İçindekiler
 *   1. Yardımcılar: tohumlu rastgele sayı, normal / lognormal, Φ
 *   2. Parametreler (formdaki değerler)
 *   3. Maliyet modeli: yüke bağlı yakıt, CO₂, işçilik (form B5, kirlilik-rotalama)
 *   4. Sefer içi sıra: 2-opt + Or-opt, Held-Karp (≤ 12 durak, kesin)
 *   5. Nokta sınıflama: zorunlu / aday / boş + taşma riski (belirsiz dolum)
 *   6. Çözücüler: klasik, açgözlü ekleme, Clarke-Wright tasarruf, ALNS (uyarlamalı büyük komşuluk araması)
 *   7. Günlük karar: git / bekle / zorunlu, "neden bu nokta?" açıklamaları
 *   8. İleri bakış: ilk uygun gün (Monte Carlo), dolum yelpazesi
 */
(function (kok, kur) {
  const M = kur();
  if (typeof module === 'object' && module.exports) module.exports = M;
  else kok.Motor = M;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ================= 1. Yardımcılar ================= */
  // splitmix32: küçük, hızlı, tohumlu üreteç (aynı tohum → aynı sonuç)
  function rastgele(tohum) {
    let s = (tohum >>> 0) || 1;
    return function () {
      s = (s + 0x9e3779b9) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
    };
  }
  function normal(R) { let u = 0; while (u === 0) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); }
  // ortalaması m, değişkenlik katsayısı cv olan lognormal örnek (günlük dolum hep ≥ 0)
  function lognormal(R, m, cv) {
    if (m <= 0) return 0;
    if (cv <= 1e-9) return m;
    const s2 = Math.log(1 + cv * cv);
    return m * Math.exp(Math.sqrt(s2) * normal(R) - s2 / 2);
  }
  // standart normal dağılım fonksiyonu Φ(z) (Abramowitz & Stegun 26.2.17, hata < 7.5e-8)
  function Phi(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989422804014327 * Math.exp(-z * z / 2);
    const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z >= 0 ? 1 - p : p;
  }
  const kis = (v, a, b) => Math.min(b, Math.max(a, v));
  const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '∞';
  const simdi = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const GUN_AD = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
  // yarın servis yoksa (Cumartesi → Pazartesi) bir sonraki fırsata kalan gün sayısı
  const sonrakiFirsat = dow => (dow === 5 ? 2 : 1);

  /* ================= 2. Parametreler ================= */
  // Form (B5 Yöntem) ve prototip değerleri; (tahmin) olanlar ekiple teyit edilmeli.
  const VARSAYILAN = {
    tankerL: 2000,      // tanker deposu (L)
    bolmeL: 200,        // tankerdeki uygunsuz sıvı bölmesi (L, tahmin)
    bosTuketim: 35,     // boş tankerin tüketimi f₀ (L/100 km)
    yukCeza: 25,        // tam yükte ek tüketim α (%)
    motorin: 90,        // ₺/L (Kasım 2026)
    iscilik: 350,       // şoför + yardımcı (₺/saat)
    hiz: 25,            // şehir içi ortalama hız (km/sa)
    durakDk: 8,         // durak başına pompalama (dk)
    yanDurakDk: 3,      // yan tank boşaltma ek süresi (dk)
    depoDk: 20,         // sefer sonunda depoda boşaltma (dk)
    yagDeger: 18,       // atık yağın değeri (₺/L, prototip varsayımı)
    kabulPay: 10,       // toplama maliyeti yağ değerinin en çok %'si → λ
    azamiGun: 14,       // azami bekleme (gün, tahmin; prototipte 7)
    esik: 85,           // bu doluluktan sonra zorunlu (%)
    minSefer: 60,       // zorunlu nokta yoksa sefere çıkmak için en az tanker doluluğu (%)
    minAday: 30,        // bundan boş noktalar aday olmaz (%)
    riskTol: 10,        // bir sonraki fırsattan önce taşma olasılığı bu değeri geçerse zorunlu (%)
    yanEsik: 80,        // yan tank bu doluluğu geçerse zorunlu (%)
    ef: 2.68,           // kg CO₂ / L motorin (IPCC 2006, 0,84 kg/L)
    vardiya: 8,         // vardiya süresi (saat; aşılırsa uyarı)
    ufukGun: 7,         // aciliyet ufku (gün): bu kadar gün içinde eşiğe ulaşacak noktanın değeri artar
    aciliyetMax: 4,     // aciliyet çarpanı üst sınırı (duyarlılık analiziyle seçildi; 2 → 4: km/1000 L ≈ −%11)
    zorDoldur: false,   // deneme: zorunlu seferde ₺/L'yi düşüren adayları da al (etkisi küçük, kapalı)
    ileriBakis: false,  // deneme: 7 günlük ileri bakışla plan seçimi (rollout; kazanç küçük, 12× yavaş)
    ileriUfuk: 7
  };
  const lambdaTL = P => P.yagDeger * P.kabulPay / 100;   // kabul edilebilir toplama maliyeti (₺/L)

  /* ================= 3. Maliyet modeli ================= */
  // Bacak maliyeti: d · (A + B · Q),  A = f₀·c_m + c_i/v  (₺/km),  B = f₀·c_m·α / Q_maks  (₺/km/L)
  // Sefer maliyeti = Σ bacak + Σ durak süresi·c_i + depoda boşaltma.  (form: F = Σ d_ij f₀ (1 + α Q_ij/Q_maks))
  function baglam(D, noktalar, P) {
    const n = noktalar.length;
    const q = new Float64Array(n + 1), y = new Float64Array(n + 1), w = new Float64Array(n + 1), dur = new Float64Array(n + 1);
    for (let k = 0; k < n; k++) {
      const t = noktalar[k];
      q[k + 1] = kis(t.seviye, 0, t.kap);
      y[k + 1] = kis(t.yanSeviye || 0, 0, t.yanKap || 0);
      w[k + 1] = q[k + 1] + y[k + 1];                       // yakıtı etkileyen yük (yağ + uygunsuz sıvı)
    }
    const fk = P.bosTuketim / 100;
    const A = fk * P.motorin + P.iscilik / P.hiz;
    const B = fk * P.motorin * (P.yukCeza / 100) / P.tankerL;
    for (let i = 1; i <= n; i++) dur[i] = P.iscilik * (P.durakDk + (y[i] > 0.5 ? P.yanDurakDk : 0)) / 60;
    return { D, n, q, y, w, dur, A, B, fk, depoTL: P.iscilik * P.depoDk / 60, Q: P.tankerL, P };
  }

  // hızlı maliyet (₺)
  function seferMaliyet(r, c) {
    if (!r.length) return 0;
    const D = c.D, A = c.A, B = c.B;
    let L = 0, o = 0, tl = c.depoTL;
    for (let k = 0; k < r.length; k++) { const i = r[k]; tl += D[o][i] * (A + B * L) + c.dur[i]; L += c.w[i]; o = i; }
    return tl + D[o][0] * (A + B * L);
  }

  // ayrıntılı değerlendirme (rapor için)
  function seferDegerlendir(r, c) {
    const D = c.D, P = c.P, a = P.yukCeza / 100;
    let L = 0, o = 0, km = 0, yakit = 0, durDk = 0, litre = 0, yan = 0;
    const bacak = [];
    for (const i of r) {
      const d = D[o][i];
      const f = d * c.fk * (1 + a * L / c.Q);
      km += d; yakit += f; bacak.push({ a: o, b: i, km: d, yuk: L, yakit: f });
      L += c.w[i]; litre += c.q[i]; yan += c.y[i];
      durDk += P.durakDk + (c.y[i] > 0.5 ? P.yanDurakDk : 0); o = i;
    }
    if (r.length) {
      const d = D[o][0], f = d * c.fk * (1 + a * L / c.Q);
      km += d; yakit += f; bacak.push({ a: o, b: 0, km: d, yuk: L, yakit: f });
      durDk += P.depoDk;
    }
    const saat = km / P.hiz + durDk / 60;
    const yakitTL = yakit * P.motorin, iscilikTL = saat * P.iscilik;
    return { rota: r.slice(), km, yakit, co2: yakit * P.ef, saat, yakitTL, iscilikTL, maliyet: yakitTL + iscilikTL,
      litre, yanLitre: yan, doluluk: litre / c.Q, bacak };
  }

  function ozetle(seferler, c, odul) {
    const s = seferler.filter(r => r.length).map(r => seferDegerlendir(r, c));
    const top = k => s.reduce((a, t) => a + t[k], 0);
    const litre = top('litre'), maliyet = top('maliyet');
    let deger = 0; if (odul) for (const r of seferler) for (const i of r) deger += odul[i];
    return { seferler: s, sefer: s.length, durak: s.reduce((a, t) => a + t.rota.length, 0),
      km: top('km'), yakit: top('yakit'), co2: top('co2'), saat: top('saat'), yakitTL: top('yakitTL'), iscilikTL: top('iscilikTL'),
      maliyet, litre, yanLitre: top('yanLitre'), doluluk: s.length ? litre / (s.length * c.Q) : 0,
      tlL: litre > 0 ? maliyet / litre : Infinity, amac: maliyet - deger };
  }

  // Sefere i noktasını p konumuna eklemenin maliyet farkı, O(1): önce seferHazirla ile ön toplamlar.
  function seferHazirla(r, c) {
    const n = r.length, L = new Float64Array(n + 1), S = new Float64Array(n + 1);
    let qT = 0, yT = 0;
    for (let p = 1; p <= n; p++) L[p] = L[p - 1] + c.w[r[p - 1]];
    for (let p = n - 1; p >= 0; p--) S[p] = S[p + 1] + c.D[r[p]][p + 1 < n ? r[p + 1] : 0];
    for (const i of r) { qT += c.q[i]; yT += c.y[i]; }
    return { r, L, S, qT, yT };
  }
  function eklemeFarki(h, p, i, c) {
    const r = h.r, n = r.length, D = c.D;
    const u = p === 0 ? 0 : r[p - 1], v = p === n ? 0 : r[p];
    const dd = D[u][i] + D[i][v] - D[u][v];
    return dd * (c.A + c.B * h.L[p]) + c.B * c.w[i] * (D[i][v] + h.S[p]) + c.dur[i];
  }
  const yeniSeferFarki = (i, c) => c.depoTL + c.D[0][i] * c.A + c.D[i][0] * (c.A + c.B * c.w[i]) + c.dur[i];
  const sigar = (h, i, c) => h.qT + c.q[i] <= c.Q + 1e-9 && h.yT + c.y[i] <= c.P.bolmeL + 1e-9;
  // bütün seferlerde en iyi ekleme yeri (yeni sefer açmak da bir seçenek)
  function enIyiEkleme(hz, i, c, yeniSefer = true) {
    let en = null, ikinci = Infinity;
    for (let t = 0; t < hz.length; t++) {
      const h = hz[t]; if (!sigar(h, i, c)) continue;
      let bt = Infinity, bp = -1;
      for (let p = 0; p <= h.r.length; p++) { const d = eklemeFarki(h, p, i, c); if (d < bt) { bt = d; bp = p; } }
      if (!en || bt < en.d) { if (en) ikinci = Math.min(ikinci, en.d); en = { t, p: bp, d: bt }; } else ikinci = Math.min(ikinci, bt);
    }
    if (yeniSefer) {
      const d = yeniSeferFarki(i, c);
      if (!en || d < en.d) { if (en) ikinci = Math.min(ikinci, en.d); en = { t: -1, p: 0, d }; } else ikinci = Math.min(ikinci, d);
    }
    if (en) en.ikinci = ikinci;
    return en;
  }
  function ekle(S, hz, e, i, c) {
    if (e.t < 0) { S.push([i]); hz.push(seferHazirla(S[S.length - 1], c)); return; }
    S[e.t].splice(e.p, 0, i); hz[e.t] = seferHazirla(S[e.t], c);
  }

  /* ================= 4. Sefer içi sıra ================= */
  // 2-opt (parça ters çevirme) + Or-opt (1–3 durağı başka yere taşıma, gerekirse ters); yüke bağlı maliyetle.
  function yerelIyilestir(r, c, tur = 40) {
    if (r.length < 2) return r.slice();
    let en = r.slice(), ec = seferMaliyet(en, c), iyi = true, g = 0;
    const n = en.length;
    while (iyi && g++ < tur) {
      iyi = false;
      for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
        const t = en.slice();
        for (let a = i, b = j; a < b; a++, b--) { const x = t[a]; t[a] = t[b]; t[b] = x; }
        const tc = seferMaliyet(t, c);
        if (tc < ec - 1e-9) { en = t; ec = tc; iyi = true; }
      }
      for (let len = 1; len <= 3 && len < n; len++) for (let i = 0; i + len <= n; i++) {
        const parca = en.slice(i, i + len), kalan = en.slice(0, i).concat(en.slice(i + len));
        for (let k = 0; k <= kalan.length; k++) {
          if (k === i) continue;
          for (let ters = 0; ters < (len > 1 ? 2 : 1); ters++) {
            const pp = ters ? parca.slice().reverse() : parca;
            const t = kalan.slice(0, k).concat(pp, kalan.slice(k));
            const tc = seferMaliyet(t, c);
            if (tc < ec - 1e-9) { en = t; ec = tc; iyi = true; }
          }
        }
      }
    }
    return en;
  }

  // Held-Karp dinamik programlama: n ≤ 12 durakta kesin en iyi sıra. salt=true → yalnız mesafe (karşılaştırma için).
  function heldKarp(r, c, salt = false, sinir = 12) {
    const n = r.length;
    if (n <= 1) return r.slice();
    if (n > sinir) return yerelIyilestir(r, c);
    const D = c.D, A = salt ? 1 : c.A, B = salt ? 0 : c.B;
    const N = 1 << n, wm = new Float64Array(N);
    for (let m = 1; m < N; m++) { const low = m & -m; wm[m] = wm[m ^ low] + c.w[r[31 - Math.clz32(low)]]; }
    const dp = new Float64Array(N * n).fill(Infinity), par = new Int8Array(N * n).fill(-1);
    for (let j = 0; j < n; j++) dp[(1 << j) * n + j] = D[0][r[j]] * A;
    for (let m = 1; m < N; m++) {
      const cm = A + B * wm[m];
      for (let j = 0; j < n; j++) {
        if (!((m >> j) & 1)) continue;
        const v = dp[m * n + j]; if (v === Infinity) continue;
        const Dj = D[r[j]];
        for (let k = 0; k < n; k++) {
          if ((m >> k) & 1) continue;
          const idx = (m | (1 << k)) * n + k, cc = v + Dj[r[k]] * cm;
          if (cc < dp[idx]) { dp[idx] = cc; par[idx] = j; }
        }
      }
    }
    const tam = N - 1, cf = A + B * wm[tam];
    let bj = 0, bv = Infinity;
    for (let j = 0; j < n; j++) { const cc = dp[tam * n + j] + D[r[j]][0] * cf; if (cc < bv) { bv = cc; bj = j; } }
    const sira = []; let m = tam, j = bj;
    while (j >= 0) { sira.push(r[j]); const pj = par[m * n + j]; m ^= 1 << j; j = pj; }
    return sira.reverse();
  }
  const sonSira = (r, c) => (r.length <= 12 ? heldKarp(r, c) : yerelIyilestir(r, c));

  /* ================= 5. Nokta sınıflama ve taşma riski ================= */
  // h gün içinde taşma olasılığı: birikim ~ Normal(μ·Σf, σ²·h)  (günlük lognormal birikimlerin toplamına yaklaşım)
  function tasmaRiski(sev, kap, mu, sd, h, profil, dow) {
    if (!kap) return 0;
    const kalan = kap - sev; if (kalan <= 1e-9) return 1;
    let m = 0; for (let d = 0; d < h; d++) m += mu * (profil ? profil[(dow + d) % 7] : 1);   // bugünden itibaren h günün birikimi
    const s = sd * Math.sqrt(h);
    if (s <= 1e-9) return m >= kalan ? 1 : 0;
    return 1 - Phi((kalan - m) / s);
  }

  function sinifla(noktalar, P, dow) {
    const h = sonrakiFirsat(dow);
    return noktalar.map((t, k) => {
      const i = k + 1, kap = t.kap, sev = kis(t.seviye, 0, kap), dol = kap ? sev / kap : 0;
      const yanDol = t.yanKap ? kis(t.yanSeviye || 0, 0, t.yanKap) / t.yanKap : 0;
      const risk = tasmaRiski(sev, kap, t.hiz, t.hizSd, h, t.profil, dow);
      const risk3 = tasmaRiski(sev, kap, t.hiz, t.hizSd, 3, t.profil, dow);
      const yanRisk = tasmaRiski(t.yanSeviye || 0, t.yanKap || 0, t.yanHiz || 0, t.yanSd || 0, h, null, dow);
      const neden = [];
      if (sev > 0.5 && t.gun >= P.azamiGun) neden.push({ k: 'gun', m: `${t.gun} gündür toplanmadı (azami ${P.azamiGun} gün)` });
      if (dol >= P.esik / 100) neden.push({ k: 'dolu', m: `doluluk %${fmt(dol * 100)} ≥ %${P.esik}` });
      else if (risk >= P.riskTol / 100) neden.push({ k: 'risk', m: h === 1 ? `yarına kadar taşma olasılığı %${fmt(risk * 100)}` : `yarın servis yok; 48 saatte taşma olasılığı %${fmt(risk * 100)}` });
      if (yanDol >= P.yanEsik / 100) neden.push({ k: 'yan', m: `yan tank %${fmt(yanDol * 100)} dolu` });
      else if (yanRisk >= P.riskTol / 100) neden.push({ k: 'yan', m: `yan tank yakında dolacak (olasılık %${fmt(yanRisk * 100)})` });
      const T = t.hiz > 0 ? Math.max(0, (P.esik / 100 * kap - sev) / t.hiz) : Infinity;   // eşiğe kalan gün (beklenen)
      const aciliyet = 1 + ((P.aciliyetMax ?? 2) - 1) * kis((P.ufukGun - T) / P.ufukGun, 0, 1);  // 1 … aciliyetMax
      let tur;
      if (sev <= 0.5 && (t.yanSeviye || 0) <= 0.5) tur = 'bos';
      else if (neden.length) tur = 'zorunlu';
      else if (dol * 100 >= P.minAday) tur = 'aday';
      else tur = 'bos';
      return { i, tur, neden, dol, yanDol, risk, risk3, yanRisk, T, aciliyet, dolmaGun: t.hiz > 0 ? (kap - sev) / t.hiz : Infinity, h };
    });
  }

  /* ================= 6. Çözücüler ================= */
  // Açısal tarama (Gillett & Miller 1974): depo çevresinde açıya göre sırala, en büyük boşluktan başla, kapasiteye göre böl.
  function aciTarama(ids, c, konum) {
    if (!ids.length) return [];
    const p0 = konum[0];
    const a = ids.map(i => [i, Math.atan2(konum[i].y - p0.y, konum[i].x - p0.x)]).sort((x, y) => x[1] - y[1]);
    let bas = 0, enB = -1;
    for (let k = 0; k < a.length; k++) {
      const g = (k + 1 < a.length ? a[k + 1][1] : a[0][1] + 2 * Math.PI) - a[k][1];
      if (g > enB) { enB = g; bas = (k + 1) % a.length; }
    }
    const sirali = a.slice(bas).concat(a.slice(0, bas)).map(x => x[0]);
    const S = []; let cur = [], q = 0, y = 0;
    for (const i of sirali) {
      if (cur.length && (q + c.q[i] > c.Q + 1e-9 || y + c.y[i] > c.P.bolmeL + 1e-9)) { S.push(cur); cur = []; q = 0; y = 0; }
      cur.push(i); q += c.q[i]; y += c.y[i];
    }
    if (cur.length) S.push(cur);
    return S;
  }

  // Klasik yöntem (formdaki karşılaştırma): bugün bütün dolu noktalara uğra.
  function cozKlasik(c, konum) {
    const ids = []; for (let i = 1; i <= c.n; i++) if (c.q[i] > 0.5 || c.y[i] > 0.5) ids.push(i);
    return aciTarama(ids, c, konum).map(r => sonSira(yerelIyilestir(r, c), c));
  }

  // Açgözlü ekleme: zorunlular taramayla seferlere; adaylar "ek maliyet / değer" oranı en iyi olandan eklenir.
  function cozAcgozlu(c, zor, aday, odul, konum) {
    const S = aciTarama(zor, c, konum).map(r => yerelIyilestir(r, c));
    const hz = S.map(r => seferHazirla(r, c));
    const disari = new Set(aday);
    for (;;) {
      let en = null;
      for (const i of disari) {
        const e = enIyiEkleme(hz, i, c); if (!e) continue;
        const oran = e.d / Math.max(1e-9, odul[i]);
        if (oran < 1 && (!en || oran < en.oran)) en = { i, e, oran };
      }
      if (!en) break;
      ekle(S, hz, en.e, en.i, c); disari.delete(en.i);
      const t = en.e.t < 0 ? S.length - 1 : en.e.t;
      S[t] = yerelIyilestir(S[t], c); hz[t] = seferHazirla(S[t], c);
    }
    return S.filter(r => r.length);
  }

  // Clarke & Wright (1964) tasarruf algoritması; birleştirme yönü yüke bağlı gerçek maliyetle seçilir.
  function tasarruf(ids, c) {
    const D = c.D;
    const R = ids.map(i => ({ l: [i], q: c.q[i], y: c.y[i], canli: true }));
    const ait = new Map(); R.forEach((r, k) => ait.set(r.l[0], k));
    const s = [];
    for (let x = 0; x < ids.length; x++) for (let z = x + 1; z < ids.length; z++) {
      const a = ids[x], b = ids[z]; s.push([D[a][0] + D[0][b] - D[a][b], a, b]);
    }
    s.sort((u, v) => v[0] - u[0]);
    for (const [sv, a, b] of s) {
      if (sv <= 1e-9) break;
      const ka = ait.get(a), kb = ait.get(b);
      if (ka === kb) continue;
      const ra = R[ka], rb = R[kb];
      if (ra.q + rb.q > c.Q + 1e-9 || ra.y + rb.y > c.P.bolmeL + 1e-9) continue;
      const aSon = ra.l[ra.l.length - 1] === a, aBas = ra.l[0] === a;
      const bBas = rb.l[0] === b, bSon = rb.l[rb.l.length - 1] === b;
      if (!(aSon || aBas) || !(bBas || bSon)) continue;          // iç noktalar birleştirilemez
      const A1 = aSon ? ra.l : ra.l.slice().reverse();
      const B1 = bBas ? rb.l : rb.l.slice().reverse();
      const m1 = A1.concat(B1), m2 = m1.slice().reverse();
      ra.l = seferMaliyet(m1, c) <= seferMaliyet(m2, c) ? m1 : m2;
      ra.q += rb.q; ra.y += rb.y; rb.canli = false;
      for (const i of rb.l) ait.set(i, ka);
    }
    return R.filter(r => r.canli).map(r => yerelIyilestir(r.l, c));
  }
  // ödül farkındalığıyla budama: çıkarınca amaç iyileşen adayı çıkar; sonra kârlı adayları ekle
  function odulBuda(S, c, zorSet, aday, odul) {
    let degisti = true;
    while (degisti) {
      degisti = false; let en = null;
      S.forEach((r, t) => r.forEach((i, p) => {
        if (zorSet[i]) return;
        const kalan = r.slice(0, p).concat(r.slice(p + 1));
        const kazanc = seferMaliyet(r, c) - seferMaliyet(kalan, c) - odul[i];
        if (kazanc > 1e-6 && (!en || kazanc > en.k)) en = { t, p, k: kazanc };
      }));
      if (en) { S[en.t].splice(en.p, 1); degisti = true; }
    }
    S = S.filter(r => r.length);
    const hz = S.map(r => seferHazirla(r, c));
    const ic = new Set(S.flat());
    for (;;) {
      let en = null;
      for (const i of aday) {
        if (ic.has(i)) continue;
        const e = enIyiEkleme(hz, i, c); if (!e) continue;
        const net = e.d - odul[i];
        if (net < -1e-6 && (!en || net < en.net)) en = { i, e, net };
      }
      if (!en) break;
      ekle(S, hz, en.e, en.i, c); ic.add(en.i);
    }
    return S.map(r => yerelIyilestir(r, c));
  }
  function cozTasarruf(c, zor, aday, odul) {
    const zorSet = new Uint8Array(c.n + 1); zor.forEach(i => zorSet[i] = 1);
    return odulBuda(tasarruf(zor.concat(aday), c), c, zorSet, aday, odul).filter(r => r.length);
  }

  // ALNS (Ropke & Pisinger 2006): yık-onar + benzetimli tavlama kabulü + uyarlamalı operatör ağırlıkları.
  // Amaç = Σ sefer maliyeti − Σ (ziyaret edilen adayların toplama değeri);  zorunlu nokta dışarıda kalamaz.
  function cozALNS(c, zor, aday, odul, baslangic, ayar = {}) {
    const R = rastgele(ayar.tohum || 20261128);
    const iterMax = ayar.iter ?? 600;
    const zorSet = new Uint8Array(c.n + 1); zor.forEach(i => zorSet[i] = 1);
    const kopya = S => S.map(r => r.slice());
    const amac = S => {
      let s = 0; const ic = new Uint8Array(c.n + 1);
      for (const r of S) { s += seferMaliyet(r, c); for (const i of r) { ic[i] = 1; s -= odul[i]; } }
      for (const i of zor) if (!ic[i]) s += 1e6;
      return s;
    };
    const ziyaret = S => S.flat();
    const sil = (S, set) => S.map(r => r.filter(i => !set.has(i))).filter(r => r.length);

    // --- yıkım operatörleri ---
    const yik = [
      { ad: 'Rastgele çıkar', f: (S, q) => { const v = ziyaret(S); const set = new Set(); while (set.size < Math.min(q, v.length)) set.add(v[Math.floor(R() * v.length)]); return set; } },
      { ad: 'En kötüyü çıkar', f: (S, q) => {
        const l = [];
        S.forEach(r => { const tc = seferMaliyet(r, c); r.forEach((i, p) => l.push([i, tc - seferMaliyet(r.slice(0, p).concat(r.slice(p + 1)), c) - odul[i]])); });
        l.sort((a, b) => b[1] - a[1]);
        const set = new Set();
        while (set.size < Math.min(q, l.length)) { const k = Math.floor(Math.pow(R(), 3) * l.length); set.add(l[k][0]); }
        return set; } },
      { ad: 'İlişkili (Shaw) çıkar', f: (S, q) => {
        const v = ziyaret(S); if (!v.length) return new Set();
        const tohum = v[Math.floor(R() * v.length)];
        const l = v.map(i => [i, c.D[tohum][i] * (0.8 + 0.4 * R())]).sort((a, b) => a[1] - b[1]);
        return new Set(l.slice(0, q).map(x => x[0])); } },
      { ad: 'Sefer çıkar', f: (S, q) => {
        if (S.length < 2) { const v = ziyaret(S); const set = new Set(); while (set.size < Math.min(q, v.length)) set.add(v[Math.floor(R() * v.length)]); return set; }
        return new Set(S[Math.floor(R() * S.length)]); } }
    ];
    // --- onarım operatörleri ---
    const bekleyen = (S, cik) => { const ic = new Set(ziyaret(S)); const l = []; for (const i of zor) if (!ic.has(i)) l.push(i); for (const i of aday) if (!ic.has(i)) l.push(i); return l; };
    const onar = [
      { ad: 'Açgözlü ekle', f: (S) => {
        const hz = S.map(r => seferHazirla(r, c)); let b = bekleyen(S);
        for (;;) {
          let en = null;
          for (const i of b) {
            const e = enIyiEkleme(hz, i, c); if (!e) continue;
            const skor = zorSet[i] ? e.d - 1e6 : e.d - odul[i];
            if (skor < -1e-9 && (!en || skor < en.skor)) en = { i, e, skor };
          }
          if (!en) break;
          ekle(S, hz, en.e, en.i, c); b = b.filter(x => x !== en.i);
        }
        return S; } },
      { ad: 'Pişmanlık-2 ekle', f: (S) => {
        const hz = S.map(r => seferHazirla(r, c)); let b = bekleyen(S);
        for (;;) {
          let en = null;
          for (const i of b) {
            const e = enIyiEkleme(hz, i, c); if (!e) continue;
            const net = e.d - (zorSet[i] ? 1e6 : odul[i]);
            if (net >= -1e-9) continue;
            const pis = (Number.isFinite(e.ikinci) ? e.ikinci : e.d + 1e4) - e.d;
            const skor = (zorSet[i] ? 1e9 : 0) + pis;
            if (!en || skor > en.skor) en = { i, e, skor };
          }
          if (!en) break;
          ekle(S, hz, en.e, en.i, c); b = b.filter(x => x !== en.i);
        }
        return S; } }
    ];

    let cur = kopya(baslangic).filter(r => r.length), fc = amac(cur);
    let en = kopya(cur), fe = fc;
    const top = cur.reduce((a, r) => a + seferMaliyet(r, c), 0) || 1000;
    const T0 = 0.05 * top / Math.LN2, sogu = Math.pow(0.002, 1 / Math.max(1, iterMax));
    let T = T0;
    const wy = yik.map(() => 1), wo = onar.map(() => 1), py = yik.map(() => 0), po = onar.map(() => 0), ny = yik.map(() => 0), no = onar.map(() => 0);
    const kullanY = yik.map(() => 0), kullanO = onar.map(() => 0);
    const sec = w => { const s = w.reduce((a, b) => a + b, 0); let x = R() * s; for (let k = 0; k < w.length; k++) { x -= w[k]; if (x <= 0) return k; } return w.length - 1; };
    const gecmis = [{ i: 0, cur: fc, en: fe }];
    const adim = Math.max(1, Math.floor(iterMax / 160));
    const goruldu = new Set();
    const imza = S => S.map(r => r.join(',')).sort().join('|');
    for (let it = 1; it <= iterMax; it++) {
      const v = ziyaret(cur).length;
      const q = Math.max(1, Math.min(v, 1 + Math.floor(R() * Math.max(2, Math.ceil(0.4 * v)))));
      const ky = sec(wy), ko = sec(wo);
      const set = yik[ky].f(cur, q);
      let yeni = onar[ko].f(sil(cur, set));
      yeni = yeni.filter(r => r.length);
      const fn = amac(yeni);
      let puan = 0;
      const im = imza(yeni);
      if (fn < fe - 1e-6) {
        // yeni en iyi: sefer içi sırayı da iyileştir
        yeni = yeni.map(r => yerelIyilestir(r, c));
        const fn2 = amac(yeni);
        en = kopya(yeni); fe = fn2; cur = yeni; fc = fn2; puan = 33;
      } else if (fn < fc - 1e-6) { cur = yeni; fc = fn; puan = goruldu.has(im) ? 0 : 9; }
      else if (R() < Math.exp(-(fn - fc) / Math.max(1e-9, T))) { cur = yeni; fc = fn; puan = goruldu.has(im) ? 0 : 13; }
      goruldu.add(im);
      py[ky] += puan; po[ko] += puan; ny[ky]++; no[ko]++; kullanY[ky]++; kullanO[ko]++;
      if (it % 50 === 0) {
        for (let k = 0; k < wy.length; k++) if (ny[k]) { wy[k] = 0.9 * wy[k] + 0.1 * py[k] / ny[k]; py[k] = 0; ny[k] = 0; }
        for (let k = 0; k < wo.length; k++) if (no[k]) { wo[k] = 0.9 * wo[k] + 0.1 * po[k] / no[k]; po[k] = 0; no[k] = 0; }
        for (let k = 0; k < wy.length; k++) wy[k] = Math.max(0.05, wy[k]);
        for (let k = 0; k < wo.length; k++) wo[k] = Math.max(0.05, wo[k]);
      }
      T *= sogu;
      if (it % adim === 0 || it === iterMax) gecmis.push({ i: it, cur: fc, en: fe });
    }
    const son = en.filter(r => r.length).map(r => sonSira(r, c));
    return { seferler: son, gecmis, operator: {
      yikim: yik.map((o, k) => ({ ad: o.ad, agirlik: wy[k], kullanim: kullanY[k] })),
      onarim: onar.map((o, k) => ({ ad: o.ad, agirlik: wo[k], kullanim: kullanO[k] })) } };
  }

  /* ================= 7. Günlük karar ================= */
  // durum: { noktalar, D, konum, dow }   ayar: { yontem: 'alns'|'tasarruf'|'acgozlu', iter, tohum, acikla }
  function gunlukPlan(durum, P, ayar = {}) {
    const t0 = simdi();
    const c = baglam(durum.D, durum.noktalar, P);
    const sinif = sinifla(durum.noktalar, P, durum.dow);
    const lam = lambdaTL(P);
    const odul = new Float64Array(c.n + 1), zor = [], aday = [];
    for (const s of sinif) {
      if (s.tur === 'zorunlu') zor.push(s.i);
      else if (s.tur === 'aday') { aday.push(s.i); odul[s.i] = lam * s.aciliyet * c.q[s.i]; }
    }
    const yontem = ayar.yontem || 'alns';
    let S, alns = null;
    if (yontem === 'acgozlu') S = cozAcgozlu(c, zor, aday, odul, durum.konum).map(r => sonSira(r, c));
    else if (yontem === 'tasarruf') S = cozTasarruf(c, zor, aday, odul).map(r => sonSira(r, c));
    else {
      const a = cozAcgozlu(c, zor, aday, odul, durum.konum), b = cozTasarruf(c, zor, aday, odul);
      const bas = ozetle(a, c, odul).amac <= ozetle(b, c, odul).amac ? a : b;
      alns = cozALNS(c, zor, aday, odul, bas, ayar);
      S = alns.seferler;
    }
    let oz = ozetle(S, c, odul);
    const ekonomik = o => o.litre > 0 && o.doluluk >= P.minSefer / 100 - 1e-9 && o.tlL <= lam + 1e-9;
    let karar, doldurma = new Set();
    const neden = [];
    if (zor.length) {
      karar = 'zorunlu';
      if (P.zorDoldur) {   // deneme: zorunlu seferde, bugünkü ₺/L'yi düşüren adayları da al
        const hz = S.map(r => seferHazirla(r, c)); const ic = new Set(S.flat());
        for (;;) {
          let en = null; const o0 = ozetle(S, c, odul);
          for (const i of aday) { if (ic.has(i)) continue; const e = enIyiEkleme(hz, i, c, false); if (!e) continue; const m = e.d / Math.max(1, c.q[i]); if (m < o0.tlL && (!en || m < en.m)) en = { i, e, m }; }
          if (!en) break;
          ekle(S, hz, en.e, en.i, c); ic.add(en.i); doldurma.add(en.i);
        }
        S = S.map(r => sonSira(r, c)); oz = ozetle(S, c, odul);
      }
    }
    else if (!aday.length) karar = 'yok';
    else if (ekonomik(oz)) karar = 'git';
    else {
      // tankeri hedef doluluğa getirecek en ucuz ekler (litre başına ek maliyete göre)
      let T = S.map(r => r.slice()); const hz = T.map(r => seferHazirla(r, c)); const ic = new Set(T.flat()); const eklenen = new Set();
      let ok = false;
      for (;;) {
        let en = null;
        for (const i of aday) {
          if (ic.has(i)) continue;
          const e = enIyiEkleme(hz, i, c, T.length === 0); if (!e) continue;
          const m = e.d / Math.max(1, c.q[i]);
          if (!en || m < en.m) en = { i, e, m };
        }
        if (!en) break;
        ekle(T, hz, en.e, en.i, c); ic.add(en.i); eklenen.add(en.i);
        const o2 = ozetle(T.map(r => sonSira(r, c)), c, odul);
        if (ekonomik(o2)) { ok = true; break; }
        if (o2.tlL > 2 * lam && o2.doluluk >= P.minSefer / 100) break;
      }
      if (ok) { S = T.map(r => sonSira(r, c)); oz = ozetle(S, c, odul); doldurma = eklenen; karar = 'git'; }
      else {
        karar = 'bekle';
        if (T.some(r => r.length)) { S = T.map(r => sonSira(r, c)); oz = ozetle(S, c, odul); doldurma = eklenen; }
      }
    }
    if (karar === 'bekle' || karar === 'yok') {
      if (oz.doluluk < P.minSefer / 100) neden.push(`Tanker en çok %${fmt(oz.doluluk * 100)} dolabiliyor (hedef ≥ %${P.minSefer})`);
      if (oz.tlL > lam) neden.push(`Litre başına toplama maliyeti ${fmt(oz.tlL, 2)} ₺ > eşik λ = ${fmt(lam, 2)} ₺`);
      if (karar === 'yok') neden.push('Toplanacak kadar dolu nokta yok');
    }
    const sure = simdi() - t0;
    const sonuc = { karar, neden, yontem, sureMs: sure, ozet: oz, seferler: oz.seferler, sinif, zor, aday, odul, lam, doldurma, dow: durum.dow, alns, c };
    if (ayar.acikla !== false) sonuc.aciklama = acikla(sonuc, c);
    return sonuc;
  }

  // "Neden bu nokta?" — her nokta için karar gerekçesi
  function acikla(pl, c) {
    const rotada = new Map();
    pl.seferler.forEach((s, t) => s.rota.forEach((i, p) => rotada.set(i, { t, p })));
    const hz = pl.seferler.map(s => seferHazirla(s.rota, c));
    return pl.sinif.map(s => {
      const i = s.i, yer = rotada.get(i), out = { i, tur: s.tur, durum: '', satirlar: [], rotada: !!yer, sefer: yer ? yer.t : -1, sira: yer ? yer.p + 1 : 0 };
      const git = pl.karar === 'git' || pl.karar === 'zorunlu';
      if (s.tur === 'zorunlu') {
        out.durum = 'Zorunlu';
        s.neden.forEach(n => out.satirlar.push(n.m));
      } else if (s.tur === 'aday') {
        const esik = pl.lam * s.aciliyet;
        if (yer) {
          const r = pl.seferler[yer.t].rota, kalan = r.filter(x => x !== i);
          const m = (seferMaliyet(r, c) - seferMaliyet(kalan, c)) / Math.max(1, c.q[i]);
          out.durum = pl.doldurma.has(i) ? 'Tankeri doldurmak için' : 'Yol üstünde, ekonomik';
          out.satirlar.push(`Ek maliyet ${fmt(m, 2)} ₺/L ${m <= esik ? '≤' : '>'} eşik ${fmt(esik, 2)} ₺/L`);
          if (s.aciliyet > 1.25) out.satirlar.push(`≈ ${fmt(s.T, 1)} gün sonra zorunlu olacaktı (aciliyet ×${fmt(s.aciliyet, 2)})`);
        } else {
          const e = enIyiEkleme(hz, i, c, hz.length === 0);
          out.durum = 'Bekliyor';
          if (!e) out.satirlar.push('Tanker kapasitesi doldu; sonraki sefere kaldı');
          else out.satirlar.push(`Ek ziyaret maliyeti ${fmt(e.d / Math.max(1, c.q[i]), 2)} ₺/L > eşik ${fmt(esik, 2)} ₺/L (uzak ya da az dolu)`);
          if (Number.isFinite(s.T)) out.satirlar.push(`≈ ${fmt(s.T, 1)} gün sonra %${pl.c.P.esik} eşiğine ulaşır`);
        }
      } else {
        out.durum = 'Bekliyor';
        out.satirlar.push(`Doluluk %${fmt(s.dol * 100)} < %${pl.c.P.minAday}; bugün uğramak ekonomik değil`);
        if (Number.isFinite(s.T)) out.satirlar.push(`≈ ${fmt(s.T, 1)} gün sonra %${pl.c.P.esik} eşiğine ulaşır`);
      }
      if (yer && !git) out.durum += ' (sefer ertelendi)';
      return out;
    });
  }

  /* ================= 7b. İleri bakışlı karar (rollout) ================= */
  // Bugün için birkaç aday plan üretilir (farklı aciliyet çarpanları + "bekle"); her biri önümüzdeki H günün
  // beklenen dolumuyla, temel kuralla ileri simüle edilir. H günlük toplam ₺/L'si en düşük olan plan seçilir.
  function planUygula(noktalar, seferler) {
    const nok = noktalar.map(t => Object.assign({}, t));
    for (const s of seferler) for (const i of (s.rota || s)) { const t = nok[i - 1]; t.seviye = 0; t.yanSeviye = 0; t.gun = 0; }
    return nok;
  }
  function ileriBakisPlan(durum, P, ayar = {}) {
    const t0 = simdi();
    const H = ayar.ufuk || P.ileriUfuk || 7;
    const carpanlar = ayar.carpanlar || [1.5, 2.5, 4, 6];
    const hizli = { yontem: 'acgozlu', acikla: false };
    const varyant = [];
    const ilk = gunlukPlan(durum, P, hizli);
    for (const am of carpanlar) {
      const P2 = Object.assign({}, P, { aciliyetMax: am });
      const pl = am === (P.aciliyetMax ?? 2) ? ilk : gunlukPlan(durum, P2, hizli);
      varyant.push({ ad: `aciliyet ×${fmt(am, 1)}`, am, pl, git: pl.karar === 'git' || pl.karar === 'zorunlu' });
    }
    if (!ilk.zor.length) varyant.push({ ad: 'bekle', am: P.aciliyetMax ?? 2, pl: null, git: false });
    // ileri simülasyon (beklenen dolum, temel kural)
    for (const v of varyant) {
      let nok = v.git ? planUygula(durum.noktalar, v.pl.seferler) : durum.noktalar;
      let maliyet = v.git ? v.pl.ozet.maliyet : 0, litre = v.git ? v.pl.ozet.litre : 0, km = v.git ? v.pl.ozet.km : 0, sefer = v.git ? v.pl.ozet.sefer : 0;
      let dow = durum.dow;
      for (let d = 1; d < H; d++) {
        nok = ilerlet(nok, dow, 1, null); dow = (dow + 1) % 7;
        if (dow === 6) continue;
        const p = gunlukPlan({ noktalar: nok, D: durum.D, konum: durum.konum, dow }, P, hizli);
        if (p.karar === 'git' || p.karar === 'zorunlu') { maliyet += p.ozet.maliyet; litre += p.ozet.litre; km += p.ozet.km; sefer += p.ozet.sefer; nok = planUygula(nok, p.seferler); }
      }
      // ufuk sonunda noktalarda kalan yağ: ortalama ₺/L ile toplanacakmış gibi say (uç etkisini dengeler)
      v.maliyet = maliyet; v.litre = litre; v.km = km; v.sefer = sefer;
      v.tlL = litre > 0 ? maliyet / litre : Infinity;
    }
    let en = varyant[0];
    for (const v of varyant) if (v.tlL < en.tlL - 1e-9) en = v;
    // seçilen planı ALNS ile son hâline getir
    let son;
    if (!en.git) {
      son = gunlukPlan(durum, P, Object.assign({}, ayar, { yontem: 'acgozlu' }));
      if (son.karar === 'git') { son.karar = 'bekle'; son.neden.unshift('İleri bakış: bugün beklemek 7 günlük ₺/L\'yi düşürüyor'); }
    } else {
      son = gunlukPlan(durum, Object.assign({}, P, { aciliyetMax: en.am }), ayar);
      if (son.karar === 'bekle') { son.karar = 'git'; son.neden = [`İleri bakış: bugün gitmek ${H} günlük ₺/L'yi düşürüyor`]; }
    }
    son.ileriBakis = { H, secilen: en.ad, varyant: varyant.map(v => ({ ad: v.ad, git: v.git, tlL: v.tlL, maliyet: v.maliyet, litre: v.litre, km: v.km, sefer: v.sefer })) };
    son.sureMs = simdi() - t0;
    return son;
  }

  /* ================= 8. İleri bakış ================= */
  // Noktaları d gün ilerlet (beklenen ya da örneklenen birikim). Pazar günleri servis yok.
  function ilerlet(noktalar, dow, gunSay, R) {
    return noktalar.map(t => {
      let sev = t.seviye, yan = t.yanSeviye || 0;
      for (let d = 0; d < gunSay; d++) {
        const f = t.profil ? t.profil[(dow + d) % 7] : 1, m = t.hiz * f;
        sev += R ? lognormal(R, m, t.hiz > 0 ? t.hizSd / t.hiz : 0) : m;
        yan += R ? (R() < (t.yanOlay || 0) ? 1 + 3 * R() : 0) : (t.yanHiz || 0);
      }
      return Object.assign({}, t, { seviye: Math.min(t.kap, sev), yanSeviye: Math.min(t.yanKap || 0, yan), gun: t.gun + gunSay });
    });
  }
  // Bekle kararı verildiyse: hangi gün sefere çıkmak uygun olur? mc > 0 → Monte Carlo dağılımı.
  function ilkUygunGun(durum, P, ayar = {}) {
    const ufuk = ayar.ufuk || 21, mc = ayar.mc || 0;
    const tek = R => {
      let nok = durum.noktalar, dow = durum.dow;
      for (let d = 1; d <= ufuk; d++) {
        nok = ilerlet(nok, dow, 1, R); dow = (dow + 1) % 7;
        if (dow === 6) continue;                          // pazar
        const p = gunlukPlan({ noktalar: nok, D: durum.D, konum: durum.konum, dow }, P, { yontem: 'acgozlu', acikla: false });
        if (p.karar === 'git' || p.karar === 'zorunlu') return { d, karar: p.karar, litre: p.ozet.litre, doluluk: p.ozet.doluluk, zor: p.zor.length };
      }
      return null;
    };
    const beklenen = tek(null);
    if (!mc) return { beklenen };
    const R = rastgele(ayar.tohum || 99), sayi = new Map(); let yok = 0; const l = [];
    for (let k = 0; k < mc; k++) { const r = tek(R); if (r) { l.push(r.d); sayi.set(r.d, (sayi.get(r.d) || 0) + 1); } else yok++; }
    l.sort((a, b) => a - b);
    const yuzde = p => l.length ? l[Math.min(l.length - 1, Math.floor(p * l.length))] : null;
    return { beklenen, dagilim: [...sayi.entries()].sort((a, b) => a[0] - b[0]).map(([d, n]) => ({ d, olas: n / mc })), p10: yuzde(0.1), p50: yuzde(0.5), p90: yuzde(0.9), yok: yok / mc, mc };
  }
  // Bir noktanın önümüzdeki günlerdeki doluluk yelpazesi (P10–P50–P90) ve taşma olasılığı — Monte Carlo
  function dolumYelpazesi(t, dow, ayar = {}) {
    const gun = ayar.gun || 14, n = ayar.n || 400, R = rastgele(ayar.tohum || 7);
    const yol = Array.from({ length: gun + 1 }, () => new Float64Array(n));
    const tas = new Float64Array(gun + 1);
    const cv = t.hiz > 0 ? t.hizSd / t.hiz : 0;
    for (let k = 0; k < n; k++) {
      let s = t.seviye, tasti = false; yol[0][k] = s;
      for (let d = 1; d <= gun; d++) {
        s += lognormal(R, t.hiz * (t.profil ? t.profil[(dow + d - 1) % 7] : 1), cv);
        if (s >= t.kap) tasti = true;
        yol[d][k] = Math.min(s, t.kap * 1.6);
        if (tasti) tas[d]++;
      }
    }
    const p = (arr, q) => { const a = Array.from(arr).sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; };
    return { gun, p10: yol.map(a => p(a, 0.1)), p50: yol.map(a => p(a, 0.5)), p90: yol.map(a => p(a, 0.9)), tasma: Array.from(tas).map(v => v / n), kap: t.kap };
  }

  // Aynı sefer: en kısa sıra (yalnız mesafe) ile en az yakıtlı sıra (yüke bağlı) karşılaştırması
  // (karşılaştırma için Held-Karp 15 durağa kadar; ana planda formdaki sınır 12)
  function siraKarsilastir(r, c) {
    if (r.length < 2 || r.length > 15) return null;
    const kisa = heldKarp(r, c, true, 15), yakit = heldKarp(r, c, false, 15);
    const yerel = yerelIyilestir(M_karistir(r), c);
    return { kisa: seferDegerlendir(kisa, c), yakit: seferDegerlendir(yakit, c), yerel: seferDegerlendir(yerel, c) };
  }
  // sezgiseli adil sınamak için başlangıç sırası tohumlu olarak karıştırılır
  function M_karistir(r) { const R = rastgele(r.length * 7919 + r[0]); const a = r.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // Algoritma karşılaştırma modu: aynı günü dört yöntemle çöz
  function algoritmaKarsilastir(durum, P, ayar = {}) {
    const c = baglam(durum.D, durum.noktalar, P);
    const sinif = sinifla(durum.noktalar, P, durum.dow), lam = lambdaTL(P);
    const odul = new Float64Array(c.n + 1), zor = [], aday = [];
    for (const s of sinif) { if (s.tur === 'zorunlu') zor.push(s.i); else if (s.tur === 'aday') { aday.push(s.i); odul[s.i] = lam * s.aciliyet * c.q[s.i]; } }
    const olc = (ad, kisa, f) => { const t0 = simdi(); const r = f(); const ms = simdi() - t0; const S = r.seferler || r; return { ad, kisa, ms, ozet: ozetle(S, c, odul), ek: r.seferler ? r : null }; };
    const sonuc = [];
    sonuc.push(olc('Klasik: bugün bütün dolu noktalar', 'klasik', () => cozKlasik(c, durum.konum)));
    sonuc.push(olc('Açgözlü ekleme + 2-opt', 'acgozlu', () => cozAcgozlu(c, zor, aday, odul, durum.konum)));
    sonuc.push(olc('Tasarruf (Clarke-Wright) + 2-opt', 'tasarruf', () => cozTasarruf(c, zor, aday, odul)));
    sonuc.push(olc('ALNS + Held-Karp', 'alns', () => {
      const a = cozAcgozlu(c, zor, aday, odul, durum.konum), b = cozTasarruf(c, zor, aday, odul);
      const bas = ozetle(a, c, odul).amac <= ozetle(b, c, odul).amac ? a : b;
      return cozALNS(c, zor, aday, odul, bas, ayar);
    }));
    return { sonuc, c, zor, aday, odul, lam };
  }

  return {
    rastgele, normal, lognormal, Phi, fmt, GUN_AD, sonrakiFirsat, VARSAYILAN, lambdaTL,
    baglam, seferMaliyet, seferDegerlendir, ozetle, seferHazirla, eklemeFarki, enIyiEkleme,
    yerelIyilestir, heldKarp, sonSira, tasmaRiski, sinifla, aciTarama, cozKlasik, cozAcgozlu, tasarruf, cozTasarruf, cozALNS,
    gunlukPlan, ileriBakisPlan, planUygula, acikla, ilerlet, ilkUygunGun, dolumYelpazesi, siraKarsilastir, algoritmaKarsilastir
  };
});
