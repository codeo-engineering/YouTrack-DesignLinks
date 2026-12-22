# Design Links for Figma – özellik listesi

Sürüm 1.0.0. Sınırlar koddan alındı. Panel, görüntüleyici, All designs sekmesi ve eklenti İngilizce ve Türkçedir; ayarlar sayfası ve uygulamanın yazdığı yorumlar İngilizcedir.

## Kayıtta: Designs paneli

- Her bağlı tasarım için önizleme, ad, dosya, son değişiklik zamanı. Kişinin adı da görünür, ama yalnız Figma'nın yanıtından belli olduğunda: Figma yalnız dosyayı en son değiştiren kişiyi söyler.
- Figma Dev Mode durumu: **Ready for dev**, **Completed**. Son bakışınızdan sonra değişen tasarımda **Updated** (YouTrack Server 2025.3'te yoktur).
- Bağlanabilenler: tasarım dosyası, sayfa, bölüm, tek kare, prototip, FigJam, Slides ve Make bağlantıları. Kayıt başına en çok 30 tasarım.
- Panelden, açıklamadan ya da yorumdan bağlama. Metinden bağlama yalnız **Update Issue** izni olan kişilerin yazdığı bağlantılarda çalışır; herkesin okuyamadığı yorumlar atlanır.
- **Görüntüleyici:** yakınlaştırma, sürükleme, dosyanın ya da bölümün kareleri arasında gezme (en çok 200 kare).
- **Canlı görünüm:** Figma'nın canlı ekranını yorum olarak ekler.
- **Sync:** hemen günceller. Kendiliğinden 10 dakikada bir.
- **Remove:** tasarımı ve varsa Figma'daki kaydını siler. Figma yanıt vermezse 30 gün boyunca yeniden dener.

## Projede

- **All designs sekmesi:** bütün bağlı tasarımlar, arama, durum süzgeci. En son güncellenen 500 kayıt.
- **Design status alanı:** Linked, Ready for dev, Completed. Aramada, panolarda ve iş akışlarında kullanılır. Eksik değerleri proje yöneticisi tek düğmeyle ekler. Uygulama alanı yalnız durum değişince yazar; elle seçtiğiniz değer bir sonraki değişikliğe kadar kalır.
- **Otomasyon (kapalı gelir):** tasarım hazır olunca yorum ve komut; hazır olduktan sonra değişirse yorum.

## Figma'da

- **Kaydı Figma'da gösterme (kapalı gelir):** kayıt, Dev Mode'da tasarımın yanında görünür. Kısıtlı kayıtların özeti gönderilmez. Ayar kapatılınca uygulama yazdıklarını siler.
- **Issue Links for YouTrack eklentisi:** seçili katmanlardan kayıt oluşturma, var olan kayda bağlama, bağlı kayıtları görme. Parola ve anahtar istemez, ağ isteği göndermez.

## Güvenlik

- Figma anahtarı gizli ayardır; yalnız `api.figma.com` adresine gider, tarayıcıya hiç gelmez.
- Tek kareye verilen bağlantı yalnız o kareyi gösterir; dosyadaki diğer kareler açılamaz. Bunu sunucu denetler.
- Figma'dan ve adreslerden gelen adlar düz metindir; biçim, bağlantı ya da kod olarak çalışmaz.
- Bir dosyadaki hata ya da uzun süreli istek sınırı yalnız o dosyayı bekletir. Figma kısa süre için bütün istekleri sınırlarsa proje o süre kadar bekler.
- Eklenti, başkasının dosyaya yazdığı YouTrack adresini siz onaylamadan kullanmaz.

## Bilinen sınırlar

- YouTrack, uygulama panellerinde Figma'nın canlı ekranına izin vermez. Bu yüzden panelde resim, yorumda canlı görünüm vardır.
- Figma'nın anında haber verme özelliği (webhook) YouTrack uygulamalarına ulaşamaz. Yeni durum genellikle 40 dakika içinde gelir; **Sync** hemen getirir.
- Bir kaydı okuyabilen herkes önizlemeyi görür; Figma'daki yetkisi önemli değildir.
