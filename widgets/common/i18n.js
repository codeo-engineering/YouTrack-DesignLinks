/*
 * Copyright 2026 Codeo
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
/** Texts of the widgets in the language of YouTrack: English or Turkish. */
const TEXTS = {
  en: {
    one: '1 design', many: '{n} designs', noDesigns: 'No designs yet', add: 'Add design', sync: 'Sync', syncing: 'Syncing…', loading: 'Loading designs…',
    linkLabel: 'Figma link, or several at once', linkHint: 'https://www.figma.com/design/…', linkIt: 'Link', cancel: 'Cancel', close: 'Close',
    checking: 'Asking Figma…', retry: 'Try again', preview: 'Preview {title}', open: 'Open in Figma', more: 'More actions for {title}',
    inspect: 'Inspect in Figma', inspectTip: 'Open in the Dev Mode of Figma', prototype: 'Open as prototype',
    live: 'Add live view as a comment', liveDone: 'The live view was added as a comment.', livePrototype: 'Add prototype as a comment', copy: 'Copy link', copied: 'Link copied.',
    remove: 'Remove', removeAsk: 'Remove this design from the issue?', ready: 'Ready for dev', completed: 'Completed',
    updated: 'Updated', updatedTip: 'Changed in Figma since you last looked at this issue', changedBy: '{time} by {name}',
    pending: 'Waiting for the next sync', leftInFigma: 'Figma still shows this issue in the Dev resources of {n} designs. The app will delete these entries later.',
    err_url: 'This is not a link to a Figma design. Copy it in Figma with Share > Copy link.',
    notYetText: 'Create the issue first, then add designs here. Figma links in the description are added automatically.', notYetLater: 'Create the issue first, then add designs here.', err_draft: 'Create the issue first, then add designs.',
    known: 'This design is linked already.', err_full: 'An issue can have up to 30 designs.',
    linkedNow: 'Linked: {n}.', linkedBefore: 'Linked already: {n}.', linkedNot: 'Left out: {n}, because an issue can have up to 30 designs.',
    addNote: 'Add a note', editNote: 'Edit the note', noteLabel: 'Note about this design', keepNote: 'Save note', toFront: 'Move to the front',
    largePreviews: 'Large previews', smallPreviews: 'Small previews', branch: 'Branch', branchTip: 'This design is in a branch of the file',
    err_noToken: 'The app has no Figma access token yet. An administrator enters it in the settings of the app.',
    err_token: 'Figma refused the access token of the app: it expired, was revoked or lacks a scope. An administrator can renew it in the settings of the app.',
    err_notFound: 'Figma cannot find this design. It was deleted, or the Figma account of the app cannot open it.',
    err_forbidden: 'The Figma account of the app has no access to this file. Share the file with it, then try again.',
    err_rate: 'Figma limits the number of requests. The app continues {time}.', err_network: 'Figma cannot be reached right now.', err_noDownload: 'Your browser could not load the picture from Figma.',
    err_figma: 'Figma answered with an error. Try again later.', err_gone: 'This design is no longer linked. Reload the issue.',
    err_unknown: 'Something went wrong. Reload the page and try again.', err_noRights: 'You need the permission Update Project for this.',
    err_mayNot: 'You do not have the permission for this anymore. Reload the page.',
    err_guest: 'Sign in to see more than the preview.', err_workflow: 'A workflow of this project did not allow it: {text}',
    badNotFound: 'Not found in Figma', badForbidden: 'No access',
    frames: 'Frames', framesMore: 'The first {n} of {total} frames', zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Fit', fitWidth: 'Fill the width', fullSize: 'Show at 100%',
    noPicture: 'Figma has no picture of this design.', loadingPicture: 'Loading the picture…', loadingSharper: 'Loading a sharper picture…', viewerHint: 'Drag or scroll to move. Hold Ctrl or Cmd and scroll to zoom.',
    previousDesign: 'Previous design', nextDesign: 'Next design', linkFrame: 'Link this frame', frameLinked: 'This frame is linked to the issue now.',
    largeView: 'Open in the whole window', backTo: 'Back to {id}', noIssue: 'You cannot open the issue {id}, or it has no designs.',
    comments: 'Comments', commentsTip: 'Comments and annotations from Figma', hideComments: 'Hide comments', noComments: 'No open comments on this frame.',
    annotations: 'Annotations', noAnnotations: 'No annotations on this frame.', reply: 'Reply in Figma', showPlace: 'Show {n} in the design', noPlace: 'It has no place in this picture',
    moreRemarks: 'There are {n} more in Figma.', noScope: 'The access token of the app lacks the scope file_comments:read, so comments stay in Figma. An administrator can enter a token with this scope in the settings of the app.',
    prop_width: 'Width', prop_height: 'Height', prop_maxWidth: 'Max. width', prop_minWidth: 'Min. width', prop_maxHeight: 'Max. height', prop_minHeight: 'Min. height',
    prop_fills: 'Fill', prop_strokes: 'Stroke', prop_effects: 'Effects', prop_strokeWeight: 'Stroke width', prop_cornerRadius: 'Corner radius', prop_textStyleId: 'Text style',
    prop_textAlignHorizontal: 'Text alignment', prop_fontFamily: 'Font', prop_fontStyle: 'Font style', prop_fontSize: 'Font size', prop_fontWeight: 'Font weight',
    prop_lineHeight: 'Line height', prop_letterSpacing: 'Letter spacing', prop_itemSpacing: 'Gap', prop_padding: 'Padding', prop_layoutMode: 'Layout',
    prop_alignItems: 'Alignment', prop_opacity: 'Opacity', prop_mainComponent: 'Component',
    search: 'Search designs and issues', all: 'All', none: 'No status', unresolved: 'Only unresolved issues',
    empty: 'No designs are linked in this project yet. Open an issue and paste a Figma link in its Designs panel.',
    noEntries: 'Figma does not let the access token of the app change Dev resources. So issues cannot appear in Figma, and entries that are there already stay. Create a token with the scopes file_dev_resources:read and file_dev_resources:write, and enter it in the settings of the app.',
    serverNetwork: 'The YouTrack server cannot reach api.figma.com. On YouTrack Server, check the firewall, the proxy and the certificates. The log of the app has the details.',
    net_certificate: 'The YouTrack server does not trust the certificate that it gets for api.figma.com. If a proxy opens secure connections, add its certificate to the trusted certificates of YouTrack.',
    net_address: 'The YouTrack server cannot find the address api.figma.com. Check its DNS and proxy settings.',
    net_timeout: 'api.figma.com does not answer the YouTrack server in time. Check the firewall and the proxy.',
    net_proxy: 'Something between the YouTrack server and api.figma.com answers in place of Figma, mostly a proxy. Allow api.figma.com there.',
    noMatch: 'No design matches.', clear: 'Show all designs', count: '{n} designs in {m} issues', countOne: '1 design in 1 issue', countSame: '{n} designs in 1 issue', moreIssues: 'Only the 500 issues updated last are shown.',
    account: 'Connected to Figma as {name}', accountPlan: 'Connected to Figma with a token that belongs to no person', secondAccount: 'Second Figma account: {text}', noField: 'The project has no custom field "{name}", so the status of designs cannot be searched for. Add an enum field with this name to use it.',
    noValues: 'The field "{name}" lacks the values {values}. Without them the app cannot show these statuses. Other projects that use the same set of values get them, too.', addValues: 'Add missing values',
    linkTitle: 'Link designs to an issue', toLink: 'Designs to link: {n}', layerIn: 'Layer {node} in the file {key}', wholeFile: 'The whole file {key}, with all its frames', findIssue: 'Find the issue', findHint: 'ID, address or words from the issue',
    recent: 'Recently updated issues', results: 'Issues', noIssues: 'No issue matches.', searching: 'Searching…', linkTo: 'Link', linkToName: 'Link to {id}',
    newIssue: 'Create a new issue', linkedTo: 'Linked to {id}', linkedPart: 'Linked {n} of {total} designs to {id}', wasLinked: 'Was linked already', another: 'Link to another issue',
    backToFigma: 'You can close this tab and go back to Figma. The issue appears in the Dev resources of the design.',
    onlyLink: 'You can close this tab and go back to Figma.', next: 'Continue',
    err_noApp: 'The app Design Links for Figma is not switched on in the project {project}. A project administrator can add it in the settings of the project, under Apps.',
    err_noEdit: 'You cannot change issues in the project {project}.',
    err_declined: 'YouTrack did not get your approval, so nothing was linked. Choose the issue again and approve the request.',
    newIssueLeft: 'A new issue gets only the first {n} of the {total} designs.'
  },
  tr: {
    one: '1 tasarım', many: '{n} tasarım', noDesigns: 'Henüz tasarım yok', add: 'Tasarım ekle', sync: 'Eşitle', syncing: 'Eşitleniyor…', loading: 'Tasarımlar yükleniyor…',
    linkLabel: 'Figma bağlantısı, birden fazla da olabilir', linkHint: 'https://www.figma.com/design/…', linkIt: 'Bağla', cancel: 'Vazgeç', close: 'Kapat',
    checking: "Figma'ya soruluyor…", retry: 'Yeniden dene', preview: '{title} önizlemesi', open: "Figma'da aç", more: '{title} için diğer işlemler',
    inspect: "Figma'da incele", inspectTip: "Figma'nın Dev Mode görünümünde aç", prototype: 'Prototip olarak aç',
    live: 'Canlı görünümü yorum olarak ekle', liveDone: 'Canlı görünüm yorum olarak eklendi.', livePrototype: 'Prototipi yorum olarak ekle', copy: 'Bağlantıyı kopyala', copied: 'Bağlantı kopyalandı.',
    remove: 'Kaldır', removeAsk: 'Bu tasarım kayıttan kaldırılsın mı?', ready: 'Geliştirmeye hazır', completed: 'Tamamlandı',
    updated: 'Güncellendi', updatedTip: "Bu kayda son bakışınızdan sonra Figma'da değişti", changedBy: '{time}, {name}',
    pending: 'Sonraki eşitleme bekleniyor', leftInFigma: 'Kayıt, Figma içinde {n} tasarımın Dev resources listesinde hâlâ görünüyor. Uygulama bu girişleri daha sonra siler.',
    err_url: "Bu, bir Figma tasarımının bağlantısı değil. Figma'da Share > Copy link ile kopyalayın.",
    notYetText: 'Önce kaydı oluşturun, sonra buradan tasarım ekleyin. Açıklamadaki Figma bağlantıları kendiliğinden eklenir.', notYetLater: 'Önce kaydı oluşturun, sonra buradan tasarım ekleyin.', err_draft: 'Önce kaydı oluşturun, sonra tasarım ekleyin.',
    known: 'Bu tasarım zaten bağlı.', err_full: 'Bir kayda en fazla 30 tasarım bağlanabilir.',
    linkedNow: 'Bağlandı: {n}.', linkedBefore: 'Zaten bağlıydı: {n}.', linkedNot: 'Eklenmedi: {n}, çünkü bir kayda en fazla 30 tasarım bağlanabilir.',
    addNote: 'Not ekle', editNote: 'Notu düzenle', noteLabel: 'Bu tasarımla ilgili not', keepNote: 'Notu kaydet', toFront: 'Başa taşı',
    largePreviews: 'Büyük önizlemeler', smallPreviews: 'Küçük önizlemeler', branch: 'Branch', branchTip: 'Bu tasarım, dosyanın bir branch kopyasında',
    err_noToken: 'Uygulamada henüz Figma erişim anahtarı yok. Bir yönetici, anahtarı uygulamanın ayarlarına girmelidir.',
    err_token: 'Figma, uygulamanın erişim anahtarını kabul etmedi: süresi doldu, iptal edildi ya da bir izni eksik. Bir yönetici, uygulamanın ayarlarından yenileyebilir.',
    err_notFound: 'Figma bu tasarımı bulamıyor. Silinmiş ya da uygulamanın Figma hesabı onu açamıyor.',
    err_forbidden: 'Uygulamanın Figma hesabı bu dosyaya erişemiyor. Dosyayı o hesapla paylaşıp yeniden deneyin.',
    err_rate: 'Figma istek sayısını sınırlıyor. Uygulama {time} devam eder.', err_network: "Şu anda Figma'ya ulaşılamıyor.", err_noDownload: "Tarayıcınız görseli Figma'dan yükleyemedi.",
    err_figma: 'Figma bir hata bildirdi. Daha sonra yeniden deneyin.', err_gone: 'Bu tasarım artık bağlı değil. Kaydı yeniden yükleyin.',
    err_unknown: 'Bir sorun oluştu. Sayfayı yenileyip yeniden deneyin.', err_noRights: 'Bunun için Update Project izni gerekir.',
    err_mayNot: 'Bunun için artık izniniz yok. Sayfayı yenileyin.',
    err_guest: 'Önizlemeden fazlasını görmek için oturum açın.', err_workflow: 'Bu projedeki bir iş akışı buna izin vermedi: {text}',
    badNotFound: "Figma'da bulunamadı", badForbidden: 'Erişim yok',
    frames: 'Kareler', framesMore: '{total} kareden ilk {n} tanesi', zoomIn: 'Yakınlaştır', zoomOut: 'Uzaklaştır', fit: 'Sığdır', fitWidth: 'Genişliği doldur', fullSize: '%100 göster',
    noPicture: "Figma'da bu tasarımın görseli yok.", loadingPicture: 'Görsel yükleniyor…', loadingSharper: 'Daha net görsel yükleniyor…', viewerHint: 'Taşımak için sürükleyin ya da kaydırın. Yakınlaştırmak için Ctrl ya da Cmd tuşuna basılı tutarak kaydırın.',
    previousDesign: 'Önceki tasarım', nextDesign: 'Sonraki tasarım', linkFrame: 'Bu kareyi bağla', frameLinked: 'Bu kare artık kayda bağlı.',
    largeView: 'Bütün pencerede aç', backTo: '{id} kaydına dön', noIssue: '{id} kaydını açamıyorsunuz ya da kayıtta tasarım yok.',
    comments: 'Yorumlar', commentsTip: "Figma'daki yorumlar ve geliştirici notları", hideComments: 'Yorumları gizle', noComments: 'Bu karede açık yorum yok.',
    annotations: 'Geliştirici notları', noAnnotations: 'Bu karede geliştirici notu yok.', reply: "Figma'da yanıtla", showPlace: '{n} işaretini tasarımda göster', noPlace: 'Bu görselde yeri yok',
    moreRemarks: "Figma'da {n} tane daha var.", noScope: "Uygulamanın erişim anahtarında file_comments:read izni yok, bu yüzden yorumlar yalnız Figma'da görünür. Bir yönetici, bu izni olan bir anahtarı uygulamanın ayarlarına girebilir.",
    prop_width: 'Genişlik', prop_height: 'Yükseklik', prop_maxWidth: 'En çok genişlik', prop_minWidth: 'En az genişlik', prop_maxHeight: 'En çok yükseklik', prop_minHeight: 'En az yükseklik',
    prop_fills: 'Dolgu', prop_strokes: 'Çizgi', prop_effects: 'Efektler', prop_strokeWeight: 'Çizgi kalınlığı', prop_cornerRadius: 'Köşe yarıçapı', prop_textStyleId: 'Metin stili',
    prop_textAlignHorizontal: 'Metin hizası', prop_fontFamily: 'Yazı tipi', prop_fontStyle: 'Yazı stili', prop_fontSize: 'Yazı boyutu', prop_fontWeight: 'Yazı kalınlığı',
    prop_lineHeight: 'Satır yüksekliği', prop_letterSpacing: 'Harf aralığı', prop_itemSpacing: 'Aralık', prop_padding: 'İç boşluk', prop_layoutMode: 'Yerleşim',
    prop_alignItems: 'Hizalama', prop_opacity: 'Opaklık', prop_mainComponent: 'Bileşen',
    search: 'Tasarım ve kayıt ara', all: 'Tümü', none: 'Durumu yok', unresolved: 'Yalnız çözülmemiş kayıtlar',
    empty: 'Bu projede henüz bağlı tasarım yok. Bir kaydı açıp Designs paneline Figma bağlantısı yapıştırın.',
    noEntries: "Figma, uygulamanın erişim anahtarının Dev resources listesini değiştirmesine izin vermiyor. Bu yüzden kayıtlar Figma'da görünmez, orada olan girişler de silinmez. file_dev_resources:read ve file_dev_resources:write izinleri olan bir anahtar oluşturup uygulamanın ayarlarına girin.",
    serverNetwork: "YouTrack sunucusu api.figma.com adresine ulaşamıyor. YouTrack Server'da güvenlik duvarını, proxy'yi ve sertifikaları kontrol edin. Ayrıntılar uygulamanın günlüğünde.",
    net_certificate: "YouTrack sunucusu, api.figma.com için gelen sertifikaya güvenmiyor. Bir proxy güvenli bağlantıları açıyorsa onun sertifikasını YouTrack'in güvenilen sertifikalarına ekleyin.",
    net_address: 'YouTrack sunucusu api.figma.com adresini bulamıyor. DNS ve proxy ayarlarını kontrol edin.',
    net_timeout: "api.figma.com, YouTrack sunucusuna zamanında yanıt vermiyor. Güvenlik duvarını ve proxy'yi kontrol edin.",
    net_proxy: "YouTrack sunucusu ile api.figma.com arasında Figma'nın yerine başka bir şey yanıt veriyor, çoğunlukla bir proxy. Orada api.figma.com adresine izin verin.",
    noMatch: 'Eşleşen tasarım yok.', clear: 'Tüm tasarımları göster', count: '{m} kayıtta {n} tasarım', countOne: '1 kayıtta 1 tasarım', countSame: '1 kayıtta {n} tasarım', moreIssues: 'Yalnız son güncellenen 500 kayıt gösteriliyor.',
    account: "Figma'ya {name} olarak bağlı", accountPlan: "Figma'ya bir kişiye ait olmayan anahtarla bağlı", secondAccount: 'İkinci Figma hesabı: {text}', noField: 'Projede "{name}" adlı özel alan yok, bu yüzden tasarım durumuna göre arama yapılamaz. Kullanmak için bu adla bir enum alanı ekleyin.',
    noValues: '"{name}" alanında şu değerler eksik: {values}. Bunlar olmadan uygulama bu durumları gösteremez. Aynı değer kümesini kullanan diğer projeler de bu değerleri alır.', addValues: 'Eksik değerleri ekle',
    linkTitle: 'Tasarımları bir kayda bağla', toLink: 'Bağlanacak tasarım: {n}', layerIn: '{key} dosyasında {node} katmanı', wholeFile: '{key} dosyasının tamamı, bütün kareleriyle', findIssue: 'Kaydı bulun', findHint: 'Kaydın kimliği, adresi ya da içinden sözcükler',
    recent: 'Son güncellenen kayıtlar', results: 'Kayıtlar', noIssues: 'Eşleşen kayıt yok.', searching: 'Aranıyor…', linkTo: 'Bağla', linkToName: '{id} kaydına bağla',
    newIssue: 'Yeni kayıt oluştur', linkedTo: '{id} kaydına bağlandı', linkedPart: '{total} tasarımdan {n} tanesi {id} kaydına bağlandı', wasLinked: 'Zaten bağlıydı', another: 'Başka bir kayda bağla',
    backToFigma: "Bu sekmeyi kapatıp Figma'ya dönebilirsiniz. Kayıt, tasarımın Dev resources listesinde görünür.",
    onlyLink: "Bu sekmeyi kapatıp Figma'ya dönebilirsiniz.", next: 'Devam et',
    err_noApp: 'Design Links for Figma uygulaması {project} projesinde açık değil. Bir proje yöneticisi, proje ayarlarındaki Apps bölümünden ekleyebilir.',
    err_noEdit: '{project} projesindeki kayıtları değiştiremezsiniz.',
    err_declined: "YouTrack onayınızı almadığı için hiçbir şey bağlanmadı. Kaydı yeniden seçip isteği onaylayın.",
    newIssueLeft: 'Yeni kayda {total} tasarımdan yalnız ilk {n} tanesi eklenir.'
  }
};

let lang = 'en';

/** Texts that only one widget needs: { en: { … }, tr: { … } }. */
export function addTexts(more) {
  Object.keys(TEXTS).forEach((name) => Object.assign(TEXTS[name], more[name]));
}

export function setLanguage(locale) {
  lang = /^tr/i.test(String(locale || '')) ? 'tr' : 'en';
  document.documentElement.lang = lang;
}

export const language = () => lang;

export function t(key, values = {}) {
  const text = TEXTS[lang][key] || TEXTS.en[key] || key;
  return text.replace(/\{(\w+)\}/g, (all, name) => (values[name] === undefined ? all : String(values[name])));
}

const STEPS = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];

/** "2 hours ago", "in 5 minutes" */
export function ago(ms) {
  const seconds = Math.round((ms - Date.now()) / 1000);
  const format = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const step = STEPS.find(([, size]) => Math.abs(seconds) >= size);
  return step ? format.format(Math.round(seconds / step[1]), step[0]) : format.format(Math.sign(seconds) || 0, 'minute');
}

export function when(ms) {
  return new Date(ms).toLocaleString(lang);
}

// what the endpoints of the app answer, see STATUS in backend.js
const BY_STATUS = { 400: 'url', 403: 'forbidden', 404: 'gone', 409: 'full', 424: 'token', 429: 'rate', 502: 'network' };

/**
 * { code, until, status, text, part } of a refused request. text: for code workflow what the workflow says, otherwise all that is known.
 * part: what is not right in a rule of the automation. isClash: see again.js, 400 on YouTrack Server 2025.3 and 409 on newer versions, with a
 * sentence in the language of the person around the name of the class.
 * YouTrack does not document what the error looks like, so the body, the status and the text all count.
 */
export function problemOf(e) {
  const text = [e && e.message, typeof e === 'string' ? e : ''].join(' ');
  let data = e && (e.data || e.body || (e.response && (e.response.data || e.response.body)));
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (wrong) { data = null; }
  }
  const status = Number((e && (e.status || (e.response && e.response.status))) || (/\b([45]\d\d)\b/.exec(text) || [])[1]) || 0;
  const isOfApp = !!data && typeof data.error === 'string' && !!TEXTS.en['err_' + data.error];
  const said = String((data && data.error_description) || '').trim();
  const isClash = !!data && data.error === 'invalid_properties' && /PluggedStringAttribute/.test(said);
  // 400 when a rule refuses, 500 when it has a mistake
  const isWorkflow = !isOfApp && !isClash && !!said && (status === 400 || !!data.error_rule_name);
  return {
    code: isOfApp ? data.error : isWorkflow ? 'workflow' : (!isClash && BY_STATUS[status]) || 'unknown', until: Number(data && data.until) || 0, status,
    text: isWorkflow ? said.slice(0, 300) : text + ' ' + said, part: String((data && data.part) || ''), isClash
  };
}

export function errorText(code, until, values = {}) {
  const key = 'err_' + code;
  return t(TEXTS.en[key] ? key : 'err_unknown', { time: ago(until || Date.now() + 60000), ...values });
}
