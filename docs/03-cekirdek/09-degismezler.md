# Ticaret değişmezleri

Bozulması para, stok ya da veri kaybı demek olan kurallar. Her satırda kuralı koruyan test dosyası yazılı; test yoksa "test yok" denir. Yeni bir değişmez eklenince ya da test taşınınca bu tablo güncellenir.

| Kural | Bozulursa ne olur | Koruyan test |
| --- | --- | --- |
| Fiyat ve toplam istemciden alınmaz; sepet her yanıtta sunucuda yeniden hesaplanır | Müşteri istediği fiyatı yazıp ödeme yapar | Doğrudan test yok. Sepet girdisinde fiyat alanı hiç yok (`packages/contract/src/shop/cart.ts`); ödeme tutarı rezervasyonla karşılaştırılır: `integration-tests/core/__tests__/checkout/settle.test.ts` ("wrong amount or currency is rejected") |
| Bir rezervasyondan en fazla bir sipariş çıkar (settlement idempotent) | Çift sipariş, çift stok düşümü, boşluklu sipariş numarası | `integration-tests/core/__tests__/checkout/settle.test.ts`, `integration-tests/core/__tests__/checkout/settleRace.test.ts`, `apps/api/src/shop/checkout/checkout.test.ts` ("webhook and return page at the same time give one order") |
| Stok eksiye düşmez | Olmayan ürün satılır | `integration-tests/core/__tests__/stock/levels.test.ts` ("a negative result is rejected") |
| Rezervasyon ya hep ya hiç | Yarım rezervasyon, kayıp stok | `integration-tests/core/__tests__/stock/reserve.test.ts` ("multi-line: if one line is short…"), `integration-tests/core/__tests__/checkout/reserve.test.ts` ("all or nothing…") |
| Kupon kullanım sınırı aşılmaz | Sınırlı kampanya fazladan kullanılır, gelir kaybı | `integration-tests/core/__tests__/checkout/race.test.ts` ("last coupon use: exactly one winner"), `integration-tests/core/__tests__/checkout/reserve.test.ts` ("exhausted coupon"), `packages/db/src/schema/promotions.test.ts`, `packages/db/src/schema/checkout.test.ts` (müşteri başı sınır) |
| İade toplamı tahsil edilen tutarı aşmaz | Tahsil edilenden fazla para geri ödenir | `integration-tests/core/__tests__/payments/refunds.test.ts` ("refund total cannot exceed the payment"), `packages/db/src/schema/payments.test.ts` (son savunma CHECK) |
| Aynı idempotency anahtarı aynı sonucu döner | Tekrarlanan istek çift kayıt ya da farklı yanıt üretir | `packages/core/src/features/idempotency/queries/idempotency.test.ts`, `apps/api/src/shop/checkout/checkout.test.ts` ("same Idempotency-Key twice…"), `integration-tests/core/__tests__/payments/refunds.test.ts` ("admin refund: settled once per key") |
| Misafirin ya da başka müşterinin sepeti/siparişi 404 döner | Başkasının adresi, siparişi, sepeti sızar | `apps/api/src/shop/checkout/checkout.test.ts` ("another customer's cart or reservation is never exposed"), `apps/api/src/shop/account/account.test.ts` ("ownership 404"), `apps/api/src/shop/uploads/uploads.test.ts` |
| Webhook imza ister; bilinmeyen ya da kapalı ödeme yöntemi 404 | Sahte ödeme bildirimiyle sipariş açılır | `apps/api/src/shop/checkout/checkout.test.ts` ("wrong signature is rejected…; unknown or disabled method is 404"), `integration-tests/core/__tests__/payments/webhook.test.ts` |
| Yönetici yetkisi sunucuda denetlenir | Yetkisiz yönetici işlem yapar; arayüzde gizlemek yetmez | `apps/api/src/admin/admin.test.ts` ("procedure without permission returns 403…"), `apps/api/src/admin/products/products.test.ts`, `apps/api/src/admin/commerce.test.ts`, `apps/api/src/admin/channels/channels.test.ts` |
| Ajan işlemleri önce taslak olur ve denetim kaydına yazılır | Ajan onaysız ve izsiz canlı veriyi değiştirir | Test yok (henüz kod yok) |
| Özel (private) facet'ler vitrine çıkmaz | Maliyet, tedarikçi gibi iç bilgiler müşteriye görünür | `integration-tests/core/__tests__/catalogIndex/reindex.test.ts` ("private facets never reach…") |
| Okuma modeli ürün başına atomik yeniden kurulur | Vitrin yarım ya da karışık ürün satırı gösterir | `integration-tests/core/__tests__/catalogIndex/reindex.test.ts` ("a failing write keeps the previous rows (single atomic)") |

## Bağımlılık sınırları

Feature'lar arası izinli bağımlılıklar `packages/core/src/features/dependencies.ts` dosyasında; `pnpm check:deps` (verify'ın parçası) bildirilmemiş içe aktarımı, yeni döngüyü ve tarayıcı paketlerinden (`packages/contract`, `packages/ui`, `apps/admin`) sunucu kodu ya da Node yerleşik modülü içe aktarımını reddeder.
