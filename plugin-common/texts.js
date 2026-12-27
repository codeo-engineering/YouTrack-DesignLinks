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
/** Texts that both plugins show, in the language of Figma or the browser. Each plugin adds its own in texts.js. */
window.TEXTS = {
  en: {
    back: 'Back', cancel: 'Cancel', loading: 'Loading…', openInYouTrack: 'Open in YouTrack', refresh: 'Refresh', disconnect: 'Disconnect',

    connect: 'Connect to YouTrack', connectWhy: 'See and change issues without leaving Figma. The plugin uses a token of yours, so it can do what you can do in YouTrack, and nothing more.',
    base: 'Address of YouTrack', baseHint: 'https://example.youtrack.cloud', baseHelp: 'Paste any page of your YouTrack. Cloud and Server both work.',
    baseUse: 'Connects to {base}', baseBad: 'Enter the address of your YouTrack, for example https://example.com/youtrack.', baseHttp: 'Figma allows only connections with https, and {base} has http.',
    token: 'Permanent token', tokenHelp: 'In YouTrack, open your profile and create a token under Account Security. It needs the scope YouTrack.',
    tokenMake: 'Create a token in YouTrack', tokenWhere: 'The token stays in Figma on this computer. The plugin sends it only to this address.', tokenEmpty: 'Paste the token.',
    connecting: 'Connecting…', connectNow: 'Connect', connectedAs: 'Connected to {base} as {name}',

    network: 'No answer from {base}. If the address is right, an administrator must let Figma in: Global Settings > Server Configuration > Resource Sharing > All origins: Allow.',
    tokenBad: 'YouTrack does not accept the token. Create a new one and connect again.', rights: 'You cannot do this in YouTrack: your rights in this project do not allow it.',
    notFound: 'This issue does not exist, or you cannot see it.', refused: 'YouTrack refused: {text}', server: 'YouTrack had a problem. Try again later.',

    noValue: 'None', projectDefault: 'Default', reporter: 'Reporter', tags: 'Tags', description: 'Description', comments: 'Comments', emptyFields: 'Show empty fields',
    comment: 'Write a comment', addComment: 'Comment', commentsLeft: 'The last {n} of {total} comments.', noDescription: 'No description.', textCut: 'Open the issue in YouTrack to read the rest.', saving: 'Saving…',

    find: 'Find an issue', findHint: 'ID, address, words or a search query', latest: 'Changed last', found: 'Found', nothing: 'No issue matches.', foundAll: '{n} found', foundFirst: 'The first {n}. Add a word to find others.', selectAll: 'Select all',

    newIssue: 'New issue', newIssues: '{n} new issues', project: 'Project', projectNone: 'YouTrack shows you no project.', summary: 'Summary', summaryEmpty: 'Enter a summary.', create: 'Create issue', createMany: 'Create {n} issues',
    creating: 'Creating {i} of {n}…', madeSome: 'Created so far: {n}. The others are still here.', moreFields: 'More fields'
  },
  tr: {
    back: 'Geri', cancel: 'Vazgeç', loading: 'Yükleniyor…', openInYouTrack: "YouTrack'te aç", refresh: 'Yenile', disconnect: 'Bağlantıyı kes',

    connect: "YouTrack'e bağlan", connectWhy: "Kayıtları Figma'dan çıkmadan görün ve değiştirin. Eklenti sizin anahtarınızı kullanır; YouTrack'te siz ne yapabiliyorsanız yalnız onu yapabilir.",
    base: "YouTrack'in adresi", baseHint: 'https://example.youtrack.cloud', baseHelp: "YouTrack'inizin herhangi bir sayfasını yapıştırın. Cloud da Server da olur.",
    baseUse: '{base} adresine bağlanır', baseBad: "YouTrack'inizin adresini girin, örneğin https://example.com/youtrack.", baseHttp: 'Figma yalnız https bağlantılarına izin verir, {base} ise http kullanıyor.',
    token: 'Kalıcı anahtar (permanent token)', tokenHelp: "YouTrack'te profilinizi açın, Account Security bölümünde bir anahtar oluşturun. Kapsamı YouTrack olmalı.",
    tokenMake: "YouTrack'te anahtar oluştur", tokenWhere: "Anahtar bu bilgisayarda Figma'nın içinde kalır. Eklenti onu yalnız bu adrese gönderir.", tokenEmpty: 'Anahtarı yapıştırın.',
    connecting: 'Bağlanıyor…', connectNow: 'Bağlan', connectedAs: '{base} adresine {name} olarak bağlı',

    network: "{base} yanıt vermiyor. Adres doğruysa bir yöneticinin Figma'ya izin vermesi gerekir: Global Settings > Server Configuration > Resource Sharing > All origins: Allow.",
    tokenBad: 'YouTrack anahtarı kabul etmiyor. Yeni bir anahtar oluşturup yeniden bağlanın.', rights: "Bunu YouTrack'te yapamazsınız: Bu projedeki yetkiniz yetmiyor.",
    notFound: 'Böyle bir kayıt yok ya da siz göremiyorsunuz.', refused: 'YouTrack kabul etmedi: {text}', server: "YouTrack'te bir sorun oldu. Daha sonra yeniden deneyin.",

    noValue: 'Yok', projectDefault: 'Varsayılan', reporter: 'Bildiren', tags: 'Etiketler', description: 'Açıklama', comments: 'Yorumlar', emptyFields: 'Boş alanları göster',
    comment: 'Yorum yaz', addComment: 'Yorum ekle', commentsLeft: '{total} yorumun son {n} tanesi.', noDescription: 'Açıklama yok.', textCut: "Devamını okumak için kaydı YouTrack'te açın.", saving: 'Kaydediliyor…',

    find: 'Kayıt ara', findHint: 'Kimlik, adres, kelime veya arama sorgusu', latest: 'Son değişenler', found: 'Bulunanlar', nothing: 'Uyan kayıt yok.', foundAll: '{n} kayıt', foundFirst: 'İlk {n} kayıt. Diğerleri için bir kelime ekleyin.', selectAll: 'Tümünü seç',

    newIssue: 'Yeni kayıt', newIssues: '{n} yeni kayıt', project: 'Proje', projectNone: 'YouTrack size hiçbir proje göstermiyor.', summary: 'Özet', summaryEmpty: 'Özeti girin.', create: 'Kayıt oluştur', createMany: '{n} kayıt oluştur',
    creating: 'Oluşturuluyor: {i} / {n}…', madeSome: '{n} kayıt oluşturuldu. Kalanlar hâlâ burada.', moreFields: 'Diğer alanlar'
  }
};
