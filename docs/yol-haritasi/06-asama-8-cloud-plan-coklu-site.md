# Aşama 8: ücretli cloud: çoklu site entegrasyon merkezi, hak denetimi ve organizasyon katmanı (madde 65-68)

**Karar (kullanıcı, 2026-12-07, son hâli):**

1. OpenMers bir e-ticaret sistemidir; dış e-ticaret platformları (Shopify, ikas, WooCommerce) kanal olarak **bağlanmayacak** (kapsam dışı).
2. **Çoklu site, tek panel, self-host'ta da ücretsizdir** (kanallar: `05-ticaret/01-kanallar.md`). Site sayısına limit **yoktur**.
3. **Entegrasyon uygulamaları açık kaynaktır**: Trendyol, Hepsiburada, N11, Bizimhesap ve benzeri; bir sitede (kanalda) kullanılırken ücretsiz, self-host'ta da çalışır. Bunlar tak-çalıştır app'tir (`10-tak-calistir-apps/`).
4. **Yalnız cloud'da ücretli olan:** aynı entegrasyonu **birden çok siteye birden bağlayan merkez** (çoklu site entegrasyon merkezi) ve birden çok ayrı mağazayı tek girişle yöneten organizasyon katmanı.

## Açık ve ücretli ayrımı

| Konu | Açık (MIT, self-host ücretsiz) | Ücretli cloud (`openmers-cloud`, kapalı) |
|---|---|---|
| Çoklu site (kanal + alan adı), tek panel, kanal seçici, kanal başına rol | ✔ | |
| Trendyol, Hepsiburada, N11, Bizimhesap uygulamaları, **bir kanala bağlı** | ✔ | |
| Aynı entegrasyon hesabını birden çok kanala bağlama ve **kanallar arası** kural (ortak stok havuzu dağıtımı, ortak sipariş kutusu, kanal başına fiyat/komisyon kuralı, toplu gönderim) | | ✔ merkez |
| Birleşik raporlar: kanallar ve pazaryerleri arası net kâr, hakediş | | ✔ |
| Fiyat robotu (buybox), otomatik gönderim kuralları | | ✔ |
| Birden çok **ayrı mağaza** (ayrı veri), tek giriş, mağaza seçici, toplu görünüm | | ✔ organizasyon katmanı |
| Barındırma, kiracı açma, yedek, ölçek, plan ve faturalama | | ✔ |

**Teknik sınır:** açık entegrasyon uygulaması yapısı gereği **tek kanala bağlı bir örnektir** (kurulumda tek `channel_id`). Merkez, bu örneklerin üstünde birden çok bağlantıyı yöneten ve aralarında kural işleten ayrı bir uygulamadır; açık çekirdek yalnız bağlantı sözleşmesini (uygulama sözleşmesi ve `Entitlements` portu) sağlar, merkez kodu açık depoda bulunmaz.

**Dürüst sınır:** lisans MIT; çekirdekte çoklu kanal açık olduğundan biri kendi merkezini yazabilir. Cloud'un değeri merkez kodu, barındırma, ölçek, destek ve bakımlı bağlantılardır; kod kilidi hedef değildir.

**Bağımlılık:** aşama 2 kanallar (madde 14), aşama 5-6 uygulama mimarisi, aşama 7 çok kiracılı SaaS (madde 60), pazaryeri uygulaması (madde 63) ve ERP uygulaması (62). 65 olmadan 66-68 başlamaz.

### 65. Hak denetimi (`Entitlements`) ve uygulama sözleşmesi

- **Kaynak:** `08-isletme/05-cok-kiracili-saas.md` (`tenants.plan`), `ATLANANLAR.md` (ücretli app faturalaması).
- **Yapılacaklar:**
  1. `+` (2026-12-07: `platform/ports/entitlements.ts`, `features/entitlements/{selfHost,guard}.ts`; anahtarlara `organization.enabled` eklendi; `requireEnabled`/`requireWithin`, 402 `ENTITLEMENT_DISABLED|EXCEEDED`, ajan aracında aynı kod) Açık çekirdekte `Entitlements` portu: `get(key) → hak`; anahtarlar `hub.enabled`, `hub.bindings.max` (merkezde bağlanabilen kanal sayısı), `organization.stores.max`, `orders.monthly`. Self-host varsayılanı: merkez ve organizasyon yok (`false`), diğer her şey sınırsız. **Site ve kanal sayısı için anahtar yoktur.**
  2. `-` Uygulama sözleşmesi: tak-çalıştır app'in kurulumda tek bir `channel_id` ile bağlanması, merkezin çok bağlantıyı bu sözleşme üzerinden yönetebilmesi (açık, belgeli).
  3. `-` Cloud tarafı: kontrol düzlemi plan → hak eşlemesini yazar; kiracı çalışma anında önbellekten okur (istek başına sorgu yok); plan değişince etiket temizlenir. Aşımda tipli `ENTITLEMENT_EXCEEDED` hatası.
  4. `-` Ajan eşdeğerliği: limit hatası ajan aracında aynı kodla döner; planı ajan değiştiremez.
- **Testler:** sınırda yarış (iki eşzamanlı bağlantı, tek kazanan), self-host varsayılanında çoklu kanal ve tek-kanal entegrasyonunun **kısıtsız** çalışması, plan düşürmede mevcut bağlantıların kapanmadan yeni eklemenin engellenmesi.

### 66. Plan ve faturalama (cloud)

- `-` Planlar: bağlanabilen kanal sayısı (merkez), mağaza sayısı (organizasyon), sipariş kotası. Fiyatlar karar bekliyor.
- `-` Kontrol düzleminde abonelik, kullanım sayacı, ücretli app faturalaması. Ödeme sağlayıcısı kararı bekliyor.
- `-` Askıya alma ve gecikmede davranış: vitrin açık, yeni hak yok (`05-cok-kiracili-saas.md` §3).

### 67. Organizasyon katmanı (birden çok ayrı mağaza, tek giriş)

- **Kaynak karar:** kiracı = bir mağazanın tüm verisi, kiracı başına ayrı veritabanı; kontrol düzlemi kiracı verisine erişmez.
- `-` Kontrol düzleminde `organizations` ve üyelik: bir kişi birden çok kiracıya üye; mağaza seçici ve tek oturum (kiracı başına ayrı yönetici hesabı, kimlik köprüsü, ortak parola değil).
- `-` Toplu görünüm (sipariş, stok uyarısı, satış özeti): her kiracının kendi API'sine kullanıcının yetkisiyle sorulur, sonuçlar tarayıcıda birleşir; kiracı verisi kontrol düzleminde saklanmaz.
- `-` Destek erişimi mevcut kuralla: kiracı onaylı, süreli, denetim kayıtlı. Çoklu mağaza mobil geçişi aşama 4 mobil ile.
- **Testler:** bir mağazadaki yöneticinin diğerinin verisini göremediği; kiracı kapatılınca organizasyondan düşmesi; bir kiracının yavaşlığının diğerlerini bloklamaması.

### 68. Çoklu site entegrasyon merkezi (cloud)

- `-` Merkez uygulaması: bağlantı yönetimi (bir entegrasyon hesabı → N kanal), ortak stok havuzu ve kanala dağıtım kuralı, ortak sipariş kutusu, kanal başına fiyat/komisyon kuralı, toplu gönderim; açık entegrasyon uygulamalarını sözleşme üzerinden çağırır.
- `-` Sonra: birleşik net kâr ve hakediş raporu, fiyat robotu, otomatik gönderim kuralları.
- **Not:** merkezin yazdığı her şey admin'de de ajan aracında da bulunur (eşdeğerlik kuralı).

### Bitti sayılır

- Self-host'ta çoklu site ve tek-kanal entegrasyonlar (Trendyol, Bizimhesap …) ücretsiz ve kısıtsız çalışıyor.
- Cloud'da merkez, bir entegrasyonu birden çok siteye bağlıyor; aşımda tipli hata ve yükseltme yolu var.
- Bir kullanıcı organizasyonundaki mağazalar arasında tek girişle geçiyor; kiracı yalıtımı bozulmuyor.
