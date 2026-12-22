# JetBrains Marketplace listing: Design Links for Figma

Texts and pictures for the page of Design Links for Figma on JetBrains Marketplace. Keep them in step with the app: the YouTrack team
tries every feature that the listing names and compares the names of menus and buttons.

## Where each text goes

| Marketplace field | File | Notes |
| --- | --- | --- |
| Name | — | `Design Links for Figma` (`title` in `manifest.json`, at most 30 characters). Always "… for Figma", never "Figma …": Figma's own examples show only the first form as correct. The approval guidelines (1.2.c) ask for an authorization for trademarks of others in a name; if the review refuses the name for that reason, use `Design Links`, which needs only `title` in `manifest.json` and `settings.json`. The app ID is `design-links`; never change it, YouTrack would treat the app as a new one. |
| Description | [description.html](description.html) | Paste it into the description editor and choose the Marketplace version as the source, so that later uploads do not replace it. |
| Description in the ZIP | `manifest.json` `description` | Plain text. YouTrack shows it under Administration > Apps. |
| Change notes | [change-notes.html](change-notes.html) | |
| Tags | [tags.txt](tags.txt) | Integration, Productivity. |
| Getting Started | [getting-started.html](getting-started.html) | The field takes HTML. `python docs/pages.py` makes it from [getting-started.md](getting-started.md). |
| Custom page "FAQ" | [faq.md](faq.md) | Custom pages take Markdown. |
| Privacy Policy, custom page "Privacy" | [privacy.md](privacy.md) | The Privacy Policy field needs a public address: https://github.com/codeo-engineering/YouTrack-DesignLinks/blob/main/docs/marketplace/privacy.md |
| Media | [screenshots/](screenshots/) | See below. The GIF goes first. |
| Short description | [short-description.txt](short-description.txt) | Not a Marketplace field. For the vendor's website and posts. |

## Pictures

All pictures are 1280×800. Upload them in this order; the ones of the installation can stay out if the page gets too long.

| File | Caption |
| --- | --- |
| demo.gif | All features of Design Links for Figma in two minutes |
| screenshot-1-designs-on-issue.png | Linked designs on an issue: preview, last change and "Ready for dev" |
| screenshot-2-add-design.png | Paste a Figma link to add a design |
| screenshot-3-preview.png | Click a preview to zoom in and go through the frames |
| screenshot-4-live-view.png | Figma's live view in a comment |
| screenshot-5-all-designs.png | All designs of the project, with search and a filter for the status |
| screenshot-6-board.png | An agile board with the field "Design status" as columns |
| screenshot-7-ready-comment.png | When a design is ready: a comment, and a command that changes the state |
| screenshot-8-settings.png | The settings of the app |
| screenshot-9-figma-plugin.png | The free plugin for Figma creates issues and lists the linked ones |
| screenshot-10-link-from-figma.png | Link a frame from Figma to an existing issue |
| installation/installation.gif | Installing Design Links for Figma, step by step |
| installation/step-01-token-in-figma.png | Step 1: create an access token in Figma (drawing) |
| installation/step-02-administration-apps.png | Step 2: open Administration > Apps |
| installation/step-03-add-app.png | Step 3: add the app |
| installation/step-04-settings.png | Step 4: paste the token into the settings and save |
| installation/step-05-projects.png | Step 5: choose the projects |
| installation/step-06-connection.png | Step 6: check the connection in the All designs tab |
| installation/step-07-design-status-field.png | Step 7 (optional): add the field "Design status" |
| installation/step-08-first-design.png | Step 8: link your first design |
| installation/step-09-figma-plugin.png | Step 9 (designers): add the plugin to Figma (drawing of the editor) |
| installation/step-10-youtrack-address.png | Step 10 (designers): enter the address of your YouTrack |
| installation/step-11-firewall.png | Step 11 (YouTrack Server): allow api.figma.com, port 443 |
| extra/dark-theme.png | Spare: the dark theme |
| extra/turkish.png | Spare: the Turkish texts |

Two videos, 1920×1080, with an American English voice and subtitles: `design-links-features.mp4` (2:51) and
`design-links-installation.mp4` (1:50).

**How they were made.** YouTrack in the pictures is a real YouTrack Server 2025.3 with the app in it. Three things are not real, and
each one is labeled in the picture: the page of Figma where you create a token, the design editor around the plugin, and the live view
in the comment. Figma's answers came from a test server.

The designs in the features video, in `demo.gif` and in the ten screenshots are screens of **Grand Antalya**, a game design from the vendor's
own Figma. The names of the frames were shortened, and the key in the links is invented: the address of the real file must not appear in
public. The people, the issues and the address of YouTrack are invented too. The pictures of the installation show an invented shop. The app
was called "Design Links" when the installation was filmed: the new name was written into those pictures afterwards, in the font of YouTrack.
The voice in both videos says the short name.

YouTrack 2025.3 does not have everything that 2026.2
has, so a small addition in the browser stood in for it: the badge "Updated", the link page that is already filled in, and the default
values of the settings. Take the pictures of these parts again as soon as the app runs on a YouTrack 2026.2 or later, and check where
the All designs tab is there: in 2025.3 it is in the list on the left of the project, under Project Settings.

## Notes for the review by JetBrains

Paste this into the message to the reviewers, because the checklist asks about synchronous requests:

> Everything that changes YouTrack uses async requests (`doAsync` with `asyncFunctions`). Three endpoints wait for an answer with
> `doSync`: `designs/frames`, `designs/images`, and `project/status`, which only hand an answer of Figma on to the widget, and
> they change no data. All requests go to `https://api.figma.com` with a token from a secret setting. Issue data is sent to
> Figma only after an administrator turns on "Show the issue in Figma". To test the app you need a Figma account; any design
> file works.

## Before you publish

Needs the vendor:

- [x] **Public repository:** an open-source license needs a public address of the source code. It is https://github.com/codeo-engineering/YouTrack-DesignLinks, in `url` in `manifest.json`.
- [ ] **Vendor profile:** a website and an email address that work, the declaration whether the vendor is a trader, and two-factor authentication.
- [ ] **License field:** Apache License 2.0, with the address https://github.com/codeo-engineering/YouTrack-DesignLinks/blob/main/LICENSE.
- [ ] **Price:** the app is free: choose "Free".
- [ ] **Videos:** upload both to YouTube with their subtitles and add the links under Media, after the GIF.
- [ ] Upload the ZIP as a hidden app first and install it from Marketplace on a second YouTrack, to check the paths in Getting Started. If nobody answers within 3–4 working days, write to marketplace@jetbrains.com.

Only `design-links.zip` goes to the Marketplace. `design-links-server-2025.zip` waits for its requests, which the Marketplace does
not accept in a new app.

Keep out of the listing, because it was not measured or is not true: "secure", "GDPR compliant", "real time", "official".
