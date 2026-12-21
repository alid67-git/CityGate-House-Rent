# Citygate P111

Club Miracle mülk sahibi portalındaki (clubmiracle.asia/VM/Owner) verileri telefonda gösteren kişisel uygulama.

- Kullanıcı adı ve şifre uygulamada girilir; doğrudan Club Miracle'a gönderilir, başka sunucu yoktur.
- Performance sayfasından: bu ay ve sonraki ay dolu gece, doluluk, brüt kira, sana kalan net; yıllık aylık brüt kira, ortalama gecelik fiyat.
- Rezervasyon takvimi: ay görünümü, giriş/çıkış günleri, sahip kullanımı.
- Rental Payouts sayfasından: aylık ödeme raporları ve PDF.
- P110 için 2026 ekstre gelirleri: Ocak–Temmuz dosyadan, sonraki aylar uygulamadan girilir.
- ₺ / $ karşılıkları için kur elle girilir.

## Kurulum

**Android:** Releases bölümünden en son `CitygateP111.apk` dosyasını telefona indir, aç, "bilinmeyen kaynaklardan yüklemeye izin ver" de. 1.4.0 ve sonrası uygulama açılınca GitHub’daki yeni sürümü kontrol eder ve “Yeni sürümü yükle” der. Bu denetim ilk kez 1.4.0 ile geldiği için o sürüm bir kez elle kurulmalıdır.

## Sürüm

Tek kaynak `package.json` içindeki `version` alanıdır. Biçim `X.Y.Z` olur.

- Kullanıcıya görünen değişikliklerde sürüm yükseltilir.
- Uygulama içi güncelleme APK’yı indirir ve Android kurulum ekranını açar. Bunun için pakette `REQUEST_INSTALL_PACKAGES` izni vardır. İlk seferde telefon Citygate P111 için bilinmeyen kaynaklardan yüklemeye izin ister.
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
- `www/ledger.js` P110 ekstre hesabı (temizlik, elektrik, su, %30, stopaj).
- `www/app.js` giriş, veri çekme, önbellek ve ekran.
- Native HTTP (CapacitorHttp) kullanıldığı için tarayıcı CORS kısıtı yoktur; tarayıcıda açılırsa giriş çalışmaz.
