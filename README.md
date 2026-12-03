# Rota Planlayıcı v2

**Akıllı Bitkisel Atık Yağ Toplama ve Dinamik Rota Optimizasyon Sistemi** · YTÜ Çok Disiplinli Proje, Grup 2

Her sabah 20 toplama noktasının doluluğuna bakıp karar veren program:
**bugün sefere çıkılsın mı, hangi noktalara gidilsin, hangi sırayla?**
Sıralama en az yakıt ve CO₂'ye göre yapılır (tanker doldukça ağırlaşır, yakıtı artar).

![Bugün ekranı](ekran/1-bugun-karar-ve-rota.png)

## Nasıl açılır

- **En kolay:** `index.html` dosyasına çift tıklayın. Kurulum ve internet gerekmez. Harita çevrimdışı SVG'dir, dış kütüphane yoktur.
- **Yerel sunucu (isteğe bağlı):** bu klasörde `python -m http.server 8765` çalıştırıp tarayıcıda `http://localhost:8765` adresini açın.
- **Doğrudan sekme bağlantıları:** `#bugun`, `#bugun/sakin`, `#kapak`, `#algoritma/yogun`, `#sim` (simülasyonu kendisi başlatır), `#model`, `#sunum`. Tema için `?tema=acik` ya da `?tema=koyu` ekleyin.
- **Kısayollar:** `S` sunum modu · `←` `→` sunumda adım · `Boşluk` tanker turu · `Esc` kapat.
- Ayarlar yalnız o tarayıcıda saklanır. "Varsayılan" düğmesi formdaki değerlere döndürür.

Statik bir sitedir. **Canlı adres (GitHub Pages):** https://ultimatemann.github.io/rota-planlayici/

## Ekranlar

| Sekme | Ne gösterir |
|---|---|
| **Bugün** | Harita, karar kartı (Sefere çık / Bugün bekle), sefer ve durak sırası, km · motorin · CO₂ · maliyet, "bugün herkese uğrasaydık" karşılaştırması, "Neden bu nokta?" açıklamaları. Noktaya tıklayınca: bidon doluluğu, ultrasonik ölçüm (d → h → V), batarya, NB-IoT sinyali, son ölçüm saati, dolum tahmini, 14 günlük Monte Carlo yelpazesi, taşma olasılığı. "Turu oynat": tanker animasyonu, yük çubuğu ve canlı sayaçlar. "Planı uygula" ve "+1 gün": günler ilerler (pazar atlanır). |
| **Kapak** | Kapak modülü (sistem tasarımı 2026-12-03): seviyesi kaydırılabilen bidon kesiti, ölçümden hacme hesap (`h = H − d`, `V = π·D²/4·h`), veri akışı ve örnek mesaj, pil ömrü ve veri tahmini (tahmin), güç sistemi, pin bağlantıları, bileşen maliyetleri, kontrol listesi. |
| **Algoritmalar** | Aynı sabah dört yöntem: klasik, açgözlü ekleme, Clarke-Wright tasarruf, ALNS. ALNS'nin yakınsama grafiği, operatör ağırlıkları, "en kısa sıra mı, en az yakıtlı sıra mı?" karşılaştırması. |
| **30 gün** | Sabit takvim, doluluk eşiği %70 ve akıllı yöntem; aynı rastgele dolumla, 1–30 rastgele ay (Monte Carlo). Formdaki başarı göstergeleri tablosu (hedefle ✓/✗), kümülatif motorin, birim maliyet, sefer takvimi, duyarlılık analizi. |
| **Model** | Karar akışı, formüller, parametreler, sınırlamalar, kaynaklar. |
| **Sunum** | Tek tuşla sekiz adımlık, yaklaşık 80 saniyelik otomatik anlatım. Durdurulabilir, ok tuşlarıyla adım adım ilerler. |

## Model (formla aynı)

- 20 toplama noktası + depo, temsilî şehir; **her noktada bir 200 L bidon** (etkin yükseklik 80 cm, 1 cm = 2,5 L). Kapakta yalnız ultrasonik sensör + NB-IoT; ölçülen **toplam sıvıdır** (yağ + su), tanker kapasitesi de buna göre (14 × 9 km, yol ağı üzerinden Dijkstra mesafesi).
- Tanker 2.000 L · boş tüketim 35 L/100 km · tam yükte +%25 · motorin 90 ₺/L · işçilik 350 ₺/saat · 25 km/sa · durak 8 dk.
- Yakıt `F = Σ d · f₀ · (1 + α · Q/Qmaks)`, CO₂ = motorin × 2,68 kg/L (IPCC 2006).
- **Zorunlu nokta:** doluluk ≥ %85 · bir sonraki fırsata kadar taşma olasılığı ≥ %10 (cumartesi 48 saat) · azami bekleme **90 gün** (eski kural 7–10 gün; 2026-12-03).
- **v2.2 (2026-12-03):** yan tank, üç yollu vana ve doğrulama haznesi kaldırıldı; kapak yalnız ultrasonik sensör + NB-IoT.
- **Sefer kararı:** zorunlu nokta varsa git. Yoksa tanker ≥ %60 dolu ve maliyet ≤ λ (1,8 ₺/L) ise git, değilse bekle. Bekle kararında ilk uygun gün Monte Carlo ile tahmin edilir.

## Algoritmalar

| Adım | Yöntem |
|---|---|
| Mesafe matrisi | Dijkstra (yol ağı) |
| Belirsiz dolum | Nokta başına üstel ağırlıklı ortalama ± standart sapma, haftanın günü profili; taşma olasılığı `1 − Φ(…)` |
| Seçim + seferlere bölme | **ALNS** (uyarlamalı büyük komşuluk araması): 4 yıkım, 2 onarım operatörü, benzetimli tavlama kabulü, uyarlamalı ağırlıklar. Başlangıç: açgözlü ekleme ya da Clarke-Wright tasarruf (iyi olanı) |
| Aday değeri | `λ · w · litre`; `w = 1 + 3 · max(0, 1 − T/7)` (T: %85 eşiğine kalan gün). Yakında dolacak nokta yol üstündeyse bugün alınır |
| Durak sırası | Held-Karp (≤ 12 durak, kesin, yüke bağlı yakıt); daha uzun seferde 2-opt + Or-opt |
| İleri bakış | İlk uygun gün: 80 olası gelecek (Monte Carlo); dolum yelpazesi P10–P90 |
| 30 günlük karşılaştırma | Ortak rastgele sayılar, 7 gün ısınma, pazar servis yok, 1–30 rastgele ay |

Ekleme maliyeti yüke bağlı modelde ön toplamlarla O(1) hesaplanır. 20 noktada bir plan birkaç milisaniye, 50 noktada ≈ 16 ms sürer.

Sonuç sayıları ve formla farklar: [ALGORITMA-NOTU.md](ALGORITMA-NOTU.md).

## Dosyalar

```
index.html            arayüz iskeleti
assets/motor.js       karar ve rota motoru (tarayıcı + Node)
assets/sehir.js       temsilî şehir, toplama noktaları, senaryolar
assets/simulasyon.js  çok günlü simülasyon, Monte Carlo
assets/harita.js      SVG harita, rotalar, tanker animasyonu
assets/kapak.js       Kapak sekmesi: bidon kesiti, ölçüm hesabı, pil ömrü tahmini
assets/grafik.js      küçük SVG grafik kitaplığı
assets/uygulama.js    arayüz, sekmeler, sunum modu
assets/stil.css       açık / koyu tema
test/test.js          testler ve sonuç sayıları:  node test/test.js  (≈ 1–2 dk)
test/sonuclar.json    son test çıktısı
ekran/                sunum için ekran görüntüleri (1920 px)
```

## Sınırlamalar

- Şehir temsilîdir; gerçek yol ağı (OpenStreetMap) formdaki Ç4 çıktısıdır.
- Yakıt modeli yükle doğrusaldır; eğim, trafik ve sürüş tarzı yoktur (pilotta CAN/OBD ile kalibre edilecek).
- Tek tanker, tek vardiya. Dolum dağılımları ve yağ değeri tahmindir. Pil ömrü hesabındaki akımlar tahmindir; gerçek aktif ve uyku akımları ölçülmeli.

## Kaynaklar

Bektaş & Laporte (2011) kirlilik-rotalama · Clarke & Wright (1964) tasarruf · Croes (1958) 2-opt · Dijkstra (1959) · Gillett & Miller (1974) açısal tarama · Held & Karp (1962) · IPCC (2006) · Kirkpatrick vd. (1983) benzetimli tavlama · Mes vd. (2014) atık toplamada envanter-rotalama · Or (1976) Or-opt · Ropke & Pisinger (2006) ALNS · Shaw (1998) ilişkili çıkarma. Tam künyeler programın Model sekmesinde.

İlk prototip: alperaygor.github.io/atik-toplama. Bu sürümün kodu sıfırdan yazıldı; prototipteki algoritma fikirleri (zorunlu nokta kuralları, açısal tarama, Held-Karp, yüke bağlı yakıt) temel alındı.
