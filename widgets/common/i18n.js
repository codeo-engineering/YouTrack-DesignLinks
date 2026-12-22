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
    linkLabel: 'Figma link', linkHint: 'https://www.figma.com/design/…', linkIt: 'Link', cancel: 'Cancel', close: 'Close',
    checking: 'Asking Figma…', retry: 'Try again', preview: 'Preview {title}', open: 'Open in Figma', more: 'More actions for {title}',
    live: 'Add live view as a comment', liveDone: 'The live view was added as a comment.', copy: 'Copy link', copied: 'Link copied.',
    remove: 'Remove', removeAsk: 'Remove this design from the issue?', ready: 'Ready for dev', completed: 'Completed',
    updated: 'Updated', updatedTip: 'Changed in Figma since you last looked at this issue', changedBy: '{time} by {name}',
    pending: 'Waiting for the next sync', leftInFigma: 'Figma still shows this issue in the Dev resources of {n} designs. The app will delete these entries later.',
    err_url: 'This is not a link to a Figma design. Copy it in Figma with Share > Copy link.',
    notYetText: 'Create the issue first, then add designs here. Figma links in the description are added automatically.', notYetLater: 'Create the issue first, then add designs here.', err_draft: 'Create the issue first, then add designs.',
    known: 'This design is linked already.', err_full: 'An issue can have up to 30 designs.',
    err_noToken: 'The app has no Figma access token yet. An administrator enters it in the settings of the app.',
    err_token: 'Figma refused the access token of the app: it expired, was revoked or lacks a scope. An administrator can renew it in the settings of the app.',
    err_notFound: 'Figma cannot find this design. It was deleted, or the Figma account of the app cannot open it.',
    err_forbidden: 'The Figma account of the app has no access to this file. Share the file with it, then try again.',
    err_rate: 'Figma limits the number of requests. The app continues {time}.', err_network: 'Figma cannot be reached right now.',
    err_figma: 'Figma answered with an error. Try again later.', err_gone: 'This design is no longer linked. Reload the issue.',
    err_unknown: 'Something went wrong. Reload the page and try again.', err_noRights: 'You need the permission Update Project for this.',
    badNotFound: 'Not found in Figma', badForbidden: 'No access',
    frames: 'Frames', framesMore: 'The first {n} of {total} frames', zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Fit',
    noPicture: 'Figma has no picture of this design.', viewerHint: 'Scroll to zoom, drag to move',
    search: 'Search designs and issues', all: 'All', none: 'No status', unresolved: 'Only unresolved issues',
    empty: 'No designs are linked in this project yet. Open an issue and paste a Figma link in its Designs panel.',
    serverNetwork: 'The YouTrack server cannot reach api.figma.com. On YouTrack Server, check the firewall, the proxy and the certificates. The log of the app has the details.',
    net_certificate: 'The YouTrack server does not trust the certificate that it gets for api.figma.com. If a proxy opens secure connections, add its certificate to the trusted certificates of YouTrack.',
    net_address: 'The YouTrack server cannot find the address api.figma.com. Check its DNS and proxy settings.',
    net_timeout: 'api.figma.com does not answer the YouTrack server in time. Check the firewall and the proxy.',
    net_proxy: 'Something between the YouTrack server and api.figma.com answers in place of Figma, mostly a proxy. Allow api.figma.com there.',
    noMatch: 'No design matches.', clear: 'Show all designs', count: '{n} designs in {m} issues', countOne: '1 design in 1 issue', countSame: '{n} designs in 1 issue', moreIssues: 'Only the 500 issues updated last are shown.',
    account: 'Connected to Figma as {name}', accountPlan: 'Connected to Figma with a token that belongs to no person', noField: 'The project has no custom field "{name}", so the status of designs cannot be searched for. Add an enum field with this name to use it.',
    noValues: 'The field "{name}" lacks the values {values}. Without them the app cannot show these statuses.', addValues: 'Add missing values',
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
    linkLabel: 'Figma bağlantısı', linkHint: 'https://www.figma.com/design/…', linkIt: 'Bağla', cancel: 'Vazgeç', close: 'Kapat',
    checking: "Figma'ya soruluyor…", retry: 'Yeniden dene', preview: '{title} önizlemesi', open: "Figma'da aç", more: '{title} için diğer işlemler',
    live: 'Canlı görünümü yorum olarak ekle', liveDone: 'Canlı görünüm yorum olarak eklendi.', copy: 'Bağlantıyı kopyala', copied: 'Bağlantı kopyalandı.',
    remove: 'Kaldır', removeAsk: 'Bu tasarım kayıttan kaldırılsın mı?', ready: 'Geliştirmeye hazır', completed: 'Tamamlandı',
    updated: 'Güncellendi', updatedTip: "Bu kayda son bakışınızdan sonra Figma'da değişti", changedBy: '{time}, {name}',
    pending: 'Sonraki eşitleme bekleniyor', leftInFigma: 'Kayıt, Figma içinde {n} tasarımın Dev resources listesinde hâlâ görünüyor. Uygulama bu girişleri daha sonra siler.',
    err_url: "Bu, bir Figma tasarımının bağlantısı değil. Figma'da Share > Copy link ile kopyalayın.",
    notYetText: 'Önce kaydı oluşturun, sonra buradan tasarım ekleyin. Açıklamadaki Figma bağlantıları kendiliğinden eklenir.', notYetLater: 'Önce kaydı oluşturun, sonra buradan tasarım ekleyin.', err_draft: 'Önce kaydı oluşturun, sonra tasarım ekleyin.',
    known: 'Bu tasarım zaten bağlı.', err_full: 'Bir kayda en fazla 30 tasarım bağlanabilir.',
    err_noToken: 'Uygulamada henüz Figma erişim anahtarı yok. Bir yönetici, uygulamanın ayarlarına girer.',
    err_token: 'Figma, uygulamanın erişim anahtarını kabul etmedi: süresi doldu, iptal edildi ya da bir izni eksik. Bir yönetici, uygulamanın ayarlarından yenileyebilir.',
    err_notFound: 'Figma bu tasarımı bulamıyor. Silinmiş ya da uygulamanın Figma hesabı onu açamıyor.',
    err_forbidden: 'Uygulamanın Figma hesabı bu dosyaya erişemiyor. Dosyayı o hesapla paylaşıp yeniden deneyin.',
    err_rate: 'Figma istek sayısını sınırlıyor. Uygulama {time} devam eder.', err_network: "Şu anda Figma'ya ulaşılamıyor.",
    err_figma: 'Figma bir hata bildirdi. Daha sonra yeniden deneyin.', err_gone: 'Bu tasarım artık bağlı değil. Kaydı yeniden yükleyin.',
    err_unknown: 'Bir sorun oluştu. Sayfayı yenileyip yeniden deneyin.', err_noRights: 'Bunun için Update Project izni gerekir.',
    badNotFound: "Figma'da bulunamadı", badForbidden: 'Erişim yok',
    frames: 'Kareler', framesMore: '{total} kareden ilk {n} tanesi', zoomIn: 'Yakınlaştır', zoomOut: 'Uzaklaştır', fit: 'Sığdır',
    noPicture: "Figma'da bu tasarımın görseli yok.", viewerHint: 'Yakınlaştırmak için kaydırın, taşımak için sürükleyin',
    search: 'Tasarım ve kayıt ara', all: 'Tümü', none: 'Durumu yok', unresolved: 'Yalnız çözülmemiş kayıtlar',
    empty: 'Bu projede henüz bağlı tasarım yok. Bir kaydı açıp Designs paneline Figma bağlantısı yapıştırın.',
    serverNetwork: "YouTrack sunucusu api.figma.com adresine ulaşamıyor. YouTrack Server'da güvenlik duvarını, proxy'yi ve sertifikaları kontrol edin. Ayrıntılar uygulamanın günlüğünde.",
    net_certificate: "YouTrack sunucusu, api.figma.com için gelen sertifikaya güvenmiyor. Bir proxy güvenli bağlantıları açıyorsa onun sertifikasını YouTrack'in güvenilen sertifikalarına ekleyin.",
    net_address: 'YouTrack sunucusu api.figma.com adresini bulamıyor. DNS ve proxy ayarlarını kontrol edin.',
    net_timeout: "api.figma.com, YouTrack sunucusuna zamanında yanıt vermiyor. Güvenlik duvarını ve proxy'yi kontrol edin.",
    net_proxy: "YouTrack sunucusu ile api.figma.com arasında Figma'nın yerine başka bir şey yanıt veriyor, çoğunlukla bir proxy. Orada api.figma.com adresine izin verin.",
    noMatch: 'Eşleşen tasarım yok.', clear: 'Tüm tasarımları göster', count: '{m} kayıtta {n} tasarım', countOne: '1 kayıtta 1 tasarım', countSame: '1 kayıtta {n} tasarım', moreIssues: 'Yalnız son güncellenen 500 kayıt gösteriliyor.',
    account: "Figma'ya {name} olarak bağlı", accountPlan: "Figma'ya bir kişiye ait olmayan anahtarla bağlı", noField: 'Projede "{name}" adlı özel alan yok, bu yüzden tasarım durumuna göre arama yapılamaz. Kullanmak için bu adla bir enum alanı ekleyin.',
    noValues: '"{name}" alanında şu değerler eksik: {values}. Bunlar olmadan uygulama bu durumları gösteremez.', addValues: 'Eksik değerleri ekle',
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

export function setLanguage(locale) {
  lang = /^tr/i.test(String(locale || '')) ? 'tr' : 'en';
  document.documentElement.lang = lang;
}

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
 * { code, until, status, text } of a refused request. YouTrack does not document what the error looks like, so the body, the
 * status and the text all count.
 */
export function problemOf(e) {
  const text = [e && e.message, typeof e === 'string' ? e : ''].join(' ');
  let data = e && (e.data || e.body || (e.response && (e.response.data || e.response.body)));
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (wrong) { data = null; }
  }
  const status = Number((e && (e.status || (e.response && e.response.status))) || (/\b([45]\d\d)\b/.exec(text) || [])[1]) || 0;
  const code = data && typeof data.error === 'string' && TEXTS.en['err_' + data.error] ? data.error : BY_STATUS[status] || 'unknown';
  return { code, until: Number(data && data.until) || 0, status, text: text + ' ' + ((data && data.error_description) || '') };
}

export function errorText(code, until, values = {}) {
  const key = 'err_' + code;
  return t(TEXTS.en[key] ? key : 'err_unknown', { time: ago(until || Date.now() + 60000), ...values });
}
