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
/** Texts that only this plugin shows. The others are in plugin-common/texts.js. */
Object.assign(window.TEXTS.en, {
  setup: 'Set up the plugin', setupWhy: 'The plugin opens YouTrack in your browser, where you are signed in. It sends nothing itself, unless you connect it with a token.',
  opens: 'Opens {base}',
  baseFile: 'This address comes from the Figma file. Save it only if it is your YouTrack.',
  saveWhere: 'Save stores this address in the Figma file, so that everybody who uses the plugin in it can use it.',
  otherBase: 'This file uses another YouTrack: {base}. Yours is {own}.', useOwn: 'Use mine', useFile: "Use the file's",
  projectId: 'Project ID for new issues (optional)', projectHint: 'SHOP', projectBad: 'Enter only the ID of the project, for example SHOP.',
  file: 'Link to this file', fileHelp: 'Figma does not tell plugins the address of a file. Copy it with Share > Copy link.',
  fileBad: 'This is not a link to a Figma design file.', fileMoved: 'The file had the name "{name}" when its link was saved. If this is a copy, paste the link to the copy.',
  fileCheck: 'This link is stored in the file. Does it open the file that you see here?', fileOpen: 'Open it',
  fileRight: 'The link is right', save: 'Save', shared: 'Saved for everybody who uses the plugin in this file.',
  own: 'Saved for you. You cannot change this file, so other people enter the address themselves.',
  page: 'Page {name}', pageHint: 'Select a layer to link only that layer.', layers: '{n} layers', link: 'Link to issue',
  opened: 'YouTrack opened in your browser.', noTab: 'No new tab? Copy the address', copied: 'Address copied.', copyFailed: 'Copy this address:',
  left: 'Only the first {n} of {total} layers fit into one address. Link the others separately.',
  issues: 'Linked issues', none: 'No linked issues.', noneYet: 'After you link one, it appears here, if "Show the issue in Figma" is turned on in the YouTrack app.',
  on: 'On {name}', openIssue: 'Open {id} in YouTrack', settings: 'Settings', failed: 'Figma did not allow this action.',

  connection: 'Connection', connectHint: 'You can also see and change issues here.', notConnected: 'Not connected. Issues open in your browser.', connectAgain: 'Connect again',
  disconnected: 'Disconnected. The token was deleted from this computer. It stays valid until you delete it in YouTrack, too.',
  storeFailed: 'Figma could not save this change on your computer. Try again, or restart Figma.', notSaved: 'Your last change in {id} was not saved.',
  wholeFile: 'On the whole file', showAll: 'Show all {n} issues', onlyLatest: 'Only the {n} issues that changed last are shown.',
  toLink: 'Will be linked: {names}', linkHere: 'Link', linking: 'Linking to {id}…', linkedTo: 'Linked to {id}.', linkedBefore: 'Already linked to {id}.',
  made: '{id} was created and linked.', madeOnly: '{id} was created, but it is not linked to the design.',
  leftOut: 'An issue can have up to {max} designs. Left out: {n} of {total} layers.',
  issueFull: '{id} has {max} designs already, and an issue cannot have more. Choose another issue.',
  noApp: 'The YouTrack app Design Links for Figma is not switched on in the project {project}. A project administrator can add it in the settings of the project, under Apps.',
  notVisible: 'The YouTrack app Design Links for Figma is not visible to you. An administrator of YouTrack can change this in the settings of the app, under Access.'
});
Object.assign(window.TEXTS.tr, {
  setup: 'Eklentiyi ayarlayın', setupWhy: "Eklenti, YouTrack'i oturumunuzun açık olduğu tarayıcıda açar. Siz bir anahtarla bağlamadıkça kendisi hiçbir şey göndermez.",
  opens: '{base} açılır',
  baseFile: "Bu adres Figma dosyasından geliyor. Yalnız sizin YouTrack'inizse kaydedin.",
  saveWhere: 'Kaydet, bu adresi Figma dosyasına yazar; böylece dosyada eklentiyi kullanan herkes onu kullanabilir.',
  otherBase: "Bu dosya başka bir YouTrack kullanıyor: {base}. Sizinki: {own}.", useOwn: 'Benimkini kullan', useFile: 'Dosyadakini kullan',
  projectId: 'Yeni kayıtlar için proje kimliği (isteğe bağlı)', projectHint: 'SHOP', projectBad: 'Yalnız projenin kimliğini girin, örneğin SHOP.',
  file: 'Bu dosyanın bağlantısı', fileHelp: 'Figma, dosyanın adresini eklentilere söylemez. Share > Copy link ile kopyalayın.',
  fileBad: 'Bu, bir Figma tasarım dosyasının bağlantısı değil.', fileMoved: 'Bağlantı kaydedildiğinde dosyanın adı "{name}" idi. Bu bir kopyaysa kopyanın bağlantısını yapıştırın.',
  fileCheck: 'Dosyada bu bağlantı kayıtlı. Şu anda gördüğünüz dosyayı mı açıyor?', fileOpen: 'Aç',
  fileRight: 'Bağlantı doğru', save: 'Kaydet', shared: 'Bu dosyada eklentiyi kullanan herkes için kaydedildi.',
  own: 'Sizin için kaydedildi. Bu dosyayı değiştiremediğiniz için diğer kişiler adresi kendileri girer.',
  page: '{name} sayfası', pageHint: 'Yalnız bir katmanı bağlamak için onu seçin.', layers: '{n} katman', link: 'Kayda bağla',
  opened: 'YouTrack tarayıcınızda açıldı.', noTab: 'Sekme açılmadı mı? Adresi kopyalayın', copied: 'Adres kopyalandı.', copyFailed: 'Bu adresi kopyalayın:',
  left: '{total} katmandan yalnız ilk {n} tanesi bir adrese sığıyor. Diğerlerini ayrıca bağlayın.',
  issues: 'Bağlı kayıtlar', none: 'Bağlı kayıt yok.', noneYet: 'Bağladığınız kayıt, YouTrack uygulamasında "Show the issue in Figma" ayarı açıksa burada görünür.',
  on: '{name} üzerinde', openIssue: "{id} kaydını YouTrack'te aç", settings: 'Ayarlar', failed: 'Figma bu işleme izin vermedi.',

  connection: 'Bağlantı', connectHint: 'Kayıtları burada da görüp değiştirebilirsiniz.', notConnected: 'Bağlı değil. Kayıtlar tarayıcınızda açılır.', connectAgain: 'Yeniden bağlan',
  disconnected: "Bağlantı kesildi. Anahtar bu bilgisayardan silindi; YouTrack'te de silinene kadar geçerli kalır.",
  storeFailed: "Figma bu değişikliği bilgisayarınıza kaydedemedi. Yeniden deneyin ya da Figma'yı yeniden başlatın.", notSaved: '{id} üzerindeki son değişikliğiniz kaydedilemedi.',
  wholeFile: 'Dosyanın tamamında', showAll: '{n} kaydın tümünü göster', onlyLatest: 'Yalnız son değişen {n} kayıt gösteriliyor.',
  toLink: 'Bağlanacak: {names}', linkHere: 'Bağla', linking: '{id} kaydına bağlanıyor…', linkedTo: '{id} kaydına bağlandı.', linkedBefore: '{id} kaydına zaten bağlıydı.',
  made: '{id} oluşturuldu ve bağlandı.', madeOnly: '{id} oluşturuldu ama tasarıma bağlanamadı.',
  leftOut: 'Bir kayda en fazla {max} tasarım bağlanabilir. Dışarıda kalan: {total} katmandan {n} tanesi.',
  issueFull: '{id} kaydında zaten {max} tasarım var, daha fazlası bağlanamaz. Başka bir kayıt seçin.',
  noApp: 'Design Links for Figma uygulaması {project} projesinde açık değil. Bir proje yöneticisi, proje ayarlarındaki Apps bölümünden ekleyebilir.',
  notVisible: "Design Links for Figma uygulaması size açık değil. Bir YouTrack yöneticisi bunu uygulamanın ayarlarındaki Access bölümünden değiştirebilir."
});
