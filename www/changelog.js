// What each app version changed, in Turkish, English, and Thai. Newest first.
(function (root) {
  const ENTRIES = [
    { version: '1.5.19', tr: 'Rezervasyon geçmişi takvimin altına alındı ve son kontrol saatini gösterir. Ayarlardan bölüm sırası değişir, bölüm gizlenebilir.', en: 'Booking history sits under the calendar and shows the last check time. Settings can reorder sections and hide them.', th: 'ประวัติการจองอยู่ใต้ปฏิทินและแสดงเวลาตรวจล่าสุด ตั้งค่าสามารถจัดลำดับส่วนและซ่อนส่วนได้' },
    { version: '1.5.18', tr: 'Takvim bir ay kayarken yeni ay yumuşakça girer. Ayların üzerinde kısa süre basılı tutmak yeter.', en: 'The calendar slides in one new month. A short hold on the months is enough.', th: 'ปฏิทินเลื่อนเข้ามาทีละเดือนอย่างนุ่มนวล กดค้างที่เดือนสั้น ๆ ก็พอ' },
    { version: '1.5.17', tr: 'Takvim aylarının üzerinde basılı tutup sağa veya sola sürükleyince aylar kayar.', en: 'Hold the calendar months, then drag left or right to move them.', th: 'กดค้างที่เดือนในปฏิทินแล้วลากซ้ายหรือขวาเพื่อเลื่อนเดือน' },
    { version: '1.5.16', tr: 'Giriş ve ana sayfada Citygate P111 başlığı yer adı ve gelir satırıyla gösterilir.', en: 'The sign-in and home screens show the Citygate P111 title with the place and income line.', th: 'หน้าเข้าสู่ระบบและหน้าหลักแสดงชื่อ Citygate P111 พร้อมสถานที่และบรรทัดรายได้' },
    { version: '1.5.15', tr: 'Sürüme basınca her sürümde yapılanlar açılır.', en: 'Tap the version to see what each version changed.', th: 'แตะเวอร์ชันเพื่อดูว่าแต่ละเวอร์ชันเปลี่ยนอะไร' },
    { version: '1.5.14', tr: 'Telefon saatine göre 09:00, 14:00 ve 20:00’de rezervasyon kontrol edilir. Yeni, silinen veya değişen rezervasyon bildirim gönderir. Uygulama kapalıysa hatırlatma çıkar; kontrol uygulama açılınca yapılır.', en: 'Bookings are checked at 09:00, 14:00, and 20:00 on the phone clock. A new, removed, or changed booking sends a notification. If the app is closed, a reminder appears and the check runs when the app opens.', th: 'ตรวจการจองเวลา 09:00, 14:00 และ 20:00 ตามนาฬิกาโทรศัพท์ การจองใหม่ ที่ถูกลบ หรือที่เปลี่ยนจะแจ้งเตือน หากแอปปิดอยู่จะมีข้อความเตือน และการตรวจจะทำเมื่อเปิดแอป' },
    { version: '1.5.13', tr: 'Yıl özetindeki tekrar not ve boş ödeme raporları bölümü kaldırıldı.', en: 'The repeated year-summary note and the empty payment reports section were removed.', th: 'นำหมายเหตุสรุปปีที่ซ้ำและส่วนรายงานการจ่ายเงินที่ว่างออก' },
    { version: '1.5.12', tr: 'Rezervasyon geçmişi yıl seçilen bir tablo olarak açılır.', en: 'Booking history opens as a table for the selected year.', th: 'ประวัติการจองเปิดเป็นตารางของปีที่เลือก' },
    { version: '1.5.11', tr: 'Aralık 2026 bitmeden portalın o anki neti yıldıza işaretlenerek rapora eklendi. Kazancı olmayan aylar boş kaldı.', en: 'While December 2026 is unfinished, the current portal net is added to the report with a star. Months with no earnings stay empty.', th: 'ขณะที่ธันวาคม 2026 ยังไม่จบ ยอดสุทธิจากพอร์ทัลตอนนี้ถูกเพิ่มในรายงานพร้อมดอกจัน เดือนที่ไม่มีรายได้ยังว่างอยู่' },
    { version: '1.5.10', tr: 'Ana sayfa sırası düzenlendi. Rapor renkli grafik ve tabloyla gösterilir.', en: 'The home screen order was arranged. The report uses colored charts and a table.', th: 'จัดลำดับหน้าหลักใหม่ รายงานแสดงด้วยกราฟและตารางสี' },
    { version: '1.5.9', tr: 'Ekstre raporu ve PDF indirme eklendi.', en: 'A statement report and PDF download were added.', th: 'เพิ่มรายงานใบแจ้งยอดและดาวน์โหลด PDF' },
    { version: '1.5.8', tr: '2025 Temmuz–Aralık P111 ekstreleri kaydedildi.', en: 'July–December 2025 P111 statements were saved.', th: 'บันทึกใบแจ้งยอด P111 กรกฎาคม–ธันวาคม 2025' },
    { version: '1.5.7', tr: '2024 ve 2025 P111 ekstre gelirleri eklendi.', en: '2024 and 2025 P111 statement income was added.', th: 'เพิ่มรายได้ใบแจ้งยอด P111 ปี 2024 และ 2025' },
    { version: '1.5.6', tr: 'Kayıtlı oturum yenilenemezse giriş düğmesi çıkar.', en: 'A sign-in button appears when the saved session cannot be renewed.', th: 'มีปุ่มเข้าสู่ระบบเมื่อต่ออายุเซสชันที่บันทึกไม่ได้' },
    { version: '1.5.5', tr: 'Uygulama simgesi sahil dairesi görseli oldu.', en: 'The app icon became the beach apartment artwork.', th: 'ไอคอนแอปเป็นภาพห้องชุดริมหาด' },
    { version: '1.5.4', tr: 'Telefon yedeğinin tarih satırı ana sayfadan kaldırıldı.', en: 'The phone backup date line was removed from the home screen.', th: 'นำบรรทัดวันที่ข้อมูลสำรองออกจากหน้าหลัก' },
    { version: '1.5.3', tr: 'Telefon yedeği son kayıt tarihiyle gösterildi.', en: 'The phone backup was labeled with its last saved date.', th: 'แสดงข้อมูลสำรองพร้อมวันที่บันทึกล่าสุด' },
    { version: '1.5.2', tr: 'Üstte üç ayın özeti gösterilir. Ay kartına ikinci kez basınca ayrıntı kapanır.', en: 'The top shows a three-month summary. A second tap closes a month card.', th: 'ด้านบนแสดงสรุปสามเดือน แตะการ์ดเดือนครั้งที่สองเพื่อปิดรายละเอียด' },
    { version: '1.5.1', tr: 'Yıl toplamları, gelecek aylar ve P111 ekstre etiketleri netleştirildi.', en: 'Year totals, upcoming months, and P111 statement labels were clarified.', th: 'ทำให้ยอดรวมปี เดือนถัดไป และป้ายใบแจ้งยอด P111 ชัดขึ้น' },
    { version: '1.5.0', tr: 'Üç takvim ayı, ayarlar ve Türkçe, English, ไทย seçimi eklendi.', en: 'Three calendar months, settings, and Turkish, English, and Thai were added.', th: 'เพิ่มปฏิทินสามเดือน การตั้งค่า และภาษาไทย อังกฤษ และตุรกี' },
    { version: '1.4.10', tr: 'Veriler telefonda yedeklenir ve internet yokken gösterilir.', en: 'Data is saved on the phone and shown when there is no internet.', th: 'บันทึกข้อมูลในโทรศัพท์และแสดงเมื่อไม่มีอินเทอร์เน็ต' },
    { version: '1.4.9', tr: 'Takvimde her dolu günün altında gecelik fiyat yazar.', en: 'Each booked calendar day shows the nightly price.', th: 'แต่ละวันที่จองในปฏิทินแสดงราคารายคืน' },
    { version: '1.4.8', tr: 'Yeni sürüm uygulama içinden indirilir ve Android kurulum ekranı açılır.', en: 'A new version downloads inside the app and opens the Android install screen.', th: 'เวอร์ชันใหม่ดาวน์โหลดในแอปและเปิดหน้าติดตั้ง Android' },
    { version: '1.4.7', tr: 'Fiyatı olan takvim günü dolu sayılır.', en: 'A calendar day with a price counts as booked.', th: 'วันในปฏิทินที่มีราคานับเป็นวันที่จอง' },
    { version: '1.4.6', tr: 'Rezervasyon durumu takvim tarih listesinden okunur.', en: 'Booking status is read from the calendar date list.', th: 'อ่านสถานะการจองจากรายการวันที่ในปฏิทิน' },
    { version: '1.4.5', tr: 'APK indirme Chrome’da açılır ve doğru villa kimliği kullanılır.', en: 'APK downloads open in Chrome, and the real villa id is used.', th: 'การดาวน์โหลด APK เปิดใน Chrome และใช้รหัสวิลล่าที่ถูกต้อง' },
    { version: '1.4.4', tr: 'Güncelle düğmesi Android kurulum ekranını açar.', en: 'The update button opens the Android installer.', th: 'ปุ่มอัปเดตเปิดหน้าติดตั้ง Android' },
    { version: '1.4.3', tr: 'Takvim ay olarak istenir ve ödeme tabloları okunur.', en: 'The calendar is requested by month, and payout tables are read.', th: 'ขอปฏิทินเป็นรายเดือนและอ่านตารางการจ่ายเงิน' },
    { version: '1.4.2', tr: 'Portal isteğine güvenlik anahtarı eklenir ve takvim verisi okunur.', en: 'The portal request sends the security token, and calendar data is read.', th: 'คำขอพอร์ทัลส่งรหัสความปลอดภัยและอ่านข้อมูลปฏิทิน' },
    { version: '1.4.1', tr: 'Android ve iOS aynı uygulama sürümüyle yayınlanır.', en: 'Android and iOS are published under the same app version.', th: 'เผยแพร่ Android และ iOS ด้วยเวอร์ชันแอปเดียวกัน' },
    { version: '1.4.0', tr: 'Yeni sürüm varsa yükleme uyarısı çıkar.', en: 'The app asks to install a newer version when one is available.', th: 'แอปแจ้งให้ติดตั้งเมื่อมีเวอร์ชันใหม่' },
    { version: '1.3.0', tr: 'Takvim isteğinin adresi düzeltildi.', en: 'The calendar request address was fixed.', th: 'แก้ที่อยู่คำขอปฏิทิน' },
    { version: '1.2.0', tr: 'Ekstre netleri eklendi. Takvim ay görünümü oldu. Ödeme raporları tablodan okundu.', en: 'Statement nets were added. The calendar became a month view. Payment reports were read from the table.', th: 'เพิ่มยอดสุทธิใบแจ้งยอด ปฏิทินเป็นมุมมองรายเดือน และอ่านรายงานการจ่ายเงินจากตาราง' },
    { version: '1.1.0', tr: 'Rezervasyon takvimi, PDF raporları, bildirimler ve tanı bilgisi eklendi.', en: 'The booking calendar, PDF reports, notifications, and diagnostics were added.', th: 'เพิ่มปฏิทินการจอง รายงาน PDF การแจ้งเตือน และข้อมูลวินิจฉัย' },
    { version: '1.0.0', tr: 'İlk sürüm: portal girişi, performans rakamları ve ödemeler.', en: 'First version: portal sign-in, performance figures, and payouts.', th: 'เวอร์ชันแรก: เข้าสู่พอร์ทัล ตัวเลขผลประกอบการ และการจ่ายเงิน' }
  ];

  function list(lang) {
    const key = lang === 'en' || lang === 'th' ? lang : 'tr';
    return ENTRIES.map(entry => ({ version: entry.version, text: entry[key] || entry.tr }));
  }

  const api = { ENTRIES, list };
  if (typeof module !== 'undefined') module.exports = api; else root.CHANGELOG = api;
})(this);
