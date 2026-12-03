/* Rota Planlayıcı v2.2 · KAPAK MODÜLÜ sekmesi
 * Sistem tasarımı (2026-12-03): bidon kapağında yalnız ultrasonik sensör (DFRobot SEN0754) + ESP32 + SIM7020E NB-IoT.
 * Yalnız toplam sıvı miktarı ve doluluk ölçülür; yağ-su ayrımı geri kazanım tesisinde.
 * Bu dosya yalnız gösterim içindir: etkileşimli bidon kesiti, ölçümden hacme hesap, pil ömrü ve veri tahmini.
 */
(function () {
  'use strict';
  const M = window.Motor, S = window.Sehir;
  const fmt = M.fmt, B = S.BIDON;
  const $ = s => document.querySelector(s);
  let kuruldu = false;
  const durum = { V: 134, aralik: 30, uyku: 'kart', gonder: 6, bat: 10000 };

  /* ---------- pil ömrü modeli (tahmin; gerçek akımlar ölçülmeli) ---------- */
  const UYKU = {
    dusuk: { ad: 'Düşük güçlü kart', mA: 0.05, not: 'ESP32 derin uyku + modem PSM ≈ 50 µA' },
    orta: { ad: 'LED\'siz geliştirme kartı', mA: 1, not: 'LED\'ler sökülmüş, verimli regülatör ≈ 1 mA' },
    kart: { ad: 'Standart geliştirme kartları', mA: 8, not: 'kart üstü LED + regülatör ≈ 8 mA' }
  };
  const AKTIF = { esp: 45, olcSn: 3, sensor: 9, modem: 110 };   // mA, s (ortalama; modemin anlık tepesi ~0,5–1 A)
  function enerji(d) {
    const uyanma = 1440 / d.aralik;
    const espmAh = AKTIF.esp * (AKTIF.olcSn + d.gonder) / 3600;
    const senmAh = AKTIF.sensor * AKTIF.olcSn / 3600;
    const modmAh = AKTIF.modem * d.gonder / 3600;
    const olcum = uyanma * (espmAh + senmAh), gonder = uyanma * modmAh, uyku = UYKU[d.uyku].mA * 24;
    const gunluk = olcum + gonder + uyku;
    const kullan = d.bat * 0.8;                                   // regülatör verimi + aşırı deşarj koruması
    const gun = kullan / gunluk;
    const mesajB = 200;                                            // 120 B veri + UDP/IP/DTLS başlıkları (tahmin)
    const mbAy = uyanma * 30 * mesajB / 1e6;
    return { uyanma, olcum, gonder, uyku, gunluk, gun, ay: gun / 30.4, mbAy };
  }

  /* ---------- bidon kesiti (SVG) ---------- */
  const s = 3.2, y0 = 92, yT = y0 + B.H * s;                       // sensör yüzü y0, taban yT; 1 cm = 3,2 px
  const xL = 92, xR = 272, xC = 182;
  function kesitSvg() {
    const yMax = yT - B.yukseklik * s, y85 = yT - B.yukseklik * 0.85 * s;
    return `<svg viewBox="0 0 400 ${yT + 26}" class="bidon-svg" role="img" aria-label="Bidon kesiti: kapakta ultrasonik sensör, sıvı seviyesi ve ölçüler">
      <defs><linearGradient id="yagG" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f5d27a"/><stop offset="1" stop-color="#d9a93c"/></linearGradient></defs>
      <!-- muhafaza + anten -->
      <line x1="${xC + 36}" y1="30" x2="${xC + 36}" y2="8" stroke="var(--murekkep2)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="${xC + 36}" cy="7" r="3" fill="var(--murekkep2)"/>
      <text x="${xC + 44}" y="16" font-size="9.5" fill="var(--soluk)">NB-IoT anteni</text>
      <rect x="${xC - 50}" y="28" width="100" height="44" rx="7" fill="#1f3864"/>
      <text x="${xC}" y="45" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">IP65/67 muhafaza</text>
      <text x="${xC}" y="60" text-anchor="middle" font-size="9" fill="#cfd8ea">ESP32 · SIM7020E · pil</text>
      <!-- kapak, sensör, dolum ağzı, havalandırma -->
      <rect x="${xL - 8}" y="76" width="${xR - xL + 16}" height="9" rx="3" fill="var(--murekkep2)"/>
      <rect x="${xC - 9}" y="83" width="18" height="${y0 - 83}" rx="2" fill="#2a78d6"/>
      <rect x="${xR - 36}" y="66" width="28" height="12" rx="3" fill="var(--gri-cubuk)"/>
      <text x="${xR + 6}" y="72" font-size="9.5" fill="var(--soluk)">dolum ağzı</text>
      <path d="M${xL + 16} 76 v-9 h-8" fill="none" stroke="var(--gri-cubuk)" stroke-width="3" stroke-linecap="round"/>
      <text x="${xL - 4}" y="64" text-anchor="end" font-size="9.5" fill="var(--soluk)">havalandırma</text>
      <!-- gövde -->
      <rect x="${xL}" y="85" width="${xR - xL}" height="${yT - 85}" rx="6" fill="var(--yuzey2)" stroke="var(--cizgi2)" stroke-width="2"/>
      <rect id="kSivi" x="${xL + 2}" y="${yT}" width="${xR - xL - 4}" height="0" rx="4" fill="url(#yagG)"/>
      <line id="kYuzey" x1="${xL + 2}" x2="${xR - 2}" y1="${yT}" y2="${yT}" stroke="#c9921a" stroke-width="2"/>
      <path id="kKoni" d="" fill="#2a78d6" opacity=".12"/>
      <line x1="${xL + 2}" x2="${xR - 2}" y1="${yMax}" y2="${yMax}" stroke="var(--soluk)" stroke-dasharray="3 4"/>
      <text x="${xR - 6}" y="${yMax - 4}" text-anchor="end" font-size="9.5" fill="var(--soluk)">azami seviye (200 L)</text>
      <line x1="${xL + 2}" x2="${xR - 2}" y1="${y85}" y2="${y85}" stroke="#e34948" stroke-dasharray="6 4" stroke-width="1.5"/>
      <text x="${xR - 6}" y="${y85 - 4}" text-anchor="end" font-size="9.5" font-weight="700" fill="#e34948">%85 kritik</text>
      <!-- ölçüler: sağda d ve h, solda H ve boşluk -->
      <g font-size="11" font-weight="700">
        <line id="kDok" x1="${xR + 22}" x2="${xR + 22}" y1="${y0}" y2="${yT}" stroke="#2a78d6" stroke-width="2"/>
        <text id="kDyaz" x="${xR + 30}" y="0" fill="#2a78d6">d</text>
        <line id="kHok" x1="${xR + 22}" x2="${xR + 22}" y1="${yT}" y2="${yT}" stroke="#c9921a" stroke-width="2"/>
        <text id="kHyaz" x="${xR + 30}" y="0" fill="#c9921a">h</text>
        <line x1="${xR + 16}" x2="${xR + 28}" y1="${y0}" y2="${y0}" stroke="var(--soluk)"/><line x1="${xR + 16}" x2="${xR + 28}" y1="${yT}" y2="${yT}" stroke="var(--soluk)"/>
        <line x1="${xL - 24}" x2="${xL - 24}" y1="${y0}" y2="${yT}" stroke="var(--soluk)" stroke-width="1.5"/>
        <line x1="${xL - 30}" x2="${xL - 18}" y1="${y0}" y2="${y0}" stroke="var(--soluk)"/><line x1="${xL - 30}" x2="${xL - 18}" y1="${yT}" y2="${yT}" stroke="var(--soluk)"/>
        <text x="${xL - 30}" y="${(y0 + yT) / 2}" text-anchor="end" fill="var(--murekkep2)">H = ${fmt(B.H)} cm</text>
        <text x="${xL - 30}" y="${(y0 + yMax) / 2 + 4}" text-anchor="end" font-weight="600" font-size="10" fill="var(--soluk)">${B.bosluk} cm boşluk</text>
      </g>
      <text x="${xC}" y="${yT + 18}" text-anchor="middle" font-size="10.5" fill="var(--soluk)">200 L HDPE bidon · iç çap D ≈ ${fmt(B.cap, 1)} cm · etkin yükseklik ${B.yukseklik} cm</text>
    </svg>`;
  }
  function kesitGuncelle() {
    const V = durum.V, h = V * 1000 / B.alan, d = B.H - h, dol = V / B.hacim;
    const ys = yT - h * s;
    const sv = $('#kSivi'); sv.setAttribute('y', ys.toFixed(1)); sv.setAttribute('height', Math.max(0, yT - ys - 2).toFixed(1));
    const yz = $('#kYuzey'); yz.setAttribute('y1', ys.toFixed(1)); yz.setAttribute('y2', ys.toFixed(1));
    const ac = Math.tan(10 * Math.PI / 180) * (ys - y0);          // 10° yarım açı (ayarlanabilir 10–50°)
    $('#kKoni').setAttribute('d', `M${xC - 6} ${y0} L${xC + 6} ${y0} L${xC + 6 + ac} ${ys} L${xC - 6 - ac} ${ys} Z`);
    $('#kDok').setAttribute('y2', ys.toFixed(1)); $('#kHok').setAttribute('y1', ys.toFixed(1));
    $('#kDyaz').setAttribute('y', ((y0 + ys) / 2 + 4).toFixed(1)); $('#kDyaz').textContent = `d = ${fmt(d, 1)} cm`;
    $('#kHyaz').setAttribute('y', ((ys + yT) / 2 + 4).toFixed(1)); $('#kHyaz').textContent = h > 4 ? `h = ${fmt(h, 1)} cm` : '';
    $('#kVdeg').textContent = fmt(V) + ' L';
    $('#kHesap').innerHTML = `
      <div class="hesap-satir"><span>Sensörün ölçtüğü mesafe</span><b class="say" style="color:#2a78d6">d = ${fmt(d, 1)} cm</b></div>
      <div class="hesap-satir"><span>Sıvı yüksekliği</span><b class="say">h = H − d = ${fmt(B.H)} − ${fmt(d, 1)} = ${fmt(h, 1)} cm</b></div>
      <div class="hesap-satir"><span>Toplam sıvı hacmi</span><b class="say">V = ${fmt(B.alan / 1000, 1)} L/cm × ${fmt(h, 1)} = ${fmt(V)} L</b></div>
      <div class="hesap-satir"><span>Doluluk</span><b class="say" style="color:${dol >= 0.85 ? '#e34948' : dol >= 0.5 ? '#a26f00' : '#1baf7a'}">${fmt(V)} / ${B.hacim} = %${fmt(dol * 100)}</b></div>
      <div class="hesap-durum ${dol >= 0.85 ? 'kritik' : ''}">${dol >= 0.85 ? '⚠ Kritik doluluk bildirimi gönderilir (≥ %85)' : `Kritik bildirime ${fmt(0.85 * B.hacim - V)} L var`}</div>`;
  }

  /* ---------- pil ve veri ---------- */
  function enerjiGuncelle() {
    const e = enerji(durum), hedef = 3;
    const ok = e.ay >= hedef;
    const top = e.gunluk, pay = x => (100 * x / top).toFixed(1);
    $('#eSonuc').innerHTML = `
      <div class="e-buyuk"><div class="buyuk-sayi say ${ok ? 'iyi' : 'kotu'}">${e.ay >= 24 ? '> 2 yıl' : '≈ ' + fmt(e.ay, e.ay < 10 ? 1 : 0) + ' ay'}</div>
        <div class="a"><span class="tik ${ok ? 'evet' : 'hayir'}">${ok ? '✓' : '✗'}</span> hedef ≥ ${hedef} ay · ${fmt(e.gun)} gün · günde ${fmt(e.gunluk, 1)} mAh</div></div>
      <div class="e-cubuk" title="Günlük tüketimin dağılımı">
        <div style="width:${pay(e.uyku)}%;background:var(--kirmizi)" title="Uyku ${fmt(e.uyku, 1)} mAh/gün"></div>
        <div style="width:${pay(e.gonder)}%;background:var(--mavi)" title="NB-IoT gönderim ${fmt(e.gonder, 1)} mAh/gün"></div>
        <div style="width:${pay(e.olcum)}%;background:var(--yesil)" title="Ölçüm (ESP32 + sensör) ${fmt(e.olcum, 1)} mAh/gün"></div>
      </div>
      <div class="grafik-lejant"><span><i style="background:var(--kirmizi)"></i>Uyku %${fmt(e.uyku / top * 100)}</span><span><i style="background:var(--mavi)"></i>Gönderim %${fmt(e.gonder / top * 100)}</span><span><i style="background:var(--yesil)"></i>Ölçüm %${fmt(e.olcum / top * 100)}</span></div>
      <div class="hesap-satir" style="margin-top:10px"><span>Veri kullanımı (${fmt(e.uyanma)} mesaj/gün × ≈ 200 B)</span><b class="say">≈ ${fmt(e.mbAy, 2)} MB / 10 MB ay</b></div>`;
    $('#eUykuNot').textContent = UYKU[durum.uyku].not;
  }

  function parcaliBagla(id, alan, donustur = x => x) {
    document.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('aktif', x === b));
      durum[alan] = donustur(b.dataset.v); enerjiGuncelle();
    }));
  }

  const BILESEN = [
    ['200 L HDPE bidon', 'Belirlenecek'],
    ['Ultrasonik sensör DFRobot SEN0754 (IP67, UART/Modbus, sıcaklık kompanzasyonlu)', '29,90 $'],
    ['ESP32 mikrodenetleyici', '268 ₺'],
    ['SIM7020E NB-IoT geliştirme kartı + anten', '2.164 ₺'],
    ['NB-IoT SIM kart (Turkcell, 10 MB/ay)', '44,90 ₺/ay'],
    ['Batarya (başlangıç: korumalı 10.000 mAh, 3,7 V)', 'Belirlenecek'],
    ['Batarya koruma devresi · DC-DC regülatör · MOSFET/yük anahtarı · sigorta', 'Belirlenecek'],
    ['IP65/IP67 elektronik muhafaza', 'Belirlenecek'],
    ['Kablo, bağlantı elemanları, montaj', 'Belirlenecek']
  ];
  const PIN = [
    ['Sensör TX', 'ESP32 GPIO16'], ['Sensör RX', 'ESP32 GPIO17'], ['NB-IoT TX', 'ESP32 GPIO26'], ['NB-IoT RX', 'ESP32 GPIO27'], ['Bütün GND', 'ortak']
  ];
  const KONTROL = [
    'Sensör bütün doluluk seviyelerinde çalışıyor mu?', 'Bidon duvarlarından yansıma var mı? (algılama açısı 10–50°)',
    'Köpük, nem ve yağ sıçramasının ölçüme etkisi', 'Batarya kapasitesi ve gerçek çalışma süresi (akım ölçümü)',
    'Güç devresi modemin ≥ 1 A anlık akımını karşılıyor mu?', 'Turkcell NB-IoT kapsaması (her nokta)',
    'İnternet kesintisinde veri kaybı yok mu?', 'Elektronik dış ortamdan korunuyor mu?', 'Toplam üretim ve işletme maliyeti'
  ];

  function kur() {
    const k = $('#v-kapak .ic');
    k.innerHTML = `
      <div class="sayfa-bas"><div><h1>Kapak modülü: ultrasonik sensör + NB-IoT</h1>
        <p>Bidonun kapağına takılan tek modül yalnız <b>toplam sıvı miktarını ve doluluğu</b> ölçer, 30 dakikada bir merkeze gönderir. Yağ-su ayrımı ve saflaştırma geri kazanım tesisinde yapılır. Ön hazne, yan tank, üç yollu vana, kapasitif sensör, yük hücresi ve harici sıcaklık sensörü yok.</p></div></div>
      <div class="izgara-2">
        <div class="kart p">
          <div class="bolum-bas"><h3>Bidon kesiti</h3><small>seviyeyi kaydırın</small></div>
          <div id="kKesit">${kesitSvg()}</div>
          <div class="kaydirici"><div class="ust-s"><span>Bidondaki sıvı</span><b id="kVdeg"></b></div><input type="range" id="kV" min="0" max="${B.hacim}" step="1" value="${durum.V}" aria-label="Bidondaki sıvı (L)"></div>
        </div>
        <div class="kart p">
          <h3>Ölçümden hacme</h3>
          <div class="formul">h = H − d ,&nbsp;&nbsp; V = (π · D² / 4) · h ,&nbsp;&nbsp; Doluluk = V / V<sub>maks</sub> × 100</div>
          <div id="kHesap"></div>
          <table class="tablo kucuk-tablo" style="margin-top:12px"><tbody>
            <tr><td>Bidon</td><td class="s">200 L · etkin yükseklik ${B.yukseklik} cm · D ≈ ${fmt(B.cap, 1)} cm</td></tr>
            <tr><td>Çözünürlük</td><td class="s">1 cm seviye = ${fmt(B.alan / 1000, 1)} L</td></tr>
            <tr><td>Teorik ölçüm hatası</td><td class="s">≈ ±2 L (kalibrasyonla doğrulanacak)</td></tr>
            <tr><td>Sensör ile azami seviye arası</td><td class="s">${B.bosluk} cm (köpüklü yüzeyde kör bölge 8–11 cm)</td></tr>
          </tbody></table>
          <p class="aciklama-notu">Bidon tam silindirik değilse yükseklik-hacim kalibrasyon tablosu kullanılır. Sensör dolum ağzından uzakta, yüzeye dik; yağ sıçramasından korunur.</p>
          <h3 style="margin-top:14px">Ölçüm güvenilirliği</h3>
          <ul>
            <li>Sensör açılır, kararlı hâle gelmesi beklenir; <b>5–10 geçerli ölçümün medyanı</b> alınır.</li>
            <li>Ölçüm fiziksel sınırların dışındaysa, sensörden veri gelmiyorsa ya da ölçümler birbirini tutmuyorsa <b>arıza bildirimi</b> oluşur.</li>
            <li>Hatalı ölçüm <b>sıfır doluluk olarak gönderilmez</b>; son güvenilir ölçüm korunur.</li>
          </ul>
        </div>
      </div>

      <div class="kart p" style="margin-top:14px">
        <div class="bolum-bas"><h3>Veri akışı</h3><small>30 dakikada bir · %85'te kritik bildirim</small></div>
        <div class="zincir">
          <div><b>Ultrasonik sensör</b><span>SEN0754 · UART</span></div><em>›</em>
          <div><b>ESP32</b><span>medyan, doğrulama, derin uyku</span></div><em>›</em>
          <div><b>SIM7020E</b><span>NB-IoT · PSM</span></div><em>›</em>
          <div><b>Mobil şebeke</b><span>Turkcell NB-IoT</span></div><em>›</em>
          <div><b>Merkezi sunucu</b><span>veri kabul API'si + veri tabanı</span></div><em>›</em>
          <div class="vurgu"><b>Rota Planlayıcı</b><span>her sabah karar ve rota</span></div>
        </div>
        <div class="izgara-2" style="margin-top:12px">
          <div><div class="bolum-bas"><h3 style="font-size:13.5px">Bir mesaj</h3><small>şifreli bağlantı + cihaz kimlik doğrulaması</small></div>
<pre class="paket">{ "bidon": "B-07",            <span>// bidon kimlik numarası</span>
  "zaman": "2026-12-03T05:58+03:00",
  "d_cm": 41.4,               <span>// sensörün ölçtüğü mesafe</span>
  "hacim_L": 134,             <span>// toplam sıvı</span>
  "doluluk": 0.67,
  "batarya": 78,              <span>// %</span>
  "sensor": "normal",         <span>// normal | ariza</span>
  "rsrp_dBm": -97 }           <span>// sinyal kalitesi</span></pre></div>
          <div><h3 style="font-size:13.5px">Bağlantı kesilirse</h3>
            <ul>
              <li>Ölçümler ESP32'nin belleğinde saklanır, bağlantı gelince sırayla gönderilir.</li>
              <li>Pili bitirmemek için sürekli denenmez: bir sonraki uyanmada yeniden denenir (öneri: deneme aralığı giderek uzar).</li>
              <li>Rota Planlayıcı veri gelmeyen noktada son güvenilir ölçümü ve dolum tahminini kullanır.</li>
            </ul>
            <h3 style="font-size:13.5px;margin-top:10px">Planlayıcıya etkisi</h3>
            <ul><li>Tanker kapasitesi <b>toplam sıvıya</b> göre hesaplanır (sensör gerçek yağ miktarını değil, toplam sıvıyı ölçer).</li>
              <li>Yan tank hesapları kaldırıldı; Dijkstra, ALNS, Held-Karp, Monte Carlo, taşma olasılığı ve git/bekle kararı aynen duruyor.</li>
              <li>Azami bekleme <b>90 gün</b> (eski kural 7–10 gün).</li></ul>
          </div>
        </div>
      </div>

      <div class="izgara-2" style="margin-top:14px">
        <div class="kart p">
          <div class="bolum-bas"><h3>Pil ömrü tahmini</h3><small>tahmin · gerçek akımlar ölçülecek</small></div>
          <div class="kontroller e-kontrol">
            <label>Ölçüm aralığı <span class="parcali" id="eAralik"><button data-v="15">15 dk</button><button data-v="30" class="aktif">30 dk</button><button data-v="60">60 dk</button></span></label>
            <label>Batarya <span class="parcali" id="eBat"><button data-v="5000">5.000</button><button data-v="10000" class="aktif">10.000</button><button data-v="20000">20.000 mAh</button></span></label>
            <label style="grid-column:1/-1">Uyku akımı <span class="parcali" id="eUyku"><button data-v="dusuk">Düşük güçlü kart</button><button data-v="orta">LED'siz kart</button><button data-v="kart" class="aktif">Standart geliştirme kartı</button></span></label>
          </div>
          <div class="soluk" id="eUykuNot" style="font-size:12px;margin:-2px 0 6px"></div>
          <div class="kaydirici"><div class="ust-s"><span>NB-IoT gönderim süresi (uyanma başına)</span><b id="eGonderDeg"></b></div><input type="range" id="eGonder" min="3" max="20" step="1" value="${durum.gonder}" aria-label="Gönderim süresi"></div>
          <div id="eSonuc"></div>
          <div class="aciklama-notu">Varsayımlar (tahmin): ESP32 aktif ${AKTIF.esp} mA, sensör ${AKTIF.sensor} mA (yalnız ölçümde açık, MOSFET ile kesilir), modem gönderimde ortalama ${AKTIF.modem} mA, ölçüm ${AKTIF.olcSn} sn; kullanılabilir kapasite %80. Standart geliştirme kartlarında uyku akımı baskındır: 3 ay hedefi için düşük güçlü kart ya da LED/regülatör değişikliği gerekir.</div>
        </div>
        <div class="kart p">
          <h3>Güç sistemi</h3>
          <ul>
            <li>ESP32 ölçümler arasında <b>derin uykuda</b>; sensörün enerjisi kullanılmadığında <b>kesilir</b> (MOSFET / yük anahtarı).</li>
            <li>Modem, destekliyorsa <b>PSM</b> güç tasarrufu modunda; ESP32'nin 3,3 V çıkışından beslenmez.</li>
            <li>NB-IoT beslemesi en az <b>1 A anlık</b> akım verebilmeli; modeme yakın filtre kondansatörleri.</li>
            <li>Aşırı akım, kısa devre ve aşırı deşarj koruması; sigorta. Batarya seviyesi izlenir, <b>düşük bataryada merkeze uyarı</b>.</li>
          </ul>
          <h3 style="margin-top:12px">Bağlantılar</h3>
          <table class="tablo kucuk-tablo"><tbody>${PIN.map(p => `<tr><td>${p[0]}</td><td class="s"><b>${p[1]}</b></td></tr>`).join('')}</tbody></table>
          <p class="aciklama-notu">Sensör ve modem ayrı UART kanallarında. Çıplak modül yerine regülatörlü ve lojik seviye dönüştürücülü SIM7020E geliştirme kartı. Pinler kullanılan ESP32 modeline göre kontrol edilmeli.</p>
          <h3 style="margin-top:12px">Mekanik</h3>
          <ul>
            <li>Elektronik bidonun dış üstündeki muhafazada; sıvıyla temas yok. Batarya değişimi ve sensör temizliği kolay.</li>
            <li>Havalandırma, sızdırmazlık ve devrilmeye karşı güvenlik; sıcak yağ doğrudan bidona boşaltılmaz.</li>
          </ul>
        </div>
      </div>

      <div class="izgara-2" style="margin-top:14px">
        <div class="kart p">
          <div class="bolum-bas"><h3>Bileşenler ve maliyet</h3><small>bidon başına</small></div>
          <table class="tablo"><thead><tr><th>Bileşen</th><th class="s">Fiyat</th></tr></thead><tbody>
            ${BILESEN.map(b => `<tr><td>${b[0]}</td><td class="s ${b[1] === 'Belirlenecek' ? 'soluk' : ''}">${b[1] === 'Belirlenecek' ? 'belirlenecek' : '<b>' + b[1] + '</b>'}</td></tr>`).join('')}
            <tr class="vurgu"><td>Bilinen kısım (bidon başına)</td><td class="s"><b>2.432 ₺ + 29,90 $</b></td></tr>
            <tr><td>NB-IoT aboneliği, 20 bidon</td><td class="s"><b>≈ 898 ₺/ay</b> <span class="soluk">(10.776 ₺/yıl)</span></td></tr>
          </tbody></table>
          <p class="aciklama-notu">Kesinleşecekler: batarya kapasitesi (enerji ölçümünden sonra), güç devresi, sensör montajı, toplam maliyet. Gereksiz ilave sensör eklenmeyecek.</p>
        </div>
        <div class="kart p">
          <h3>Tasarımda kontrol edilecekler</h3>
          <ul class="kontrol">${KONTROL.map(x => `<li>${x}</li>`).join('')}</ul>
          <div class="uyari-kutu">IP67 koruma sınıfı <b>patlayıcı ortama uygunluk</b> anlamına gelmez. Uçucu ve yanıcı yabancı sıvıların bidona dökülmesi önlenmeli.</div>
          <p class="aciklama-notu">Belgeler: wiki.dfrobot.com/sen0754 (sensör, bağlantılar, haberleşme ayarları) · SIM7020E NB-IoT geliştirme kartı ürün sayfası.</p>
        </div>
      </div>`;
    const kv = $('#kV');
    kv.addEventListener('input', () => { durum.V = +kv.value; kesitGuncelle(); });
    parcaliBagla('eAralik', 'aralik', Number);
    parcaliBagla('eBat', 'bat', Number);
    parcaliBagla('eUyku', 'uyku');
    const eg = $('#eGonder');
    const egYaz = () => { $('#eGonderDeg').textContent = durum.gonder + ' sn'; };
    eg.addEventListener('input', () => { durum.gonder = +eg.value; egYaz(); enerjiGuncelle(); });
    egYaz(); kesitGuncelle(); enerjiGuncelle();
  }

  window.Kapak = { ciz() { if (!kuruldu) { kur(); kuruldu = true; } }, enerji, UYKU };
})();
