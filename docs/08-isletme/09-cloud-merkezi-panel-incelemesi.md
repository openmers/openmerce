# Tek panel, çok site: Sentos benzeri merkez ve yalnız ücretli cloud (inceleme, 2026-12-07)

Durum: **inceleme ve öneri**; karar bekleyen maddeler "Karar" başlığında. Sentos bilgisi yalnız ana sayfadan (sentos.com.tr); paket fiyatları ve limitleri sayfada yok.

## 1. Sentos ne yapıyor

Pazaryeri (22), kendi site altyapısı (9: ikas, Shopify, Ticimax, WooCommerce, İdeasoft …), muhasebe/ERP (17), e-fatura (10 entegratör), kargo (12, toplu etiket) bağlayıp tek panelde ürün, stok, fiyat ve siparişi eşitler; otomatik gönderim kuralı, fiyat robotu (buybox), iade/iptal listesi, kanal bazlı net kâr ve hakediş raporu, çoklu mağaza mobil uygulaması, alt kullanıcılar. Yani **başkasının sitelerinin ve pazaryerlerinin üstünde duran bir merkez**.

## 2. Bizde bugün ne var

| İhtiyaç | Durum | Kaynak |
|---|---|---|
| Aynı kurulumda birden çok site | Tasarlı: her site bir kanal, kanal başına alan adı, tema, para birimi, rol; tek panel, kanal seçici | `05-ticaret/01-kanallar.md` §6 |
| Pazaryeri bağlama (Trendyol, Hepsiburada, N11) | Tasarlı, **kod yok**: hesap = vitrinsiz kanal, bağlayıcı arayüzü, stok tamponu, `orders.importExternal` | `10-tak-calistir-apps/03-pazaryeri-entegrasyonu.md` |
| ERP, e-fatura, kargo | ERP tasarlı; e-fatura yalnız Paraşüt portu (bekletiliyor); kargo yerel firmalar ek modül | `10-.../02-erp.md`, `09-built-in-apps/01-e-fatura.md` |
| Birden çok **ayrı mağaza** (ayrı veri) tek girişle | **Yok.** Kiracı başına ayrı veritabanı; kontrol düzlemi kiracı verisine erişmez | `08-isletme/05-cok-kiracili-saas.md` |
| Üçüncü taraf site (Shopify, ikas, WooCommerce) kanal olarak | **Tasarlı değil** | |
| Plana göre özellik kapatma | **Yok** (`tenants.plan` alanı var, hak/limit mekanizması yok); ücretli app faturalaması da tasarlanmadı | `ATLANANLAR.md` |
| Lisans | Tüm paketler **MIT**; kodu yalnız cloud'a kilitlemek lisansla mümkün değil | `ATLANANLAR.md` (2026-11-12) |

## 3. Bulgular

1. **"Birden çok sitemiz"** iki farklı şey: (a) bir mağazanın birkaç sitesi, kanalla çözülür ve self-host'ta da ücretsiz çalışır; (b) bir sahibin birkaç ayrı mağazası ya da dış platform mağazası, bugünkü mimaride karşılığı yok. Sentos'un işi (b)'dir.
2. **Sentos'un çekirdeği, pazaryeri ve dış site bağlayıcıları**; bunlar zaten "dışarıda çalışan uygulama" modeline oturuyor. Bu yüzden ayrı bir ürün yazmadan, uygulama olarak ve cloud'da barındırılarak sunulabilir.
3. **Eksik özellikler** (Sentos'a göre): dış site bağlayıcıları, fiyat robotu/buybox, otomatik gönderim kuralı, net kâr ve hakediş raporu (pazaryeri belgesinde "v1 dışı"), çoklu e-fatura entegratörü, çoklu mağaza mobil geçişi, mağazalar arası toplu işlem.
4. **"Yalnız cloud"**, MIT altında kod kilidi ile değil şu üç yolla sağlanır: barındırma (kiracı açma, ölçek, operasyon), kapalı kaynaklı ayrı depoda ücretli bağlayıcı uygulamaları, plan hakkı denetimi (kontrol düzleminde). Self-host'ta açık çekirdek bu bağlayıcıları içermez; kanallar ve çoklu site kalır.
5. Kontrol düzlemi "kiracı verisine erişmez" kuralı, mağazalar arası tek panel için bir **organizasyon** katmanı ister: bir kullanıcı birden çok kiracıya üye, kiracı seçici, toplu görünüm yalnız kiracının onayıyla ve kiracının kendi API'si üzerinden.

## 4. Öneri

- **Faz 1 (ucuz, mevcut mimari):** kanal başına site + pazaryeri bağlayıcıları (Trendyol önce) kapalı kaynaklı cloud uygulaması; plan hakkı: kanal sayısı, bağlayıcı sayısı, sipariş kotası.
- **Faz 2:** organizasyon katmanı (çoklu mağaza girişi, mağaza seçici, toplu görünüm), dış site bağlayıcıları (ikas, Shopify, WooCommerce) aynı bağlayıcı sözleşmesiyle.
- **Faz 3:** fiyat robotu, kâr/hakediş raporu, otomatik gönderim kuralları, çoklu mağaza mobil.
- Önce hak denetimi (entitlement) ve ücretli app faturalaması tasarlanmalı; bunlar olmadan "yalnız cloud" uygulanamaz.

## 5. Kararlar (2026-12-07)

- Dış platformlar (Shopify, ikas, WooCommerce) **kapsam dışı**: OpenMers bir e-ticaret sistemidir. Bu belgenin Faz 2'deki dış site bağlayıcıları ve bulgu 3'ün ilgili kısmı geçersiz.
- Çoklu site yalnız ücretli cloud'da satılır; hak denetimi ve organizasyon katmanı yapılacak. Hedef (b) dahil: birden çok ayrı mağaza.
- Yeni aşama eklendi: `yol-haritasi/06-asama-8-cloud-plan-coklu-site.md` (madde 65-68).
- Karar: bağlayıcılar kapalı özel depoda; limit alan adlı site sayısını sayar. Bekleyen: plan fiyatları, ödeme sağlayıcısı, özel depo adı.

### Eski sorular (arşiv)

1. Açık çekirdekte kalacaklar: kanallar ve çoklu site (self-host'ta ücretsiz) mi, yoksa kanal sayısı da planla mı sınırlansın?
2. Bağlayıcılar (pazaryeri, dış site) kapalı kaynaklı ayrı depo mu olsun, MIT'te kalıp yalnız cloud'da barındırılıp mı satılsın?
3. Hedef önce (a) tek mağazanın çok kanalı mı, (b) birden çok ayrı mağaza ve dış platform mı?
4. Yol haritasına yeni aşama olarak eklensin mi (hak denetimi → organizasyon katmanı → bağlayıcılar)?

## 6. Son karar (2026-12-07, önceki kararların yerine)

Çoklu site tek panelde self-host'ta da **ücretsizdir**; site sayısı sınırlanmaz. Entegrasyon uygulamaları (Trendyol, Bizimhesap …) tek sitede açık ve ücretsizdir. Yalnız cloud'da ücretli: bir entegrasyonu birden çok siteye bağlayan merkez, birleşik raporlar, fiyat robotu ve organizasyon katmanı. Yukarıdaki "alan adlı site sayısını say" ve "bağlayıcılar kapalı depoda" kararları geçersizdir. Ayrıntı: `yol-haritasi/06-asama-8-cloud-plan-coklu-site.md`.
