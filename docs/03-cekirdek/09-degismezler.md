# Ticaret değişmezleri

Bozulması para, stok ya da veri kaybı demek olan kurallar. Her satırda kuralı koruyan test yazılı. Yeni bir değişmez eklenince, test taşınınca ya da durum değişince bu tablo güncellenir.

- `IT/` = `integration-tests/core/__tests__/`. Diğer yollar depo köküne göre.
- Durum: **testli** (kuralı söyleyen test var) · **kısmi** (dolaylı ya da eksik test) · **test yok** (kod var, test yok) · **kod yok** (kural henüz uygulanmadı).
- Tırnak içindeki metin test adının başıdır; `grep` ile bulunur.

## Para

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| M1 | Tutarlar tamsayı küçük birimde tutulur; DB `typeof integer` denetler | Kuruş kaybı, kayan nokta sapması | `packages/db/src/schema/orders.test.ts` ("status checks; totals are integers"), `packages/db/src/schema/payments.test.ts` | testli |
| M2 | Kur çevirisi tamsayı aritmetiğiyle yarıya yukarı yuvarlar | Yanlış çevrilmiş fiyat | `packages/core/src/features/pricing/rates/convertAmount.test.ts` ("half-up", "boundary") | testli |
| M3 | Çeviri her para biriminin küçük birim basamağına uyar (USD sent → JPY yen) | 100 kat fiyat hatası | `convertAmount.test.ts` ("minor unit digit difference") | testli |
| M4 | Kur yoksa `null` döner; sistem kur tahmin etmez | Uydurma kurla satış | `IT/pricing/pricing.test.ts` ("exchange rate: upsert per day, null if missing") | testli |
| M5 | Fiyat ve toplam istemciden alınmaz; sepet sunucuda yeniden hesaplanır | Müşteri kendi fiyatını yazar | Sepet girdisinde fiyat alanı yok (`packages/contract/src/shop/cart.ts`); ödeme tutarı rezervasyonla karşılaştırılır: `IT/checkout/settle.test.ts` ("wrong amount or currency is rejected") | kısmi |

## Stok

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| S1 | Stok sayaçları eksiye düşmez (DB CHECK + korumalı yazım) | Olmayan ürün satılır | `packages/db/src/schema/stock.test.ts` ("counters cannot go negative"), `IT/stock/levels.test.ts` ("a negative result is rejected") | testli |
| S2 | Son birim için eşzamanlı rezervasyonda tek kazanan olur | Yarışta fazla satış | `IT/stock/race.test.ts`, `IT/checkout/race.test.ts` ("two reservations for the last unit") | testli |
| S3 | Çok satırlı rezervasyon ya hep ya hiç | Yarım rezervasyon, kayıp stok | `IT/stock/reserve.test.ts` ("multi-line: if one line is short"), `IT/checkout/reserve.test.ts` ("all or nothing") | testli |
| S4 | Aynı varyant iki satırda toplanır; güvenlik stoku satılabilirden düşülür | Satır bölerek fazla satış | `IT/stock/reserve.test.ts` ("the same variant in two lines is summed") | testli |
| S5 | Bırakma idempotent; bırakılmış rezervasyon kesinleşmez | Yoktan stok doğar | `IT/stock/reserve.test.ts` ("calling release twice", "commit subtracts the reserved amount") | testli |
| S6 | Her stok değişikliği aynı `atomic()` içinde hareket satırı yazar | Stok ile iz ayrışır | `IT/stock/levels.test.ts` ("an adjustment writes the level and the movement") | testli |
| S7 | Mutlak stok yazımı beklenen sürümü ister; eski sürüm CONFLICT | Yönetici güncellemesi kaybolur | `IT/stock/levels.test.ts` ("setStock writes an absolute value") | testli |
| S8 | Paket (bundle) varyantı doğrudan stok tutmaz | Hayalet paket stoku | `IT/stock/levels.test.ts` ("cannot write to a bundle variant") | testli |
| S9 | Süresi dolan rezervasyon süpürülür, stok geri döner | Stok sonsuza dek kilitli | `apps/api/src/admin/orders/orders.test.ts` ("an expired manual reservation is swept") | testli |

## Sepet ve ödeme adımı

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| C1 | (sepet, varyant, line_key) başına tek satır; tekrar ekleme adedi toplar | Çift satır | `packages/db/src/schema/cart.test.ts` ("one row per (cart, variant, line_key)") | testli |
| C2 | Satır adedi pozitif, line_key biçimi denetlenir | Sıfır ya da eksi satır | `cart.test.ts` ("line_key format and quantity check") | testli |
| C3 | Her yazım sepet sürümünü artırır; eski sürümle satır yazımı CART_CHANGED | Eşzamanlı düzenleme kaybolur | `IT/cart/lines.test.ts` ("a stale cart version rejects the write") | testli |
| C4 | Eski sepet sürümünden rezervasyon reddedilir, hiçbir şey yazılmaz | Güncel olmayan sepet tahsil edilir | `IT/checkout/reserve.test.ts` ("stale cart version is rejected") | testli |
| C5 | Taslak/arşiv ürün ve başka sepetin görseli eklenemez | Yayında olmayan ürün satılır | `IT/cart/lines.test.ts` ("adding a variant of a draft or archived product", "rejects another cart's image") | testli |
| C6 | Sepet toplamı satırlar + kargo; net + vergi = brüt | Yanlış tahsilat | `packages/core/src/features/cart/calculate/calculate.test.ts` ("totals are the sum of lines") | testli |
| C7 | Misafirin ya da başka müşterinin sepeti/siparişi 404 döner | Başkasının verisi sızar | `apps/api/src/shop/checkout/checkout.test.ts` ("another customer's cart or reservation"), `apps/api/src/shop/account/account.test.ts`, `apps/api/src/shop/uploads/uploads.test.ts` | testli |

## Sipariş

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| O1 | Bir rezervasyondan en fazla bir sipariş çıkar, paralel kapanışta da | Çift sipariş, çift stok düşümü | `packages/db/src/schema/orders.test.ts` ("settlement: ON CONFLICT(reservation_id)"), `IT/checkout/settleRace.test.ts`, `checkout.test.ts` ("webhook and return page at the same time") | testli |
| O2 | Sipariş numarası kanal içinde tekil | Çift fatura numarası | `orders.test.ts` ("duplicate order number rejected within a channel") | testli |
| O3 | Sipariş numarası kanal başına boşluksuz; reddedilen kapanış numara harcamaz | Yasal sırada boşluk | `IT/checkout/settle.test.ts` ("order numbers are gapless"), `IT/checkout/settleRace.test.ts` | testli |
| O4 | Durum yalnız placed→completed ya da placed→cancelled; son durumlar kapalı | İptal edilen sipariş kargolanır | `packages/core/src/features/orders/transitions/transitions.test.ts` ("final states have no way out") | testli |
| O5 | Geçiş durumu, olayı ve outbox satırını tek atomik yazımda yazar | Bildirim kaybolur | `IT/orders/transition.test.ts` ("moves the state with one event and outbox row") | testli |
| O6 | Karşılanmamış siparişin iptali stoku döndürür, ödemeyi iade eder | Müşteri ödedi, stok kayboldu | `apps/api/src/admin/orders/orders.test.ts` ("cancels an unfulfilled order") | testli |
| O7 | Bırakmadan sonra gelen geç ödeme stoku yeniden ayırır ya da stok istisnası yazar | Ödenmiş sipariş sessizce karşılanamaz | `IT/checkout/settle.test.ts` ("late payment after release", "late payment without stock") | testli |

## Ödeme

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| P1 | Kapanış tutar ve para birimi rezervasyonla tam eşleşmeli | Eksik ödemeyle sipariş açılır | `IT/payments/webhook.test.ts` ("wrong amount or currency is rejected, even with a valid signature") | testli |
| P2 | Webhook geçerli imza ister; kötü imza hiçbir şey yazmaz; bilinmeyen ya da kapalı yöntem 404 | Sahte bildirimle sipariş açılır | `webhook.test.ts` ("bad signature writes nothing"), `checkout.test.ts` ("wrong signature is rejected") | testli |
| P3 | Aynı webhook tekrar gelirse etkisiz; (yöntem, sağlayıcı referansı) başına tek ödeme | Ödeme iki kez kaydedilir | `webhook.test.ts` ("the duplicate delivery is a no-op"), `packages/db/src/schema/payments.test.ts` ("one payment per (method, provider reference)") | testli |
| P4 | Rezervasyon başına tek bekleyen ödeme | Çift tahsilat denemesi | `packages/db/src/schema/checkout.test.ts` ("one pending payment per reservation") | testli |
| P5 | Sağlayıcının durumu dönüş sayfası dürtmesinden üstündür | Ödenmemiş sipariş açılır | `webhook.test.ts` ("the provider's status wins over the nudge") | testli |
| P6 | Kapanmış rezervasyona gelen ikinci, farklı ödeme kaydedilir; iade insan kararına bırakılır | Müşteri iki kez ödedi, para kayıtsız | `IT/checkout/settleDuplicate.test.ts` ("a different second payment", "the same second payment", "a second payment with a different amount") | testli |
| P7 | Havale iki kez onaylanırsa bir kez kapanır; kart rezervasyonu havale olarak onaylanamaz | Çift sipariş ya da denetim kaydı | `apps/api/src/admin/payments/payments.test.ts` ("confirming a bank transfer twice", "a card reservation cannot be confirmed") | testli |
| P8 | Ödeme durumu kapanan ve iade edilen toplamlardan türer; reddedilen/iptal ödeme sayılmaz | Yanlış "ödendi" durumu | `packages/core/src/features/payments/state/derivePaymentState.test.ts` | testli |

## İade

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| R1 | Toplam iade (iç + dış) ödeme tutarını aşmaz | Tahsil edilenden fazla geri ödenir | `IT/payments/refunds.test.ts` ("refund total cannot exceed the payment"), `payments.test.ts` (son savunma CHECK), `apps/api/src/admin/orders/orders.test.ts` ("a refund can never exceed the payment") | testli |
| R2 | Sağlayıcı iade eşitlemesi kümülatif; tekrar ya da sırasız olay etkisiz | İade iki kez kaydedilir | `packages/core/src/features/payments/refunds/cumulativeDelta.test.ts`, `IT/payments/refunds.test.ts` ("provider refund sync") | testli |
| R3 | Yönetici iadesi anahtar başına bir kez kapanır; sağlayıcı zaman aşımı "bilinmiyor" kalır, yeniden denenmez | Tekrarda çift iade | `IT/payments/refunds.test.ts` ("admin refund: settled once per key") | testli |
| R4 | "Bilinmiyor" iadeler mutabakatla çözülür, sonsuza dek kalmaz | İade askıda kalır | `IT/payments/refunds.test.ts` ("reconciliation settles or fails an unknown refund"), `payments.test.ts` ("reconciliation query uses the partial index") | testli |
| R5 | Bir iade en fazla bir kez ters kayıtla iptal edilir | Çift ters kayıt | `payments.test.ts` ("a refund is cancelled by a reversal entry only once") | testli |
| R6 | İade vergisi orantılı dağılır, parçaların toplamı tam tutar | Vergi raporu tutmaz | `packages/core/src/features/payments/refunds/allocateRefundTax.test.ts` | testli |

## Vergi, fiyat, kampanya

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| T1 | Hariç fiyatta vergi yarıya yukarı yuvarlanır, brüt = net + vergi; dahil fiyatta vergi = brüt − net | Kuruş kaybı | `packages/core/src/features/tax/calc/calc.test.ts` ("exclusive", "inclusive") | testli |
| T2 | Sipariş vergisi satır vergilerinin toplamıdır, yeniden yuvarlanmaz | Toplam ile satırlar tutmaz | `calc.test.ts` ("order tax is the sum of the lines") | testli |
| T3 | İndirim dağıtımı toplamı korur; artan kuruş belirli kuralla gider | Kayıp ya da fazla kuruş | `calc.test.ts` ("distributes proportionally", "remainder cents") | testli |
| T4 | Vergi oranı 0..10000 baz puan; bölge ve kategori var olmalı | Saçma vergi alınır | `packages/core/src/features/tax/setTaxRate.test.ts` | testli |
| PR1 | Fiyat sırası: sözleşme → geçerli indirim → taban; süresi dolan indirim atlanır | Yanlış ya da bayat fiyat | `packages/core/src/features/pricing/resolve/resolvePrice.test.ts` ("type priority", "an expired … sale is skipped") | testli |
| PR2 | Fiyat yoksa NO_PRICE, asla 0 | Ürün bedavaya satılır | `resolvePrice.test.ts` ("no price gives NO_PRICE (not 0)") | testli |
| PR3 | (kanal, para birimi) başına tek taban liste; bozuk geçerlilik aralığı reddedilir; taban silinemez | Belirsiz taban fiyat | `IT/pricing/pricing.test.ts` ("list: second base CONFLICT"), `packages/db/src/schema/pricing.test.ts` | testli |
| PR4 | Fiyat tamsayı ve ≥ 0; (liste, varyant, kademe) tekil | Eksi ya da çift fiyat | `packages/db/src/schema/pricing.test.ts` ("duplicate (list, variant, tier) rejected") | testli |
| PM1 | Kupon kullanım sınırı yarışta da aşılmaz | Gelir kaybı | `IT/checkout/race.test.ts` ("last coupon use"), `packages/core/src/features/promotions/reserve/usage.test.ts` | testli |
| PM2 | İndirim satırı eksiye düşürmez; birleşmeyen kampanya sonrakileri keser | Eksi toplam | `packages/core/src/features/promotions/evaluate/applyPromotions.test.ts` | testli |
| PM3 | Müşteri başı kullanım sınırı uygulanır | Kampanya istismarı | `usage.test.ts` ("per-customer limit") | testli |

## İdempotency, yetki, kanal

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| I1 | Aynı anahtar ve aktör aynı kayıtlı yanıtı döner; anahtar bir kez alınır | Tekrarda çift yazım | `packages/core/src/features/idempotency/queries/idempotency.test.ts`, `checkout.test.ts` ("same Idempotency-Key twice") | testli |
| I2 | Aynı anahtar farklı gövdeyle gelirse reddedilir (IDEMPOTENCY_MISMATCH) | Yanlış kayıtlı yanıt döner | `apps/api/src/shop/checkout/checkout.test.ts` ("same Idempotency-Key with a different body") | testli |
| A1 | Yönetici yetkisi sunucuda, kanal başına denetlenir; kanal `null` = tüm kanallar | Yetkisiz işlem | `packages/core/src/features/auth/permissions/permissions.test.ts`, `apps/api/src/admin/admin.test.ts` ("procedure without permission returns 403") | testli |
| A2 | Eski session_version ya da aktif olmayan yönetici aktör üretmez | Yetkisi alınan yönetici erişir | `packages/core/src/features/auth/setup/createFirstAdmin.test.ts` ("a suspended admin or a session with a stale version") | testli |
| A3 | Yöneticinin rolü, durumu ya da parolası değişince session_version artar | Eski oturum eski yetkiyle kalır | Yönetici düzenleme kodu henüz yok; eklenirken bu kural uygulanmalı | kod yok |
| A4 | Ticari grup değişimi yalnız o müşterinin session_version'ını artırır | Oturumda bayat grup fiyatı | `IT/customers/groups.test.ts` | testli |
| A5 | İlk kurulumda tek kazanan; sonra kurulum kilitlenir | İkinci süper yönetici ele geçirir | `createFirstAdmin.test.ts` ("race"), `packages/core/src/features/auth/setupGate.test.ts` | testli |
| CH1 | Bilinmeyen alan adı ya da başlık reddedilir; varsayılan kanala düşülmez | Kanallar arası veri/fiyat sızar | `packages/core/src/ctx/resolveChannel.test.ts` | testli |
| CH2 | Varsayılan kanal en az bir alan adı tutar; kanal yazımı beklenen sürümü ister | Mağazaya erişilemez | `packages/core/src/features/channels/queries/channelDomainWrites.test.ts`, `apps/api/src/admin/channels/channelWrites.test.ts` | testli |
| CH3 | Eşzamanlı ilk yönetici çağrıları tek kanal oluşturur | Çift varsayılan kanal | `apps/api/src/middleware/firstChannel.test.ts` | testli |

## Ajan ve katalog

| ID | Kural | Bozulursa | Koruyan test | Durum |
| --- | --- | --- | --- | --- |
| AG1 | Para ve yıkıcı araç çağrıları insan onayına kadar bekler; model kendini onaylayamaz | Ajan onaysız para hareket ettirir | `apps/api/src/admin/agent/approval.test.ts` ("parks destructive and money calls", "a following model message cannot approve"), `apps/api/src/features/agent/loop.test.ts` ("injected text in a product cannot delete") | testli |
| AG2 | Onaylanan çağrı bir kez çalışır; onaylayan kişi yetkiye kendisi sahip olmalı | Çift çalışma, yetki yükseltme | `approval.test.ts` ("runs an approved call once", "an approver without orders:write") | testli |
| AG3 | Ajanın oluşturduğu kayıt taslaktır; var olan ürünü yayınlaması reddedilir | Ajan canlıya yayınlar | `loop.test.ts` ("forces draft on create") | testli |
| AG4 | Oturum başına tek döngü; başka yöneticinin oturumuna erişilmez | Eşzamanlı ya da yabancı ajan yazımı | `packages/core/src/features/agent/agent.test.ts` ("one loop per session"), `approval.test.ts` ("refuses another admin's session") | testli |
| AG5 | Geri alma, ajan yazdıktan sonra değişen kaydı atlar | Geri alma insan düzenlemesini ezer | `apps/api/src/admin/agent/undo.test.ts` ("skips a record changed in between") | testli |
| K1 | Özel (private) facet'ler vitrine çıkmaz | Maliyet, tedarikçi gibi iç bilgi görünür | `IT/catalogIndex/reindex.test.ts` ("private facets never reach") | testli |
| K2 | Okuma modeli ürün başına atomik yeniden kurulur | Vitrin yarım ürün satırı gösterir | `IT/catalogIndex/reindex.test.ts` ("a failing write keeps the previous rows") | testli |
| B1 | Teklif/onay ve şirket kredi limiti sipariş öncesi uygulanır | Kredi üstü B2B sipariş | `packages/core/src/features/quotes`, `companies` yalnız `index.ts` | kod yok |

## Açıklar

Durumu **testli** olmayan satırlar, önem sırasıyla:

1. **A3**: yönetici düzenleme ekranı yazılırken session_version artışı ve testi aynı işte gelmeli.
2. **I2**, **C3**, **R4**: kod var, eksik test yazılmalı.
3. **M5**: fiyat alanı olmayan sözleşme bunu yapısal olarak korur; ayrıca bir test gerekmez.
4. **B1**: B2B aşamasıyla gelir.

## Bağımlılık sınırları

Feature'lar arası izinli bağımlılıklar `packages/core/src/features/dependencies.ts` dosyasında; `pnpm check:deps` (verify'ın parçası) bildirilmemiş içe aktarımı, yeni döngüyü ve tarayıcı paketlerinden (`packages/contract`, `packages/ui`, `apps/admin`) sunucu kodu ya da Node yerleşik modülü içe aktarımını reddeder.
