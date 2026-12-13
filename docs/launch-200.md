# 200 kullanıcı için açılış kontrolü • 13 Aralık 2026

**Karar — toplu açılışı bekletin.** İncelenen sürüm `6b764e3`. Ana sayfa HTTP 200 döndü. Render sağlık yanıtında sürüm eşleşti ve MongoDB bağlantısı açıktı. Bu tekil kontroller kapasiteyi ölçmez. İki derleme, 257 backend ve 378 frontend testi ile 11 HTTP akış kontrolü geçti.

## Son yerel prova ve güvenlik değişiklikleri

**Toplu açılış için henüz onay yok.** Aşağıdaki ölçümler aynı bilgisayarda geçici veritabanıyla alındı. Her satır tek koşudur. Başarısız girişler süre hesabının dışındadır. Bağımsız panel dalgası beş koşuda da 200/200 tamamlandı.

| Parola işçisi | Giriş düzeni | Başarılı giriş | Giriş p95 | Giriş sonrası panel |
| --- | --- | --- | --- | --- |
| 2 | Bir saniyeye yayılmış | 200/200 | 5.452 ms | 200/200 |
| 2 | Aynı anda | 158/200 | 5.045 ms | 158/158 |
| 4 | Bir saniyeye yayılmış | 200/200 | 2.968 ms | 200/200 |
| 4 | Aynı anda | 155/200 | 2.673 ms | 155/155 |
| 4 | Aynı anda, bağımsız panelden önce | 129/200 | 2.431 ms | 129/129 |

Ani girişlerde bağlantı kurulurken `ECONNRESET` alındı. Deneme sırasının etkisini ve işletim sistemi bağlantı kuyruğunu ayrı bir istemci ile üretime eşdeğer ortamda inceleyin. Dört işçiyi yalnızca yeterli CPU ile deneyin. Bu seçenek `BCRYPT_CONCURRENCY=4` ve `UV_THREADPOOL_SIZE=6` gerektirir. Varsayılan değer bir işçidir.

```sh
cd backend
npm run smoke -- --chat
npm run smoke -- --capacity --four-workers --one-second
npm run smoke -- --capacity --four-workers
npm run smoke -- --capacity --four-workers --login-first
```

Sohbet kontrolü frontend dizininde kurulu Socket.IO istemcisini kullanır. İki test hesabı yerel API üzerinden kayıt, bağlantı ve parola doğrulaması, giriş, ilan, toplantı kabulü ve karşılıklı mesajlaşma adımlarından geçer. Bağlantı kodu test için oluşturulur. Gerçek e-posta teslimi, Turnstile ve mobil görünüm ayrıca sınanmalıdır.

**Dağıtım sırası.** API ve arayüzü aynı sürümden, önce API olacak şekilde arka arkaya dağıtın. Eski arayüz doğrulama parolasını göndermediği için geçiş sırasında açık sayfaları yenileyin. Yönetici paneli de artık kullanıcıya doğrulama bağlantısı gönderir. Önceden doğrulanmış hesaplara bu değişiklik geriye dönük uygulanmaz. Gizli ilan açıklamaları yazar ve yönetici dışında boş döner. Tarayıcıda yeni kayıt, tekrar kayıt, parola sıfırlama, gizli ilan ve iki ayrı hesapla mesajlaşmayı kontrol edin.

## Önceki hazırlık dalı sonuçları

İki derleme, 262 backend testi, 378 frontend testi ve 11 HTTP kontrolü geçti. İlk test turunda bir yorum yanıtı beklenen veriyi içermedi. Yanıt kodu için ayrı doğrulama eklendi. Son tam koşuda tekrarlanmadı, nedeni kesinleşmedi. İki dizinde de geliştirme paketleri dahil `npm audit` sıfır bulgu bildirdi. Bu sonuç yalnızca bağımlılık taramasını kapsar.

| İki işçiyle yerel ölçüm | Başarılı giriş | Giriş p95 | Bağımsız panel | Panel p95 |
| --- | --- | --- | --- | --- |
| 200 giriş yaklaşık 1 saniyede | 200/200 | 5.506 ms | 200/200 | 47 ms |
| 200 giriş beklemesiz | 169/200 | 5.605 ms | 200/200 | 66 ms |

Beklemesiz koşuda 31 bağlantı hatası kaydedildi. Örnek hata `ECONNRESET`. HTTP istekleri tek bilgisayardan gönderildi. Hataların nerede oluştuğu belirsiz. Girişten sonraki panel başarılı oturumların tamamında açıldı. Dört ilan çağrısı tek özete indi. Panel testi artık 1.400 yerine 800 istek gönderiyor. Parola işlemleri artık libuv işçi havuzunda çalışıyor. Eski bcrypt parolaları ve maliyet 10 korunuyor. Varsayılan bir işçi, iki işçi için üretim öncesi prova gerekiyor.

## Testi tekrarlama

```sh
cd backend
npm run smoke -- --capacity
npm run smoke -- --capacity --spread
npm run smoke -- --capacity --one-second --two-workers
npm run smoke -- --capacity --two-workers
```

Komutları ayrı çalıştırın. Üçüncü komut iki işçiyle 5 ms aralık kullanır. Başarısız işlem varsa komut hata koduyla çıkar. Node 22.17, geçici MongoDB replica set, tek API süreci, hız sınırları açık. Her koşuda önce 200 ayrı test oturumu yaklaşık bir saniyede paneli açar. Her açılış ilan özeti, toplantılar ve iki okunmamış sayacı için dört HTTP yanıtının tamamını gerektirir. Ardından aynı 200 doğrulanmış kullanıcı ilk komutta aynı anda, ikincide 150 ms arayla giriş yapar. Her başarılı girişten sonra panel tekrar açılır. p95 başarılı işlemlerin yüzde 95'inin tamamlandığı süreyi gösterir. Başarısız işlemler ayrıca değerlendirilmelidir.

Her kullanıcıya bir ilan verildi. Toplantılar ve mesajlar boş. Test istemcisi ve sunucu aynı makinede. Render CPU sınırı, Atlas gecikmesi, gerçek tarayıcı, Turnstile, e-posta, Socket.IO ve AI bu ölçümün dışında. Gerçek üretim kapasitesi için ayrı bir prova gerekir.

## İlk değerlendirme ve açılış öncelikleri

İlk üç madde ana daldaki durumu anlatır. Hazırlık dalında bağımlılıklar, parola kuyruğu ve panel sorguları güncellendi.

1. Üretim bağımlılıklarında iki dizinde de `npm audit --omit=dev` çalıştırıldı. Backend'de 2 kritik ve 1 yüksek (mongodb, mongoose, nodemailer), frontend'de 3 yüksek ve 1 orta (react-router, react-router-dom, ws, engine.io-client) bulgu var. Bunlar bağımlılık kayıtlarıdır. Kullanılan özelliklere göre etkilerini değerlendirin. Özellikle [MongoDB sürücüsü duyurusunu](https://github.com/advisories/GHSA-77w5-j825-v4qm) inceleyin. Ana sürüm değişikliklerini ayrı dalda test edin, otomatik zorunlu yükseltme uygulamayın. İki taramayı ve testleri tekrarlayın.
2. `backend/utils/passwordHash.ts` bcryptjs işlemlerini ana iş parçacığında sırayla yürütüyor. Kuyrukta 30 saniyeyi geçen isteğe 503 dönebiliyor. CPU ve olay döngüsü gecikmesini ölçün. Aynı parola maliyetini koruyarak sınırlı işçi havuzunu birden fazla çekirdekli test ortamında karşılaştırın. Tek başına CPU yükseltmek seri kuyruğu paralelleştirmez.
3. DashboardPage içindeki dört ilan isteğini son beş ilan ve durum sayılarını döndüren tek kullanıcı kapsamlı sorguda birleştirin. 200 açılışta 600 HTTP çağrısı azalır. Toplantıları sayfalayın. İki sayaç aynı anda 30 saniyede bir çalışırsa ortalama 13,3 istek/sn eklenir. Görünmeyen sekmelerde duraklatın ve yenilemeleri zamana yayın.
4. [Resend kuyruğunu yapılandırın](../DEPLOY.md#2-resend-mail). Eski seri gönderimde 199 aralık tek başına 119,4 saniye sürüyordu. Yeni kuyruk yerel provada 200 farklı alıcı için 200 isteği 26,23 saniyede tamamladı. Bu tek koşuda saniyede 8 istek hedefi ve 200 ms gecikmeli sahte sağlayıcı kullanıldı. Ölçüm, hazır kuyruğun işlenmesini kapsar. Gerçek kotayı ve üniversite adreslerine teslimatı ayrıca sınayın. Etkinlik öncesi doğrulamayı tamamlayın.
5. Render, Atlas ve Vercel panellerinden gerçek kaynakları, aynı bölgeye yakınlığı, bağlantı sayısını, alan adlarını ve üretim değişkenlerini doğrulayın. Demo hesaplarını, yönetici parolalarını, takipteki bildirim yedeği ve avatarların gerçek veri içerip içermediğini inceleyin. Yedekten ayrı ortama dönüşü deneyin. Son çalışan sürüme geri dönüşü prova edin.
6. Birden fazla API kopyasına geçilecekse Socket.IO için ortak adapter ve polling kullanılıyorsa oturum yönlendirmesi, ortak hız sınırı deposu ve tekil cron çalıştırma düzeni hazırlayın. [Socket.IO çoklu sunucu rehberi](https://socket.io/docs/v4/using-multiple-nodes/)

## Değişikliklerden önceki ölçümler (panel başına 7 istek)

| İşlem | Ani giriş koşusu | 30 saniyeye yayılmış giriş koşusu |
| --- | --- | --- |
| Bağımsız panel dalgası (her iki koşuda da 1 saniye) | 106/200, p95 968 ms | 116/200, p95 976 ms |
| Giriş | 200/200, p95 13.895 ms | 200/200, p95 78 ms |
| Girişten sonraki panel | 200/200, p95 308 ms | 200/200, p95 9 ms |

Bağımsız panel dalgasında 1.400 istek başlatıldı. EPIPE ve ECONNRESET örnekleri görüldü. İlk keşif denemelerinde panel dalgasından önce giriş başlatıldığında aynı anda 129/200, bir saniyeye yayılınca 115/200 giriş tamamlandı. Son testte girişler panel dalgasından sonra yapıldığı için bağlantıların yeniden kullanılması sonucu etkilemiş olabilir. Yerel istemci, işletim sistemi bağlantı kuyruğu ve sunucu etkisi ayrıştırılmadı. Üretimdeki hata oranı bu sonuçlardan çıkarılamaz.

**Önerilen kabul ölçütleri** — Üretimle aynı kaynaklarda ayrı bir test ortamında dışarıdan üç kez tekrarlayın. Hem yeni hem de açık bağlantılarda 200/200 giriş ve 200/200 panel, girişte 3 saniyenin ve panel API grubunda 2 saniyenin altında p95 hedefleyin. Ayrıca 200 oturumu Socket.IO, mesajlaşma, ilan araması ve bildirimlerle 30 dakika açık tutun. Hata oranını %1 altında tutun. İstemci bağlantı hatalarını, 429 ve 5xx sayılarını, CPU, bellek, olay döngüsü gecikmesi, bcrypt bekleme süresi ve Atlas bağlantı beklemelerini birlikte izleyin. Eşikler aşılırsa toplu daveti durdurun.
