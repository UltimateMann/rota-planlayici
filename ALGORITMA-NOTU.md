# Rota Planlayıcı v2 · algoritma notu (form ve sunum için)

## v2.2 (2026-12-03): basit kapak, 200 L bidon, azami bekleme 90 gün

**Değişen tasarım:** kapakta yalnız ultrasonik sensör (DFRobot SEN0754) + ESP32 + SIM7020E NB-IoT. Yan tank, üç yollu vana, ön hazne, kapasitif sensör, yük hücresi yok. Sensör **toplam sıvıyı** ölçer (yağ + su; ayrım geri kazanım tesisinde); tanker kapasitesi toplam sıvıya göre. Her noktada **bir 200 L bidon** (önceden 100–500 L arası). Azami bekleme **14 → 90 gün** (ekip kararı; eski kural 7–10 gün). Dijkstra, ALNS, Held-Karp, Monte Carlo, taşma olasılığı ve git/bekle kararı aynı. Programa **Kapak** sekmesi eklendi.

Dolum hızları değişmedi (aynı rastgele dizi), yalnız kapasite 200 L oldu ve yan tank çıktı. Sayılar `node test/test.js` (test/sonuclar.json), 30 gün × 30 rastgele ay, sabit takvim 3 bölge:

| Gösterge | Sabit takvim | Eşik %70 | **Akıllı** | Akıllı / takvim | v2.1'de |
|---|---|---|---|---|---|
| Motorin / 1.000 L | 14,7 L | 22,3 L | **12,8 L** | **−%12** (P10–P90: −%17 … −%6) | −%12 |
| Araç-km / 1.000 L | 40,4 km | 62,3 km | **34,2 km** | **−%15** | −%15 |
| Birim maliyet | 2,48 ₺/L | 3,46 ₺/L | **2,17 ₺/L** | −%12 | −%13 |
| Birim maliyet, taşan sıvı dahil | 3,26 ₺/L | 3,48 ₺/L | **2,17 ₺/L** | **−%33** | −%13 |
| Taşma (olay / ay) · taşan sıvı | 15,9 · 407 L | 0,80 · 11 L | **0,17 · 1 L** | | 0,80 → 0,13 |
| Zamanında toplama | %54 | %100 | **%100** | | %72 → %100 |
| Gereksiz ziyaret (< %30 dolu) | %24 | %0 | **%0** | | %7 → %0 |
| Tanker doluluğu | %36 | %21 | **%64** | | %37 → %63 |
| Ayda sefer · motorin · CO₂ | 13 · 138 L · 369 kg | 24 · 224 L · 600 kg | **7,3 · 120 L · 322 kg** | | |

- **Yakıt kazancı aynı kaldı (−%12).** Değişen servis kalitesi: 200 L bidonla haftalık takvimde hızlı dolan restoran ve oteller hafta dolmadan taşıyor (ayda ≈ 16 olay, ≈ 400 L), yavaş dolan ev noktalarına ise boşken gidiliyor (%24 gereksiz ziyaret). Akıllı yöntemde ikisi de yok denecek kadar az.
- Eşik %70 yöntemine göre motorin −%42 · 2 bölgeli takvime göre +%4 (berabere) · 6 bölgeye göre −%44.
- Üç farklı şehirde (12 ay, motorin): −%11,5, −%0,4, −%1,0 (v2.1: −%14, −%7, −%0,4). Servis kalitesi kazancı her şehirde var.
- **Azami bekleme duyarlılığı (akıllı, 12 ay, motorin / 1.000 L):** 14 gün 14,5 L · 30 gün 13,2 L · **90 gün 13,0 L**. 200 L bidonda ev noktaları 40–100 günde doluyor; 90 gün yalnız en yavaş noktaları etkiliyor.
- ⚠ Aciliyet çarpanı üst sınırı: 200 L bidonla 2 (12,6 L) ile 4 (13,0 L) neredeyse aynı; varsayılan 4 bırakıldı, istenirse yeniden ayarlanabilir.
- Örnek gün (tek gün): sistem 13 durak / 1 sefer, klasik 20 durak / 2 sefer; 1.000 L başına motorin −%28 (klasik bu kez iki sefer yapıyor). Tek gün yine yanıltıcı; 30 günlük sonuç kullanılmalı.

**Forma / sunuma etkisi:** "−%12 motorin ve CO₂, −%15 km" aynen kullanılabilir. Değişmesi gerekenler: taşma "0,80 → 0,13" yerine "ayda ≈ 16 → 0,2" (200 L bidonla), zamanında toplama "%72" yerine "%54", gereksiz ziyaret "%7" yerine "%24"; yan tank, üç yollu vana ve "doğrulanmış yağ" geçen her yer; azami bekleme 90 gün.

---

## Önceki sürüm (v2.1, 2026-11-28/29): yan tanklı kapak, 100–500 L bidon, azami bekleme 14 gün

_2026-11-28 (hedef sütunu 2026-11-29'da form v3'e göre güncellendi) · sayılar `node test/test.js` çıktısından (test/sonuclar.json). Şehir temsilî; sonuçlar simülasyondur, gerçek tasarruf pilotta ölçülecek._

## Bir cümlede

Program her sabah zorunlu noktaları (dolu, taşma riski, azami bekleme, **dolan yan tank**) belirler. Yol üstündeki ekonomik noktaları ALNS ile ekler, durak sırasını en az yakıta göre Held-Karp ile kurar. Sefer ekonomik değilse bekler ve ilk uygun günü Monte Carlo ile tahmin eder.

## Prototipe göre yenilikler

| Konu | İlk prototip | v2 |
|---|---|---|
| Seçim + seferler | Açısal tarama + açgözlü ekleme + yerel arama | **ALNS** (4 yıkım, 2 onarım operatörü, benzetimli tavlama, uyarlamalı ağırlık); başlangıç: açgözlü / **Clarke-Wright** |
| Dolum | Sabit hız | Hız **± belirsizlik**, haftanın günü profili, sensör verisinden öğrenme |
| "24 saatte dolacak" | Ortalama hızla | **Taşma olasılığı** ≥ %10 → zorunlu; cumartesi 48 saat (pazar servis yok) |
| Yan tank | Yok | Her noktada 20 L; doluluk izlenir, ≥ %80 → zorunlu, aynı seferde boşaltılır |
| Bekle kararında | İlk uygun gün (tek tahmin) | İlk uygun günün **olasılık dağılımı** (80 olası gelecek) |
| Karşılaştırma | Tek gün, "herkese uğra" | **30 gün × 30 rastgele ay**; sabit takvim, eşik %70, akıllı; formdaki göstergelerle |
| Açıklama | Nokta başına bir satır | "Neden bu nokta?" paneli, 14 günlük taşma yelpazesi |
| Sunum | — | Tek tuşla 8 adımlık demo, tanker animasyonu, çevrimdışı |

## Sonuçlar: 30 gün, 30 rastgele ay (sabit takvim = haftada bir, 3 bölge)

| Gösterge (formdaki) | Sabit takvim | Eşik %70 | **Akıllı** | Akıllı / takvim | Hedef |
|---|---|---|---|---|---|
| Motorin / 1.000 L | 14,2 L | 22,4 L | **12,4 L** | **−%12** (P10–P90: −%19 … −%3) | ≥ %10 (eşiğe ≥ %30) ✓ |
| Araç-km / 1.000 L | 39,0 km | 62,5 km | **33,0 km** | **−%15** (−%15,5) | ≥ %10 (eşiğe ≥ %30) ✓ |
| CO₂ / 1.000 L | 38,0 kg | 60,1 kg | **33,3 kg** | −%12 | ≥ %10 (eşiğe ≥ %30) ✓ |
| Birim maliyet | 2,47 ₺/L | 3,53 ₺/L | **2,15 ₺/L** | **−%13** | ≥ %15 azalma ✗ (yakın) |
| Gereksiz ziyaret (< %30 dolu) | %7,0 | %0 | **%0** | | ≤ %5 ✓ |
| Taşma (olay / ay) | 0,80 | 0,23 | **0,13** | −%84 | 0 (yakın) |
| Zamanında toplama | %72 | %100 | **%100** | | ≥ %95 ✓ |
| Tanker doluluğu | %37 | %21 | **%63** | | ≥ %60 ✓ |
| Ayda sefer · motorin · CO₂ | 13 · 138 L · 370 kg | 24 · 225 L · 603 kg | **8 · 122 L · 328 kg** | | |

- **Eşik %70 yöntemine göre** (sensörlü sistemlerin mantığı): motorin −%44, km −%47.
- **"Her gün herkese" (prototipteki klasik) göre:** motorin −%77.
- **Sabit takvimin tasarımı sonucu çok değiştiriyor:** 6 bölge (her gün küçük bir bölge) −%44; 3 bölge −%12; çok iyi kurulmuş 2 bölge (Pzt batı, Per doğu) **+%4** (akıllı km'de başa baş, ama takvim ayda 0,77 taşma ve %68 zamanında toplama).
- **Üç farklı şehirde** (3 bölgeli takvime göre motorin): −%14, −%7, −%0,4. Kazanç şehre göre değişiyor; **servis kalitesi kazancı (taşma, zamanında, gereksiz ziyaret) her şehirde var.**

## Algoritmalar (100 rastgele sabah)

| Yöntem | En iyi çözüm | En iyiye ort. fark | Süre |
|---|---|---|---|
| Açgözlü ekleme + 2-opt | 71 / 100 | %1,6 | 0,2 ms |
| Clarke-Wright tasarruf + 2-opt | 53 / 100 | %1,0 | 0,3 ms |
| **ALNS + Held-Karp** | **100 / 100** | 0 | 4,5 ms |

- Held-Karp, 40 rastgele seferde kaba kuvvetle birebir aynı. 50 noktada bütün plan **16 ms** (form G8: < 10 s ✓).
- Durak sırasının yakıta etkisi küçük: aynı yol ters yönde %0,3–3,8 daha az motorin. **Asıl kazanç hangi noktalara, hangi gün gidildiğinden geliyor.**

## Duyarlılık (formdaki Ar-Ge maddesi: "eşiklerin en iyi değeri")

| Değişiklik | km / 1.000 L | Motorin / 1.000 L | Not |
|---|---|---|---|
| Aciliyet çarpanı üst sınırı 2 → **4** | 36,3 → 32,2 | 13,5 → 12,2 (−%10) | Yakında dolacak noktayı bugün almak; varsayılan yapıldı |
| Azami bekleme 7 → **14 gün** | 49,3 → 32,2 | 18,1 → 12,2 (−%33) | 7 günde gereksiz ziyaret %5,3; **ekip karar vermeli (yağ kalitesi)** |
| Soğuk başlangıç (dolum hızı bilinmiyor) | | −%14,1 → −%13,6 | Sensör günlük artışı gördüğü için hızla öğreniyor |
| İleri bakış (7 günlük rollout) | | −%14,1 → −%14,6 | Kazanç küçük, 12 kat yavaş; varsayılan değil (deneysel) |

## Tek gün (formdaki Şekil 4'ün karşılığı)

Örnek gün: sistem 13 durak / 1 sefer, klasik 20 durak / 1 sefer. 1.000 L başına km **+%2**, motorin **−%1**, ₺/L −%5. Yoğun günde (2 sefer): km −%5, motorin −%4.
Neden −%25 çıkmıyor: klasik yöntem bütün yağı tek seferde alabildiğinde o gün verimli görünür; ertesi gün yine her noktaya gider. **Tek gün karşılaştırması yanıltıcı; 30 günlük sonuç kullanılmalı.**

## Formla farklar ve öneriler (2026-11-29: 1–4 form v3'e işlendi, hedeflerde (a) seçildi; program ve sunum da güncellendi)

1. **"Prototip bulgusu" paragrafı (B, Çözüm Önerisi) ve Şekil 4:** "örnek günde −%27 km, −%25 motorin" yerine 30 günlük sonuç önerilir. Aşağıdaki metin hazır.
2. **Başarı göstergeleri (≥ %20 azalma):** formda "hedefler pilottan önce 4 haftalık klasik ölçüme göre kesinleşecek" yazıyor. Simülasyona göre ≥ %20, ancak klasik uygulama verimsizse (eşik, sık bölge) tutuyor; iyi bir haftalık takvime karşı beklenen kazanç **%10–15**. İki seçenek: (a) hedefi "≥ %10 (iyi kurulmuş takvime göre), ≥ %30 (eşik yöntemine göre)" yapmak, (b) %20'yi tutup "pilotta ölçülecek" demek. Taşma ve zamanında toplama hedefleri zaten karşılanıyor.
3. **Tanker doluluğu ≥ %70:** 20 noktalı pilotta %63 çıkıyor (günlük üretim tankerin %16'sı). Hedef %60 olabilir ya da "60 noktalı bölgede" diye nitelenebilir.
4. **Azami bekleme:** formda sayı yok; prototipte 7 gün, v2'de 14 gün (tahmin). Yakıta etkisi büyük (−%33). Ekip yağ kalitesine göre karar vermeli.
5. **B5 madde 5'e eklenebilecek yenilikler:** taşma olasılığıyla zorunlu nokta, yan tank kuralı, ALNS, aciliyet değeri, 30 günlük Monte Carlo doğrulaması.

### Forma konabilecek metin (Prototip bulgusu yerine)

> **Prototip bulgusu.** Karar ve rota algoritması tarayıcıda çalışan bir simülasyonda uygulandı [14]. Temsilî bir şehirde 20 nokta için 30 günlük işletme, 30 farklı rastgele dolum senaryosuyla benzetildi. Haftada bir sabit günlerde toplayan yönteme göre toplanan 1.000 L yağ başına motorin ve CO₂ %12 (senaryoların %80'inde %3–19), araç-km %15 azaldı. Taşma ayda 0,80'den 0,13 olaya indi, eşiğe gelen bidonların hepsi aynı gün boşaltıldı (klasikte %72), %30'dan az dolu bidona gidilmedi. Yalnız doluluk eşiğine bakan sensörlü yönteme göre motorin %44 azaldı. Gerçek tasarruf pilotta ölçülecektir.

### Sunuma konabilecek üç cümle

- "Sistem her sabah üç soruyu cevaplıyor: gidelim mi, nereye, hangi sırayla?"
- "30 günlük simülasyonda haftalık takvime göre 1.000 L başına %12 daha az motorin ve CO₂, ayda 0,8 yerine 0,13 taşma."
- "Asıl kazanç rotanın sırasından değil, hangi gün hangi noktaya gidileceği kararından geliyor."

## Varsayımlar (tahmin; pilotta ölçülecek)

**v2.2:** dolum hızları ve haftalık profiller nokta tipine göre · her noktada 200 L bidon · yağ değeri 18 ₺/L, kabul payı %10 (λ = 1,8 ₺/L) · azami bekleme 90 gün · taşma riski toleransı %10 · depoda boşaltma 20 dk · pazar servis yok.
