# JetBrains Marketplace listing: Design Links for Figma

Texts and pictures for the page of Design Links for Figma on JetBrains Marketplace. Keep them in step with the app: the YouTrack team
tries every feature that the listing names and compares the names of menus and buttons.

## Where each text goes

| Marketplace field | File | Notes |
| --- | --- | --- |
| Name | — | `Design Links for Figma` (`title` in `manifest.json`, at most 30 characters). Always "… for Figma", never "Figma …": Figma's own examples show only the first form as correct. The approval guidelines (1.2.c) ask for an authorization for trademarks of others in a name; if the review refuses the name for that reason, use `Design Links`: change `title` in `manifest.json` and `settings.json`, and then replace "Design Links for Figma" in all other files (the entry in the main menu, the titles of the pages, the texts of the app and the plugins, the logos, NOTICE and the documents). The app ID is `design-links`; never change it, YouTrack would treat the app as a new one. |
| Description | [description.html](description.html) | Paste it into the description editor and choose the Marketplace version as the source, so that later uploads do not replace it. |
| Description in the ZIP | `manifest.json` `description` | Plain text. YouTrack shows it under Administration > Apps. |
| Change notes | [change-notes.html](change-notes.html) | |
| Tags | [tags.txt](tags.txt) | One in each line: Integration, Productivity, Issue View, Workflow. |
| Getting Started | [getting-started.html](getting-started.html) | The field takes HTML. `python docs/pages.py` makes it from [getting-started.md](getting-started.md). |
| Custom page "FAQ" | [faq.md](faq.md) | Custom pages take Markdown. |
| Privacy Policy, custom page "Privacy" | [privacy.md](privacy.md) | The Privacy Policy field needs a public address: https://github.com/codeo-engineering/YouTrack-DesignLinks/blob/main/docs/marketplace/privacy.md |
| Media | [screenshots/](screenshots/) | See below. The three GIFs go first. |
| Short description | [short-description.txt](short-description.txt) | Not a Marketplace field. For the vendor's website and posts. |

## Pictures

All pictures are 1280×800. The three GIFs go first, one for each part of the video: features, installation, Slack and Teams. The step pictures of the installation can stay out if the page gets too long.

| File | Caption |
| --- | --- |
| demo.gif | The features of Design Links for Figma, step by step |
| installation/installation.gif | Installing Design Links for Figma, step by step |
| installation/slack-and-teams.gif | Connecting Slack and Microsoft Teams, step by step (the pages of Slack and Teams are drawings) |
| screenshot-01-designs-on-issue.png | Linked designs on an issue: preview, last change and "Ready for dev", and the first design above the fields |
| screenshot-02-add-design.png | Paste one Figma link, or several at once |
| screenshot-03-preview.png | Click a preview to zoom in, go through the frames, and open Dev Mode or the prototype |
| screenshot-04-comments-and-annotations.png | Open comments and annotations from Figma next to the design, here in the whole window |
| screenshot-05-live-view.png | Figma's live view in a comment |
| screenshot-06-all-designs.png | All designs of the project, with search and a filter for the status |
| screenshot-07-board.png | An agile board with the field "Design status" as columns |
| screenshot-08-automation.png | Automation: rules that act when something happens to a design |
| screenshot-09-ready-for-dev.png | A design became ready for development: a rule has changed the state and added a tag |
| screenshot-10-create-issue-in-figma.png | Issue Links for YouTrack: create an issue from a frame |
| screenshot-11-issue-next-to-design.png | Issue Links for YouTrack: see and change an issue next to the design |
| screenshot-12-figjam-cards.png | Issue Cards for YouTrack: issues as cards on a FigJam board |
| screenshot-13-link-from-figma.png | Link a frame from Figma to an existing issue in the browser |
| screenshot-14-settings.png | The settings of the app |
| installation/step-01-token-in-figma.png | Step 1: create an access token in Figma (drawing) |
| installation/step-02-administration-apps.png | Step 2: open Administration > Apps |
| installation/step-03-add-app.png | Step 3: add the app |
| installation/step-04-settings.png | Step 4: paste the token into the settings and save |
| installation/step-05-projects.png | Step 5: choose the projects |
| installation/step-06-connection.png | Step 6: check the connection in the All designs tab |
| installation/step-07-design-status-field.png | Step 7 (optional): add the field "Design status" |
| installation/step-08-first-design.png | Step 8: link your first design |
| installation/step-09-slack-and-teams.png | Step 9 (optional): connect Slack and Microsoft Teams |
| installation/step-10-download-plugins.png | Step 10 (designers): download the plugins from the release page on GitHub |
| installation/step-10-figma-plugins.png | Step 10 (designers): add the plugins to Figma (drawing of the editor) |
| installation/step-11-allow-all-origins.png | Step 11 (optional): let the plugins reach YouTrack |
| installation/step-12-token-in-youtrack.png | Step 12 (designers): create a token in YouTrack |
| installation/step-13-connect-plugin.png | Step 13 (designers): connect the plugin |
| installation/step-14-firewall.png | Step 14 (YouTrack Server): allow api.figma.com, port 443 |
| extra/dark-theme.png | Spare: the dark theme |
| extra/turkish.png | Spare: the Turkish texts |

One video, 1920×1080, with an American English voice and subtitles: `design-links-complete.mp4`. It has three parts, features, installation, and Slack and Microsoft Teams, because the page has room for one video. The same three parts also exist as videos of their own.

**How they were made.** They show YouTrack Server 2026.3 with version 1.1 of the app; YouTrack Cloud looks the same. These things are not
real, and each one is labeled in the picture: the page of Figma where you create a token, the unpacked ZIP file, the design editor and the
whiteboard around the plugins, the live view in the comment, and all pages of Slack and Microsoft Teams. The messages in them are those that the
app has sent. The release page on GitHub is the real one, without the list of what is new. The plugins themselves are the real ones, and they talk to the YouTrack of the pictures. The
answers of Figma, Slack and Teams came from a test server.

There are two examples. **Juniper Shop** is an invented online shop. **Grand Antalya** is a game design from the vendor's own Figma: the names
of its frames were shortened, and the key in the links is invented, because the address of the real file must not appear in public. The people,
the issues and the address of YouTrack are invented too.

## Notes for the review by JetBrains

Paste this into the message to the reviewers, because the checklist asks about synchronous requests:

> Everything that changes YouTrack uses async requests (`doAsync` with `asyncFunctions`). Five endpoints wait for an answer with a
> `*Sync` call: `designs/frames`, `designs/images`, `designs/remarks` (open comments and annotations of a frame), `project/status` and
> `project/rules/test`. A person in a widget is waiting for each of them, they hand the answer on in the same request, and they change no
> YouTrack entities.
>
> Two rules run every minute. Their searches are focused: "Update linked Figma designs" returns up to 13 issues of a project, and only when
> linked files are due. While people work on designs, or when hundreds of files are linked, that can be every minute, otherwise every second
> to fifth minute, and in a small quiet project of a very large installation every tenth to 30th minute.
> "Run the automation for Figma designs" returns issues only when something has happened to a design.
>
> Requests go to `https://api.figma.com` with a token from a secret setting, and, only if an administrator sets them up and makes rules for
> them, to `https://slack.com` and to a Microsoft Teams workflow on `logic.azure.com` or `api.powerplatform.com`. Issue data goes to Figma
> only after an administrator turns on "Show the issue in Figma". The description says what leaves YouTrack, and links to the privacy
> policy. To test the app you need a Figma account; any design file works.

## Before you publish

Needs the vendor:

- [x] **Public repository:** an open-source license needs a public address of the source code. It is https://github.com/codeo-engineering/YouTrack-DesignLinks, in `url` in `manifest.json`.
- [x] **Release on GitHub:** the texts send people to https://github.com/codeo-engineering/YouTrack-DesignLinks/releases/latest for the plugins. The release has the files `design-links.zip`, `issue-links-for-youtrack.zip`, `issue-cards-for-youtrack.zip` and `design-links-server-2025.zip`. Make a new release before you upload a new version of the app: the reviewers try the plugins, too.
- [ ] **Vendor profile:** a website and an email address that work, the declaration whether the vendor is a trader, and two-factor authentication.
- [ ] **License field:** Apache License 2.0, with the address https://github.com/codeo-engineering/YouTrack-DesignLinks/blob/main/LICENSE.
- [ ] **Price:** the app is free: choose "Free".
- [ ] **Video:** upload `design-links-complete.mp4` to YouTube with its subtitles, its cover and the texts from `design-links-complete-youtube.txt`, and paste its address into **Preview Video** under Media.
- [ ] Upload the ZIP as a hidden app first and install it from Marketplace on a second YouTrack, to check the paths in Getting Started. If nobody answers within 3–4 working days, write to marketplace@jetbrains.com.

One file goes to the Marketplace, `design-links.zip`. It is for YouTrack Cloud and for YouTrack Server 2026.2 or later. On the page of the app,
people enter the address of their YouTrack and click **Install**. For a server that cannot reach the Marketplace, they download the same ZIP
file from the **Versions** tab.

`design-links-server-2025.zip` stays out of the Marketplace, because it waits for its requests, which the Marketplace does not accept in a
new app. The plugins stay out, too: they go to the release on GitHub, and to Figma Community.

Keep out of the listing, because it was not measured or is not true: "secure", "GDPR compliant", "real time", "official".
