# GarageFlow v16.30 — İşlem aramasında model / yıl ayrımı

İşlem → Model / Ürün Ara alanında yalnızca ürün markası, kategori, araç markası, model ve tip aranır. Ayrı yıl alanı, yılı da içeren birleşik ürün adı, raf ve not metni aramaya katılmaz.

Örnek: **2008 paspas**, Peugeot **2008** paspasını bulur. Modeli 308 / Clio olup yalnızca model yılı 2008 olan paspasları getirmez. Kelimeler farklı ana alanlarda bulunabilir; hepsinin eşleşmesi gerekir. Türkçe karakter esnekliği korunur.

Yıl bilgileri kartlarda gösterilmeye devam eder. Tam barkodla arama ve kamera barkod akışı sürer. Diğer sekmelerin genel araması mevcut kapsamıyla çalışır.

## Yükleme sırası

1. Önce **GarageFlow-VDS-Islem-Arama-v1.zip** dosyasını VDS'ye kurun.
2. Bu arşivdeki `stok-takip-apk-main` klasörünün içindeki dosyaları mevcut GarageFlow GitHub / Vercel projenizdeki dosyaların üzerine yükleyin.
3. Yayın tamamlanınca uygulamayı yenileyin. Sürüm dosyaları, script adresleri ve PWA önbelleği birlikte **16.30** olarak güncellendi.

VDS kurulumu:

```bash
python3 -m zipfile -e /tmp/GarageFlow-VDS-Islem-Arama-v1.zip /tmp/
sudo bash /tmp/vds-operation-search-patch/KUR.sh
```

Ön yüz yeni, VDS eskiyse İşlem aramasında gerekli VDS güncellemesi belirtilir; eski geniş sorgunun sonuç limitine takılıp yanlış liste gösterilmez.

Konum / rezervasyon / fiyat özellikleri korunur. Kurucu stok, fiyat, yıl veya rezervasyon verilerini değiştirmez. Tam proje arşivindeki mevcut Android kaynakları / APK dosyaları yeniden derlenmemiştir; bu güncelleme VDS API ve web / PWA içindir.
