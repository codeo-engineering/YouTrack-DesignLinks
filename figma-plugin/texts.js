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
/** Texts of the plugin, in the language of Figma or the browser. */
window.TEXTS = {
  en: {
    setup: 'Connect to YouTrack', setupWhy: 'The plugin opens YouTrack in your browser, where you are signed in. It needs no password and sends nothing itself.',
    base: 'Address of YouTrack', baseHint: 'https://company.youtrack.cloud', baseUse: 'Opens {base}',
    baseHelp: 'Paste any page of your YouTrack. Cloud and Server both work.', baseBad: 'Enter the address of your YouTrack, for example https://company.com/youtrack.',
    baseFile: 'This address comes from the Figma file. Save it only if it is your YouTrack.',
    saveWhere: 'Save stores this address in the Figma file, so that everybody who uses the plugin in it can use it.',
    otherBase: 'This file uses another YouTrack: {base}. Yours is {own}.', useOwn: 'Use mine', useFile: "Use the file's",
    project: 'Project ID for new issues (optional)', projectHint: 'SHOP', projectBad: 'Enter only the ID of the project, for example SHOP.',
    file: 'Link to this file', fileHelp: 'Figma does not tell plugins the address of a file. Copy it with Share > Copy link.',
    fileBad: 'This is not a link to a Figma design file.', fileMoved: 'The file had the name "{name}" when its link was saved. If this is a copy, paste the link to the copy.',
    fileCheck: 'This link is stored in the file. Does it open the file that you see here?', fileOpen: 'Open it',
    fileRight: 'The link is right', save: 'Save', cancel: 'Cancel', shared: 'Saved for everybody who uses the plugin in this file.',
    own: 'Saved for you. You cannot change this file, so other people enter the address themselves.',
    page: 'Page {name}', pageHint: 'Select a layer to link only that layer.', layers: '{n} layers', create: 'Create issue', link: 'Link to issue',
    opened: 'YouTrack opened in your browser.', noTab: 'No new tab? Copy the address', copied: 'Address copied.', copyFailed: 'Copy this address:',
    left: 'Only the first {n} of {total} layers fit into one address. Link the others separately.',
    issues: 'Linked issues', none: 'No linked issues.', noneYet: 'After you link one, it appears here, if "Show the issue in Figma" is turned on in the YouTrack app.',
    loading: 'Loading…', refresh: 'Refresh', on: 'On {name}', openIssue: 'Open {id} in YouTrack', settings: 'Settings', failed: 'Figma did not allow this action.'
  },
  tr: {
    setup: "YouTrack'e bağlan", setupWhy: "Eklenti, YouTrack'i oturumunuzun açık olduğu tarayıcıda açar. Parola istemez ve kendisi hiçbir şey göndermez.",
    base: "YouTrack'in adresi", baseHint: 'https://firma.youtrack.cloud', baseUse: '{base} açılır',
    baseHelp: "YouTrack'inizin herhangi bir sayfasını yapıştırın. Cloud da Server da olur.", baseBad: "YouTrack'inizin adresini girin, örneğin https://firma.com/youtrack.",
    baseFile: "Bu adres Figma dosyasından geliyor. Yalnız sizin YouTrack'inizse kaydedin.",
    saveWhere: 'Kaydet, bu adresi Figma dosyasına yazar; böylece dosyada eklentiyi kullanan herkes onu kullanabilir.',
    otherBase: "Bu dosya başka bir YouTrack kullanıyor: {base}. Sizinki: {own}.", useOwn: 'Benimkini kullan', useFile: 'Dosyadakini kullan',
    project: 'Yeni kayıtlar için proje kimliği (isteğe bağlı)', projectHint: 'SHOP', projectBad: 'Yalnız projenin kimliğini girin, örneğin SHOP.',
    file: 'Bu dosyanın bağlantısı', fileHelp: 'Figma, dosyanın adresini eklentilere söylemez. Share > Copy link ile kopyalayın.',
    fileBad: 'Bu, bir Figma tasarım dosyasının bağlantısı değil.', fileMoved: 'Bağlantı kaydedildiğinde dosyanın adı "{name}" idi. Bu bir kopyaysa kopyanın bağlantısını yapıştırın.',
    fileCheck: 'Dosyada bu bağlantı kayıtlı. Şu anda gördüğünüz dosyayı mı açıyor?', fileOpen: 'Aç',
    fileRight: 'Bağlantı doğru', save: 'Kaydet', cancel: 'Vazgeç', shared: 'Bu dosyada eklentiyi kullanan herkes için kaydedildi.',
    own: 'Sizin için kaydedildi. Bu dosyayı değiştiremediğiniz için diğer kişiler adresi kendileri girer.',
    page: '{name} sayfası', pageHint: 'Yalnız bir katmanı bağlamak için onu seçin.', layers: '{n} katman', create: 'Kayıt oluştur', link: 'Kayda bağla',
    opened: 'YouTrack tarayıcınızda açıldı.', noTab: 'Sekme açılmadı mı? Adresi kopyalayın', copied: 'Adres kopyalandı.', copyFailed: 'Bu adresi kopyalayın:',
    left: '{total} katmandan yalnız ilk {n} tanesi bir adrese sığıyor. Diğerlerini ayrıca bağlayın.',
    issues: 'Bağlı kayıtlar', none: 'Bağlı kayıt yok.', noneYet: 'Bağladığınız kayıt, YouTrack uygulamasında "Show the issue in Figma" ayarı açıksa burada görünür.',
    loading: 'Yükleniyor…', refresh: 'Yenile', on: '{name} üzerinde', openIssue: "{id} kaydını YouTrack'te aç", settings: 'Ayarlar', failed: 'Figma bu işleme izin vermedi.'
  }
};
