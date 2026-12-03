# 10 Kasım Toplantısı Geri Bildirimleri — Tasarım

**Tarih:** 2026-12-03
**Kaynak:** [frontend/docs/Health Co-Creation Platform - 10 Kasim 2026 Toplanti Notlari.md](../../../frontend/docs/Health%20Co-Creation%20Platform%20-%2010%20Kasim%202026%20Toplanti%20Notlari.md)
**Durum:** Taslak, Berke'nin onayı bekleniyor

---

## Amaç ve neden

Platform, hocanın diğer projesinin webinar'ında duyurulacak. Ardından hoca platformu SBÜ'ye (Sağlık Bilimleri Üniversitesi, 50–60 hastane) gösterecek. Hoca 10 Kasım toplantısında platformu "şimdilik iyi" diye değerlendirdi ve duyurudan önce bir dizi düzeltme istedi. Bu doküman o istekleri, kodda bulunan gerçek durumu ve Berke ile alınan kararları bir araya getiriyor.

**Başarı ölçütü:** Hoca platformu SBÜ'ye gösterirken toplantıda işaret ettiği sorunlardan hiçbiriyle karşılaşmamalı. Sorunlu yerler şunlardı: navbar'ın kaybolması, landing'de çıkış yapılamaması, uydurma içerik, mühendislik kategorilerinin görünmemesi, kişinin kendi postlarını bulamaması ve meeting durumlarının geri alınamaması.

## Hedefler, hedef olmayanlar ve anti-hedefler

**Hedefler**
- Toplantıda kararı verilmiş bütün UI ve davranış değişikliklerini uygulamak.
- Kayıtta istenen URL'yi toplamak ve profilde göstermek.
- Kurum adlarını standart bir formata çekmek (ROR ile otomatik tamamlama).
- Çeviri maliyetini kontrol altına almak (DeepL ve çevirilerin saklanması).

**Hedef olmayanlar** (bu tur yapılmayacak)
- **Kullanıcı doğrulaması:** URL'nin otomatik ya da manuel kontrolü, admin onay kuyruğu. *Berke'nin kararı: sonraya bırakıldı.* URL yalnızca toplanacak ve gösterilecek.
- Yeni dil eklemek (Karar 6).
- Okul sunucusuna kurulum (Karar 7).
- Avrupa'daki bütün kurumları içeren kendi listemizi tutmak (Karar 5). Bunun yerine ROR kullanılacak.
- Reddedilen (declined) meeting'leri geri alma. Hoca bunu istemedi.
- Privacy policy metnini yeniden yazmak. Metin hocadan bekleniyor.
- SRS. Teslim tarihi geçti, bu planın kapsamında değil.

**Anti-hedefler** (teknik olarak çalışsa bile başarısızlık sayılır)
- Kaydı zorlaştırıp kişileri kayıt sırasında beklemeye almak. Kayıt sırasında hiçbir onay adımı olmayacak.
- Landing'de doğruluğu belli olmayan bir rakam ya da özellik vaadi bırakmak.
- Kayıt rol seçimi sayfasını değiştirmek ("Rol sayfasını hiç bozmayalım").
- Uygulamanın görsel kimliğini kaybetmek. Navbar yapısı klasikleşecek ama renkler, yuvarlak düğmeler ve yazı tipleri korunacak.
- Gizlenen landing bölümlerini kodtan silmek. Bölümler geri açılabilir kalmalı.

## Kısıtlar

- Hosting Render üzerinde. Starter paketi 512 MB RAM'e sahip, lokal model çalıştırmak bu yüzden mümkün değil.
- E-posta sağlayıcısında günlük 100 e-posta sınırı var.
- Arayüz 5 dilde: EN, TR, ES, NL, PT. Her yeni metin 5 çeviri dosyasının hepsine eklenmeli (`i18nParity.test.ts` bunu denetliyor).
- Domain adları postlarda olduğu gibi saklanıyor. Bir adı değiştirmek veri taşıması demek, bu yüzden eski adlar `LEGACY_DOMAIN_ALIASES`'e eklenir. Frontend ve backend'deki kopyalar senkron tutulmalı.
- LinkedIn sayfaları sunucudan okunamıyor, LinkedIn botları engelliyor. Bu kısıt, ileride yapılacak doğrulama işini etkiliyor.

## Kodda bulunan gerçek durum (toplantı notlarını düzelten bulgular)

| Toplantıdaki istek | Koddaki durum | Sonuç |
|---|---|---|
| "Partner found" geri alınamıyor | `reopenPost` ve post detayındaki Reopen butonu zaten var | **İş yok.** Hocaya gösterilecek. |
| Kendi postlarına dönme yolu yok | Liste `?mine=true` parametresini destekliyor, Dashboard'daki View all bunu kullanıyor | Filtre bu altyapının üstüne kurulacak |
| Held / cancelled geri alınamıyor | `completed` ve `cancelled` son durumlar, iptal edeni kaydeden bir alan yok | Backend'e yeni geçişler ve iki alan eklenecek |
| Expertise listesi eksik | `HEALTH_DOMAINS` 49 madde. `TECHNICAL_EXPERTISE` 24 madde ve yalnızca profil önerisinde kullanılıyor. Post'taki `expertiseRequired` virgülle ayrılmış serbest metin | Bkz. Grup 2 |
| Kayıtta URL | Profilde `institutionWebsite` ve `linkedinUrl` alanları zaten var | Yeni alan açılmayacak |
| Çeviri maliyeti | `aiController.translateText` her istekte Gemini'yi çağırıyor, önbellek yok | Bkz. Grup 3 |
| Navbar kayboluyor | İki ayrı menü var: `LandingPage.tsx` içindeki kendi menüsü ve `Navbar.tsx`. Landing menüsünde bildirim ve profil menüsü yok | Tek bileşende birleştirilecek |
| 1000+ / 30+ | `en.json`'da sabit metin | Gizlenecek |

---

## Yaklaşımlar

Üç yol düşünüldü:

- **A) Üç bağımsız grup, üç ayrı plan ve PR, sırası 1 → 2 → 3.** ← **Seçilen.**
- B) Önce grup 2. Kategoriler SBÜ tanıtımının önündeki engel olduğu için. Ancak bu yol hocanın listelerinin gelmesine bağlı.
- C) Hepsi tek plan ve tek PR. PR büyük olur ve bir kısmı dışarıdan girdi beklediği için ilerleme tıkanır.

**Neden A:** Hocanın en çok tepki verdiği görünür sorunlar ilk PR'da kapanıyor. Dışarıdan beklenen girdiler (listeler, DeepL anahtarı) için zaman kazanılıyor. Her PR küçük kalıyor ve kolay inceleniyor. **Ek kural:** Hocanın listeleri erken gelirse, grup 2'deki kategori birleştirmesi grup 1'in hemen arkasına alınır.

---

## Grup 1 — Görünür düzeltmeler (yalnızca frontend)

### 1.1 Birleşik navbar
- `LandingPage.tsx` içindeki menü ve `Navbar.tsx` **tek bileşende** birleşecek. Landing dahil her sayfa bu bileşeni kullanacak. Bu, landing'de çıkış yapamama ve "menünün ikiye düşmesi" sorunlarını çözüyor.
- **Yapı: klasik, tam genişlikte bir çubuk** (Berke'nin kararı). Logo solda, linkler logonun hemen yanında, ikonlar sağda.
- **Görsel dil korunacak** (Berke'nin kararı: "tasarımlarımız tamamen yok olmasın"):
  - Linklerin hover ve aktif durumunda yuvarlak hap vurgusu (`rounded-full`). Aktif sayfa `hai-plum` ile gösterilecek.
  - Sign in, Sign up ve Find projects düğmeleri bugünkü yuvarlak, gölgeli tasarımlarıyla kalacak. Yazı tipleri ve `LanguageToggle` olduğu gibi kalacak.
  - Landing'in en üstünde menü yarı saydam ve buzlu cam görünümünde olacak, sayfa kaydırılınca beyaz arka plana geçecek. Diğer sayfalarda menü hep beyaz olacak.
- **Link sırası:**
  ```
  Misafir:     [Logo]  How it works · Trust · About                 [Sign in] [Sign up] [Dil]
  Giriş yapmış:[Logo]  How it works · Trust · About | Dashboard · Find projects · Meetings (· Admin)   [✉][🔔][Avatar▾][Dil]
  ```
  About, Dashboard'dan önce geliyor (hocanın isteği). How it works ve Trust landing'deki bölümlere bağlanıyor (`/#how`, `/#trust`). Landing dışındaki bir sayfadan tıklanınca kullanıcı landing'e gider ve ilgili bölüme kaydırılır.
- Geniş masaüstünün altındaki ekranlarda bütün linkler hamburger menüye taşınacak. Kesme noktası builder'a bırakıldı, ama giriş yapmış görünümdeki 6–7 link dizüstü genişliğinde taşmamalı.
- **Request access** kaldırılacak. CTA'larda misafire "Sign up", giriş yapmış kullanıcıya "Find projects" gösterilecek.

### 1.2 Landing page
- **GDPR Native / Built for European Institutions** bölümü (`#trust` içindeki büyük başlıklar) kaldırılacak. Bu bölümün renk düzeni alttaki bölüme taşınacak. *Not:* `#trust` çapası navbar'daki Trust linki için korunmalı. Çapanın taşınacağı bölümü builder seçer.
- **Gizlenen bölümler:** Landing'de tek bir ayar nesnesi olacak:
  ```ts
  const LANDING_SECTIONS = { upcoming: false, stats: false } as const
  ```
  - `upcoming`: Upcoming features bölümü (Karar 9: silinmeyecek, gizlenecek).
  - `stats`: 30+ countries / 1000+ institutions / One shared language / Complete compliance satırının tamamı (Berke'nin kararı: tamamen silinmeyecek, pasife alınacak).
  - Kod ve çeviri anahtarları yerinde kalacak. Ayar `true` yapılınca bölüm geri gelir.
- **Structured collaboration:** "+" ile açılma hatası düzeltilecek. Kartların içeriği projenin brief'inden (`requirements/co-creation platform project brief-revised (3).docx`) taslak olarak yazılacak, **hoca onaylayacak**. Metin 5 dile çevrilecek.
  - **Sıralama (benim kararım):** PR 1, taslak metinlerle birleşir. Hoca düzeltme gönderirse yalnızca çeviri dosyaları güncellenir, PR hocayı beklemez.
  - **"Verified Accounts" kartı** (`landing.structured.institutionalVerification`) **şimdilik olduğu gibi kalacak** (Berke'nin kararı). Doğrulama bu tur yapılmadığı için bu kart, anti-hedeflerdeki "kanıtlanmamış vaat" kuralına bilinçli bir istisna. Doğrulama işi ele alınınca ya da hoca landing metnini gönderince bu kart yeniden değerlendirilecek.
- Harita (cross-border collaboration) bölümü olduğu gibi kalacak, hoca beğendi.
- Privacy policy ve diğer landing metinleri **hocadan bekleniyor**. Bu PR'da dokunulmayacak.

### 1.3 Adlandırmalar
- "Browse posts" yazan her yer **"Find projects"** olacak (navbar, dashboard, landing; 5 dilde).
- "Post an opportunity" yazan her yer **"Create a project post"** olacak (5 dilde).

### 1.4 Dashboard
- Sayfa başlıkları küçültülecek ve üstteki boşluk azaltılacak. **Kabul ölçütü:** 1366×768 dizüstü çözünürlüğünde dashboard, footer dahil kaydırmadan görünmeli. Bu ölçüt sağlanamıyorsa en azından Recent posts listesinde 2,5'ten fazla post görünmeli.
- "View all" ve "View full directory" geçişi kaldırılacak. Dashboard'daki View all linki `/posts?by=me` adresine gidecek (bkz. 1.5).

### 1.5 Post listesi filtreleri
- **Posted by** filtresinin seçenekleri şu sırada olacak: **Myself (My posts) · Anyone · Engineer · Clinician**. `Myself` için URL `by=me` olacak ve mevcut `mine=true` isteğine eşlenecek. Eski `?mine=true` linkleri çalışmaya devam etmeli.
- Posted by filtresi listenin **en üstüne, Domain'in üstüne** taşınacak.
- `mine` modundaki ayrı başlık ve "View full directory" geçişi kaldırılacak. Kişinin kendi postları artık yalnızca filtreyle görüntülenecek.
- **Status varsayılanı "All statuses"** olacak. Şu an boş status, `open` (active + meeting_scheduled) anlamına geliyor.
- **İncelenecek konu:** Toplantıdan sonra Ahmet admin hesabıyla baktığında Open seçiliyken hiçbir post görünmüyordu, All seçilince 36 post görünüyordu. Bunun nedeni postların süresinin dolması mı (expiry), yoksa bir hata mı, belirlenecek. Hata çıkarsa aynı PR'da düzeltilecek.

---

## Grup 2 — Kayıt ve kategoriler

### 2.1 Kayıtta URL alanı
- Kayıt akışının Institution adımındaki forma, Institution alanının hemen arkasına **"Web page URL (LinkedIn or institution page)"** alanı eklenecek. Rol seçimi sayfasına dokunulmayacak (Karar 2).
- Alan **zorunlu** olacak ve mühendis ile sağlıkçı arasında fark olmayacak (Karar 3). Geçerli bir `http(s)` URL'si olmalı.
- **Saklama** (builder'ın kararı değil, bu dokümanın kararı): Yeni bir alan açılmayacak. Adresin alan adı `linkedin.com` ise değer `linkedinUrl`'e, değilse `institutionWebsite`'a yazılacak.
- Zorunluluk yalnızca **yeni kayıtlar** için geçerli. Mevcut kullanıcılardan URL istenmeyecek.
- `.edu` şartı olmayacak (Karar 1).
- Backend'in kayıt endpoint'i bu alanı kabul edecek ve doğrulayacak. Yalnızca frontend'de zorunlu tutmak yetmez.

### 2.2 URL'nin profilde gösterilmesi
- Kendi profil sayfasında ve herkese açık profil sayfasında, **About bölümünün altında** "Web page" ve "LinkedIn" linkleri gösterilecek (hangisi doluysa). Kurum sayfası önce gelecek (hocanın önceliği).
- Profil düzenleme ekranında bu alanlar zaten var. Birden fazla web sitesi eklenmeyecek (Karar 4).

### 2.3 Kurum için otomatik tamamlama (ROR)
- **Kaynak:** ROR (Research Organization Registry) API'si. Ücretsiz ve açık bir kayıt; üniversiteleri, araştırma kurumlarını ve hastanelerin bir kısmını içeriyor.
- **Mimari:** Frontend ROR'u doğrudan çağırmayacak. Backend'e `GET /api/institutions/search?q=` adında bir proxy eklenecek. Proxy şunları yapacak:
  - Sorgu en az 2 karakter olduğunda çalışacak. Frontend isteği debounce ile gönderecek (`useDebouncedValue` hook'u zaten var).
  - Sonuçları bellekte önbelleğe alacak (süre builder'a bırakıldı, 24 saat öneriliyor).
  - ROR'a ulaşılamazsa boş liste dönecek. **Kayıt hiçbir zaman ROR'a bağımlı olmayacak.**
  - Her sonuç için ad, ülke ve web sitesini döndürecek.
  - `ROR_CLIENT_ID` ortam değişkeni tanımlıysa bu kimliği ROR'a gönderecek. Tanımlı değilse kimliksiz çalışacak (sınırlar daha sıkı).
- **Arayüz:** Kayıttaki Institution alanı ve profil düzenlemedeki institution alanı, yazarken öneri gösteren bir alan olacak. Kullanıcı listeden seçebilir **ya da listede olmayan bir adı serbestçe yazabilir**. Küçük hastaneler ROR'da genellikle yok, bu yüzden serbest yazma şart. Mevcut `SearchableSelect` veya `FilterCombobox` bileşeni yeniden kullanılabilir.
- ROR'dan seçilen kurumun kimliği (ROR ID) saklanacak mı? **Builder'a bırakıldı.** İleride yapılacak doğrulama için faydalı olur, ama bu tur zorunlu değil.

### 2.4 Kategoriler: Domain ve Expertise
**Karar** (Berke onayladı): Kategoriler role göre ayrılmayacak. İki liste iki ayrı alana gidecek:

| Alan | Liste | Kural |
|---|---|---|
| **Domain** (zorunlu, 1–3 seçim) | Klinik liste: mevcut `HEALTH_DOMAINS` + hocanın 49 maddelik listesinden eksik olanlar | Herkes aynı listeyi görür |
| **Expertise required** | Mühendislik listesi: `TECHNICAL_EXPERTISE` (24) + hocanın 17 maddelik listesi, birleştirilmiş | Yazarken öneri çıkar, listede olmayan değer "ekle" ile girilir |

- **Girdi bekleniyor:** Hocanın iki listesi repoda yok, Berke iletecek. Liste gelene kadar diğer işler ilerler, birleştirme adımı sonra yapılır.
- Birleştirme sırasında aynı anlama gelen maddeler tekilleştirilecek. Bir domain adı değişirse eski ad `LEGACY_DOMAIN_ALIASES`'e eklenecek (frontend ve backend'de).
- **Expertise required artık isteğe bağlı** (Berke onayladı; hoca bu alanı "esnek bir ek alan" diye tarif etti). Zorunluluk hem formdan (`PostFormFields.tsx`) hem backend'deki "All post fields are required" kontrolünden kaldırılacak. Domain zorunlu kalacak. Expertise boş olan postlar eşleştirme ve aramada hata vermemeli, yalnızca o sinyal eksik kalır.
- **Expertise required arayüzü:** Serbest metin kutusu, etiket (chip) kutusuna dönüşecek.
  - Yazarken mühendislik listesinden öneriler çıkacak. Listede olmayan bir değer "+ Ekle «...»" ile etiket olarak eklenebilecek.
  - **"Ekle" ile girilen değer yalnızca o post'a kaydedilecek**, ortak listeye girmeyecek (doğrulama olmadığı için ortak liste trollere açık kalırdı).
  - **Saklama değişmeyecek:** Değer `expertiseRequired` alanında virgülle ayrılmış metin olarak kalacak. Böylece veri taşıması gerekmiyor ve eski postlar etiket olarak açılıyor.
  - AI assist'in `suggestedExpertise` dizisi doğrudan etiket olarak doldurulmaya devam edecek.
- **Mühendislerin kendi kategorilerini görmesi:** Post listesine Expertise'e göre bir filtre eklenip eklenmeyeceği **builder'a bırakıldı**. Eklenirse mühendislik listesini kullanmalı. Asgari koşul: mühendislik kategorileri post oluşturma formunda ve post detayında görünür olmalı.

---

## Grup 3 — Davranış değişiklikleri

### 3.1 "Held" işaretini geri alma
- Yeni geçiş: `completed → confirmed`. Bunu katılımcılardan herhangi biri yapabilir (Held işaretini koyabilenle aynı yetki).
- Zaman sınırı yok. Rozetler her seferinde baştan hesaplandığı için işareti açıp kapatarak rozet kazanılamaz.
- Geri alındıktan sonra iki katılımcının rozetleri yeniden hesaplanacak (`recalculateBadges`), post durumu yeniden hesaplanacak (`recomputePostStatus`) ve karşı tarafa bildirim gidecek. Yeni bildirim tipi 5 dile çevrilecek.
- Meeting için üretilmiş bir yapay zekâ özeti varsa silinmeyecek. Meeting yeniden "Held" yapılınca özet tekrar görünecek.
- Arayüzde Held olarak işaretlenmiş meeting'de "Undo / Mark as not held" eylemi olacak, onay penceresiyle birlikte.

### 3.2 İptali geri alma
**Karar** (Berke: A seçeneği): **Yalnızca iptal eden kişi** geri alabilir ve meeting iptalden önceki durumuna döner.
- `Meeting` şemasına iki yeni alan eklenecek: `cancelledBy` (ObjectId) ve `statusBeforeCancel` (MeetingStatus). İkisi de `cancelMeeting` içinde doldurulacak.
- Geri dönülecek durum şöyle belirlenecek:
  - `statusBeforeCancel` = `confirmed` ise ve onaylanmış saat hâlâ gelecekteyse → `confirmed`.
  - `statusBeforeCancel` = `confirmed` ise ama saat geçmişse → `time_proposed` olur, onaylanmış saat silinir ve talep eden yeni saat önerir.
  - Diğer durumlar (`pending`, `time_proposed`) → aynı duruma döner.
- **Geri alınamayan durumlar** (her biri backend'de kontrol edilecek, arayüzde eylem gösterilmeyecek):
  - **Otomatik iptaller:** Post "Partner found" olduğu için `markPartnerFound` içinde iptal edilen talepler **hiçbir zaman** geri alınamaz, post sonradan yeniden açılsa bile. `reopenPost` bu talepleri bilerek kapalı bırakıyor ve bu davranış korunacak. Bu iptallerde `cancelledBy` boş kalır.
  - **Kapanmış post:** Post şu an `partner_found`, `expired` ya da `draft` durumundaysa, elle yapılmış bir iptal de geri alınamaz.
  - **Yeni talep:** Talep eden kişinin aynı post için zaten canlı bir talebi varsa (`meetingService.ts`'teki "kişi başına post başına tek canlı talep" kuralı), eski iptal geri alınamaz.
  - **Eski kayıtlar:** `cancelledBy` alanı olmayan eski iptaller geri alınamaz. Kimin iptal ettiğini bilmiyoruz ve A seçeneği bunu gerektiriyor.
- Geri alındıktan sonra post durumu yeniden hesaplanacak ve karşı tarafa bildirim gidecek (yeni tip, 5 dilde).

### 3.3 Çeviri: DeepL ve saklanan çeviriler
**Karar** (Berke: B seçeneği): DeepL API Free kullanılacak, çeviriler saklanacak, Gemini yedek olarak kalacak.
- **Saklama:** Çeviriler `(kaynak metnin hash'i, hedef dil)` anahtarıyla bir Mongo koleksiyonunda tutulacak. Hash kullanıldığı için post düzenlenince eski çeviri kendiliğinden geçersiz olur, ayrıca silme mantığı gerekmez. Saklanan çevirinin ömrü (TTL) builder'a bırakıldı.
- **Sıralama:** Önce saklanan çeviri → yoksa DeepL (`DEEPL_API_KEY` tanımlıysa) → DeepL hata verirse ya da kota dolarsa (HTTP 456) Gemini → sonuç saklanır.
- `DEEPL_API_KEY` tanımlı değilse sistem bugünkü gibi Gemini ile çalışır. Yani bu iş anahtarı beklemeden birleştirilebilir.
- **Gizlilik ayrımı** (Berke onayladı): DeepL API Free, gönderilen metnin silineceğini garanti etmiyor. Bu yüzden **yalnızca post içerikleri** (başlık ve açıklama; platformdaki herkese açık) DeepL'e gidecek. **Meeting taleplerindeki özel mesajlar** (`MeetingCard.tsx`) bugünkü gibi yalnızca Gemini ile çevrilecek. Çeviri isteği, metnin hangi türden geldiğini (post ya da mesaj) belirten bir alan taşıyacak. Backend yönlendirmeyi bu alana göre yapacak, bilinmeyen tür gelirse güvenli taraf olan Gemini'yi seçecek.
- Desteklenen diller değişmeyecek (EN, TR, ES, NL, PT). Portekizce için DeepL'de **Avrupa Portekizcesi (PT-PT)** kullanılacak, çünkü platform Avrupa odaklı.
- Frontend'deki `TranslateButton`'ın kullanıcıya görünen davranışı değişmeyecek. Yalnızca isteğe metnin türünü belirten alan eklenecek.

---

## Kod dışındaki işler (kontrol listesi)

| İş | Sorumlu |
|---|---|
| Render Starter paketine geçmek (ayda 7 dolar, hoca onayladı) | Ahmet / Berke |
| Render dışında ek hosting gerekip gerekmediğine bakmak | Ahmet |
| E-posta gönderimini takip etmek; günlük 100 sınırına yaklaşılırsa 20 dolarlık pakete geçmek | Ahmet |
| DeepL API Free hesabını açmak ve anahtarı Render ortam değişkenlerine eklemek | Berke / hoca |
| ROR istemci kimliğini (client ID) almak ve Render ortam değişkenlerine eklemek. Ücretsiz, form doldurarak alınıyor. Kimlik yoksa istekler sıkı sınırlanıyor; kod kimlik olmadan da çalışır ama yoğun anlarda öneriler kesilebilir. | Berke |
| Hocanın 49 + 17 maddelik listelerini iletmek | Berke |
| Hocaya Structured collaboration taslak metnini onaya göndermek | Berke |
| Privacy policy ve landing metinlerini hocadan istemek | Berke |
| Kullanılabilirlik testindeki CSV hata listesini yeniden gözden geçirmek ("kaydettim ama görünmedi" türü sorunlar) | Berke / Ahmet |
| Hocaya "Partner found → Reopen" özelliğinin zaten var olduğunu göstermek | Berke |
| **Doğrulama araştırma notu:** GitHub öğrenci doğrulaması modeli, kurum sayfasında ad eşleştirme, e-posta alan adı ile kurum sitesini karşılaştırma, LinkedIn kısıtı. Bu tur geliştirme yapılmayacak. | Berke |

## Builder'a bırakılanlar
- Navbar'ın hamburger menüye geçtiği kesme noktası ve mobil menünün düzeni.
- `#trust` çapasının GDPR bölümü kaldırıldıktan sonra taşınacağı bölüm.
- ROR önbelleğinin süresi ve ROR ID'nin saklanıp saklanmayacağı.
- Çeviri önbelleğinin TTL'si.
- Post listesine Expertise filtresi eklenip eklenmeyeceği.
- Testlerin ayrıntısı. Her grupta mevcut test dosyaları güncellenmeli (`Navbar.test.tsx`, `PostListPage.test.tsx`, `RegisterPage.test.tsx`, `MeetingsPage.test.tsx`, `TranslateButton.test.tsx`, backend `meetings.test.ts` vb.). Yeni backend geçişleri için test eklenmeli.
