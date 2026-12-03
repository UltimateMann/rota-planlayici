/*
 * Rota Planlayıcı v2 · TEMSİLİ ŞEHİR, TOPLAMA NOKTALARI VE SENARYOLAR
 * Çevrimdışı çalışır: yol ağı tohumlu olarak üretilir, mesafeler Dijkstra ile yol üzerinden hesaplanır.
 * 1 harita birimi = 10 m → harita 14 km × 9 km.
 */
(function (kok, kur) {
  const M = (typeof module === 'object' && module.exports) ? require('./motor.js') : kok.Motor;
  const S = kur(M);
  if (typeof module === 'object' && module.exports) module.exports = S;
  else kok.Sehir = S;
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  const W = 1400, H = 900, SUT = 14, SAT = 9, KM = 0.01;
  const NEHIR_SUT = 5;                // nehir 5. ve 6. sütun arasından geçer

  function karistir(a, R) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // basit O(N²) Dijkstra (N ≈ 150 düğüm)
  function dijkstra(kaynak, kom, N) {
    const uz = new Float64Array(N).fill(Infinity), once = new Int32Array(N).fill(-1), bitti = new Uint8Array(N);
    uz[kaynak] = 0;
    for (let it = 0; it < N; it++) {
      let u = -1, b = Infinity;
      for (let v = 0; v < N; v++) if (!bitti[v] && uz[v] < b) { b = uz[v]; u = v; }
      if (u < 0) break;
      bitti[u] = 1;
      for (const [v, w] of kom[u]) if (uz[u] + w < uz[v]) { uz[v] = uz[u] + w; once[v] = u; }
    }
    return { uz, once };
  }

  function sehirUret(tohum = 2026, ayar = {}) {
    const NOKTA = ayar.nokta || 20;
    const R = M.rastgele(tohum);
    const mx = 60, my = 60, sx = (W - 2 * mx) / (SUT - 1), sy = (H - 2 * my) / (SAT - 1);
    const id = (c, r) => r * SUT + c;
    const dugum = [];
    for (let r = 0; r < SAT; r++) for (let c = 0; c < SUT; c++) {
      const kenar = c === 0 || c === SUT - 1 || r === 0 || r === SAT - 1;
      const j = kenar ? 3 : 20;
      let x = mx + c * sx + (R() - 0.5) * j, y = my + r * sy + (R() - 0.5) * j;
      if (c === NEHIR_SUT) x -= 14; if (c === NEHIR_SUT + 1) x += 14;     // nehir kıyısı
      dugum.push({ x, y, c, r });
    }
    // nehrin orta çizgisi (yumuşak)
    const nehirX = y => {
      const r = (y - my) / sy, r0 = Math.max(0, Math.min(SAT - 1, Math.floor(r))), r1 = Math.min(SAT - 1, r0 + 1), t = Math.max(0, Math.min(1, r - r0));
      const xa = (dugum[id(NEHIR_SUT, r0)].x + dugum[id(NEHIR_SUT + 1, r0)].x) / 2, xb = (dugum[id(NEHIR_SUT, r1)].x + dugum[id(NEHIR_SUT + 1, r1)].x) / 2;
      return xa + (xb - xa) * (t * t * (3 - 2 * t)) + 10 * Math.sin(y / 95);
    };
    const kopruSat = [1, 4, 7];
    const anaSat = 4, anaSut = 10;
    const kenarlar = [];
    const ekleK = (a, b, tur) => kenarlar.push({ a, b, tur, kapali: false });
    for (let r = 0; r < SAT; r++) for (let c = 0; c < SUT - 1; c++) {
      if (c === NEHIR_SUT) { if (kopruSat.includes(r)) ekleK(id(c, r), id(c + 1, r), 'kopru'); }
      else ekleK(id(c, r), id(c + 1, r), r === anaSat ? 'ana' : 'sokak');
    }
    for (let c = 0; c < SUT; c++) for (let r = 0; r < SAT - 1; r++) ekleK(id(c, r), id(c, r + 1), c === anaSut ? 'ana' : (c === 0 || c === SUT - 1 ? 'cevre' : 'sokak'));
    for (let r = 0; r < SAT; r++) { /* çevre yolu: üst ve alt sıra */ }
    kenarlar.forEach(k => { const A = dugum[k.a], B = dugum[k.b]; if ((A.r === 0 && B.r === 0) || (A.r === SAT - 1 && B.r === SAT - 1)) if (k.tur === 'sokak') k.tur = 'cevre'; });
    // çapraz bulvar (doğu yakası, kuzeybatıdan güneydoğuya)
    const capraz = {};
    for (let k = 0; k < SAT - 1; k++) {
      const c = 7 + k; if (c + 1 >= SUT) break;
      ekleK(id(c, k), id(c + 1, k + 1), 'bulvar'); capraz[c + ',' + k] = 1;
    }
    // bağlantıyı bozmadan bazı ara sokakları kapat
    const N0 = dugum.length;
    const bagli = () => {
      const kom = Array.from({ length: N0 }, () => []);
      for (const k of kenarlar) if (!k.kapali) { kom[k.a].push(k.b); kom[k.b].push(k.a); }
      const gor = new Uint8Array(N0), y = [0]; gor[0] = 1; let n = 1;
      while (y.length) { const u = y.pop(); for (const v of kom[u]) if (!gor[v]) { gor[v] = 1; n++; y.push(v); } }
      return n === N0;
    };
    const der = new Array(N0).fill(0); for (const k of kenarlar) { der[k.a]++; der[k.b]++; }
    const sokaklar = karistir(kenarlar.filter(k => k.tur === 'sokak'), R);
    let kapat = 0; const hedef = Math.round(sokaklar.length * 0.12);
    for (const k of sokaklar) {
      if (kapat >= hedef) break;
      if (der[k.a] <= 2 || der[k.b] <= 2) continue;
      k.kapali = true;
      if (bagli()) { der[k.a]--; der[k.b]--; kapat++; } else k.kapali = false;
    }
    // bloklar
    const bloklar = [];
    for (let r = 0; r < SAT - 1; r++) for (let c = 0; c < SUT - 1; c++) {
      const q = [dugum[id(c, r)], dugum[id(c + 1, r)], dugum[id(c + 1, r + 1)], dugum[id(c, r + 1)]];
      bloklar.push({ c, r, q, tur: c === NEHIR_SUT ? 'nehir' : 'konut', capraz: !!capraz[c + ',' + r] });
    }
    // parklar: kıyı şeridinde ve iki rastgele yerde
    const parkAday = bloklar.filter(b => b.tur === 'konut' && !b.capraz && (b.c === NEHIR_SUT - 1 || b.c === NEHIR_SUT + 1) && b.r >= 2 && b.r <= 5);
    karistir(parkAday, R).slice(0, 2).forEach(b => b.tur = 'park');
    karistir(bloklar.filter(b => b.tur === 'konut' && !b.capraz && b.c > 1 && b.r > 0 && b.r < SAT - 2), R).slice(0, 2).forEach(b => b.tur = 'park');
    // depo: batı yakasında güney kenarı (sanayi)
    const depoDugum = id(2, SAT - 1);
    bloklar.filter(b => (b.c === 1 || b.c === 2) && b.r === SAT - 2).forEach(b => b.tur = 'sanayi');
    bloklar.filter(b => b.c === 3 && b.r === SAT - 2).forEach(b => b.tur = 'sanayi');
    // ticaret: ana caddeler çevresi
    bloklar.forEach(b => { if (b.tur === 'konut' && (b.r === anaSat || b.r === anaSat - 1) && b.c >= 2 && b.c <= 12 && b.c !== NEHIR_SUT) b.tur = 'ticaret'; });
    // 20 toplama noktası: kenar ortalarına, aralarında en az ~0,9 km
    const dn = dugum[depoDugum];
    const poi = [];
    let dene = 0;
    while (poi.length < NOKTA && dene < 12000 + 600 * NOKTA) {
      dene++;
      const havuz = kenarlar.filter(k => !k.kapali && !k.kullan && k.tur !== 'kopru');
      const k = havuz[Math.floor(R() * havuz.length)];
      const A = dugum[k.a], B = dugum[k.b];
      if (Math.hypot(B.x - A.x, B.y - A.y) < 70) continue;
      const t = 0.35 + R() * 0.3, p = { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t };
      const enAz = (dene < 6000 ? 92 : 64) * Math.sqrt(20 / Math.max(20, NOKTA));
      if (Math.hypot(p.x - dn.x, p.y - dn.y) < enAz + 20) continue;
      if (poi.some(j => Math.hypot(dugum[j].x - p.x, dugum[j].y - p.y) < enAz)) continue;
      const yeni = dugum.length;
      dugum.push({ x: p.x, y: p.y, poi: true });
      k.kapali = true;
      kenarlar.push({ a: k.a, b: yeni, tur: k.tur, kapali: false, kullan: true }, { a: yeni, b: k.b, tur: k.tur, kapali: false, kullan: true });
      poi.push(yeni);
    }
    poi.sort((a, b) => (Math.round(dugum[a].y / 150) - Math.round(dugum[b].y / 150)) || (dugum[a].x - dugum[b].x));
    // yol grafiği + Dijkstra (depo dahil 21 kaynak)
    const N = dugum.length;
    const kom = Array.from({ length: N }, () => []);
    for (const k of kenarlar) if (!k.kapali) {
      const w = Math.hypot(dugum[k.a].x - dugum[k.b].x, dugum[k.a].y - dugum[k.b].y) * KM * (k.tur === 'sokak' ? 1.0 : 1.0);
      kom[k.a].push([k.b, w]); kom[k.b].push([k.a, w]);
    }
    const ilgi = [depoDugum, ...poi];
    const D = [], ONCE = [];
    ilgi.forEach((s, i) => { const { uz, once } = dijkstra(s, kom, N); D[i] = ilgi.map(j => uz[j]); ONCE[i] = once; });
    const konum = ilgi.map(j => ({ x: dugum[j].x, y: dugum[j].y }));
    // mahalleler (bölgeler)
    const bolge = (x, y) => {
      const nx = nehirX(y);
      if (x < nx) return y < H * 0.48 ? 0 : (x < 330 ? 1 : 2);
      if (x < 1010) return y < H * 0.48 ? 3 : 4;
      return y < H * 0.48 ? 5 : 6;
    };
    const mahalle = [
      { ad: 'Yeşiltepe', x: 300, y: 170 }, { ad: 'Sanayi', x: 200, y: 700 }, { ad: 'Kuyubaşı', x: 440, y: 560 },
      { ad: 'Çınaraltı', x: 830, y: 160 }, { ad: 'Merkez', x: 820, y: 600 }, { ad: 'Gülbahçe', x: 1210, y: 175 }, { ad: 'Liman', x: 1210, y: 640 }
    ];
    return { W, H, KM, dugum, kenarlar, bloklar, nehirX, mahalle, bolge, poi, ilgi, D, ONCE, konum, depoDugum, kopruSat };
  }

  // i → j yolunu çizgi noktaları olarak ver (0 = depo)
  function yol(sehir, i, j) {
    const once = sehir.ONCE[i], hedef = sehir.ilgi[j], kaynak = sehir.ilgi[i];
    const l = []; let u = hedef, g = 0;
    while (u >= 0 && g++ < 5000) { l.push(sehir.dugum[u]); if (u === kaynak) break; u = once[u]; }
    return l.reverse().map(d => [d.x, d.y]);
  }

  /* ---------- Toplama noktaları ---------- */
  // Nokta tipleri: günlük dolum (L/gün, toplam sıvı), değişkenlik katsayısı, haftanın günü profili (Pzt…Paz, ortalama 1).
  // Hepsi tahmin; pilotta ölçülecek.
  const TIPLER = {
    restoran: { ad: 'Restoran', hiz: [18, 40], cv: 0.35, profil: [0.85, 0.9, 0.95, 1.0, 1.15, 1.25, 0.9], ikon: 'R' },
    otel: { ad: 'Otel', hiz: [15, 32], cv: 0.25, profil: [0.9, 0.9, 0.95, 1.0, 1.1, 1.15, 1.0], ikon: 'O' },
    site: { ad: 'Site', hiz: [4, 10], cv: 0.45, profil: [0.9, 0.9, 0.9, 0.95, 1.0, 1.2, 1.15], ikon: 'S' },
    okul: { ad: 'Okul yemekhanesi', hiz: [11, 22], cv: 0.2, profil: [1.4, 1.4, 1.4, 1.4, 1.4, 0, 0], ikon: 'Y' },
    hastane: { ad: 'Hastane', hiz: [10, 20], cv: 0.15, profil: [1, 1, 1, 1, 1, 1, 1], ikon: 'H' },
    muhtar: { ad: 'Muhtarlık (ev)', hiz: [2, 5], cv: 0.6, profil: [0.8, 0.8, 0.9, 0.9, 1.0, 1.3, 1.3], ikon: 'M' }
  };
  const DAGILIM = ['restoran', 'restoran', 'restoran', 'restoran', 'restoran', 'restoran', 'otel', 'otel', 'otel',
    'site', 'site', 'site', 'site', 'okul', 'okul', 'okul', 'hastane', 'hastane', 'muhtar', 'muhtar'];
  // Bidon ve kapak modülü (sistem tasarımı, 2026-12-03): her noktada bir 200 L HDPE bidon; kapakta ultrasonik sensör
  // (DFRobot SEN0754) + ESP32 + SIM7020E NB-IoT. Sensör toplam sıvıyı ölçer (yağ + su); ayrım geri kazanım tesisinde.
  const BIDON = {
    hacim: 200,          // Vmax (L)
    yukseklik: 80,       // etkin depolama yüksekliği (cm) → 1 cm = 2,5 L
    bosluk: 15,          // sensör ile azami sıvı seviyesi arası (cm; köpüklü yüzeyde kör bölge 8–11 cm)
    get alan() { return this.hacim * 1000 / this.yukseklik; },          // taban alanı (cm²) = π·D²/4
    get cap() { return Math.sqrt(4 * this.alan / Math.PI); },             // iç çap D (cm) ≈ 56,4
    get H() { return this.yukseklik + this.bosluk; }                      // sensör → taban (cm) = 95
  };
  // ultrasonik ölçüm ↔ hacim: h = H − d,  V = (π·D²/4)·h,  doluluk = V / Vmax
  const mesafedenHacim = d => Math.max(0, Math.min(BIDON.hacim, BIDON.alan * (BIDON.H - d) / 1000));
  const hacimdenMesafe = V => BIDON.H - V * 1000 / BIDON.alan;

  function noktalarUret(sehir, tohum = 7) {
    const R = M.rastgele(tohum);
    let tum = []; while (tum.length < sehir.poi.length) tum = tum.concat(DAGILIM);
    const tipler = karistir(tum.slice(0, sehir.poi.length), R);
    const sayac = {};
    return sehir.poi.map((_, k) => {
      const tk = tipler[k], T = TIPLER[tk];
      const p = sehir.konum[k + 1];
      const mah = sehir.mahalle[sehir.bolge(p.x, p.y)].ad;
      const anahtar = T.ad + mah; sayac[anahtar] = (sayac[anahtar] || 0) + 1;
      const hiz = T.hiz[0] + (T.hiz[1] - T.hiz[0]) * R();
      R();                                            // (v2.1'deki kapasite seçimi; rastgele dizi aynı kalsın diye tüketilir)
      const kap = BIDON.hacim;
      // kapak modülü durumu (yalnız gösterim): batarya, NB-IoT sinyali (RSRP), son ölçümün 06.00'dan kaç dk önce geldiği
      const Rs = M.rastgele(tohum * 131 + k * 17 + 3);
      const modul = { batarya: Math.round(45 + 50 * Rs()), rsrp: Math.round(-112 + 30 * Rs()), olcumDk: Math.floor(30 * Rs()), durum: 'normal' };
      return {
        id: k + 1, tip: tk, tipAd: T.ad, ikon: T.ikon, mahalle: mah, ad: `${T.ad} · ${mah}${sayac[anahtar] > 1 ? ' ' + sayac[anahtar] : ''}`,
        kap, seviye: 0, gun: 0, profil: T.profil.slice(),
        hiz, hizSd: hiz * T.cv,                       // sistemin tahmini (ortalama, günlük std)
        tipOrt: (T.hiz[0] + T.hiz[1]) / 2,            // soğuk başlangıç için nokta tipi ortalaması
        gercek: { hiz, cv: T.cv },                    // simülasyondaki "doğa"
        modul
      };
    });
  }

  /* ---------- Senaryolar (sabah durumu) ---------- */
  const SENARYOLAR = [
    { k: 'ornek', ad: 'Örnek gün', not: 'Karışık doluluk; zorunlu ve ekonomik noktalar, sensör uyarısı', tarih: '2026-12-03' },
    { k: 'sakin', ad: 'Sakin gün', not: 'Noktalar 2–4 gün önce boşaltıldı: sefer ekonomik mi?', tarih: '2026-12-07' },
    { k: 'yogun', ad: 'Bayram sonrası (yoğun)', not: 'Dolum %35 fazla; tanker kapasitesi yetmez, çok seferli rota', tarih: '2026-12-01' },
    { k: 'cumartesi', ad: 'Cumartesi', not: 'Yarın servis yok: 48 saatlik taşma riski devreye girer', tarih: '2026-12-05' },
    { k: 'rastgele', ad: 'Rastgele gün', not: 'Her seferinde farklı bir sabah', tarih: '2026-12-02' }
  ];
  function tarihDow(s) { const d = new Date(s + 'T12:00:00'); return (d.getDay() + 6) % 7; }

  function senaryoKur(k, sehir, taban, tohum) {
    const sc = SENARYOLAR.find(s => s.k === k) || SENARYOLAR[0];
    const R = M.rastgele(k === 'rastgele' ? (tohum || (Date.now() & 0xffff)) : ({ ornek: 31, sakin: 5, yogun: 77, cumartesi: 12 }[k] || 3));
    const dow = tarihDow(sc.tarih);
    const carp = k === 'yogun' ? 1.35 : 1;
    const nok = taban.map(t => Object.assign({}, t, { profil: t.profil.slice(), gercek: Object.assign({}, t.gercek), modul: Object.assign({}, t.modul) }));
    // geçmiş günlerin birikimi: son boşaltmadan bu yana g gün
    const doldur = (t, g) => {
      let s = 0;
      for (let d = 1; d <= g; d++) s += M.lognormal(R, t.gercek.hiz * carp * t.profil[(dow - d + 70) % 7], t.gercek.cv);
      t.seviye = Math.min(t.kap, s); t.gun = g;
    };
    // g: bidonun dolma süresinin bir kesri kadar gün (hızlı dolan noktada az, yavaşta çok gün)
    const kesir = (t, a, b) => Math.max(1, Math.round((a + (b - a) * R()) * t.kap / (t.gercek.hiz * carp)));
    if (k === 'sakin') nok.forEach(t => doldur(t, kesir(t, 0.1, 0.4)));
    else if (k === 'yogun') nok.forEach(t => doldur(t, kesir(t, 0.45, 0.95)));
    else nok.forEach(t => doldur(t, kesir(t, 0.15, 0.8)));
    if (k === 'ornek') {
      // hikâye: iki dolu nokta, bir taşma riski, bir azami bekleme (90 gün), bir sensör uyarısı, bir düşük batarya
      const byHiz = nok.slice().sort((a, b) => b.hiz / b.kap - a.hiz / a.kap);
      byHiz[0].seviye = 0.91 * byHiz[0].kap; byHiz[0].gun = 9;
      byHiz[1].seviye = byHiz[1].kap - 1.0 * byHiz[1].hiz; byHiz[1].gun = 8;
      const otel = nok.find(t => t.tip === 'otel' && t !== byHiz[0] && t !== byHiz[1]);
      if (otel) { otel.seviye = 0.87 * otel.kap; otel.gun = 10; }
      const muh = nok.find(t => t.tip === 'muhtar');
      if (muh) { muh.gun = 92; muh.seviye = 0.52 * muh.kap; }
      const site = nok.find(t => t.tip === 'site');
      if (site) { site.modul.durum = 'uyari'; site.modul.olcumDk = 150; site.modul.not = 'Son 5 ölçüm birbirini tutmuyor (köpük ya da kapakta yağ olabilir); son güvenilir ölçüm korunuyor'; }
      const hst = nok.find(t => t.tip === 'hastane');
      if (hst) { hst.modul.durum = 'batarya'; hst.modul.batarya = 12; hst.modul.not = 'Batarya %15\'in altında; merkeze uyarı gönderildi, bir sonraki ziyarette değiştirilmeli'; }
    }
    if (k === 'cumartesi') {
      const byHiz = nok.slice().sort((a, b) => b.hiz / b.kap - a.hiz / a.kap);
      byHiz[0].seviye = byHiz[0].kap - 1.7 * byHiz[0].hiz;
      byHiz[1].seviye = byHiz[1].kap - 1.85 * byHiz[1].hiz;
    }
    // sistemin dolum tahmini: geçmiş verinin gürültüsüyle biraz sapmış (±%8)
    nok.forEach(t => { const s = 1 + 0.08 * M.normal(R); t.hiz = t.gercek.hiz * carp * s; t.hizSd = t.hiz * t.gercek.cv; });
    return { noktalar: nok, dow, tarih: sc.tarih, senaryo: sc };
  }

  return { W, H, KM, sehirUret, yol, TIPLER, BIDON, mesafedenHacim, hacimdenMesafe, noktalarUret, SENARYOLAR, senaryoKur, tarihDow, dijkstra };
});
