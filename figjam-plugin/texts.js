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
/** Texts that only this plugin shows. The others are in plugin-common/texts.js. A text with "One" at the end of its name is for a single thing. */
Object.assign(window.TEXTS.en, {
  offer: 'This address comes from the cards on this page. Use it only if it is your own YouTrack.',
  add: 'Add to this page', addIssues: 'Add issues', addCards: 'Add {n} cards', addCardsOne: 'Add 1 card', added: '{n} cards added.', addedOne: '1 card added.',
  projectCard: 'Project card', projectWhy: 'The card shows a project and how many of its issues are unresolved.',
  notes: '{n} notes selected', notesOne: '1 note selected', turn: 'Turn {n} notes into issues', turnOne: 'Turn 1 note into an issue',
  turnWhy: 'Each note becomes an issue, and a card takes its place.', turnWhyOne: 'The note becomes an issue, and a card takes its place.',
  empty: '{n} empty notes are left out.', emptyOne: '1 empty note is left out.', onlyEmpty: 'Write something on a note to turn it into an issue.',
  created: '{n} issues created.', createdOne: '1 issue created.',
  cards: '{n} cards on this page', cardsOne: '1 card on this page', cardsNone: 'No cards on this page',
  hint: 'Select a card to see and change its issue. Select notes to turn them into issues. Everybody who can open this file can read the cards.',
  again: 'Back to {id}', sync: 'Sync cards', syncCard: 'Sync card', syncing: 'Syncing…', changed: '{n} cards changed.', changedOne: '1 card changed.',
  same: '{n} cards are as they were.', sameOne: '1 card is as it was.',
  stuck: 'Figma did not let {n} cards change. Delete them and add new ones.', stuckOne: 'Figma did not let 1 card change. Delete it and add a new one.',
  gone: 'Gone from YouTrack, or not visible to you. These cards stay as they are:',
  goneOne: 'Gone from YouTrack, or not visible to you. This card stays as it is:', show: 'Show {id}',
  others: '{n} cards belong to another YouTrack and stay as they are: {bases}', othersOne: '1 card belongs to another YouTrack and stays as it is: {bases}',
  unresolved: '{n} unresolved issues', unresolvedOne: '1 unresolved issue', counting: 'YouTrack is still counting the issues. Sync the card again in a moment.',
  projectGone: 'This project does not exist, or you cannot see it.', writing: 'This issue stays open so that your comment is not lost. Go back to see what is selected now.',
  notDeleted: 'Figma could not delete your token. Try again.',
  failed: 'Figma did not allow this change. Check that you can edit this file, then try again.',
  noCard: '{id} was created, but Figma did not allow a card for it. Check that you can edit this file, then add the issue.',
  notLinked: 'Created, but YouTrack did not link {ids} to this file. To do it yourself, paste the link to the card into the issue.'
});
Object.assign(window.TEXTS.tr, {
  offer: "Bu adres bu sayfadaki kartlardan geliyor. Yalnız sizin YouTrack'inizse kullanın.",
  add: 'Bu sayfaya ekle', addIssues: 'Kayıt ekle', addCards: '{n} kart ekle', addCardsOne: '1 kart ekle', added: '{n} kart eklendi.', addedOne: '1 kart eklendi.',
  projectCard: 'Proje kartı', projectWhy: 'Kart, bir projeyi ve çözülmemiş kayıtlarının sayısını gösterir.',
  notes: '{n} not seçili', notesOne: '1 not seçili', turn: '{n} notu kayda dönüştür', turnOne: '1 notu kayda dönüştür',
  turnWhy: 'Her not bir kayda dönüşür, yerini bir kart alır.', turnWhyOne: 'Not bir kayda dönüşür, yerini bir kart alır.',
  empty: '{n} boş not atlanır.', emptyOne: '1 boş not atlanır.', onlyEmpty: 'Bir notu kayda dönüştürmek için üzerine bir şey yazın.',
  created: '{n} kayıt oluşturuldu.', createdOne: '1 kayıt oluşturuldu.',
  cards: 'Bu sayfada {n} kart', cardsOne: 'Bu sayfada 1 kart', cardsNone: 'Bu sayfada kart yok',
  hint: 'Kaydını görmek ve değiştirmek için bir kart seçin. Kayda dönüştürmek için notları seçin. Kartları bu dosyayı açabilen herkes okuyabilir.',
  again: '{id} kartına dön', sync: 'Kartları eşitle', syncCard: 'Kartı eşitle', syncing: 'Eşitleniyor…', changed: '{n} kart değişti.', changedOne: '1 kart değişti.',
  same: '{n} kart olduğu gibi kaldı.', sameOne: '1 kart olduğu gibi kaldı.',
  stuck: 'Figma {n} kartın değişmesine izin vermedi. Onları silip yenilerini ekleyin.', stuckOne: 'Figma 1 kartın değişmesine izin vermedi. Onu silip yenisini ekleyin.',
  gone: "YouTrack'te artık yok ya da siz göremiyorsunuz. Bu kartlar olduğu gibi kalır:",
  goneOne: "YouTrack'te artık yok ya da siz göremiyorsunuz. Bu kart olduğu gibi kalır:", show: '{id} kartını göster',
  others: "{n} kart başka bir YouTrack'e ait ve olduğu gibi kalır: {bases}", othersOne: "1 kart başka bir YouTrack'e ait ve olduğu gibi kalır: {bases}",
  unresolved: '{n} çözülmemiş kayıt', unresolvedOne: '1 çözülmemiş kayıt', counting: 'YouTrack kayıtları hâlâ sayıyor. Biraz sonra kartı yeniden eşitleyin.',
  projectGone: 'Böyle bir proje yok ya da siz göremiyorsunuz.', writing: 'Yorumunuz kaybolmasın diye bu kayıt açık kaldı. Şu anda seçili olanı görmek için geri dönün.',
  notDeleted: 'Figma anahtarınızı silemedi. Yeniden deneyin.',
  failed: 'Figma bu değişikliğe izin vermedi. Bu dosyayı düzenleyebildiğinizden emin olun, sonra yeniden deneyin.',
  noCard: '{id} oluşturuldu, ama Figma bir kart eklenmesine izin vermedi. Bu dosyayı düzenleyebildiğinizden emin olun, sonra kaydı ekleyin.',
  notLinked: 'Oluşturuldu, ama YouTrack bu dosyaya bağlamadı: {ids}. Kendiniz bağlamak için kartın bağlantısını kayda yapıştırın.'
});
