# Kurulum ve kullanım

İki parça var:

| Parça | Dosya | Nereye kurulur |
| --- | --- | --- |
| **Design Links for Figma** (YouTrack uygulaması) | `design-links.zip` | YouTrack Cloud ya da YouTrack Server, 2026.2 ve sonrası |
| Aynı uygulama, eski sunucu için | `design-links-server-2025.zip` | Yalnız YouTrack Server 2025.3 |
| **Issue Links for YouTrack** (Figma eklentisi) | `issue-links-for-youtrack.zip` | Figma masaüstü uygulaması |

**Düğme adları** İngilizce arayüze göredir. YouTrack'iniz ya da Figma'nız Türkçeyse uygulamanın düğmeleri Türkçe görünür: **Add design** = Tasarım ekle, **Link** = Bağla, **Sync** = Eşitle, **Remove** = Kaldır, **Add live view as a comment** = Canlı görünümü yorum olarak ekle, **Add missing values** = Eksik değerleri ekle, **Create issue** = Kayıt oluştur, **Link to issue** = Kayda bağla.

**Önce izlemek isterseniz:** kurulum videosu `design-links-installation.mp4` (110 saniye), sessiz kısa hâli `installation.gif`. Adımların resimleri `step-01…step-11` dosyalarındadır. Özellikler ayrı videodadır: `design-links-features.mp4`.

Figma eklentisi tek başına çalışmaz; YouTrack uygulaması kurulu olmalıdır. YouTrack uygulaması ise eklenti olmadan da çalışır.

**Hangi ZIP?** YouTrack sürümünüzü görmek için tarayıcıda YouTrack adresinizin sonuna `/api/config?fields=version` ekleyip açın. 2026.2'den eskiyse `design-links.zip` yüklenmez. 2025.3 sunucu için ayrı paket vardır. Farkları: **Sync** ve tasarım bağlama, Figma yanıt verene kadar birkaç saniye sürer; **Updated** işareti yoktur; ayarların hazır değerleri gelmez; **All designs** sekmesi başka yerdedir; **Link to issue** sayfasına bağlantıyı siz yapıştırırsınız. Geri kalanı aynıdır. Sunucunuzu yükseltince `design-links.zip` dosyasını üzerine yükleyin; bağlı tasarımlar kalır.

## 1. YouTrack uygulamasını kurma (yönetici)

1. **Figma anahtarı alın.** Figma'da **Settings > Security > Personal access tokens** bölümünden bir anahtar oluşturun. İzinler: `file_content:read`, `file_metadata:read`, `file_dev_resources:read`, `file_dev_resources:write`, `current_user:read`.
   - Mümkünse ayrı bir Figma hesabı kullanın ve yalnız gerekli dosyaları onunla paylaşın. Bir kaydı okuyabilen herkes, bağlı tasarımın önizlemesini görür.
   - Hesabın Full ya da Dev koltuğu olmalı. View koltuğunda Figma dosya isteklerini ayda birkaç taneyle sınırlar.
   - Anahtar en geç 90 günde dolar. Dolunca panel bunu açıkça yazar; yenisini 3. adımdaki yere girersiniz.
2. **Uygulamayı yükleyin.** YouTrack'te **Administration > Apps** sayfasını açın, sağ üstte **Add app… > Upload ZIP file…** ile ZIP dosyasını seçin. ZIP'i açmayın. Uygulama Marketplace'te yayımlandıktan sonra aynı menüde **Browse JetBrains Marketplace…** ile de kurulur.
3. **Anahtarı girin.** **Administration > Apps** listesinde **Design Links for Figma**'yı açın, **Settings** sekmesinde **Figma access token** kutusuna yapıştırıp **Save**'e basın. Bir proje kendi anahtarını da kullanabilir.
   - **Yalnız YouTrack Server 2025.3:** bu sürüm ayarların hazır değerlerini doldurmaz. Aynı yerde **Link designs from descriptions and comments** kutusunu işaretleyin ve **Custom field for the design status** kutusuna `Design status` yazın.
4. **Projelere ekleyin.** **Projects** sekmesinde **Manage projects**'e basın, projeleri işaretleyip **Save**'e basın. Eklenmediği projelerde kayıtlara tasarım bağlanamaz.
5. **Kontrol edin.** Projenin **All designs** sekmesinde "Connected to Figma …" yazmalı. Yazmıyorsa aynı yerde nedeni yazar.
   - **YouTrack Server 2025.3'te** bu sekme projenin sayfasında, soldaki **Project Settings** listesinin en altındadır. Yönetici olmayanlar da görür; bağlantı bilgisi yalnız yöneticilere gösterilir.
6. **Durum alanı (isteğe bağlı).** Proje ayarlarında **Custom Fields > Add field to project …** ile adı `Design status`, türü `enum` olan tek değerli bir alan ekleyin. Sonra **All designs** sekmesinde **Add missing values** düğmesine basın: uygulama Linked, Ready for dev ve Completed değerlerini ekler. Bir kayıtta birden çok tasarım varsa alan, ilgilenilmesi gerekeni gösterir: biri hazırsa Ready for dev, yoksa biri tamamlandıysa Completed, yoksa Linked.
7. **Kaydı Figma'da gösterme (isteğe bağlı).** Ayarlarda **Show the issue in Figma** kapalı gelir. Açarsanız kaydın kimliği, özeti ve adresi Figma'ya gönderilir; Dev Mode'da tasarımın yanında görünür ve Figma eklentisi bağlı kayıtları listeleyebilir. Dosyayı açabilen herkes bunu görür. Görünürlüğü kısıtlı kayıtların özeti gönderilmez.

### Yalnız YouTrack Server için

| Konu | Yapılacak |
| --- | --- |
| Güvenlik duvarı | Sunucu `api.figma.com` adresine 443 numaralı porttan çıkabilmeli. Dışarıdan içeriye bir erişim gerekmez. |
| Proxy | Sunucu dışarıya proxy ile çıkıyorsa `conf/youtrack.jvmoptions` dosyasına `-Dhttps.proxyHost=…` ve `-Dhttps.proxyPort=…` ekleyip YouTrack'i yeniden başlatın. |
| Sertifika | Proxy, HTTPS trafiğini kendi sertifikasıyla açıyorsa bu sertifikayı **Administration > Server Settings > SSL Certificates** bölümünden yükleyin. |
| Base URL | YouTrack'in base URL ayarı, kullanıcıların tarayıcıda açtığı adres olmalı (varsa `/youtrack` gibi alt yolla). Kaydın Figma'daki bağlantısı bu adresten oluşur. `localhost` ise uygulama Figma'ya bağlantı yazmaz. |
| Önizlemeler | Resimleri kullanıcının tarayıcısı doğrudan Figma'dan yükler. İnternete kapalı bilgisayarlarda resimler görünmez, geri kalan her şey çalışır. |

Sunucu Figma'ya ulaşamıyorsa projenin **All designs** sekmesi nedenini yazar: adres, sertifika, zaman aşımı ya da proxy. Ayrıntı uygulamanın günlüğündedir.

## 2. YouTrack'te kullanım

- **Tasarım bağlama:** Figma'da bir kare ya da bölüm seçin, bulunduğunuz sayfa için hiçbir şey seçmeyin; sonra **Share > Copy link**. Bütün dosya için bağlantıdaki `?` işaretini ve sonrasını silin. Kaydın **Designs** panelinde **Add design**, yapıştır, **Link**. Tasarımın adı ve resmi birkaç saniye içinde gelir.
- **Yazarak bağlama:** Bağlantıyı açıklamaya ya da yoruma yazmanız yeter. Bunun için **Update Issue** izniniz olmalı; yalnız kayıt açabilen kişilerin yazdığı bağlantılar panele eklenmez. Yeni bir kaydın açıklamasındaki bağlantı, kayıt oluşturulduktan sonra açılınca panele gelir; taslakta görünmez.
- **Bakma:** Resme tıklayınca büyük pencere açılır. Tekerlek yakınlaştırır, sürükleyince kayar, soldaki liste dosyanın ya da bölümün karelerini gösterir.
- **Canlı görünüm:** Üç nokta menüsünden **Add live view as a comment**.
- **Güncelleme:** Uygulama 10 dakikada bir bakar. Hemen isterseniz **Sync**. Panel açıkken başka birinin eklediği tasarım yarım dakika içinde kendiliğinden görünür.
- **Bütün tasarımlar:** Projenin **All designs** sekmesi. Kayıtları aramak için `Design status: {Ready for dev}`.
- **Otomasyon:** Ayarlarda, tasarım hazır olunca yorum yazma ve komut çalıştırma (örneğin `State Open`).
- **Kaldırma:** Üç nokta menüsünden **Remove**. Figma'daki bağlantı da silinir; Figma o anda yanıt vermezse uygulama sonra yeniden dener.

## 3. Figma eklentisini kurma

1. `issue-links-for-youtrack.zip` dosyasını kalıcı bir klasöre açın.
2. Figma masaüstü uygulamasında bir tasarım dosyası açın: **Plugins > Development > Import new plugin from manifest…** ve klasördeki `manifest.json`.
3. Eklentiyi başlatın ve YouTrack'inizin herhangi bir sayfasının adresini yapıştırın. Örnekler: `https://firma.youtrack.cloud`, `https://firma.com/youtrack`, `http://youtrack.sirket.local:8080`.

Adres Figma dosyasında saklanır: aynı dosyada eklentiyi kullanan arkadaşlarınız yalnız onaylar. Başkasının dosyaya yazdığı bir adres, siz onaylamadan kullanılmaz.

**Kimler kullanabilir?** Bu yolla eklentiyi kullanacak herkesin masaüstü uygulamasına ve klasörün bir kopyasına ihtiyacı vardır. Figma, şirkete özel eklenti yayınlamayı yalnız Organization ve Enterprise planlarında sunar. Professional planda diğer seçenek, eklentiyi herkese açık olarak Figma Community'de yayınlamaktır; bunun için `issue-links-for-youtrack-public.zip` hazırdır. Bu sürümde Figma dosyanın adresini eklentiye vermez, eklenti her dosyada bir kez sorar.

### Kullanım

- **Create issue:** YouTrack'in yeni kayıt sayfası, katmanın adı ve bağlantısı doldurulmuş olarak açılır. Kaydı oluşturunca tasarım panele kendiliğinden eklenir (**Update Issue** izniniz varsa).
- **Link to issue:** YouTrack'te kayıt seçme sayfası açılır. YouTrack ilk kullanımda uygulamaya izin verip vermeyeceğinizi sorar; **Approve and don't ask again** derseniz bir daha sormaz. YouTrack Server 2025.3'te bu sayfa bağlantıyı kendisi alamaz; bağlantıyı yapıştırmanız gerekir.
- **Linked issues:** Seçili katmanın, çevresindeki karelerin ya da bütün sayfanın kayıtları listelenir. Bunun için YouTrack'te **Show the issue in Figma** açık olmalıdır.

Eklenti ağ isteği göndermez, parola ya da anahtar istemez. İşlemler, kullanıcının oturumunun açık olduğu tarayıcıda yapılır. Bu yüzden Cloud'da, Server'da, VPN arkasında ve düz `http` ile aynı çalışır; YouTrack'in CORS ayarını değiştirmeniz gerekmez.

## 4. Gerçek ortamda denenecekler

**Gerçek bir YouTrack Server 2025.3 üzerinde denendi** (Figma yerine deneme sunucusuyla): ZIP'i arayüzden yükleme, ayarlar, projelere ekleme, bağlantı kontrolü, durum alanı ve değerleri, elle ve yazarak bağlama, taslaktan kayıt açma, görüntüleyici, liste, arama, pano, hazır olunca yorum ve komut, kaydı Figma'ya yazma ve geri alma, yetkiler, açık ve koyu görünüm, Türkçe ve İngilizce.

**Henüz denenmedi, yayımlamadan önce siz deneyin:**

1. **Gerçek Figma.** Kendi anahtarınızla bir dosya bağlayın: ad, resim, son değişiklik ve durum gelmeli. Dev Mode'da bir kareyi "Ready for dev" yapın, **Sync**'e basın.
2. **YouTrack 2026.2 ve sonrası** (`design-links.zip`; Cloud da buna dahildir). Paket belgelere göre yazıldı ve taklit ortamda denendi. Bakılacaklar: **All designs** sekmesinin yeri, ayarların hazır değerleri, "Updated" işareti ve **Link to issue** sayfasının bağlantıyı kendisinin alması.
3. **Figma eklentisi**, Figma masaüstü uygulamasında: **Create issue**, **Link to issue** ve bağlı kayıtlar listesi.

## Figma's app for another issue tracker ile karşılaştırma

| Figma's app for another issue tracker | Bu uygulama |
| --- | --- |
| Kayıtta Designs bölümü, Sync, Remove | Var |
| Küçük resme tıklayınca kayıt içinde canlı Figma | Görüntüleyici (resim, yakınlaştırma, kareler) ve yorumda canlı Figma |
| "Design updated" ve "Ready for dev" | Var, ayrıca "Completed" |
| Webhook ile anında güncelleme | 10 dakikada bir; durum genellikle 40 dakika içinde; düzenleme yetkisi olan biri kaydı açınca (son bakıştan 2 dakika geçtiyse) ya da **Sync** ile hemen |
| Dev Mode'da kayıt bağlantısı | Var; **Show the issue in Figma** ayarını açınca |
| Panoda "design linked" simgesi, JQL | **Design status** alanı: panoda gösterilir, `Design status: {Ready for dev}` ile aranır |
| Otomasyon şablonları | Ayarlarda yorum ve komut; alan iş akışlarında da kullanılabilir |
| Figma eklentisi: kayıt oluşturma, bağlama, bağlı kayıtları görme | Var; oluşturma ve seçme YouTrack sekmesinde yapılır |
| Eklentide kaydın durumunu görme | Yok; kayıt tek tıkla YouTrack'te açılır |
| Self-hosted sunucu | Var (Figma'nın öbür eklentisi kendi sunucunuzda çalışmaz) |
| Açıklama ve yorumlardan otomatik bağlama | Var (öbür uygulamanın belgelerinde yok) |
| Projedeki tüm tasarımların listesi | Var (öbür uygulamanın belgelerinde yok) |
| FigJam widget'ı: yapışkan notlardan kayıt | Yok |
