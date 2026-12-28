# Citygate P111

Club Miracle mülk sahibi portalındaki (clubmiracle.asia/VM/Owner) verileri telefonda gösteren kişisel uygulama.

- Kullanıcı adı ve şifre uygulamada girilir; doğrudan Club Miracle'a gönderilir, başka sunucu yoktur.
- Performance sayfasından: bu ay ve sonraki ay dolu gece, doluluk, brüt kira, sana kalan net; yıllık aylık brüt kira, ortalama gecelik fiyat.
- Rezervasyon takvimi: ay görünümü, giriş/çıkış günleri, sahip kullanımı.
- P111 ekstre gelirleri: 2024 Haziran–Aralık, 2025 Ocak–Aralık ve 2026 Ocak–Temmuz kayıtlıdır. Eksik aylar uygulamadan girilir. 2024 ekstresinde temizlik aylık 1.500 ฿ olur ve stopaj yoktur. 2025 ve 2026’da temizlik gece başı 450 ฿, stopaj %15’tir.
- Ana sayfa sırası: üç ay özeti, takvim, yıl görünümü, yıl özeti, rapor, P111 ekstre gelirleri, rezervasyon geçmişi, ayarlar.
- Rapor: yıllar sütun, halka ve çizgi grafikle, aynı aylar renkli tabloyla karşılaştırılır. Tüm aylar alt alta sıralanır. 2026’da kazanç olmayan aylar boş kalır. Aralık 2026 bitmeden portalın şu anki neti yıldıza işaretlenerek rapora girer; ekstre gelince onun yerini alır. PDF raporu al aynı düzeni PDF yapar.
- Takvimde bulunduğun ay, sonraki ay ve ondan sonraki ay yan yana durur. Ay adının altında net, takvimin altında dolu gün, doluluk ve brüt kira yazar.
- Rezervasyon geçmişi aşağı açılır. Seçilen yılın değişiklikleri tablo olarak durur. Altta, değişikliği olan diğer yıllar tıklanır.
- Ayarlar’dan Türkçe, English veya ไทย seçilir. Gün içi kontrol açıksa telefon saatine göre 09:00, 14:00 ve 20:00’de rezervasyon bakılır. Yeni, silinen veya değişen rezervasyon olursa bildirim gelir. Uygulama kapalıysa bu saatlerde hatırlatma çıkar; kontrol uygulama açılınca yapılır. Yardım, destek ve sürüm ayarlardadır. Sürüme basınca her sürümde yapılanlar Türkçe, English veya ไทย açılır. Yardım dosyası `www/help.html` içindedir.

## Kurulum

**Android:** Sabit indirme adresi her sürümde aynıdır: `https://github.com/alid67-git/CityGate-House-Rent/releases/download/android-latest/CitygateP111.apk`

Uygulama açılınca bu adresteki sürümü kontrol eder. Yeni sürüm varsa APK’yı kendi indirir, yüzdeyi gösterir ve Android kurulum ekranını açar. İlk seferde telefon Citygate P111 için bilinmeyen kaynaklardan yüklemeye izin ister. 1.4.8’den önceki kurulum bu iç kurulumu henüz içermez; o sürüm bir kez Chrome’dan kurulmalıdır.

## Sürüm

Tek kaynak `package.json` içindeki `version` alanıdır. Biçim `X.Y.Z` olur.

- Kullanıcıya görünen değişikliklerde sürüm yükseltilir.
- Android güncellemesi MediaAtlas ile aynı düzendedir: sabit `android-latest` adresi, uygulama içi indirme, yüzde, sonra kurulum ekranı. Sürümlü `vX.Y.Z` yayını da durur.
- Android ve iOS aynı `vX.Y.Z` GitHub Release’ine çıkar.
- Release içinde `CitygateP111.apk`, `CitygateP111-X.Y.Z.apk`, iOS paketleri ve `version.json` durur.
- Uygulama kurulu sürümü `version.json` ile karşılaştırır. Kurulu sürüm daha eskiyse “Yeni sürümü yükle” der.
- Android `versionCode`, `X.Y.Z` değerinden üretilir: `X*10000 + Y*100 + Z`. Yeni sürüm eskisinin üstüne kurulabilsin diye bu sayı her sürümde artar.

**iPhone:** iOS derlemesi imzasızdır (`CitygateP111-unsigned.ipa`). Yüklemek için:
- Ücretsiz yol: bilgisayarda Sideloadly veya AltStore ile kendi Apple ID'nle imzalayıp yükle (7 günde bir yenilemek gerekir).
- Kalıcı yol: Apple Developer hesabı (yıllık 99 $) ile imzalayıp TestFlight'tan yükle.

## Derleme

GitHub Actions her `main` push'unda iki derleme yapar: `Android APK` ve `iOS (unsigned IPA)`. İkisi de `package.json` sürümüyle `vX.Y.Z` Release'ine yazılır. Aynı sürüm yeniden derlenirse aynı Release güncellenir. Yeni bir kullanıcı sürümü için önce `package.json` sürümü yükseltilir.

Android imzası için depo secret'ları: `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASS` (anahtar adı `citygate`). Secret yoksa geçici anahtarla imzalanır; o zaman güncellemeden önce eski uygulamayı silmek gerekir.

## Yapı

- `www/parse.js` portal HTML'ini ayrıştırır (Performance, Payouts, sahip takvimi, giriş formu).
- `www/ledger.js` P111 ekstre hesabı (temizlik, elektrik, su, %30, stopaj).
- `www/app.js` giriş, veri çekme, önbellek ve ekran.
- Native HTTP (CapacitorHttp) kullanıldığı için tarayıcı CORS kısıtı yoktur; tarayıcıda açılırsa giriş çalışmaz.
