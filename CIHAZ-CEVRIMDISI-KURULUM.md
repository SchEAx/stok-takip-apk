# Garage İstanbul — kayıtlı cihaz ve çevrimdışı çalışma

GarageFlow **16.34**, Ekran & Çerçeve **2.15.8**. Hazırlanma: 12 Aralık 2026.

Bu paket canlıya kurulmadı. Önce aşağıdaki VDS yamasını, ardından iki programın ön yüzünü mevcut projelerine yükleyin. Yeni Vercel projesi veya yeni adres oluşturmayın; cihazdaki kayıtlar mevcut uygulamanın adresine bağlıdır.

## Paketin içindekiler

- `GarageIstanbul-VDS-Cihaz-Oturumu-Cevrimdisi-v1.zip`: İki API için ortak kurucu.
- `GarageFlow-v16.34-Cihaz-Oturumu-Cevrimdisi.zip`: GarageFlow ön yüz dosyaları.
- `Ekran-Cerceve-v2.15.8-Cihaz-Oturumu-Cevrimdisi.zip`: Ekran & Çerçeve ön yüz dosyaları.
- `Teknik-Kaynak-ve-Testler.zip`: Değişiklik kaynakları, doğrulama araçları ve test sonuçları. Normal kurulum için kullanılması gerekmez.

## 1. VDS yamasını gönder ve kur

Ana paketi bilgisayarda açın. İçinden çıkan üç kurulum ZIP dosyasını tekrar açmadan tutabilirsiniz. VDS ZIP dosyasının bulunduğu klasörde PowerShell açın:

```powershell
scp ".\GarageIstanbul-VDS-Cihaz-Oturumu-Cevrimdisi-v1.zip" garageadmin@87.248.157.225:/tmp/
ssh garageadmin@87.248.157.225
```

Sunucuya giriş yaptıktan sonra:

```bash
python3 -m zipfile -e /tmp/GarageIstanbul-VDS-Cihaz-Oturumu-Cevrimdisi-v1.zip /tmp/
sudo bash /tmp/vds-device-offline-patch/KUR.sh
```

İstersen kurulumdan önce yalnızca uyumluluk kontrolü çalıştırabilirsin:

```bash
sudo bash /tmp/vds-device-offline-patch/KUR.sh --kontrol
```

Kurulum bitince `Kurulum tamamlandı` yazmalı. Yedek klasörünün yolu da gösterilir.

Kurucu, çalışan `garage-api-test` ve `ekran1-api` servislerini ve mevcut kaynak kodundaki bağlantı noktalarını doğrular. GarageFlow için çalışan servisin `.env.test` / `ENV_FILE` ayarını, Ekran için mevcut `.env` dosyasını kullanır. İki API'nin dosyalarını ve veritabanlarını yedekler. Yeni cihaz oturumu / işlem makbuzu tablolarını oluşturur; mevcut stoklara kurulum sırasında yazmaz. Servisleri yeniden başlatıp hazır olmalarını bekler. Kontrol başarısız olursa API dosyalarını geri alır. İşletme veritabanını otomatik eski yedeğe döndürmez; böylece arada yapılan stok işlemleri kaybolmaz. Mevcut şifreler ve `.env` anahtarları değiştirilmez.

## 2. İki ön yüzü kendi projelerine yükle

1. GarageFlow ZIP dosyasını aç. İçindeki dosya ve klasörleri mevcut GarageFlow GitHub / Vercel projesinin köküne, aynı adlara gelecek şekilde birleştir.
2. Ekran & Çerçeve ZIP dosyasını aç. Aynı işlemi kendi Ekran projesinde yap.
3. Projelerin mevcut diğer dosyalarını silme. Özellikle projedeki sunucu işlevleri, yapılandırma ve gizli değişkenler korunmalı.
4. İki dağıtım tamamlandığında uygulamaları kapatıp tekrar aç. Yeni görünüm gelmezse programın kendi `refresh.html` sayfasını açıp yenile. Bu işlem cihaz kopyasını veya bekleyenleri silmez.

Hub adreslerini veya mevcut PWA simgelerini değiştirmek gerekmez. Sürümler GarageFlow'da **16.34**, Ekran'da **2.15.8** olmalı.

## 3. Telefonu bir kez hazırla

İki programı da kendi simgesinden açıp **SchEAx** hesabınla çevrimiçi giriş yap. Kurulum geçişinde bir defalık yeniden giriş gerekebilir. Sağ altta **Cihaz Kopyası** düğmesi oluşur. Açıp `ürün ve kayıt arşivi cihazda hazır` mesajını ve son kopya tarihini kontrol et. Program açıkken kopya beş dakikada bir, normal işlemlerden sonra da kısa bir gecikmeyle güncellenir. Fotoğraflar ayrıca arka planda indirilir; önbelleğe alınabilen fotoğraflar bağlantı yokken de açılır.

Diğer kullanıcılar ve diğer Admin hesapları bu tam kopyayı indirmez veya açamaz. Başka telefon / bilgisayar / tarayıcıda önce giriş ve ilk indirme gerekir. Aynı IP'de olmak giriş hakkı vermez.

Kayıtlı cihazda günün belirli saatinde tekrar şifre sorulmaz. Kısa erişim oturumu arka planda yenilenir. Kendi isteğinle çıkış yaparsan, hesap pasifleşirse, şifre/PIN değişirse veya uygulama/tarayıcı verileri temizlenirse yeniden giriş gerekir.

## Bağlantı kesilince

**Cihaz Kopyası** ekranından ürünleri ara, konumlarını ve stoklarını gör. `Tüm kayıtlar` bölümünde son indirilen ürün, hareket, talep, rezerve ve diğer ilgili program kayıtlarını inceleyebilirsin. Bu paket KasaFlow'un çevrimdışı muhasebe işlemlerini kapsamaz.

- GarageFlow: stok girişi, rezerve, yeni ürün, ürün bilgisi düzenleme ve silme kuyruğu. Rezerve işlemi fiziksel stoku düşürmez; onaylanıp sunucuya ulaştıktan sonra mevcut **Rezerveler** ekranından satış tamamlanır / iptal edilir.
- Ekran & Çerçeve: seçili koli/rafta stok girişi ve çıkışı, soketli/soketsiz seçimi, yeni ürün, düzenleme ve silme kuyruğu.
- Yeni ürün önce sıfır stokla oluşturulur; ardından aynı cihaz kopyasında Giriş ile miktar eklenir.
- Ürün silme, stok ve rezerve sıfırken kullanılabilir. Geçmiş / bağlı kayıtları bulunan ürün silinmez. Bu kontroller onay sırasında sunucuda tekrar yapılır.

İşlem **Bu cihazda beklet** ile kaydedilir. Bu aşamada sunucuya gönderilmez. Uygulamayı kapatıp açınca bekleyenler korunur. Ürün fotoğrafı yükleme ve personel/yetki yönetimi çevrimiçi programda yapılır.

## Bağlantı gelince onayla

1. **Cihaz Kopyası → Bekleyenler → Sunucuyla karşılaştır** seç.
2. Değişecek ürünleri, sunucudaki güncel stok → yeni stok değerlerini ve düzenlenecek alanları incele. Kopya alındıktan sonra sunucuda değişen kayıtlar ayrıca belirtilir.
3. Kutucuğu işaretleyip **Onayla ve sunucuya gönder** düğmesine bas.

Bağlantının geri gelmesi tek başına işlem göndermez. Önizlemeden sonra sunucudaki ürün tekrar değişirse gönderim durur; yeniden karşılaştırman gerekir. Aynı işlem yanıt alınamadığı için tekrar gönderilirse ikinci kez uygulanmaz. İşlemler fark olarak uygulanır; telefondaki tüm eski stok tablosu sunucunun üstüne yazılmaz.

Bir onayda en fazla 100 bekleyen işlem gösterilir. Fazlası varsa kalanlar sonraki onay için cihazda kalır. Bekleyen listedeki bir işlemi `Vazgeç` ile kaldırabilirsin. Yeni ürün kaydından vazgeçerken ona ait sonraki bekleyen işlemler de birlikte kaldırılır.

## Kullanımla ilgili iki not

Cihaz kopyası son indirme anını gösterir; kesinti sırasında diğer cihazların yaptığı yeni işlemleri bilemez. İndirilmiş kayıt ve bekleyen işlemler cihazda şifreli tutulur. Bekleyenler varken uygulamayı kaldırma veya tarayıcı verilerini temizleme; bu verileri cihazdan silebilir. Bu özellik sunucunun düzenli yedeğinin yerini tutmaz.

Ekran'daki ürün/barkod aramaları ayrı arama formlarına alındı; giriş alanlarına doğru kullanıcı adı/şifre bilgileri verildi. Arama alanının giriş alanı sanılması düzeltildi. Telefon klavyesinin genel şifre yöneticisi kısayolunu tarayıcı/klavye yönetir; gerçek Android/iPhone denemesi bu ortamda yapılmadı.

## Doğrulama

88 test grubu geçti: cihaz oturumu, şifre değişikliği, yanlış cihaz, şifreli yerel kayıt, çevrimdışı yeniden açılış, çift gönderim, açık onay, stok çakışması, stok/hareket/makbuzun birlikte geri alınması, kurulum/geri alma ve mevcut iki programın konum/yetki/stok akışları.

Testler mevcut kaynak kodları, gerçek yeni istemci/sunucu modülleri, WebCrypto, DOM/IndexedDB benzetimleri ve yalıtılmış SQLite uyarlayıcılarıyla çalıştırıldı. Kurulum testlerinde PostgreSQL, systemd ve sağlık yanıtları benzetildi. Canlı VDS, gerçek PostgreSQL işletme verisi veya gerçek telefonda kurulum testi yapılmadı.
