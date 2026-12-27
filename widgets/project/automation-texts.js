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
/** Texts of the Automation section in English and Turkish. Words in braces are filled in; those of a rule are shown in bold. */
export const TEXTS = {
  en: {
    designs: 'Designs', automation: 'Automation', autoIntro: 'Rules act by themselves when something happens to a linked Figma design. They work within a few minutes, as the workflow account of YouTrack.',
    addRule: 'Add rule', chooseTemplate: 'Choose what you need. You can change everything in the next step.', use: 'Use', custom: 'Something else', customUse: 'Make your own rule',
    when_linked: 'When a design is linked', when_ready: 'When a design becomes ready for development', when_completed: 'When a design is completed',
    when_changed: 'When a design changes', when_changedReady: 'When a design that is ready for development changes', when_pull: 'When there is a new pull request for an issue with a design',
    only: ' and {field} is {value}', onlyBusy: ' while the issue is in progress',
    do_tag: 'add the tag {tag}', do_field: 'set {field} to {value}', do_comment: 'add a comment', do_email: 'e-mail the person in the field {to}', do_reporter: 'e-mail the reporter',
    do_slack: 'post to {channel} in Slack', do_teams: 'post to Microsoft Teams', any_field: 'change a field', any_slack: 'post to a channel in Slack', any_email: 'e-mail the assignee',
    form: 'Rule', labelWhen: 'When', labelOnly: 'Condition', labelDo: 'Then', labelIs: 'is', always: 'none', choose: 'Choose…',
    say_linked: 'a design is linked', say_ready: 'a design becomes ready for development', say_completed: 'a design is completed', say_changed: 'a design changes',
    say_changedReady: 'a design that is ready for development changes', say_pull: 'there is a new pull request',
    act_tag: 'add a tag', act_field: 'change a field', act_comment: 'add a comment', act_email: 'send an e-mail', act_slack: 'post to Slack', act_teams: 'post to Microsoft Teams',
    labelTag: 'Tag', labelField: 'Field', labelValue: 'Value', labelTo: 'Send it to', reporter: 'Reporter', personIn: 'Person in the field {name}', labelChannel: 'Channel', channelHint: '#design',
    labelText: 'Own words (optional)', labelLang: 'Language of the message', english: 'English', turkish: 'Turkish',
    save: 'Save rule', test: 'Send a test message', testing: 'Sending…', tested: 'The message has arrived. Look into the channel.',
    testedTeams: 'Teams has taken the message. Look into the channel. If nothing is there, the run history of the workflow in Power Automate says why.',
    edit: 'Edit', deleteIt: 'Delete', deleteAsk: 'Delete this rule?', ruleOn: 'On', ruleOff: 'Off', saved: 'The rule was saved. It acts from now on.', savedOff: 'The rule was saved. It is switched off.',
    savedNoTag: 'The rule was saved. YouTrack did not let you create the tag, so the rule creates its own. Nobody can take that one off an issue.',
    notRun: 'Has not acted yet', lastRun: 'Acted {time} in {id}', failed: '{id}, {time}: {problem}',
    silent: '{service} stopped answering {time}. The messages wait for up to a day and go out when it answers again.',
    hint_linked: 'Designs that are linked already do not count.', hint_changed: 'People save often, so a change counts when the design has rested for 15 minutes, or after two hours of work. In resolved issues only rules with a condition act on changes.',
    hint_pull: 'The project needs a connection to its Git server: project settings, Version Control.', hint_tag: 'If there is no such tag, the app creates one in your name. Everybody sees the tag, and anybody who can change an issue can take it off.',
    hint_field: 'Issues that are resolved already stay as they are.', hint_email: 'Only people who can see the issue get it. The person who links a design gets no e-mail about it.',
    hint_slack: 'Invite the Slack app to the channel first: write /invite @ and its name there. For a private channel, enter the ID, which Slack shows at the end of the channel details.', hint_teams: 'The workflow in Power Automate decides which channel or chat gets the message.',
    hint_restricted: 'About issues with restricted visibility the channel learns only the ID, the address and what happened.',
    pb_hiddenTag: 'There is a tag with this name already, but not everybody sees it. Let its owner share it with everybody, or choose another name.', pb_resolved: 'The issue was resolved already, so the field stayed as it was.',
    pb_noField: 'The project no longer has this field or this value. Edit the rule.', pb_nobody: 'Nobody could get the e-mail: the field was empty, or the person cannot see the issue.',
    pb_refused: 'YouTrack or another workflow did not allow it. The log of the app has the details.', pb_noAnswer: 'The message may not have arrived: the service did not answer in time, or it had a problem. The log of the app has the details.', pb_again: 'The message may not have arrived yet. The app will send it again.',
    pb_away: 'The message may not have arrived, and nobody needs it anymore: somebody has deleted the issue, or moved it to another project.',
    pb_busy: 'The service accepts no more messages at the moment. Try again in a few minutes.',
    pb_slackNone: 'The app has no Slack token yet. A YouTrack administrator enters it in the settings of the app.', pb_slackChannel: 'Slack does not know this channel, it is archived, the Slack app was not invited to it, or only some people may write there. For a private channel, enter the ID instead of the name.',
    pb_slackToken: 'Slack refused the token: it is wrong, has expired or was revoked, or it lacks the permission chat:write.', pb_slackRefused: 'Slack refused the message. The log of the app has the details.',
    pb_teamsNone: 'The app has no Teams workflow yet. A YouTrack administrator enters its address and its signature in the settings of the app.',
    pb_teamsSplit: 'The address of the Teams workflow still contains its signature. Move what follows sig= to the field for the signature.',
    pb_teamsAddress: 'The address of the Teams workflow is not one of Power Automate. Copy it again.', pb_teamsRefused: 'The Teams workflow refused the message. Its address or signature is wrong or has changed, it is switched off, or it does not let everybody ("Anyone") start it. The log of the app has the details.',
    part_when: 'Choose when the rule acts.', part_do: 'Choose what the rule does.', part_only: 'Choose a value, or let the rule act in any case.', part_tag: 'Enter the name of a tag.',
    part_field: 'Choose a field and a value.', part_to: 'Choose who gets the e-mail.', part_channel: 'Enter the name or the ID of a channel, such as #design. Messages to single people are not possible.',
    part_gone: 'Somebody else has deleted this rule.', part_full: 'A project can have up to 30 rules.', err_rule: 'YouTrack did not accept the rule. Check what you have chosen.'
  },
  tr: {
    designs: 'Tasarımlar', automation: 'Otomasyon', autoIntro: "Kurallar, bağlı bir Figma tasarımına bir şey olduğunda kendiliğinden çalışır. Birkaç dakika içinde, YouTrack'in iş akışı hesabıyla çalışırlar.",
    addRule: 'Kural ekle', chooseTemplate: 'Size gerekeni seçin. Sonraki adımda her şeyi değiştirebilirsiniz.', use: 'Kullan', custom: 'Başka bir şey', customUse: 'Kendi kuralınızı yazın',
    when_linked: 'Bir tasarım bağlandığında', when_ready: 'Bir tasarım geliştirmeye hazır olduğunda', when_completed: 'Bir tasarım tamamlandığında',
    when_changed: 'Bir tasarım değiştiğinde', when_changedReady: 'Geliştirmeye hazır bir tasarım değiştiğinde', when_pull: 'Tasarımı olan bir kayıt için yeni pull request açıldığında',
    only: ' ve {field} alanı {value} ise', onlyBusy: ' ve kayıt üzerinde çalışılıyorsa',
    do_tag: '{tag} etiketini ekle', do_field: '{field} alanını {value} yap', do_comment: 'kayda yorum ekle', do_email: '{to} alanındaki kişiye e-posta gönder', do_reporter: 'kaydı açan kişiye e-posta gönder',
    do_slack: "Slack'te {channel} kanalına yaz", do_teams: "Microsoft Teams'e yaz", any_field: 'bir alanı değiştir', any_slack: "Slack'te bir kanala yaz", any_email: 'atanan kişiye e-posta gönder',
    form: 'Kural', labelWhen: 'Ne zaman', labelOnly: 'Hangi durumda', labelDo: 'Ne yapılsın', labelIs: 'değeri', always: 'her durumda', choose: 'Seçin…',
    say_linked: 'bir tasarım bağlandığında', say_ready: 'bir tasarım geliştirmeye hazır olduğunda', say_completed: 'bir tasarım tamamlandığında', say_changed: 'bir tasarım değiştiğinde',
    say_changedReady: 'geliştirmeye hazır bir tasarım değiştiğinde', say_pull: 'yeni bir pull request açıldığında',
    act_tag: 'etiket ekle', act_field: 'bir alanı değiştir', act_comment: 'yorum ekle', act_email: 'e-posta gönder', act_slack: "Slack'e yaz", act_teams: "Microsoft Teams'e yaz",
    labelTag: 'Etiket', labelField: 'Alan', labelValue: 'Değer', labelTo: 'Kime', reporter: 'Kaydı açan kişi', personIn: '{name} alanındaki kişi', labelChannel: 'Kanal', channelHint: '#tasarim',
    labelText: 'Kendi cümleniz (isteğe bağlı)', labelLang: 'Mesajın dili', english: 'İngilizce', turkish: 'Türkçe',
    save: 'Kuralı kaydet', test: 'Deneme mesajı gönder', testing: 'Gönderiliyor…', tested: 'Mesaj ulaştı. Kanala bakın.',
    testedTeams: "Teams mesajı aldı. Kanala bakın. Mesaj orada yoksa nedenini Power Automate'teki iş akışının çalıştırma geçmişi gösterir.",
    edit: 'Düzenle', deleteIt: 'Sil', deleteAsk: 'Bu kural silinsin mi?', ruleOn: 'Açık', ruleOff: 'Kapalı', saved: 'Kural kaydedildi. Bundan sonra çalışır.', savedOff: 'Kural kaydedildi. Şu an kapalı.',
    savedNoTag: 'Kural kaydedildi. YouTrack etiketi oluşturmanıza izin vermedi, bu yüzden kural kendi etiketini oluşturur. Onu kayıttan kimse kaldıramaz.',
    notRun: 'Henüz çalışmadı', lastRun: '{time} çalıştı: {id}', failed: '{id}, {time}: {problem}',
    silent: '{service} {time} yanıt vermeyi bıraktı. Mesajlar en fazla bir gün bekler, yeniden yanıt verince gider.',
    hint_linked: 'Şu anda bağlı olan tasarımlar sayılmaz.', hint_changed: 'İnsanlar sık kaydeder; bu yüzden bir değişiklik, tasarıma 15 dakika dokunulmadığında ya da iki saatlik çalışmanın sonunda sayılır. Çözülmüş kayıtlardaki değişikliklerde yalnız koşulu olan kurallar çalışır.',
    hint_pull: 'Projenin Git sunucusuna bağlı olması gerekir: proje ayarları, Version Control.', hint_tag: 'Böyle bir etiket yoksa uygulama onu sizin adınıza oluşturur. Etiketi herkes görür, kaydı değiştirebilen herkes kaldırabilir.',
    hint_field: 'Zaten çözülmüş kayıtlar olduğu gibi kalır.', hint_email: 'Yalnız kaydı görebilen kişilere gider. Tasarımı bağlayan kişiye, kendi bağladığı tasarım için e-posta gitmez.',
    hint_slack: 'Önce Slack uygulamasını kanala davet edin: kanala /invite @ ve uygulamanın adını yazın. Özel bir kanal için, Slack\'in kanal ayrıntılarının sonunda gösterdiği kimliği girin.', hint_teams: "Mesajın hangi kanala ya da sohbete gideceğini Power Automate'teki iş akışı belirler.",
    hint_restricted: 'Görünürlüğü kısıtlı kayıtlarda kanala yalnız kaydın kimliği, adresi ve ne olduğu yazılır.',
    pb_hiddenTag: 'Bu adda bir etiket zaten var ama onu herkes göremiyor. Sahibi etiketi herkesle paylaşsın ya da başka bir ad seçin.', pb_resolved: 'Kayıt zaten çözülmüştü, bu yüzden alan olduğu gibi kaldı.',
    pb_noField: 'Projede artık bu alan ya da bu değer yok. Kuralı düzenleyin.', pb_nobody: 'E-postayı alabilecek kimse yoktu: alan boştu ya da kişi kaydı göremiyor.',
    pb_refused: 'YouTrack ya da başka bir iş akışı buna izin vermedi. Ayrıntılar uygulamanın günlüğünde.', pb_noAnswer: 'Mesaj ulaşmamış olabilir: servis zamanında yanıt vermedi ya da bir sorunu vardı. Ayrıntılar uygulamanın günlüğünde.', pb_again: 'Mesaj henüz ulaşmamış olabilir. Uygulama onu yeniden gönderecek.',
    pb_away: 'Mesaj ulaşmamış olabilir ama artık gerekli değil: kayıt silinmiş ya da başka bir projeye taşınmış.',
    pb_busy: 'Servis şu anda daha fazla mesaj kabul etmiyor. Birkaç dakika sonra yeniden deneyin.',
    pb_slackNone: 'Uygulamada henüz Slack anahtarı yok. Bir YouTrack yöneticisi, anahtarı uygulamanın ayarlarına girmelidir.', pb_slackChannel: 'Slack bu kanalı bilmiyor, kanal arşivlenmiş, Slack uygulaması kanala davet edilmemiş ya da orada yalnız belirli kişiler yazabiliyor. Özel bir kanalın adı yerine kimliğini girin.',
    pb_slackToken: 'Slack anahtarı kabul etmedi: yanlış, süresi dolmuş, iptal edilmiş ya da chat:write izni yok.', pb_slackRefused: 'Slack mesajı kabul etmedi. Ayrıntılar uygulamanın günlüğünde.',
    pb_teamsNone: 'Uygulamada henüz Teams iş akışı yok. Bir YouTrack yöneticisi, iş akışının adresini ve imzasını uygulamanın ayarlarına girmelidir.',
    pb_teamsSplit: 'Teams iş akışının adresinde imza hâlâ duruyor. sig= sonrasını imza alanına taşıyın.',
    pb_teamsAddress: "Teams iş akışının adresi bir Power Automate adresi değil. Yeniden kopyalayın.", pb_teamsRefused: 'Teams iş akışı mesajı kabul etmedi. Adresi ya da imzası yanlış ya da değişmiş, iş akışı kapatılmış ya da onu herkesin ("Anyone") başlatmasına izin vermiyor. Ayrıntılar uygulamanın günlüğünde.',
    part_when: 'Kuralın ne zaman çalışacağını seçin.', part_do: 'Kuralın ne yapacağını seçin.', part_only: 'Bir değer seçin ya da kuralı her durumda çalıştırın.', part_tag: 'Bir etiket adı girin.',
    part_field: 'Bir alan ve bir değer seçin.', part_to: 'E-postanın kime gideceğini seçin.', part_channel: 'Bir kanalın adını ya da kimliğini girin, örneğin #tasarim. Tek kişilere mesaj gönderilemez.',
    part_gone: 'Bu kuralı başka biri sildi.', part_full: 'Bir projede en fazla 30 kural olabilir.', err_rule: 'YouTrack kuralı kabul etmedi. Seçtiklerinizi kontrol edin.'
  }
};
