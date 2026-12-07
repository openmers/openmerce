# Aşama 8: ücretli cloud planı, hak denetimi, çoklu site ve organizasyon katmanı (madde 65-68)

**Karar (kullanıcı, 2026-12-07):** OpenMers bir e-ticaret sistemidir; Shopify, ikas, WooCommerce gibi dış e-ticaret platformları kanal olarak **bağlanmayacak** (kapsam dışı). Çoklu site yalnız ücretli cloud sürümünde satılır; bunun için hak denetimi (plan limitleri) ve organizasyon katmanı (bir hesabın birden çok ayrı mağazayı tek girişle yönetmesi) gerekir. Pazaryeri bağlayıcıları (Trendyol, Hepsiburada, N11: `10-tak-calistir-apps/03-pazaryeri-entegrasyonu.md`) kapsamda kalır, ama cloud'a özgü ücretli app olarak satılır.

**Bağımlılık:** aşama 2 kanallar (madde 14), aşama 7 çok kiracılı SaaS (madde 60) ve ücretli app faturalaması (`ATLANANLAR.md`: tasarlanmadı). 65 olmadan 66-68 başlamaz.

**Dürüst sınır:** lisans MIT; self-host sahibi kendi kopyasında sınırı kaldırabilir. "Yalnız cloud" şu üçüyle sağlanır: (1) hakları cloud kontrol düzlemi verir, (2) organizasyon katmanı ve ücretli bağlayıcılar açık çekirdeğe girmez, (3) barındırma, ölçek ve destek hizmeti. Kodla kilitlemek hedef değildir.

### 65. Hak denetimi (entitlements)

- **Kaynak:** `08-isletme/05-cok-kiracili-saas.md` (`tenants.plan`), `ATLANANLAR.md` (ücretli app faturalaması).
- **Yapılacaklar:**
  1. `-` Açık çekirdekte `Entitlements` portu: `get(key) → limit`; anahtarlar `channels.max`, `sites.max` (alan adlı kanal), `apps.paid.<ad>`, `orders.monthly`. Self-host varsayılanı: bir site (varsayılan kanal) ve ücretsiz uygulamalar.
  2. `-` Kanal oluşturma, alan adı ekleme ve ücretli app kurma yolları limiti `atomic()` içinde denetler; aşımda tipli `ENTITLEMENT_EXCEEDED` hatası, admin'de "planı yükselt" bağlantısı.
  3. `-` Cloud tarafı: kontrol düzlemi plan → hak eşlemesini yazar, kiracı çalışma anında önbellekten okur (istek başına sorgu yok); plan değişince etiket temizlenir.
  4. `-` Ajan eşdeğerliği: limit hatası ajan aracında da aynı kodla döner; planı ajan değiştiremez.
- **Testler:** sınırda yarış (iki eşzamanlı kanal oluşturma tek kazanan), plan düşürmede mevcut kanalların kapanmayıp yalnız yeni eklemenin engellenmesi, self-host varsayılanı.
- **Karar (2026-12-07):** limit "kanal" değil **alan adlı site** sayısını sayar; B2B portalı de alan adı alıyorsa siteyse sayılır, vitrinsiz kanallar (mobil, pazaryeri) site sayılmaz ve ayrı hakla yönetilir.

### 66. Plan ve faturalama (cloud)

- `-` Planlar (ör. Başlangıç, Büyüme, Mağaza grubu): site sayısı, bağlayıcı sayısı, sipariş kotası. Fiyatlar karar bekliyor.
- `-` Kontrol düzleminde abonelik, kullanım sayacı, ücretli app faturalaması (app dizini). Ödeme sağlayıcısı kararı bekliyor.
- `-` Askıya alma ve gecikmede davranış (`05-cok-kiracili-saas.md` §3 ile aynı: vitrin açık, yeni hak yok).

### 67. Organizasyon katmanı (birden çok ayrı mağaza, tek giriş)

- **Kaynak karar:** kiracı = bir mağazanın tüm verisi, kiracı başına ayrı veritabanı; kontrol düzlemi kiracı verisine erişmez (`05-cok-kiracili-saas.md`).
- `-` Kontrol düzleminde `organizations` ve üyelik: bir kişi birden çok kiracıya üye; mağaza seçici ve tek oturum (kiracı başına ayrı yönetici hesabı, kimlik köprüsü, ortak parola değil).
- `-` Toplu görünüm (sipariş, stok uyarısı, satış özeti): kontrol düzlemi veri çekmez; her kiracının kendi API'sine kullanıcının yetkisiyle sorulur, sonuçlar tarayıcıda birleşir. Kiracı verisi kontrol düzleminde saklanmaz.
- `-` Destek erişimi mevcut kuralla: kiracı onaylı, süreli, denetim kayıtlı.
- `-` Çoklu mağaza mobil geçişi (aşama 4 mobil ile).
- **Testler:** bir mağazadaki yöneticinin diğerinin verisini göremediği; kiracı kapatılınca organizasyondan düşmesi; toplu görünümde bir kiracının yavaş/çökmüş olmasının diğerlerini bloklamaması.

### 68. Cloud'a özgü ücretli uygulamalar

- `-` Pazaryeri bağlayıcıları (madde 63) ücretli app olarak: hak `apps.paid.marketplace.*`; kod dağıtımı kararı aşağıda.
- `-` Sonra: fiyat robotu, net kâr ve hakediş raporu, otomatik gönderim kuralları (pazaryeri belgesinde v1 dışı olanlar).
- **Karar (2026-12-07):** bağlayıcılar, organizasyon katmanı ve ücretli app'ler **kapalı kaynaklı ayrı özel depoda** durur (`github.com/openmers/openmers-cloud`); açık çekirdek yalnız `Entitlements` portunu ve uygulama sözleşmesini içerir, özel depo bunlara bağlanır. Açık depoda ücretli özelliğin kodu bulunmaz.

### Bitti sayılır

- Self-host'ta tek site, ücretsiz; cloud'da plana göre birden çok site, aşımda tipli hata ve yükseltme yolu.
- Bir kullanıcı organizasyonundaki mağazalar arasında tek girişle geçiyor; kiracı yalıtımı bozulmuyor.
- Her yeni cloud özelliği admin'de de, ajanda da var (eşdeğerlik kuralı).
