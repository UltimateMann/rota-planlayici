// Rota Planlayıcı v2 · testler ve sonuç sayıları
// Çalıştır:  node test/test.js        (≈ 1–2 dk; sonuçlar test/sonuclar.json'a yazılır)
'use strict';
const fs = require('fs'), path = require('path');
const M = require('../assets/motor.js');
const S = require('../assets/sehir.js');
const Sim = require('../assets/simulasyon.js');
const P = Object.assign({}, M.VARSAYILAN);
let gecen = 0, kalan = 0;
const sina = (ad, kosul, ek = '') => { if (kosul) gecen++; else kalan++; console.log(`${kosul ? '✓' : '✗'} ${ad}${ek ? ' — ' + ek : ''}`); };
const yz = v => (v * 100).toFixed(1) + '%';
const sonuc = {};

const sehir = S.sehirUret(2026), taban = S.noktalarUret(sehir, 7);
const durumOf = k => { const sc = S.senaryoKur(k, sehir, taban); return { noktalar: sc.noktalar, D: sehir.D, konum: sehir.konum, dow: sc.dow }; };

console.log('\n— 1. Doğruluk');
{ // Held-Karp = kaba kuvvet
  const c = M.baglam(sehir.D, durumOf('ornek').noktalar, P);
  const perm = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perm(a.slice(0, i).concat(a.slice(i + 1))).map(p => [x, ...p]));
  const R = M.rastgele(5); let hata = 0;
  for (let k = 0; k < 40; k++) {
    const n = 3 + Math.floor(R() * 6), ids = []; while (ids.length < n) { const i = 1 + Math.floor(R() * 20); if (!ids.includes(i)) ids.push(i); }
    const hk = M.seferMaliyet(M.heldKarp(ids, c), c), bf = Math.min(...perm(ids).map(p => M.seferMaliyet(p, c)));
    if (Math.abs(hk - bf) > 1e-6) hata++;
  }
  sina('Held-Karp kaba kuvvetle aynı (40 rastgele sefer, 3–8 durak)', hata === 0);
  // O(1) ekleme farkı = tam yeniden hesap
  let fark = 0;
  for (let k = 0; k < 200; k++) {
    const r = [], n = 1 + Math.floor(R() * 10); while (r.length < n) { const i = 1 + Math.floor(R() * 20); if (!r.includes(i)) r.push(i); }
    let i; do { i = 1 + Math.floor(R() * 20); } while (r.includes(i));
    const p = Math.floor(R() * (r.length + 1)), h = M.seferHazirla(r, c);
    const tam = M.seferMaliyet(r.slice(0, p).concat([i], r.slice(p)), c) - M.seferMaliyet(r, c);
    fark = Math.max(fark, Math.abs(tam - M.eklemeFarki(h, p, i, c)));
  }
  sina('O(1) ekleme maliyeti = tam hesap (200 rastgele ekleme)', fark < 1e-9, 'en büyük fark ' + fark.toExponential(1));
}
for (const k of ['ornek', 'sakin', 'yogun', 'cumartesi']) {
  const d = durumOf(k), pl = M.gunlukPlan(d, P, { iter: 600 });
  const ic = new Set(pl.seferler.flatMap(s => s.rota));
  const kapOk = pl.seferler.every(s => s.litre <= P.tankerL + 1e-6);
  sina(`${k}: zorunlu noktaların hepsi rotada, kapasite aşılmıyor`, (pl.karar === 'bekle' || pl.karar === 'yok' || pl.zor.every(i => ic.has(i))) && kapOk, `karar ${pl.karar}, ${pl.ozet.sefer} sefer, ${pl.ozet.durak} durak, ${pl.sureMs.toFixed(0)} ms`);
}

{ // v2.2 tasarımı: her noktada 200 L bidon, yan tank yok, azami bekleme 90 gün; ultrasonik ölçüm ↔ hacim tutarlı
  const temiz = taban.every(t => t.kap === 200 && !('yanKap' in t) && !('yanSeviye' in t));
  const geri = [0, 37.5, 134, 200].every(V => Math.abs(S.mesafedenHacim(S.hacimdenMesafe(V)) - V) < 1e-9) && Math.abs(S.BIDON.alan / 1000 - 2.5) < 1e-12;
  sina('Tasarım: 200 L bidon, yan tank yok, d ↔ V tutarlı (1 cm = 2,5 L), azami bekleme 90 gün', temiz && geri && P.azamiGun === 90 && !('yanEsik' in P) && !('bolmeL' in P));
}

console.log('\n— 2. Örnek gün (formdaki tek gün karşılaştırmasının karşılığı)');
{
  const d = durumOf('ornek'), pl = M.gunlukPlan(d, P, { iter: 600 }), c = pl.c;
  const kl = M.ozetle(M.cozKlasik(c, d.konum), c), o = pl.ozet;
  const b = (x, L) => x / L * 1000;
  sonuc.ornekGun = {
    sistem: { durak: o.durak, sefer: o.sefer, km: o.km, yakit: o.yakit, litre: o.litre, tlL: o.tlL },
    klasik: { durak: kl.durak, sefer: kl.sefer, km: kl.km, yakit: kl.yakit, litre: kl.litre, tlL: kl.tlL },
    km1000: b(o.km, o.litre) / b(kl.km, kl.litre) - 1, yakit1000: b(o.yakit, o.litre) / b(kl.yakit, kl.litre) - 1, tlL: o.tlL / kl.tlL - 1
  };
  console.log(`  sistem ${o.durak} durak/${o.sefer} sefer ${o.km.toFixed(1)} km ${o.yakit.toFixed(1)} L ${o.litre.toFixed(0)} L sıvı | klasik ${kl.durak}/${kl.sefer} ${kl.km.toFixed(1)} km ${kl.yakit.toFixed(1)} L ${kl.litre.toFixed(0)} L`);
  console.log(`  1.000 L başına: km ${yz(sonuc.ornekGun.km1000)}, motorin/CO₂ ${yz(sonuc.ornekGun.yakit1000)}, ₺/L ${yz(sonuc.ornekGun.tlL)}`);
  const yog = durumOf('yogun'), py = M.gunlukPlan(yog, P, { iter: 600 }), ky = M.ozetle(M.cozKlasik(py.c, yog.konum), py.c);
  sonuc.yogunGun = { km1000: (py.ozet.km / py.ozet.litre) / (ky.km / ky.litre) - 1, yakit1000: (py.ozet.yakit / py.ozet.litre) / (ky.yakit / ky.litre) - 1 };
  console.log(`  yoğun gün (2 sefer): km/1.000 L ${yz(sonuc.yogunGun.km1000)}, motorin/1.000 L ${yz(sonuc.yogunGun.yakit1000)}`);
}

console.log('\n— 3. Algoritma karşılaştırması (100 rastgele sabah)');
{
  const ad = ['klasik', 'acgozlu', 'tasarruf', 'alns'], bos = {}, ms = {}, enIyi = {};
  ad.forEach(a => { bos[a] = []; ms[a] = []; enIyi[a] = 0; });
  for (let k = 0; k < 100; k++) {
    const sc = S.senaryoKur('rastgele', sehir, taban, 1000 + k);
    const r = M.algoritmaKarsilastir({ noktalar: sc.noktalar, D: sehir.D, konum: sehir.konum, dow: sc.dow }, P, { iter: 600, tohum: 7 });
    const min = Math.min(...r.sonuc.map(x => x.ozet.amac));
    const ref = Math.max(1, Math.abs(r.sonuc[0].ozet.maliyet));
    r.sonuc.forEach(x => { bos[x.kisa].push((x.ozet.amac - min) / ref); ms[x.kisa].push(x.ms); if (x.ozet.amac - min < 0.5) enIyi[x.kisa]++; });
  }
  const ort = a => a.reduce((s, v) => s + v, 0) / a.length;
  sonuc.algoritma = {};
  for (const a of ad) {
    sonuc.algoritma[a] = { enIyiOrani: enIyi[a] / 100, ortFark: ort(bos[a]), ortMs: ort(ms[a]) };
    console.log(`  ${a.padEnd(9)} en iyi ${String(enIyi[a]).padStart(3)}/100  en iyiye ort. fark ${yz(ort(bos[a])).padStart(6)} (klasik maliyetine göre)  ort. ${ort(ms[a]).toFixed(1)} ms`);
  }
  sina('ALNS 100 sabahın en az %95\'inde en iyi', enIyi.alns >= 95, `${enIyi.alns}/100`);
}

console.log('\n— 4. 30 günlük simülasyon (30 rastgele ay)');
for (const K of [2, 3, 6]) {
  const it = Sim.monteCarlo(sehir, taban, P, { gun: 30, tekrar: 30, takvimBolge: K, politikalar: ['takvim', 'esik', 'akilli', 'herkes'] });
  const l = []; let x; while (!(x = it.next()).done) l.push(x.value.r);
  const o = (p, a) => l.reduce((s, r) => s + r[p].kpi[a], 0) / l.length;
  const kayit = {};
  for (const p of ['takvim', 'esik', 'akilli', 'herkes']) kayit[p] = Object.fromEntries(['km1000', 'yakit1000', 'co21000', 'tlL', 'doluluk', 'gereksizOran', 'tasmaOlay', 'tasmaL', 'zamanindaOran', 'sefer', 'litre', 'yakit', 'co2', 'km', 'planOrtMs'].map(a => [a, o(p, a)]));
  kayit.fark = {};
  for (const ref of ['takvim', 'esik', 'herkes']) kayit.fark[ref] = Object.fromEntries(['km1000', 'yakit1000', 'tlL'].map(a => [a, Sim.mcOzet(l, a, ref)]));
  sonuc['takvim' + K] = kayit;
  const f = kayit.fark.takvim;
  console.log(`  takvim ${K} bölge: akıllı/takvim motorin/1.000 L ${yz(f.yakit1000.ort)} [P10 ${yz(f.yakit1000.p10)}, P90 ${yz(f.yakit1000.p90)}], km/1.000 L ${yz(f.km1000.ort)}, ₺/L ${yz(f.tlL.ort)}`);
  console.log(`     taşma olay: takvim ${o('takvim', 'tasmaOlay').toFixed(2)} eşik ${o('esik', 'tasmaOlay').toFixed(2)} akıllı ${o('akilli', 'tasmaOlay').toFixed(2)} | zamanında: ${yz(o('takvim', 'zamanindaOran'))} / ${yz(o('esik', 'zamanindaOran'))} / ${yz(o('akilli', 'zamanindaOran'))} | doluluk ${yz(o('takvim', 'doluluk'))} / ${yz(o('esik', 'doluluk'))} / ${yz(o('akilli', 'doluluk'))} | gereksiz ${yz(o('takvim', 'gereksizOran'))} / ${yz(o('akilli', 'gereksizOran'))}`);
  if (K === 3) {
    const fe = kayit.fark.esik, fh = kayit.fark.herkes;
    console.log(`     akıllı/eşik %70: motorin/1.000 L ${yz(fe.yakit1000.ort)}, km/1.000 L ${yz(fe.km1000.ort)} | akıllı/her gün herkese: motorin/1.000 L ${yz(fh.yakit1000.ort)}`);
    console.log(`     akıllı plan süresi ort. ${o('akilli', 'planOrtMs').toFixed(1)} ms`);
  }
}

console.log('\n— 5. Sağlamlık: üç farklı şehir (her biri 12 ay, takvim 3 bölge)');
sonuc.saglamlik = [];
for (const [cs, ps] of [[2026, 7], [77, 11], [5, 3]]) {
  const sh = S.sehirUret(cs), tb = S.noktalarUret(sh, ps);
  const it = Sim.monteCarlo(sh, tb, P, { gun: 30, tekrar: 12, takvimBolge: 3 });
  const l = []; let x; while (!(x = it.next()).done) l.push(x.value.r);
  const r = { sehir: cs, yakit1000: Sim.mcOzet(l, 'yakit1000', 'takvim').ort, km1000: Sim.mcOzet(l, 'km1000', 'takvim').ort, esik: Sim.mcOzet(l, 'yakit1000', 'esik').ort };
  sonuc.saglamlik.push(r);
  console.log(`  şehir ${cs}: akıllı/takvim motorin ${yz(r.yakit1000)}, km ${yz(r.km1000)} | akıllı/eşik motorin ${yz(r.esik)}`);
}

console.log('\n— 6. Duyarlılık (akıllı, 12 ay)');
sonuc.duyarlilik = {};
for (const [k, vs] of [['aciliyetMax', [2, 4]], ['azamiGun', [14, 30, 90]]]) {
  sonuc.duyarlilik[k] = {};
  for (const v of vs) {
    const it = Sim.monteCarlo(sehir, taban, Object.assign({}, P, { [k]: v }), { gun: 30, tekrar: 12, politikalar: ['akilli'] });
    const l = []; let x; while (!(x = it.next()).done) l.push(x.value.r.akilli.kpi);
    const o = a => l.reduce((s, z) => s + z[a], 0) / l.length;
    sonuc.duyarlilik[k][v] = { km1000: o('km1000'), yakit1000: o('yakit1000'), tlL: o('tlL'), doluluk: o('doluluk'), gereksiz: o('gereksizOran') };
    console.log(`  ${k} = ${v}: km/1.000 L ${o('km1000').toFixed(1)}, motorin/1.000 L ${o('yakit1000').toFixed(2)}, ₺/L ${o('tlL').toFixed(2)}, doluluk ${yz(o('doluluk'))}, gereksiz ${yz(o('gereksizOran'))}`);
  }
}

console.log('\n— 7. Form G8: 50 noktada plan süresi');
{
  const sh = S.sehirUret(2026, { nokta: 50 }), tb = S.noktalarUret(sh, 7);
  const sc = S.senaryoKur('ornek', sh, tb);
  const t0 = Date.now();
  const pl = M.gunlukPlan({ noktalar: sc.noktalar, D: sh.D, konum: sh.konum, dow: sc.dow }, P, { iter: 600 });
  const ms = Date.now() - t0;
  sonuc.g8 = { nokta: sh.poi.length, ms, sefer: pl.ozet.sefer, durak: pl.ozet.durak };
  sina('50 noktada günlük plan < 10 s (form G8)', ms < 10000, `${ms} ms, ${pl.ozet.sefer} sefer, ${pl.ozet.durak} durak`);
}

fs.writeFileSync(path.join(__dirname, 'sonuclar.json'), JSON.stringify(sonuc, null, 1));
console.log(`\n${gecen} geçti, ${kalan} kaldı. Sayılar: test/sonuclar.json`);
process.exitCode = kalan ? 1 : 0;
