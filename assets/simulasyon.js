/*
 * Rota Planlayıcı v2 · ÇOK GÜNLÜ SİMÜLASYON
 * Üç işletme politikası AYNI rastgele dolum dizisiyle (ortak rastgele sayılar) karşılaştırılır:
 *   takvim : sabit toplama günleri (şehir 6 bölgeye ayrılır, her bölge haftada bir gün; mevcut yaygın uygulama)
 *   esik   : doluluk eşiği (%70) aşan noktalara git (katı atık sensörlü sistemlerin mantığı)
 *   akilli : önerilen karar ve rota motoru (zorunlu + ekonomik noktalar, git/bekle kararı, ALNS)
 * Üçünde de rota aynı kalitede kurulur (tasarruf / tarama + 2-opt + Held-Karp); fark yalnız karar mantığından gelir.
 * Pazar günü servis yok. İlk "isinma" günleri sonuçlara katılmaz.
 */
(function (kok, kur) {
  const M = (typeof module === 'object' && module.exports) ? require('./motor.js') : kok.Motor;
  const S = kur(M);
  if (typeof module === 'object' && module.exports) module.exports = S;
  else kok.Simulasyon = S;
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  const POLITIKALAR = [
    { k: 'takvim', ad: 'Sabit takvim', kisa: 'Takvim', not: 'Her nokta haftada bir, bölgesinin gününde' },
    { k: 'esik', ad: 'Doluluk eşiği %70', kisa: 'Eşik %70', not: 'Sensör %70 dedi mi, git' },
    { k: 'akilli', ad: 'Akıllı (önerilen)', kisa: 'Akıllı', not: 'Zorunlu + ekonomik noktalar, git/bekle, ALNS' }
  ];

  // Ortak rastgele dolum dizisi: A[d][k] (L), Y[d][k] (uygunsuz döküm, L)
  function birikimUret(noktalar, gunSay, tohum, dow0, ayar = {}) {
    const R = M.rastgele(tohum);
    const carp = ayar.hizCarpan || 1, yc = ayar.yanCarpan || 1, cvc = ayar.cvCarpan ?? 1;
    const A = [], Y = [];
    for (let d = 0; d < gunSay; d++) {
      const dow = (dow0 + d) % 7;
      A.push(noktalar.map(t => M.lognormal(R, t.gercek.hiz * carp * t.profil[dow], t.gercek.cv * cvc)));
      Y.push(noktalar.map(t => (R() < t.yanOlay * yc ? 1 + 3 * R() : 0)));
    }
    return { A, Y };
  }

  // Başlangıç sabahı: her nokta 1–10 gün önce boşaltılmış (tohumlu)
  function baslangicDurumu(taban, tohum, dow0) {
    const R = M.rastgele(tohum * 7919 + 13);
    return taban.map(t => {
      const g = 1 + Math.floor(R() * 10);
      let s = 0; for (let d = 1; d <= g; d++) s += M.lognormal(R, t.gercek.hiz * t.profil[(dow0 - d + 70) % 7], t.gercek.cv);
      return Object.assign({}, t, { seviye: Math.min(t.kap, s), gun: g, yanSeviye: t.yanKap * 0.4 * R(), profil: t.profil.slice() });
    });
  }

  // Takvim bölgeleri: depo çevresinde açıya göre K eşit grup. K = 6 → Pzt…Cmt, K = 3 → Pzt, Çar, Cum.
  // Her nokta haftada bir kez, bölgesinin gününde toplanır.
  function bolgeler(konum, n, K = 3) {
    const p0 = konum[0];
    const a = []; for (let i = 1; i <= n; i++) a.push([i, Math.atan2(konum[i].y - p0.y, konum[i].x - p0.x)]);
    a.sort((x, y) => x[1] - y[1]);
    // en büyük açısal boşluktan başla (bölgeler bitişik olsun)
    let bas = 0, enB = -1;
    for (let k = 0; k < a.length; k++) { const g = (k + 1 < a.length ? a[k + 1][1] : a[0][1] + 2 * Math.PI) - a[k][1]; if (g > enB) { enB = g; bas = (k + 1) % a.length; } }
    const s = a.slice(bas).concat(a.slice(0, bas));
    const gunler = K === 6 ? [0, 1, 2, 3, 4, 5] : K === 2 ? [0, 3] : [0, 2, 4];
    const gun = new Int8Array(n + 1).fill(-1);
    s.forEach(([i], k) => { gun[i] = gunler[Math.floor(k * gunler.length / s.length)]; });
    return gun;
  }

  function politikaKos(politika, sehir, bas, birikim, P, ayar = {}) {
    const G = birikim.A.length, isinma = ayar.isinma ?? 7, dow0 = ayar.dow0 ?? 0;
    const n = bas.length;
    const nok = bas.map(t => Object.assign({}, t, { profil: t.profil.slice() }));
    // sistemin dolum tahmini (yalnız akıllı kullanır): üstel ağırlıklı ortalama ve varyans
    const tah = nok.map(t => {
      const m = ayar.sogukBaslangic ? (t.tipOrt || t.hiz) : t.hiz;   // soğuk başlangıç: nokta tipinin ortalaması
      return { m, v: Math.pow(m * t.gercek.cv, 2) };
    });
    const bol = bolgeler(sehir.konum, n, ayar.takvimBolge || 3);
    const gunluk = [];
    const top = { km: 0, yakit: 0, co2: 0, maliyet: 0, yakitTL: 0, iscilikTL: 0, saat: 0, litre: 0, yanLitre: 0, sefer: 0, durak: 0,
      gereksiz: 0, tasmaOlay: 0, tasmaL: 0, yanTasma: 0, esikSabah: 0, zamaninda: 0, vardiyaAsim: 0, planMs: 0, planSay: 0, seferGun: 0, gun: 0 };
    for (let d = 0; d < G; d++) {
      const dow = (dow0 + d) % 7, say = d >= isinma;
      const kayit = { d, dow, karar: dow === 6 ? 'pazar' : 'bekle', km: 0, yakit: 0, co2: 0, maliyet: 0, litre: 0, sefer: 0, durak: 0, tasma: 0, gereksiz: 0 };
      // sabah: eşik üstündekiler
      const esikteki = new Set();
      nok.forEach((t, k) => { if (t.seviye / t.kap >= P.esik / 100) esikteki.add(k + 1); });
      if (dow !== 6) {
        let seferler = [];
        const c = M.baglam(sehir.D, nok, P);
        if (politika === 'takvim') {
          const ids = []; for (let i = 1; i <= n; i++) if (bol[i] === dow && (c.q[i] > 0.5 || c.y[i] > 0.5)) ids.push(i);
          seferler = M.aciTarama(ids, c, sehir.konum).map(r => M.sonSira(M.yerelIyilestir(r, c), c));
          if (seferler.length) kayit.karar = 'git';
        } else if (politika === 'herkes') {
          // prototipteki "klasik": her gün bütün dolu noktalar
          seferler = M.cozKlasik(c, sehir.konum);
          if (seferler.length) kayit.karar = 'git';
        } else if (politika === 'esik') {
          const ids = []; for (let i = 1; i <= n; i++) {
            const t = nok[i - 1];
            if (t.seviye / t.kap >= (ayar.esikPol || 70) / 100 || (t.yanSeviye || 0) / t.yanKap >= P.yanEsik / 100) ids.push(i);
          }
          if (ids.length) { seferler = M.tasarruf(ids, c).map(r => M.sonSira(r, c)); kayit.karar = 'git'; }
        } else {
          const goz = nok.map((t, k) => Object.assign({}, t, { hiz: tah[k].m, hizSd: Math.sqrt(tah[k].v) }));
          const pd = { noktalar: goz, D: sehir.D, konum: sehir.konum, dow }, pa = { iter: ayar.iter || 250, tohum: 1000 + d, acikla: false };
          const pl = P.ileriBakis ? M.ileriBakisPlan(pd, P, pa) : M.gunlukPlan(pd, P, pa);
          top.planMs += pl.sureMs; top.planSay++;
          kayit.karar = pl.karar;
          if (pl.karar === 'git' || pl.karar === 'zorunlu') seferler = pl.seferler.map(s => s.rota);
        }
        // uygula
        const oz = M.ozetle(seferler, c, null);
        kayit.km = oz.km; kayit.yakit = oz.yakit; kayit.co2 = oz.co2; kayit.maliyet = oz.maliyet; kayit.litre = oz.litre; kayit.sefer = oz.sefer; kayit.durak = oz.durak;
        kayit.rotalar = seferler.map(r => r.slice());
        for (const r of seferler) for (const i of r) {
          const t = nok[i - 1];
          const dol = t.seviye / t.kap, yd = (t.yanSeviye || 0) / t.yanKap;
          if (dol < P.minAday / 100 && yd < 0.5) { kayit.gereksiz++; }
          if (say && esikteki.has(i)) top.zamaninda++;
          t.seviye = 0; t.yanSeviye = 0; t.gun = 0;
        }
        if (say) {
          for (const k of ['km', 'yakit', 'co2', 'maliyet', 'yakitTL', 'iscilikTL', 'saat', 'litre', 'yanLitre', 'sefer', 'durak']) top[k] += oz[k];
          top.gereksiz += kayit.gereksiz;
          if (oz.saat > P.vardiya) top.vardiyaAsim++;
          if (oz.sefer) top.seferGun++;
        }
      }
      if (say) { if (dow !== 6) top.esikSabah += esikteki.size; top.gun++; }   // zamanında toplama: servis günlerinin sabahları
      // gün içi dolum
      nok.forEach((t, k) => {
        const inc = birikim.A[d][k];
        const once = t.seviye;
        t.seviye += inc;
        if (t.seviye > t.kap) { if (say) { top.tasmaOlay++; top.tasmaL += t.seviye - t.kap; } kayit.tasma++; t.seviye = t.kap; }
        t.yanSeviye = (t.yanSeviye || 0) + birikim.Y[d][k];
        if (t.yanSeviye > t.yanKap) { if (say) top.yanTasma++; t.yanSeviye = t.yanKap; }
        t.gun += 1;
        // sensör gözlemi → tahmin güncelle (taşma olduysa gözlem kesik, kullanılmaz)
        const f = t.profil[dow];
        if (f > 0.05 && once + inc <= t.kap) {
          const x = inc / f, b = 0.15, e = tah[k];
          const fark = x - e.m; e.m += b * fark; e.v = (1 - b) * (e.v + b * fark * fark);
        }
      });
      kayit.envanter = nok.reduce((a, t) => a + t.seviye, 0);
      gunluk.push(kayit);
    }
    const L = Math.max(1, top.litre);
    const kpi = Object.assign({}, top, {
      km1000: top.km / L * 1000, yakit1000: top.yakit / L * 1000, co21000: top.co2 / L * 1000, tlL: top.maliyet / L,
      doluluk: top.sefer ? top.litre / (top.sefer * P.tankerL) : 0,
      gereksizOran: top.durak ? top.gereksiz / top.durak : 0,
      zamanindaOran: top.esikSabah ? top.zamaninda / top.esikSabah : 1,
      planOrtMs: top.planSay ? top.planMs / top.planSay : 0
    });
    return { politika, gunluk, kpi };
  }

  // Tek tohumla üç politika
  function karsilastir(sehir, taban, P, ayar = {}) {
    const G = (ayar.gun || 30) + (ayar.isinma ?? 7), dow0 = ayar.dow0 ?? 0, tohum = ayar.tohum || 1;
    const bas = baslangicDurumu(taban, tohum, dow0);
    const bir = birikimUret(taban, G, tohum, dow0, ayar);
    const out = {};
    for (const p of (ayar.politikalar || POLITIKALAR.map(x => x.k))) out[p] = politikaKos(p, sehir, bas, bir, P, Object.assign({}, ayar, { dow0 }));
    return out;
  }

  // Göreli fark (akıllı − ref) / ref
  const fark = (a, b) => (b ? (a - b) / b : 0);

  // Monte Carlo: birçok tohumla dağılım (adım adım çağrılabilsin diye üreteç)
  function* monteCarlo(sehir, taban, P, ayar = {}) {
    const N = ayar.tekrar || 12, sonuc = [];
    for (let k = 0; k < N; k++) {
      const r = karsilastir(sehir, taban, P, Object.assign({}, ayar, { tohum: 101 + k * 37 }));
      sonuc.push(r);
      yield { k: k + 1, N, r };
    }
    return sonuc;
  }
  function mcOzet(liste, alan, ref = 'takvim') {
    const v = liste.map(r => fark(r.akilli.kpi[alan], r[ref].kpi[alan])).sort((a, b) => a - b);
    const q = p => v[Math.min(v.length - 1, Math.floor(p * v.length))];
    return { ort: v.reduce((a, b) => a + b, 0) / v.length, p10: q(0.1), p50: q(0.5), p90: q(0.9), n: v.length };
  }

  return { POLITIKALAR, birikimUret, baslangicDurumu, bolgeler, politikaKos, karsilastir, monteCarlo, mcOzet, fark };
});
