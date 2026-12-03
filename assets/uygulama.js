/* Rota Planlayıcı v2 · arayüz: durum, paneller, sekmeler, sunum modu */
(function () {
  'use strict';
  const M = window.Motor, S = window.Sehir, Sim = window.Simulasyon, Gr = window.Grafik, H = window.Harita;
  const fmt = M.fmt, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const GUN_K = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  const gunEkle = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const dowOf = d => (d.getDay() + 6) % 7;
  const tarihYaz = d => `${M.GUN_AD[dowOf(d)]}, ${d.getDate()} ${AY[d.getMonth()]} ${d.getFullYear()}`;
  const yuzde = (v, d = 0) => '%' + fmt(v * 100, d);
  const isaretli = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + '%' + fmt(Math.abs(v * 100), d);
  const bekleMs = ms => new Promise(r => setTimeout(r, ms));
  const POL_RENK = { takvim: '#eb6834', esik: '#6250d6', akilli: '#2a78d6', herkes: '#898781' };

  /* ---------- kalıcı tercihler (yalnız bu tarayıcıda) ---------- */
  const SAK = 'rotaPlanlayici.v2';
  const oku = () => { try { return JSON.parse(localStorage.getItem(SAK) || '{}') || {}; } catch (e) { return {}; } };
  const SURUM = '2.2';
  const kaydet = () => { try { localStorage.setItem(SAK, JSON.stringify({ surum: SURUM, P: A.P, K: A.K, tema: A.tema })); } catch (e) { /* gizli pencere */ } };
  const kay = oku();
  // 2.2 öncesi kayıtlar: azami bekleme 14 → 90 gün oldu, yan tank ayarları kalktı; eski değerler yeni varsayılanı ezmesin
  if (kay.P && kay.surum !== SURUM) for (const k of ['azamiGun', 'yanEsik', 'bolmeL', 'yanDurakDk']) delete kay.P[k];

  const A = {
    P: Object.assign({}, M.VARSAYILAN, kay.P || {}),
    K: Object.assign({ hizCarpan: 1, cvCarpan: 1 }, kay.K || {}),
    tema: kay.tema || 'sistem',
    sehir: S.sehirUret(2026),
    senaryo: 'ornek', d: null, plan: null, klasik: null, tahmin: null, secili: null, anim: null, rotaGizli: false,
    gorunum: 'bugun', algoKirli: true,
    sim: { gun: 30, bolge: 3, tekrar: 30, liste: null, calisiyor: false }
  };
  A.taban = S.noktalarUret(A.sehir, 7);

  /* ---------- ayarlar ---------- */
  const AYAR = [
    { b: 'Araç ve maliyet' },
    { k: 'motorin', ad: 'Motorin fiyatı', bi: '₺/L', min: 40, max: 150, adim: 1, kay: 'Kasım 2026, form' },
    { k: 'tankerL', ad: 'Tanker kapasitesi', bi: 'L', min: 1000, max: 4000, adim: 250, kay: 'form' },
    { k: 'bosTuketim', ad: 'Boş tankerin tüketimi f₀', bi: 'L/100 km', min: 20, max: 50, adim: 1, kay: 'form (prototip)' },
    { k: 'yukCeza', ad: 'Tam yükte ek tüketim α', bi: '%', min: 0, max: 60, adim: 5, kay: 'form' },
    { k: 'iscilik', ad: 'İşçilik (şoför + yardımcı)', bi: '₺/saat', min: 150, max: 900, adim: 25, kay: 'form' },
    { k: 'hiz', ad: 'Şehir içi ortalama hız', bi: 'km/sa', min: 12, max: 45, adim: 1, kay: 'prototip' },
    { k: 'durakDk', ad: 'Durak başına pompalama', bi: 'dk', min: 3, max: 20, adim: 1, kay: 'prototip' },
    { b: 'Karar kuralları' },
    { k: 'esik', ad: 'Zorunlu doluluk eşiği', bi: '%', min: 60, max: 95, adim: 1, kay: 'form' },
    { k: 'azamiGun', ad: 'Azami bekleme', bi: 'gün', min: 7, max: 180, adim: 1, kay: 'ekip kararı: 90 gün (eski kural 7–10 gün)' },
    { k: 'riskTol', ad: 'Taşma riski toleransı', bi: '%', min: 1, max: 30, adim: 1, kay: 'bu sürüm (tahmin)' },
    { k: 'yagDeger', ad: 'Atık yağın değeri', bi: '₺/L', min: 5, max: 40, adim: 1, kay: 'prototip varsayımı (tahmin)' },
    { k: 'tasmaBedel', ad: 'Taşan sıvının bedeli (değerlendirme)', bi: '₺/L', min: 0, max: 200, adim: 1, kay: 'en az yağın değeri; çevre zararı eklenebilir (tahmin)' },
    { k: 'kabulPay', ad: 'Kabul payı → λ', bi: '%', min: 3, max: 40, adim: 1, kay: 'prototip', lam: true },
    { k: 'minSefer', ad: 'Zorunlu yoksa en az tanker doluluğu', bi: '%', min: 30, max: 95, adim: 5, kay: 'form' },
    { k: 'minAday', ad: 'Aday olmak için en az doluluk', bi: '%', min: 10, max: 60, adim: 5, kay: 'form' },
    { k: 'aciliyetMax', ad: 'Aciliyet çarpanı üst sınırı wₘₐₖₛ', bi: '×', min: 1, max: 6, adim: 0.5, kay: 'duyarlılık analizi' },
    { k: 'ufukGun', ad: 'Aciliyet ufku H', bi: 'gün', min: 2, max: 14, adim: 1, kay: 'duyarlılık analizi' },
    { b: 'Doğa (senaryo)' },
    { k: 'hizCarpan', K: true, ad: 'Dolum hızı çarpanı (mevsim, bayram)', bi: '×', min: 0.6, max: 1.6, adim: 0.05, kay: '' },
    { k: 'cvCarpan', K: true, ad: 'Belirsizlik çarpanı (dolum değişkenliği)', bi: '×', min: 0, max: 2, adim: 0.1, kay: '' }
  ];
  function ayarCiz() {
    const g = $('#ayarGovde'); g.innerHTML = '';
    for (const a of AYAR) {
      if (a.b) { g.insertAdjacentHTML('beforeend', `<h4>${a.b}</h4>`); continue; }
      const v = a.K ? A.K[a.k] : A.P[a.k];
      const d = document.createElement('div'); d.className = 'kaydirici';
      d.innerHTML = `<div class="ust-s"><span>${a.ad}</span><b id="ay-${a.k}">${deger(a, v)}</b></div>
        <input type="range" min="${a.min}" max="${a.max}" step="${a.adim}" value="${v}" aria-label="${a.ad}">${a.lam ? `<small id="lamYaz"></small>` : a.kay ? `<small>${a.kay}</small>` : ''}`;
      const inp = d.querySelector('input');
      inp.addEventListener('input', () => {
        const x = +inp.value; if (a.K) A.K[a.k] = x; else A.P[a.k] = x;
        $('#ay-' + a.k).textContent = deger(a, x); lamYaz(); ayarDegisti();
      });
      g.appendChild(d);
    }
    lamYaz();
  }
  const deger = (a, v) => { const t = fmt(v, a.adim < 1 ? (a.adim % 0.1 > 1e-9 ? 2 : 1) : 0); return a.bi === '%' ? '%' + t : `${t} ${a.bi}`; };
  function lamYaz() { const e = $('#lamYaz'); if (e) e.textContent = `λ = ${fmt(A.P.yagDeger, 0)} ₺/L × %${fmt(A.P.kabulPay)} = ${fmt(M.lambdaTL(A.P), 2)} ₺/L (kabul edilebilir toplama maliyeti)`; }
  let ayarZam = 0;
  function ayarDegisti() {
    clearTimeout(ayarZam);
    ayarZam = setTimeout(() => { kaydet(); planla(); A.sim.liste = null; simBos(); paramTablo(); }, 140);
  }

  /* ---------- Bugün ---------- */
  function senaryoYukle(k, tohum) {
    durdurAnim();
    const sc = S.senaryoKur(k, A.sehir, A.taban, tohum);
    A.senaryo = k;
    A.d = { noktalar: sc.noktalar, dow: sc.dow, tarih: new Date(sc.tarih + 'T12:00:00'), gun: 1, sc: sc.senaryo };
    A.secili = null; detayKapat();
    planla();
  }
  function goz() {
    return A.d.noktalar.map(t => Object.assign({}, t, { hiz: t.hiz * A.K.hizCarpan, hizSd: t.hizSd * A.K.hizCarpan * A.K.cvCarpan }));
  }
  function planla() {
    const durum = { noktalar: goz(), D: A.sehir.D, konum: A.sehir.konum, dow: A.d.dow };
    A.durum = durum;
    A.plan = M.gunlukPlan(durum, A.P, { iter: 600, tohum: 7 });
    const c = A.plan.c;
    A.klasik = M.ozetle(M.cozKlasik(c, A.sehir.konum), c);
    A.tahmin = (A.plan.karar === 'bekle' || A.plan.karar === 'yok') ? M.ilkUygunGun(durum, A.P, { mc: 80, tohum: 5 }) : null;
    A.algoKirli = true;
    bugunCiz();
    if (A.gorunum === 'algoritma') algoritmaCiz();
  }
  const gidiyor = () => A.plan.karar === 'git' || A.plan.karar === 'zorunlu';

  function noktaVeri() {
    const pl = A.plan, git = gidiyor() && !A.rotaGizli;
    const yer = new Map(); pl.seferler.forEach((s, t) => s.rota.forEach((i, p) => yer.set(i, { t, p })));
    return A.d.noktalar.map((t, k) => {
      const i = k + 1, s = pl.sinif[k], y = yer.get(i);
      return { i, ad: t.ad, dol: t.seviye / t.kap, sensor: t.modul ? t.modul.durum : 'normal',
        durum: s.tur === 'zorunlu' ? 'zorunlu' : (y && git) ? 'rota' : 'bekle', sefer: (y && git) ? y.t : -1, sira: (y && git) ? y.p + 1 : 0,
        ozet: pl.aciklama[k].durum + (pl.aciklama[k].satirlar[0] ? ' · ' + pl.aciklama[k].satirlar[0] : '') };
    });
  }
  function haritaCiz() {
    H.noktalariCiz(A.h, noktaVeri(), A.secili, { sec: i => detayAc(i) });
    if (A.rotaGizli) H.rotalariCiz(A.h, []);
    else H.rotalariCiz(A.h, A.plan.seferler, { soluk: !gidiyor(), kesik: !gidiyor() });
  }

  function bugunCiz() {
    $('#tarih').textContent = tarihYaz(A.d.tarih);
    $('#gunNo').textContent = `${A.d.sc.ad}${A.d.gun > 1 ? ' · ' + A.d.gun + '. gün' : ''}`;
    haritaCiz(); kararCiz(); kpiCiz(); seferCiz(); kiyasCiz(); listeCiz();
    $('#uygulaBtn').disabled = !gidiyor();
    $('#oynatBtn').disabled = !gidiyor() || !A.plan.seferler.length;
    if (A.secili) detayCiz(A.secili);
  }

  function kararCiz() {
    const pl = A.plan, o = pl.ozet, P = A.P;
    const say = { dolu: 0, risk: 0, gun: 0 };
    pl.sinif.forEach(s => { if (s.tur === 'zorunlu') new Set(s.neden.map(n => n.k)).forEach(k => say[k]++); });
    const ekon = pl.aciklama.filter(a => a.tur === 'aday' && a.rotada).length;
    let baslik, alt, ek = '';
    if (pl.karar === 'zorunlu') { baslik = 'Sefere çık'; alt = `${pl.zor.length} zorunlu nokta var; yol üstündeki ${ekon} ekonomik nokta da alınır.`; }
    else if (pl.karar === 'git') { baslik = 'Sefere çık'; alt = pl.neden.length ? pl.neden.join(' · ') : `Zorunlu nokta yok ama sefer ekonomik: tanker ${yuzde(o.doluluk)}, ${fmt(o.tlL, 2)} ₺/L ≤ λ = ${fmt(pl.lam, 2)} ₺/L.`; }
    else if (pl.karar === 'bekle') { baslik = 'Bugün bekle'; alt = pl.neden.join(' · '); }
    else { baslik = 'Toplanacak sıvı yok'; alt = 'Bütün noktalar boş ya da çok az dolu.'; }
    const roz = [];
    if (say.dolu) roz.push(`<span class="rozet k">${say.dolu} dolu (≥ %${P.esik})</span>`);
    if (say.risk) roz.push(`<span class="rozet k">${say.risk} taşma riski</span>`);
    if (say.gun) roz.push(`<span class="rozet s">${say.gun} azami bekleme (${P.azamiGun} gün)</span>`);
    const uyari = A.d.noktalar.filter(t => t.modul && t.modul.durum !== 'normal').length;
    if (uyari) roz.push(`<span class="rozet s" title="Kapak modülü: sensör arızası ya da düşük batarya">⚠ ${uyari} kapak uyarısı</span>`);
    if (gidiyor() && ekon) roz.push(`<span class="rozet m">${ekon} ekonomik</span>`);
    if (gidiyor() && o.saat > P.vardiya) roz.push(`<span class="rozet s">⚠ vardiya ${fmt(o.saat, 1)} sa &gt; ${P.vardiya} sa</span>`);
    if (A.tahmin && A.tahmin.beklenen) {
      const f = A.tahmin, d = f.beklenen.d, t = gunEkle(A.d.tarih, d);
      const dag = f.dagilim || [];
      const dmin = dag.length ? dag[0].d : d, dmax = dag.length ? dag[dag.length - 1].d : d;
      const enCok = Math.max(...dag.map(x => x.olas), 0.01);
      let cub = '', et = '';
      for (let k = dmin; k <= dmax; k++) {
        const x = dag.find(z => z.d === k), p = x ? x.olas : 0;
        cub += `<div title="%${fmt(p * 100)}" style="height:${Math.max(6, 100 * p / enCok)}%;${k === d ? '' : 'opacity:.55'}"></div>`;
        et += `<span>${GUN_K[dowOf(gunEkle(A.d.tarih, k))]}</span>`;
      }
      ek = `<div class="tahmin">İlk uygun gün: <b>${M.GUN_AD[dowOf(t)]}, ${t.getDate()} ${AY[t.getMonth()]}</b> (${d} gün sonra; ${f.beklenen.karar === 'zorunlu' ? 'zorunlu nokta oluşur' : 'sefer ekonomik olur'}).
        ${dag.length > 1 ? `<div class="dag">${cub}</div><div class="dag-et">${et}</div><div class="soluk" style="font-size:11.5px;margin-top:4px">Monte Carlo: ${f.mc} olası gelecek, dolum belirsizliğiyle</div>` : ''}</div>`;
    } else if (A.tahmin) ek = `<div class="tahmin">21 gün içinde sefer gerekmiyor.</div>`;
    const k = $('#kararKart');
    k.className = 'kart karar ' + pl.karar;
    k.innerHTML = `<div class="ust-satir"><span>Bugünün kararı</span><span title="karar + rota hesabı">${fmt(pl.sureMs, 0)} ms</span></div>
      <h2>${baslik}</h2><div class="alt">${alt}</div><div class="rozetler">${roz.join('')}</div>${ek}`;
  }

  function kpiCiz() {
    const o = A.plan.ozet, P = A.P, var_ = o.litre > 0;
    const b1000 = v => var_ ? fmt(v / o.litre * 1000, 1) : '–';
    const k = [
      { e: 'Mesafe', d: fmt(o.km, 1), b: 'km', a: `${b1000(o.km)} km / 1.000 L` },
      { e: 'Motorin', d: fmt(o.yakit, 1), b: 'L', a: `${b1000(o.yakit)} L / 1.000 L` },
      { e: 'CO₂', d: fmt(o.co2, 0), b: 'kg', a: `motorin × ${fmt(P.ef, 2)}` },
      { e: 'Maliyet', d: fmt(o.maliyet, 0), b: '₺', a: `yakıt payı ${o.maliyet ? yuzde(o.yakitTL / o.maliyet) : '–'}`, t: `yakıt ${fmt(o.yakitTL, 0)} ₺ + işçilik ${fmt(o.iscilikTL, 0)} ₺` },
      { e: 'Toplanan sıvı', d: fmt(o.litre, 0), b: 'L', a: `tanker ${yuzde(o.doluluk)}`, t: 'Ultrasonik sensör toplam sıvıyı ölçer (yağ + su); yağ-su ayrımı geri kazanım tesisinde. Tanker kapasitesi toplam sıvıya göre hesaplanır.' },
      { e: 'Birim maliyet', d: var_ ? fmt(o.tlL, 2) : '–', b: '₺/L', a: `λ ${fmt(A.plan.lam, 2)} · ${fmt(o.saat, 1)} sa`, t: `λ: kabul edilebilir toplama maliyeti; süre ${fmt(o.saat, 1)} saat (vardiya ${P.vardiya} sa)` }
    ];
    $('#kpiler').innerHTML = (gidiyor() ? '' : `<div style="grid-column:1/-1;font-size:12px;color:var(--soluk);margin-bottom:-2px">Bugün gidilseydi (öneri değil)</div>`) +
      k.map(x => `<div class="kpi" title="${x.t || ''}"><div class="e">${x.e}</div><div class="d say">${x.d}<small>${x.b}</small></div><div class="a">${x.a}</div></div>`).join('');
  }

  function seferCiz() {
    const pl = A.plan, c = pl.c;
    let h = `<div class="bolum-bas"><h3>${gidiyor() ? 'Seferler' : 'Bugün gidilseydi'}</h3><small>sıra: ${pl.seferler.every(s => s.rota.length <= 12) ? 'Held-Karp (kesin, en az yakıt)' : '2-opt + Or-opt'}</small></div>`;
    if (!pl.seferler.length) h += `<div class="soluk" style="font-size:13px">Sefer yok.</div>`;
    pl.seferler.forEach((s, t) => {
      const renk = H.SEFER_RENK[t % H.SEFER_RENK.length];
      const dil = s.rota.map((i, k) => `<div title="${i} · ${fmt(c.q[i])} L" style="width:${100 * c.q[i] / c.Q}%;background:${renk};opacity:${0.55 + 0.45 * (k % 2)}"></div>`).join('');
      const sira = ['<span class="d">D</span>', ...s.rota.map(i => `<span data-i="${i}" style="background:${pl.sinif[i - 1].tur === 'zorunlu' ? 'var(--kirmizi-acik)' : 'var(--yuzey3)'}">${i}</span>`), '<span class="d">D</span>'].join('<em>›</em>');
      h += `<div class="sefer"><div class="bas"><i style="background:${renk}"></i>Sefer ${t + 1}<span>${s.rota.length} durak · ${fmt(s.km, 1)} km · ${fmt(s.litre, 0)} L (${yuzde(s.doluluk)})</span></div>
        <div class="dilimler" title="tanker yükü">${dil}</div><div class="sira">${sira}</div>
        <div class="not">${fmt(s.yakit, 1)} L motorin · ${fmt(s.co2, 0)} kg CO₂ · ${fmt(s.saat, 1)} sa · ${fmt(s.maliyet, 0)} ₺</div></div>`;
    });
    $('#seferKart').innerHTML = h;
    $$('#seferKart .sira span[data-i]').forEach(e => e.addEventListener('click', () => detayAc(+e.dataset.i)));
  }

  function kiyasCiz() {
    const o = A.plan.ozet, k = A.klasik, gid = gidiyor();
    let h = `<div class="bolum-bas"><h3>Bugün herkese uğrasaydık</h3><small>klasik: ${k.durak} durak, ${k.sefer} sefer</small></div>`;
    if (!gid || !o.litre) {
      h += `<div style="font-size:13.5px">Bugün sefer yok. Klasik yöntem bugün <b>${fmt(k.km, 1)} km</b> yol, <b>${fmt(k.yakit, 1)} L</b> motorin ve <b>${fmt(k.maliyet, 0)} ₺</b> harcayıp ${fmt(k.litre, 0)} L sıvı toplardı (${fmt(k.tlL, 2)} ₺/L).</div>`;
    } else {
      const sat = [
        ['km / 1.000 L', o.km / o.litre * 1000, k.km / k.litre * 1000, 1],
        ['Motorin / 1.000 L', o.yakit / o.litre * 1000, k.yakit / k.litre * 1000, 1],
        ['CO₂ / 1.000 L', o.co2 / o.litre * 1000, k.co2 / k.litre * 1000, 0],
        ['₺ / L', o.tlL, k.tlL, 2]
      ];
      for (const [ad, s, kl, d] of sat) {
        const mx = Math.max(s, kl), f = (s - kl) / kl;
        h += `<div class="kiyas-satir"><span>${ad}</span><div class="cubuklar"><div title="Sistem ${fmt(s, d)}" style="width:${100 * s / mx}%;background:var(--mavi)"></div><div title="Klasik ${fmt(kl, d)}" style="width:${100 * kl / mx}%;background:var(--gri-cubuk)"></div></div><span class="f ${f <= 0 ? 'iyi' : 'kotu'}">${isaretli(f)}</span></div>`;
      }
      h += `<div class="grafik-lejant"><span><i style="background:var(--mavi)"></i>Sistem: ${o.durak} durak, ${fmt(o.litre, 0)} L</span><span><i style="background:var(--gri-cubuk)"></i>Klasik: ${k.durak} durak, ${fmt(k.litre, 0)} L</span></div>`;
    }
    h += `<div class="aciklama-notu">Tek günlük karşılaştırma (ilk prototipteki örnek gün gibi). Klasik yöntem bugün daha çok sıvı toplar ama ertesi gün yine her noktaya gider; adil karşılaştırma <a href="#" id="simeGit">30 gün</a> sekmesinde.</div>`;
    $('#kiyasKart').innerHTML = h;
    const g = $('#simeGit'); if (g) g.addEventListener('click', e => { e.preventDefault(); gorunum('sim'); });
  }

  function listeCiz() {
    const pl = A.plan, nv = noktaVeri();
    const grup = { zorunlu: [], rota: [], bekle: [] };
    nv.forEach(v => grup[v.durum].push(v));
    const ad = { zorunlu: ['Zorunlu', 'k'], rota: ['Yol üstünde, ekonomik', 'm'], bekle: ['Bekliyor', ''] };
    let h = `<div class="bolum-bas"><h3>Noktalar: neden?</h3><small>bir noktaya tıklayın</small></div>`;
    for (const g of ['zorunlu', 'rota', 'bekle']) {
      if (!grup[g].length) continue;
      h += `<div class="liste-grup"><h4><span class="rozet ${ad[g][1]}">${grup[g].length}</span>${ad[g][0]}${!gidiyor() && g !== 'bekle' ? ' (sefer ertelendi)' : ''}</h4>`;
      for (const v of grup[g]) {
        const a = pl.aciklama[v.i - 1];
        h += `<div class="nsat ${A.secili === v.i ? 'secili' : ''}" data-i="${v.i}"><div class="no" style="box-shadow:inset 0 0 0 2.5px ${H.dolRenk(v.dol)}">${v.i}</div>
          <div style="min-width:0"><div class="ad">${v.ad}</div><div class="ned">${a.satirlar.join(' · ')}</div></div>
          <div><div class="mini-dol"><div style="width:${Math.max(2, v.dol * 100)}%;background:${H.dolRenk(v.dol)}"></div></div><div class="yz">${v.sensor !== 'normal' ? '<span style="color:var(--sari)" title="kapak uyarısı">⚠</span> ' : ''}${yuzde(v.dol)}</div></div></div>`;
      }
      h += '</div>';
    }
    $('#listeKart').innerHTML = h;
    $$('#listeKart .nsat').forEach(e => e.addEventListener('click', () => detayAc(+e.dataset.i)));
  }

  /* ---------- nokta ayrıntısı ---------- */
  function detayAc(i) { A.secili = i; detayCiz(i); $('#detay').classList.add('acik'); haritaCiz(); listeCiz(); }
  function detayKapat() { A.secili = null; $('#detay').classList.remove('acik'); if (A.plan) { haritaCiz(); listeCiz(); } }
  function detayCiz(i) {
    const t = A.d.noktalar[i - 1], g = goz()[i - 1], s = A.plan.sinif[i - 1], a = A.plan.aciklama[i - 1];
    const yel = M.dolumYelpazesi(g, A.d.dow, { gun: 14, n: 500, tohum: 11 * i });
    const dol = t.seviye / t.kap, B = S.BIDON, md = t.modul || { durum: 'normal', batarya: 80, rsrp: -95, olcumDk: 10 };
    const dOlc = S.hacimdenMesafe(t.seviye), hOlc = B.H - dOlc;
    const saat = new Date(2000, 0, 1, 6, -md.olcumDk), hh = String(saat.getHours()).padStart(2, '0') + '.' + String(saat.getMinutes()).padStart(2, '0');
    const sinyal = md.rsrp >= -95 ? 'iyi' : md.rsrp >= -105 ? 'orta' : 'zayıf';
    const rozet = s.tur === 'zorunlu' ? '<span class="rozet k">Zorunlu</span>' : a.rotada && gidiyor() ? '<span class="rozet m">Rotada</span>' : '<span class="rozet">Bekliyor</span>';
    const yer = a.rotada ? `<li>${gidiyor() ? '' : '(Sefer ertelendi) '}Sefer ${a.sefer + 1}, ${a.sira}. durak; ${fmt(t.seviye, 0)} L alınır.</li>` : '';
    const prof = t.profil[A.d.dow];
    $('#detay').innerHTML = `<button class="kapat" aria-label="Kapat">✕</button>
      <div class="soluk" style="font-size:12px">Nokta ${i} · ${t.mahalle} · ${t.tipAd}</div>
      <h2>${t.ad}</h2>${rozet} <span class="rozet">son boşaltma ${t.gun} gün önce</span>${md.durum !== 'normal' ? ` <span class="rozet s">⚠ ${md.durum === 'uyari' ? 'sensör uyarısı' : 'düşük batarya'}</span>` : ''}
      <div class="gostergeler">
        <div class="gosterge"><div class="e">Bidon doluluğu (toplam sıvı)</div><div class="d say">${yuzde(dol)}</div><div class="soluk" style="font-size:12px">${fmt(t.seviye, 0)} / ${fmt(t.kap)} L${dol >= A.P.esik / 100 ? ' · kritik doluluk bildirimi gönderildi' : ''}</div><div class="bar"><div style="width:${dol * 100}%;background:${H.dolRenk(dol)}"></div></div></div>
        <div class="gosterge"><div class="e">Ultrasonik ölçüm</div><div class="d say">${fmt(dOlc, 1)}<small style="font-size:13px;font-weight:600"> cm</small></div><div class="soluk" style="font-size:12px">h = ${fmt(B.H)} − ${fmt(dOlc, 1)} = ${fmt(hOlc, 1)} cm → ${fmt(t.seviye, 0)} L</div></div>
      </div>
      <div class="modul-satir"><span title="Batarya">🔋 <b class="${md.batarya < 15 ? 'kotu' : ''}">%${md.batarya}</b></span><span title="NB-IoT sinyali (RSRP)">📶 <b>${md.rsrp} dBm</b> <span class="soluk">${sinyal}</span></span><span title="Son ölçüm (30 dakikada bir)">🕒 <b>${hh}</b></span><a href="#kapak" class="kapak-git">Kapak modülü →</a></div>
      ${md.not ? `<div class="aciklama-notu" style="margin-top:6px;color:var(--murekkep2)">⚠ ${md.not}.</div>` : ''}
      <div class="bolum-bas"><h3>Neden?</h3><small>${a.durum}</small></div>
      <ul class="neden-liste">${a.satirlar.map(x => `<li>${x}</li>`).join('')}${yer}</ul>
      <div class="bolum-bas" style="margin-top:14px"><h3>Dolum tahmini</h3><small>Monte Carlo, 500 olası gelecek</small></div>
      <div style="font-size:13px">${fmt(g.hiz, 1)} ± ${fmt(g.hizSd, 1)} L/gün · bugün ×${fmt(prof, 2)} (${t.tipAd.toLocaleLowerCase('tr-TR')} haftalık profili)</div>
      <div class="risk-cipler"><span class="rozet ${yel.tasma[1] >= 0.1 ? 'k' : ''}">yarına kadar taşma %${fmt(yel.tasma[1] * 100)}</span><span class="rozet ${yel.tasma[3] >= 0.1 ? 'k' : ''}">3 gün %${fmt(yel.tasma[3] * 100)}</span><span class="rozet ${yel.tasma[7] >= 0.1 ? 'k' : ''}">7 gün %${fmt(yel.tasma[7] * 100)}</span></div>
      <svg class="grafik" id="yelpaze"></svg>
      <div class="aciklama-notu">Mavi bant: P10–P90, çizgi: beklenen. Toplanmazsa doluluğun nasıl değişeceği; taşma olasılığı kesikli kapasite çizgisini geçme oranıdır.</div>`;
    $('#detay .kapat').addEventListener('click', detayKapat);
    Gr.yelpaze($('#yelpaze'), yel, { w: 388, h: 180 });
  }

  /* ---------- tanker animasyonu ---------- */
  function durdurAnim() { if (A.anim) { A.anim.durdur(); A.anim = null; } $('#hud').classList.remove('acik'); $('#oynatBtn').innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>Turu oynat'; }
  function oynat(hizCarpan) {
    if (A.anim) { durdurAnim(); haritaCiz(); return Promise.resolve(); }
    const pl = A.plan; if (!pl.seferler.length || !gidiyor()) return Promise.resolve();
    A.rotaGizli = false; haritaCiz();
    const hud = $('#hud'); hud.classList.add('acik');
    $('#oynatBtn').innerHTML = '■ Durdur';
    const n = pl.seferler.length, P = A.P;
    const yaz = o => {
      $('#hudBaslik').textContent = `Sefer ${o.sefer + 1}${n > 1 ? ' / ' + n : ''}`;
      $('#hudKm').textContent = fmt(o.km, 1); $('#hudYakit').textContent = fmt(o.yakit, 1); $('#hudCo2').textContent = fmt(o.yakit * P.ef, 0);
      $('#hudYuk').style.width = Math.min(100, 100 * o.yuk / P.tankerL) + '%';
      $('#hudYukM').textContent = `${fmt(o.yuk)} / ${fmt(P.tankerL)} L`;
    };
    yaz({ km: 0, yakit: 0, yuk: 0, sefer: 0 }); $('#hudDurak').textContent = 'Depodan çıkış';
    return new Promise(son => {
      A.anim = H.animasyon(A.h, pl.seferler, pl.c, {
        hizCarpan,
        ilerle: yaz,
        durak: (i, o) => {
          yaz(o); $('#hudDurak').textContent = `${i} · ${A.d.noktalar[i - 1].ad}`;
          const g = A.h.g.nokta.querySelector(`[data-i="${i}"]`);
          if (g) { const r = g.querySelector('.dolum'); if (r) r.style.strokeDasharray = `0.5 ${r.dataset.c}`; }
        },
        depo: o => { yaz(o); $('#hudDurak').textContent = 'Depoda boşaltma'; },
        bitti: () => { A.anim = null; $('#hudDurak').textContent = 'Tur tamamlandı'; setTimeout(() => { if (!A.anim) { durdurAnim(); haritaCiz(); } son(); }, 1600); }
      });
    });
  }

  /* ---------- gün ilerletme ---------- */
  function bildirim(m) {
    let b = $('#bildirim');
    if (!b) { b = document.createElement('div'); b.id = 'bildirim'; b.className = 'bildirim'; $('.harita-kap').appendChild(b); }
    b.innerHTML = m; b.classList.add('acik'); clearTimeout(b._z); b._z = setTimeout(() => b.classList.remove('acik'), 3600);
  }
  function gunIlerle(uygula) {
    durdurAnim();
    let nok = A.d.noktalar, top = 0;
    if (uygula && gidiyor()) { nok = M.planUygula(nok, A.plan.seferler); top = A.plan.ozet.litre; }
    const adim = A.d.dow === 5 ? 2 : 1;
    const R = M.rastgele(4242 + A.d.gun * 977 + A.senaryo.length * 13);
    const tasan = new Set();
    for (let k = 0; k < adim; k++) {
      const dow = (A.d.dow + k) % 7;
      nok = nok.map(t => {
        const g = t.gercek;
        let s = t.seviye + M.lognormal(R, g.hiz * A.K.hizCarpan * t.profil[dow], g.cv * A.K.cvCarpan);
        if (s > t.kap) { tasan.add(t.id); s = t.kap; }
        return Object.assign({}, t, { seviye: s, gun: t.gun + 1 });
      });
    }
    A.d.noktalar = nok; A.d.dow = (A.d.dow + adim) % 7; A.d.tarih = gunEkle(A.d.tarih, adim); A.d.gun += adim;
    const m = [];
    if (uygula && top) m.push(`Plan uygulandı: <b>${fmt(top)} L</b> toplandı`);
    else m.push('Bir gün geçti (toplama yok)');
    if (adim === 2) m.push('pazar atlandı');
    if (tasan.size) m.push(`<span style="color:#e34948">⚠ ${tasan.size} nokta taştı (${[...tasan].join(', ')})</span>`);
    planla(); bildirim(m.join(' · '));
  }

  /* ---------- Algoritmalar ---------- */
  function algoritmaCiz() {
    if (!A.algoKirli) return;
    A.algoKirli = false;
    const r = M.algoritmaKarsilastir(A.durum, A.P, { iter: 800, tohum: 7 });
    A.algo = r;
    const en = r.sonuc.reduce((a, b) => (b.ozet.amac < a.ozet.amac ? b : a));
    let h = `<table class="tablo"><thead><tr><th>Yöntem</th><th class="s">Durak</th><th class="s">Sefer</th><th class="s">km</th><th class="s">Motorin (L)</th><th class="s">CO₂ (kg)</th><th class="s">Maliyet (₺)</th><th class="s">Toplanan (L)</th><th class="s">₺/L</th><th class="s">Amaç (₺)</th><th class="s">Süre</th></tr></thead><tbody>`;
    for (const x of r.sonuc) {
      const o = x.ozet;
      h += `<tr class="${x.kisa === 'alns' ? 'vurgu' : ''}"><td>${x.ad}${x.ozet.amac - en.ozet.amac < 0.5 ? ' <span class="rozet y">en iyi</span>' : ''}</td><td class="s">${o.durak}</td><td class="s">${o.sefer}</td><td class="s">${fmt(o.km, 1)}</td><td class="s">${fmt(o.yakit, 1)}</td><td class="s">${fmt(o.co2, 0)}</td><td class="s">${fmt(o.maliyet, 0)}</td><td class="s">${fmt(o.litre, 0)}</td><td class="s">${o.litre ? fmt(o.tlL, 2) : '–'}</td><td class="s">${fmt(o.amac, 0)}</td><td class="s">${fmt(x.ms, x.ms < 10 ? 1 : 0)} ms</td></tr>`;
    }
    h += `</tbody></table><div class="aciklama-notu">Amaç = maliyet − ziyaret edilen aday noktaların toplama değeri (λ · aciliyet · litre). Klasik yöntem bu amacı gözetmez; karşılaştırma için aynı formülle hesaplandı. ${r.zor.length} zorunlu, ${r.aday.length} aday nokta.</div>`;
    $('#algoTablo').innerHTML = h;
    Gr.cubuk($('#algoCubuk'), { w: 560, sol: 210, satirlar: r.sonuc.map(x => { const f = x.ozet.amac - en.ozet.amac; return { ad: x.ad, v: f, renk: x.kisa === 'alns' ? 'var(--mavi)' : 'var(--gri-cubuk)', etiket: f < 0.5 ? 'en iyi' : '+' + fmt(f, 0) + ' ₺', kalin: x.kisa === 'alns' }; }) });
    const kl = r.sonuc[0].ozet, al = r.sonuc[3].ozet;
    $('#algoNot').textContent = `ALNS, klasik yönteme göre ${fmt(kl.durak - al.durak)} daha az durakla ${fmt(al.km, 1)} km (klasik ${fmt(kl.km, 1)} km). Aynı sabahta açgözlü ve tasarruf yöntemleri ALNS'ye ${r.sonuc[1].ozet.amac - al.amac < 1 && r.sonuc[2].ozet.amac - al.amac < 1 ? 'eşit çıktı; 20 noktada sezgiseller de iyi çalışıyor' : 'göre daha kötü'}.`;
    const ek = r.sonuc[3].ek;
    if (ek && ek.gecmis) {
      Gr.cizgi($('#alnsGrafik'), {
        w: 560, h: 230, seriler: [
          { ad: 'Kabul edilen', renk: 'var(--gri-cubuk)', d: ek.gecmis.map(g => g.cur), kalin: 1.5 },
          { ad: 'En iyi', renk: 'var(--mavi)', d: ek.gecmis.map(g => g.en), kalin: 2.5 }],
        xEtiket: i => fmt(ek.gecmis[i].i), xSay: 6, ipX: i => `${fmt(ek.gecmis[i].i)}. yineleme`, ipBicim: v => fmt(v, 0) + ' ₺',
        ymin: Math.min(...ek.gecmis.map(g => g.en)) - 20,
        ymax: (() => { const v = ek.gecmis.map(g => g.cur).sort((a, b) => a - b); return v[Math.floor(0.97 * (v.length - 1))] + 20; })()
      });
      const op = [...ek.operator.yikim.map(o => ({ ...o, tur: 'yıkım' })), ...ek.operator.onarim.map(o => ({ ...o, tur: 'onarım' }))];
      Gr.cubuk($('#opGrafik'), { w: 560, sol: 170, satirlar: op.map(o => ({ ad: o.ad, v: o.agirlik, renk: o.tur === 'yıkım' ? 'var(--turuncu)' : 'var(--yesil)', etiket: `${fmt(o.agirlik, 2)} · ${o.kullanim} kez` })) });
    }
    // en kısa ↔ en az yakıt: farkın en büyük olduğu sefer
    let enS = null;
    for (const x of r.sonuc) for (const s of x.ozet.seferler) {
      const k = M.siraKarsilastir(s.rota, r.c); if (!k) continue;
      const f = k.kisa.yakit - k.yakit.yakit;
      if (!enS || f > enS.f + 1e-9 || (Math.abs(f - enS.f) < 1e-9 && s.rota.length > enS.k.yakit.rota.length)) enS = { f, k, ad: x.ad };
    }
    const sk = $('#siraKiyas');
    if (!enS) { sk.innerHTML = '<div class="soluk">Karşılaştırılacak sefer yok.</div>'; return; }
    const { kisa, yakit } = enS.k, ayni = kisa.rota.join() === yakit.rota.join();
    $('#siraAlt').textContent = `${enS.ad} · ${yakit.rota.length} durak`;
    const yerel = enS.k.yerel, bosluk = (yerel.yakit - yakit.yakit) / yakit.yakit;
    const sat = (b, o, renk) => `<tr><td><b style="color:${renk}">${b}</b><span class="alt">D › ${o.rota.join(' › ')} › D</span></td><td class="s">${fmt(o.km, 2)} km</td><td class="s">${fmt(o.yakit, 2)} L</td></tr>`;
    sk.innerHTML = `<table class="tablo"><thead><tr><th>Sıra</th><th class="s">Mesafe</th><th class="s">Motorin</th></tr></thead><tbody>${sat('En kısa (Held-Karp, yalnız mesafe)', kisa, 'var(--mor)')}${sat('En az yakıt (Held-Karp, yüke bağlı, kesin)', yakit, 'var(--mavi)')}${sat('2-opt + Or-opt (sezgisel, karışık başlangıç)', yerel, 'var(--soluk)')}</tbody></table>
      <div class="aciklama-notu">Sezgisel sıra kesin sonuçtan ${bosluk < 1e-9 ? '<b>farksız</b> çıktı' : `%${fmt(bosluk * 100, 2)} uzakta`} (${yakit.rota.length} durak). 12 duraktan büyük seferlerde ana plan sezgiseli kullanır.</div>
      <div class="aciklama-notu">${ayni ? 'Bu sabah iki sıra aynı çıktı: yük etkisi (α = %' + A.P.yukCeza + ') sırayı değiştirecek kadar büyük değil. α kaydırıcısını büyütüp deneyin.' : Math.abs(yakit.km - kisa.km) < 0.005 ? `İki sıra aynı ${fmt(yakit.km, 1)} km, ama yönleri ters: en az yakıtlı sıra ağır yükü kısa bacaklarda taşıdığı için ${fmt(kisa.yakit - yakit.yakit, 2)} L (%${fmt((kisa.yakit - yakit.yakit) / kisa.yakit * 100, 1)}) daha az motorin harcar. Sıranın etkisi küçük; asıl kazanç hangi noktalara gidileceği kararından gelir.` : `En az yakıtlı sıra ${fmt(yakit.km - kisa.km, 2)} km daha uzun ama ${fmt(kisa.yakit - yakit.yakit, 2)} L (%${fmt((kisa.yakit - yakit.yakit) / kisa.yakit * 100, 1)}) daha az motorin harcar: ağır yük kısa bacaklarda taşınır.`}</div>`;
    const mh = $('#miniHarita');
    const hm = H.kur(mh, A.sehir, { sade: true });
    H.rotalariCiz(hm, [{ rota: kisa.rota }, { rota: yakit.rota }], { renk: ['#6250d6', '#2a78d6'], ince: true, kesikler: true });
    const kk = hm.g.rota.children[0]; if (kk) kk.querySelectorAll('path')[1].style.strokeDasharray = '9 7';
    for (const i of yakit.rota) {
      const p = A.sehir.konum[i];
      Gr.el('circle', { cx: p.x, cy: p.y, r: 13, stil: 'fill:var(--yuzey);stroke:var(--murekkep2);stroke-width:1.5' }, hm.g.nokta);
      Gr.el('text', { x: p.x, y: p.y + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, stil: 'fill:var(--murekkep)', metin: i }, hm.g.nokta);
    }
  }

  /* ---------- 30 gün ---------- */
  function simBos() {
    if (A.sim.liste) return;
    $('#simOzet').innerHTML = `<div class="kart" style="grid-column:1/-1"><div class="soluk">Simülasyonu çalıştırın: üç yöntem aynı rastgele ayda karşılaştırılır (30 ay ≈ 2–3 sn).</div></div>`;
    for (const id of ['#simTablo', '#simSerit', '#simLejant']) $(id).innerHTML = '';
    for (const id of ['#simYakit', '#simTL']) Gr.temizle($(id));
  }
  async function simKos(ozelTekrar) {
    if (A.sim.calisiyor) return;
    A.sim.calisiyor = true; $('#simKos').disabled = true;
    const ayar = { gun: A.sim.gun, tekrar: ozelTekrar || A.sim.tekrar, takvimBolge: A.sim.bolge, sogukBaslangic: $('#simSoguk').checked, hizCarpan: A.K.hizCarpan, cvCarpan: A.K.cvCarpan };
    const P = Object.assign({}, A.P, { ileriBakis: $('#simIleri').checked });
    const it = Sim.monteCarlo(A.sehir, A.taban, P, ayar);
    const liste = [];
    for (;;) {
      const x = it.next(); if (x.done) break;
      liste.push(x.value.r); $('#simIlerleme').style.width = (100 * x.value.k / x.value.N) + '%';
      await bekleMs(0);
    }
    A.sim.liste = liste; A.sim.ayar = ayar; A.sim.P = P;
    A.sim.calisiyor = false; $('#simKos').disabled = false;
    simCiz();
  }
  function simCiz() {
    const L = A.sim.liste; if (!L) return simBos();
    const pol = Sim.POLITIKALAR, N = L.length;
    const ort = (p, a) => L.reduce((s, r) => s + r[p].kpi[a], 0) / N;
    const fk = (a, ref = 'takvim') => Sim.mcOzet(L, a, ref);
    const ar = A.sim.ayar;
    $('#simTabloAlt').textContent = `${ar.gun} gün · ${N} rastgele ay ortalaması · sabit takvim ${ar.takvimBolge} bölge`;
    const aralik = o => N > 1 ? `<span class="alt">P10–P90: ${isaretli(o.p10)} … ${isaretli(o.p90)}</span>` : '';
    const tik = (ok, yarim) => `<span class="tik ${ok ? 'evet' : yarim ? 'yarim' : 'hayir'}">${ok ? '✓' : yarim ? '~' : '✗'}</span>`;
    const rows = [
      // Form v3 hedefi: takvime göre ≥ %10, eşik %70 yöntemine göre ≥ %30 azalma (ikisi birden)
      { ad: 'Motorin / 1.000 L', a: 'yakit1000', d: 2, b: 'L', hedef: '≥ %10 azalma · eşiğe ≥ %30', fark: true, ok: f => f.ort <= -0.1 && fk('yakit1000', 'esik').ort <= -0.3, yarim: f => f.ort < 0 },
      { ad: 'Araç-km / 1.000 L', a: 'km1000', d: 1, b: 'km', hedef: '≥ %10 azalma · eşiğe ≥ %30', fark: true, ok: f => f.ort <= -0.1 && fk('km1000', 'esik').ort <= -0.3, yarim: f => f.ort < 0 },
      { ad: 'CO₂ / 1.000 L', a: 'co21000', d: 1, b: 'kg', hedef: '≥ %10 azalma · eşiğe ≥ %30', fark: true, ok: f => f.ort <= -0.1 && fk('co21000', 'esik').ort <= -0.3, yarim: f => f.ort < 0 },
      { ad: 'Birim maliyet', a: 'tlL', d: 2, b: '₺/L', hedef: '≥ %15 azalma', fark: true, ok: f => f.ort <= -0.15, yarim: f => f.ort < 0 },
      { ad: 'Birim maliyet, taşan sıvı dahil', a: 'tlLTasma', d: 2, b: '₺/L', hedef: 'takvimden düşük', fark: true, ok: f => f.ort < 0 },
      { ad: 'Taşan sıvı (kayıp)', a: 'tasmaL', d: 0, b: 'L' },
      { ad: 'Gereksiz ziyaret (< %30 dolu)', a: 'gereksizOran', yz: true, hedef: '≤ %5', ok: () => ort('akilli', 'gereksizOran') <= 0.05 },
      { ad: 'Taşma (olay, dönem)', a: 'tasmaOlay', d: 2, b: '', hedef: '0', ok: () => ort('akilli', 'tasmaOlay') === 0, yarim: () => ort('akilli', 'tasmaOlay') < ort('takvim', 'tasmaOlay') },
      { ad: 'Zamanında toplama (≥ %85 → aynı gün)', a: 'zamanindaOran', yz: true, hedef: '≥ %95', ok: () => ort('akilli', 'zamanindaOran') >= 0.95 },
      { ad: 'Tanker doluluğu', a: 'doluluk', yz: true, hedef: '≥ %60', ok: () => ort('akilli', 'doluluk') >= 0.6, yarim: () => ort('akilli', 'doluluk') > ort('takvim', 'doluluk') },
      { ad: 'Sefer sayısı', a: 'sefer', d: 1, b: '' },
      { ad: 'Toplanan sıvı', a: 'litre', d: 0, b: 'L' },
      { ad: 'Toplam motorin', a: 'yakit', d: 0, b: 'L' },
      { ad: 'Toplam CO₂', a: 'co2', d: 0, b: 'kg' }
    ];
    let h = `<table class="tablo"><thead><tr><th>Gösterge</th>${pol.map(p => `<th class="s" style="color:${POL_RENK[p.k]}">${p.kisa}</th>`).join('')}<th class="s">Akıllı / takvim</th><th>Hedef</th></tr></thead><tbody>`;
    for (const r of rows) {
      const hucre = p => { const v = ort(p, r.a); return r.yz ? yuzde(v, 1) : fmt(v, r.d) + (r.b ? ' ' + r.b : ''); };
      let f = '';
      if (r.fark) { const o = fk(r.a); f = `<b class="${o.ort <= 0 ? 'iyi' : 'kotu'}">${isaretli(o.ort, 1)}</b>${aralik(o)}`; }
      const t = r.hedef ? `${tik(r.ok(r.fark ? fk(r.a) : null), r.yarim && r.yarim(r.fark ? fk(r.a) : null))} <span class="soluk" style="font-size:12px">${r.hedef}</span>` : '';
      h += `<tr><td>${r.ad}</td>${pol.map(p => `<td class="s" ${p.k === 'akilli' ? 'style="font-weight:650"' : ''}>${hucre(p.k)}</td>`).join('')}<td class="s">${f}</td><td>${t}</td></tr>`;
    }
    h += `</tbody></table><div class="aciklama-notu">Hedefler formdaki "ölçülebilir başarı göstergeleri"; oranlar sabit takvime göre. Eşik yöntemine göre: motorin/1.000 L ${isaretli(fk('yakit1000', 'esik').ort, 1)}, km/1.000 L ${isaretli(fk('km1000', 'esik').ort, 1)}. "Taşan sıvı dahil" birim maliyette taşan her litre ${fmt(A.sim.P.tasmaBedel ?? 18, 0)} ₺ kayıp sayılır (Ayarlar › Taşan sıvının bedeli; varsayılan = yağın değeri). Bütün noktalarda 200 L bidon; sabit takvimde hızlı dolan noktalar hafta dolmadan taşar.</div>`;
    $('#simTablo').innerHTML = h;
    // özet kartlar
    const fy = fk('yakit1000'), fkm = fk('km1000'), fe = fk('yakit1000', 'esik');
    $('#simOzet').innerHTML = [
      { e: 'Motorin ve CO₂ / 1.000 L (takvime göre)', d: isaretli(fy.ort, 1), a: N > 1 ? `P10–P90: ${isaretli(fy.p10)} … ${isaretli(fy.p90)}` : '1 ay', r: fy.ort <= 0 ? 'iyi' : 'kotu' },
      { e: 'Araç-km / 1.000 L (takvime göre)', d: isaretli(fkm.ort, 1), a: `eşik %70 yöntemine göre ${isaretli(fk('km1000', 'esik').ort, 1)}`, r: fkm.ort <= 0 ? 'iyi' : 'kotu' },
      { e: 'Taşma olayı (dönem, ortalama)', d: `${fmt(ort('akilli', 'tasmaOlay'), 2)}`, a: `takvim ${fmt(ort('takvim', 'tasmaOlay'), 2)} · eşik ${fmt(ort('esik', 'tasmaOlay'), 2)}`, r: '' },
      { e: 'Zamanında toplama (akıllı)', d: yuzde(ort('akilli', 'zamanindaOran'), 0), a: `takvim ${yuzde(ort('takvim', 'zamanindaOran'), 0)} · gereksiz ziyaret ${yuzde(ort('akilli', 'gereksizOran'), 1)} / ${yuzde(ort('takvim', 'gereksizOran'), 1)}`, r: '' }
    ].map(x => `<div class="kart"><div class="e">${x.e}</div><div class="buyuk-sayi say ${x.r}">${x.d}</div><div class="a">${x.a}</div></div>`).join('');
    // kümülatif motorin (ilk ay)
    const r0 = L[0], isin = 7;
    const kum = p => { let s = 0; return r0[p].gunluk.filter(g => g.d >= isin).map(g => (s += g.yakit)); };
    const t0 = new Date('2026-12-07T12:00:00');
    Gr.cizgi($('#simYakit'), {
      w: 600, h: 230, seriler: pol.map(p => ({ ad: p.ad, renk: POL_RENK[p.k], d: kum(p.k), kalin: p.k === 'akilli' ? 3 : 2 })),
      xEtiket: i => i + 1, xSay: 8, ipX: i => `${i + 1}. gün · ${tarihYaz(gunEkle(t0, i + isin))}`, ipBicim: v => fmt(v, 1) + ' L',
      sonEtiket: s => fmt(s.d[s.d.length - 1], 0) + ' L', kenar: { sa: 60 }
    });
    $('#simLejant').innerHTML = pol.map(p => `<span><i style="background:${POL_RENK[p.k]}"></i>${p.ad} <span class="soluk">· ${p.not}</span></span>`).join('');
    // ₺/L çubukları
    Gr.cubuk($('#simTL'), {
      w: 600, sol: 130, satirlar: pol.map(p => {
        const v = L.map(r => r[p.k].kpi.tlL).sort((a, b) => a - b);
        const q = x => v[Math.min(v.length - 1, Math.floor(x * v.length))];
        return { ad: p.kisa, v: ort(p.k, 'tlL'), alt: N > 1 ? q(0.1) : null, ust: N > 1 ? q(0.9) : null, renk: POL_RENK[p.k], etiket: fmt(ort(p.k, 'tlL'), 2) + ' ₺/L', kalin: p.k === 'akilli' };
      })
    });
    // sefer şeridi
    const G = r0.akilli.gunluk.length - isin;
    let s = `<div class="serit-tablo">`;
    s += `<div class="serit-satir"><span></span><div class="serit-gunler" style="grid-template-columns:repeat(${G},1fr)">${Array.from({ length: G }, (_, k) => `<span>${['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'][r0.akilli.gunluk[k + isin].dow]}</span>`).join('')}</div></div>`;
    for (const p of pol) {
      const hucre = r0[p.k].gunluk.slice(isin).map(g => {
        if (g.dow === 6) return `<div style="background:repeating-linear-gradient(45deg,var(--yuzey3),var(--yuzey3) 3px,transparent 3px,transparent 6px)" title="Pazar"></div>`;
        if (!g.sefer) return `<div style="background:var(--yuzey3)" title="${tarihYaz(gunEkle(t0, g.d))}: sefer yok"></div>`;
        const dol = g.litre / (g.sefer * A.sim.P.tankerL);
        return `<div style="background:${POL_RENK[p.k]};opacity:${(0.25 + 0.75 * Math.min(1, dol)).toFixed(2)}" title="${tarihYaz(gunEkle(t0, g.d))}: ${g.sefer} sefer, ${fmt(g.durak)} durak, ${fmt(g.litre)} L (tanker %${fmt(dol * 100)}), ${fmt(g.km, 1)} km"><span style="position:absolute;inset:0;display:grid;place-items:center;font-size:10px;font-weight:700;color:#fff">${g.sefer > 1 ? g.sefer : ''}</span></div>`;
      }).join('');
      s += `<div class="serit-satir"><span style="font-weight:600;color:${POL_RENK[p.k]}">${p.kisa}</span><div class="serit" style="grid-template-columns:repeat(${G},1fr)">${hucre}</div></div>`;
    }
    s += `</div><div class="aciklama-notu">İlk rastgele ay gösteriliyor. Akıllı yöntem daha seyrek ama daha dolu seferlerle gider; sabit takvim her bölgeye haftada bir, doluluğa bakmadan gider.</div>`;
    $('#simSerit').innerHTML = s;
  }

  // duyarlılık
  const DUY = [
    { k: 'aciliyetMax', ad: 'Aciliyet çarpanı üst sınırı wₘₐₖₛ', v: [1, 2, 3, 4, 5, 6] },
    { k: 'kabulPay', ad: 'Kabul payı (λ = 18 ₺/L × pay)', v: [5, 10, 15, 20, 30] },
    { k: 'azamiGun', ad: 'Azami bekleme (gün)', v: [14, 30, 60, 90, 120] },
    { k: 'esik', ad: 'Zorunlu doluluk eşiği (%)', v: [75, 80, 85, 90] },
    { k: 'riskTol', ad: 'Taşma riski toleransı (%)', v: [2, 5, 10, 20] },
    { k: 'minAday', ad: 'Aday olmak için en az doluluk (%)', v: [10, 20, 30, 40, 50] }
  ];
  async function duyKos() {
    const d = DUY.find(x => x.k === $('#duyParam').value); if (!d) return;
    $('#duyKos').disabled = true;
    const sonuc = [];
    let k = 0;
    for (const v of d.v) {
      const P = Object.assign({}, A.P, { [d.k]: v });
      const it = Sim.monteCarlo(A.sehir, A.taban, P, { gun: 30, tekrar: 8, politikalar: ['akilli'], hizCarpan: A.K.hizCarpan, cvCarpan: A.K.cvCarpan });
      const l = []; for (;;) { const x = it.next(); if (x.done) break; l.push(x.value.r.akilli.kpi); k++; $('#duyIlerleme').style.width = (100 * k / (8 * d.v.length)) + '%'; await bekleMs(0); }
      const o = a => l.reduce((s, z) => s + z[a], 0) / l.length;
      sonuc.push({ v, km: o('km1000'), tl: o('tlL'), dol: o('doluluk'), tas: o('tasmaOlay') });
    }
    const xe = i => fmt(d.v[i], d.v[i] % 1 ? 1 : 0) + (d.v[i] === A.P[d.k] ? '*' : '');
    const ort = { w: 380, h: 190, xEtiket: xe, ipX: i => `${d.ad}: ${fmt(d.v[i], 1)}${d.v[i] === A.P[d.k] ? ' (şu anki)' : ''} · taşma ${fmt(sonuc[i].tas, 2)} olay`, kenar: { s: 40, sa: 10 } };
    Gr.cizgi($('#duyKm'), Object.assign({}, ort, { seriler: [{ ad: 'km / 1.000 L', renk: 'var(--mavi)', d: sonuc.map(s => s.km), kalin: 2.5 }], ipBicim: v => fmt(v, 1), ymin: Math.floor(Math.min(...sonuc.map(s => s.km)) * 0.9) }));
    Gr.cizgi($('#duyTL'), Object.assign({}, ort, { seriler: [{ ad: '₺/L', renk: 'var(--turuncu)', d: sonuc.map(s => s.tl), kalin: 2.5 }], ipBicim: v => fmt(v, 2), yBicim: v => fmt(v, 2), ymin: Math.floor(Math.min(...sonuc.map(s => s.tl)) * 9) / 10 }));
    Gr.cizgi($('#duyDol'), Object.assign({}, ort, { seriler: [{ ad: 'Tanker doluluğu', renk: 'var(--yesil)', d: sonuc.map(s => s.dol * 100), kalin: 2.5 }, { ad: 'Taşma (olay × 10)', renk: 'var(--kirmizi)', d: sonuc.map(s => s.tas * 10), kalin: 1.5, kesik: true }], ipBicim: v => fmt(v, 1), ymin: 0, ymax: 100 }));
    const enIyi = sonuc.reduce((a, b) => (b.tl < a.tl ? b : a));
    $('#duyNot').innerHTML = `<b>${d.ad}</b>: en düşük birim maliyet ${fmt(enIyi.tl, 2)} ₺/L, değer ${fmt(enIyi.v, 1)} (yıldız: şu anki değer). Kırmızı kesikli çizgi: taşma olayı × 10. Formdaki Ar-Ge maddesi: "eşiklerin en iyi değeri — Monte Carlo ileri simülasyon, duyarlılık".`;
    $('#duyKos').disabled = false;
  }

  /* ---------- Model sekmesi: parametre tablosu ---------- */
  function paramTablo() {
    const sat = AYAR.filter(a => !a.b).map(a => `<tr><td>${a.ad}</td><td class="s"><b>${deger(a, a.K ? A.K[a.k] : A.P[a.k])}</b></td><td class="soluk">${a.kay || 'senaryo'}</td></tr>`);
    sat.push(`<tr><td>λ (kabul edilebilir toplama maliyeti)</td><td class="s"><b>${fmt(M.lambdaTL(A.P), 2)} ₺/L</b></td><td class="soluk">yağ değeri × kabul payı</td></tr>`);
    sat.push(`<tr><td>CO₂ emisyon katsayısı</td><td class="s"><b>${fmt(A.P.ef, 2)} kg/L</b></td><td class="soluk">IPCC 2006; 0,84 kg/L</td></tr>`);
    sat.push(`<tr><td>Depoda boşaltma</td><td class="s"><b>${A.P.depoDk} dk</b></td><td class="soluk">tahmin</td></tr>`);
    sat.push(`<tr><td>Bidon (her noktada bir)</td><td class="s"><b>${S.BIDON.hacim} L · ${S.BIDON.yukseklik} cm</b></td><td class="soluk">sistem tasarımı; 1 cm = ${fmt(S.BIDON.alan / 1000, 1)} L</td></tr>`);
    sat.push(`<tr><td>Ölçüm ve veri aktarımı</td><td class="s"><b>30 dk</b></td><td class="soluk">ultrasonik + NB-IoT (sistem tasarımı)</td></tr>`);
    $('#paramTablo').innerHTML = `<table class="tablo"><thead><tr><th>Parametre</th><th class="s">Değer</th><th>Kaynak</th></tr></thead><tbody>${sat.join('')}</tbody></table>`;
  }

  /* ---------- görünüm, tema ---------- */
  function gorunum(g) {
    A.gorunum = g;
    $$('#sekmeler button').forEach(b => b.classList.toggle('aktif', b.dataset.g === g));
    $$('.gorunum').forEach(s => s.classList.toggle('aktif', s.id === 'v-' + g));
    if (g !== 'bugun') durdurAnim();
    if (g === 'algoritma') algoritmaCiz();
    if (g === 'sim') simCiz();
    if (g === 'kapak' && window.Kapak) window.Kapak.ciz();
    window.scrollTo(0, 0);
    try { history.replaceState(null, '', location.pathname + location.search + '#' + g); } catch (e) { /* file:// */ }
  }
  // adres: #bugun, #bugun/sakin, #kapak, #algoritma, #sim (simülasyonu da çalıştırır), #model, #sunum ; ?tema=acik|koyu
  function adresUygula() {
    const [g, x] = decodeURIComponent(location.hash.slice(1)).split('/');
    if (x && S.SENARYOLAR.some(s => s.k === x) && x !== A.senaryo) { $('#senaryo').value = x; senaryoYukle(x); }
    if (['bugun', 'kapak', 'algoritma', 'sim', 'model'].includes(g) && g !== A.gorunum) gorunum(g);
    if (g === 'sim' && !A.sim.liste) simKos();
    if (g === 'sunum') sunumAc();
  }
  function temaUygula() {
    const r = document.documentElement;
    if (A.tema === 'sistem') delete r.dataset.tema; else r.dataset.tema = A.tema;
    $('#temaBtn').title = { sistem: 'Tema: sistem', acik: 'Tema: açık', koyu: 'Tema: koyu' }[A.tema];
  }

  /* ---------- sunum modu ---------- */
  const SUNUM = [
    { m: 'Sabah 06.00 · 20 noktadan veri geldi', a: 'Her bidonun kapağındaki ultrasonik sensör sıvı seviyesini ölçer; NB-IoT ile 30 dakikada bir merkeze gönderir. Halka rengi doluluktur.', s: 7500,
      f: () => { gorunum('bugun'); senaryoYukle('ornek'); A.rotaGizli = true; haritaCiz(); } },
    { m: 'Önce zorunlu noktalar', a: () => `Dolu (≥ %${A.P.esik}), yarına kadar taşma olasılığı yüksek ya da ${A.P.azamiGun} gündür toplanmamış noktalar bugün mutlaka alınır.`, s: 8500,
      f: () => { A.rotaGizli = true; haritaCiz(); parla('#listeKart'); } },
    { m: 'Sonra yol üstündeki ekonomik noktalar', a: 'Litre başına ek maliyeti eşiğin altında kalan ve yakında dolacak noktalar eklenir; diğerleri bekler. Seçimi ALNS yapar.', s: 8500,
      f: () => { A.rotaGizli = false; haritaCiz(); parla('#seferKart'); } },
    { m: 'Tanker yola çıkıyor', a: 'Tanker doldukça ağırlaşır ve daha çok yakar; durak sırası en kısa değil, en az yakıtlı sıradır (Held-Karp).', s: 14000,
      f: () => { parla('#haritaKart'); oynat(0.85); } },
    { m: 'Bugün herkese uğrasaydık?', a: () => { const o = A.plan.ozet, k = A.klasik; return `Klasik yöntem ${k.durak} durakla ${fmt(k.km, 1)} km gider; sistem ${o.durak} durakla ${fmt(o.km, 1)} km. Tek gün yanıltabilir: asıl karşılaştırma 30 günde.`; }, s: 9000,
      f: () => { durdurAnim(); haritaCiz(); parla('#kiyasKart'); } },
    { m: 'Sakin bir gün: "Bugün bekle"', a: 'Sefer ekonomik değilse sistem bekler ve olası 80 geleceği simüle ederek ilk uygun günü tahmin eder.', s: 9500,
      f: () => { senaryoYukle('sakin'); parla('#kararKart'); } },
    { m: '30 gün, üç yöntem, aynı rastgele dolum', a: 'Sabit takvim, doluluk eşiği (%70) ve akıllı yöntem; 30 farklı rastgele ayın ortalaması.', s: 12000,
      f: async () => { gorunum('sim'); if (!A.sim.liste) await simKos(); parla('#simOzet'); } },
    { m: 'Sonuç', a: () => {
      const L = A.sim.liste; if (!L) return '';
      const fy = Sim.mcOzet(L, 'yakit1000', 'takvim'), fe = Sim.mcOzet(L, 'yakit1000', 'esik');
      const o = (p, a) => L.reduce((s, r) => s + r[p].kpi[a], 0) / L.length;
      return `1.000 L başına motorin ve CO₂: takvime göre ${isaretli(fy.ort, 0)}, eşik yöntemine göre ${isaretli(fe.ort, 0)}. Taşma ${fmt(o('akilli', 'tasmaOlay'), 1)} (takvim ${fmt(o('takvim', 'tasmaOlay'), 1)}), zamanında toplama ${yuzde(o('akilli', 'zamanindaOran'))} (takvim ${yuzde(o('takvim', 'zamanindaOran'))}), tanker doluluğu ${yuzde(o('akilli', 'doluluk'))} (takvim ${yuzde(o('takvim', 'doluluk'))}).`;
    }, s: 14000, f: () => { parla('#simTablo'); } }
  ];
  const SN = { i: -1, zam: 0, dur: false, bas: 0, kalan: 0 };
  function parla(sec) { $$('.parla').forEach(e => e.classList.remove('parla')); const e = sec && $(sec); if (e) { e.classList.add('parla'); e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
  async function sunumAdim(i) {
    clearTimeout(SN.zam);
    if (i < 0) i = 0;
    if (i >= SUNUM.length) return sunumKapat();
    SN.i = i; const a = SUNUM[i];
    $('#sunumNo').textContent = `Adım ${i + 1} / ${SUNUM.length}`;
    $('#sunumMetin').textContent = a.m;
    $('#sunumAlt').textContent = '';
    $('#sunumNoktalar').innerHTML = SUNUM.map((_, k) => `<i class="${k === i ? 'a' : ''}"></i>`).join('');
    const sb = $('#sunumSure'); sb.style.transition = 'none'; sb.style.width = '0';
    await a.f();
    if (SN.i !== i) return;
    $('#sunumAlt').textContent = typeof a.a === 'function' ? a.a() : a.a;
    if (!SN.dur) { void sb.offsetWidth; sb.style.transition = `width ${a.s}ms linear`; sb.style.width = '100%'; SN.zam = setTimeout(() => sunumAdim(i + 1), a.s); }
  }
  function sunumAc() { document.body.classList.add('sunumda'); SN.dur = false; $('#sunumDur').textContent = '❚❚'; $('#sunum').classList.add('acik'); sunumAdim(0); }
  function sunumKapat() { document.body.classList.remove('sunumda'); clearTimeout(SN.zam); SN.i = -1; $('#sunum').classList.remove('acik'); parla(null); A.rotaGizli = false; if (A.plan) haritaCiz(); }

  /* ---------- olaylar ---------- */
  function baglan() {
    $$('#sekmeler button').forEach(b => b.addEventListener('click', () => gorunum(b.dataset.g)));
    const sel = $('#senaryo');
    sel.innerHTML = S.SENARYOLAR.map(s => `<option value="${s.k}" title="${s.not}">${s.ad}</option>`).join('');
    sel.addEventListener('change', () => senaryoYukle(sel.value, sel.value === 'rastgele' ? Math.floor(Math.random() * 1e6) : undefined));
    $('#ayarAc').addEventListener('click', () => { $('#cekmece').classList.add('acik'); $('#perde').classList.add('acik'); });
    const kapa = () => { $('#cekmece').classList.remove('acik'); $('#perde').classList.remove('acik'); };
    $('#ayarKapat').addEventListener('click', kapa); $('#perde').addEventListener('click', kapa);
    $('#sifirlaBtn').addEventListener('click', () => {
      // Her şeyi ilk yayımlandığı hâline döndür: kayıtlı ayar/tema silinir, adres yalın sayfaya döner (Bugün, örnek senaryo, 1. gün).
      try { localStorage.removeItem(SAK); } catch (e) { /* gizli pencere */ }
      location.replace(location.pathname);
    });
    $('#ayarSifirla').addEventListener('click', () => { A.P = Object.assign({}, M.VARSAYILAN); A.K = { hizCarpan: 1, cvCarpan: 1 }; ayarCiz(); ayarDegisti(); });
    $('#temaBtn').addEventListener('click', () => { A.tema = { sistem: 'acik', acik: 'koyu', koyu: 'sistem' }[A.tema]; temaUygula(); kaydet(); });
    $('#oynatBtn').addEventListener('click', () => oynat());
    $('#uygulaBtn').addEventListener('click', () => gunIlerle(true));
    $('#ilerleBtn').addEventListener('click', () => gunIlerle(false));
    $('#algoYenile').addEventListener('click', () => { A.algoKirli = true; algoritmaCiz(); });
    for (const [id, alan] of [['#simGun', 'gun'], ['#simBolge', 'bolge'], ['#simTekrar', 'tekrar']]) {
      $$(id + ' button').forEach(b => b.addEventListener('click', () => {
        $$(id + ' button').forEach(x => x.classList.toggle('aktif', x === b)); A.sim[alan] = +b.dataset.v; A.sim.liste = null; simBos();
      }));
    }
    $('#simSoguk').addEventListener('change', () => { A.sim.liste = null; simBos(); });
    $('#simIleri').addEventListener('change', () => { A.sim.liste = null; simBos(); });
    $('#simKos').addEventListener('click', () => simKos());
    $('#duyParam').innerHTML = DUY.map(d => `<option value="${d.k}">${d.ad}</option>`).join('');
    $('#duyKos').addEventListener('click', duyKos);
    $('#sunumBtn').addEventListener('click', sunumAc);
    $('#sunumKapat').addEventListener('click', sunumKapat);
    $('#sunumIleri').addEventListener('click', () => sunumAdim(SN.i + 1));
    $('#sunumGeri').addEventListener('click', () => sunumAdim(SN.i - 1));
    $('#sunumDur').addEventListener('click', () => {
      SN.dur = !SN.dur; $('#sunumDur').textContent = SN.dur ? '▶' : '❚❚';
      if (SN.dur) { clearTimeout(SN.zam); const sb = $('#sunumSure'); sb.style.transition = 'none'; } else sunumAdim(SN.i + 1);
    });
    document.addEventListener('keydown', e => {
      if (e.target.closest('input, select, textarea')) return;
      const acik = $('#sunum').classList.contains('acik');
      if (acik && (e.key === 'ArrowRight' || e.key === 'PageDown')) { e.preventDefault(); sunumAdim(SN.i + 1); }
      else if (acik && (e.key === 'ArrowLeft' || e.key === 'PageUp')) { e.preventDefault(); sunumAdim(SN.i - 1); }
      else if (e.key === 'Escape') { if (acik) sunumKapat(); else if ($('#cekmece').classList.contains('acik')) { $('#ayarKapat').click(); } else detayKapat(); }
      else if ((e.key === 's' || e.key === 'S') && !acik && !e.ctrlKey && !e.metaKey) sunumAc();
      else if (e.key === ' ' && A.gorunum === 'bugun' && !acik) { e.preventDefault(); oynat(); }
    });
  }

  /* ---------- başlat ---------- */
  temaUygula();
  A.h = H.kur($('#harita'), A.sehir);
  baglan(); ayarCiz(); paramTablo();
  senaryoYukle('ornek');
  simBos();
  const temaQ = new URLSearchParams(location.search).get('tema');
  if (temaQ === 'acik' || temaQ === 'koyu') { A.tema = temaQ; temaUygula(); }
  adresUygula();
  window.addEventListener('hashchange', adresUygula);
  // test ve hata ayıklama için
  window.RP = { A, planla, senaryoYukle, gorunum, simKos, sunumAc, oynat, gunIlerle, duyKos };
})();
