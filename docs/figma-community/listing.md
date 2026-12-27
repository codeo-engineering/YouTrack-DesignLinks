# Figma Community listings

Two plugins, each with a page of its own. They go to Figma Community, not to JetBrains Marketplace.

## How to publish a plugin

1. Turn on two-factor authentication in your Figma account. Figma asks for it.
2. Unpack the `…-public.zip` of the plugin to a folder.
3. In the Figma desktop app, open a file, choose **Plugins > Development > Import plugin from manifest…**, and select `manifest.json` in the folder. Start the plugin once and try it.
4. Click the Figma logo at the top left, choose **Plugins > Manage plugins**, click the three dots next to the plugin, and choose **Publish**.
5. Fill in the pages with the texts and pictures below. If Figma asks where to publish the plugin, choose **Community**. Then click **Publish**. Figma reviews the plugin and writes to you by e-mail.
6. Figma gives a plugin its ID when you publish it for the first time. Put that ID into the `manifest.json` of the plugin afterward.

Until the plugins are there, people download them from the release page on GitHub and add them by hand, as the installation guide says.

The public packages leave out `enablePrivatePluginApi`, which Figma allows only for plugins of an organization. So Issue Links asks for the link to a file once, and Issue Cards cannot link a new issue to the board.

# Issue Links for YouTrack

Upload `issue-links-for-youtrack-public.zip` (unpacked).

| Field | Text |
| --- | --- |
| Name | Issue Links for YouTrack |
| Tagline | Create, link and change YouTrack issues next to your designs |
| Category | Software development |
| Tags | youtrack, jetbrains, issue tracker, project management, handoff, dev mode |
| Icon | `icon-128.png` |
| Cover | `cover-1920x1080.png` |
| Support contact | an email address that the vendor reads |
| Price | Free |

## Description

You need YouTrack 2026.2 or later with the free app Design Links for Figma, and an account in that YouTrack.

Issue Links for YouTrack is a plugin for Figma that connects your designs with the issues of your team.

- Create an issue: select one or more layers and click Create issue. The names and the links of the layers are filled in.
- Link to an issue: click Link to issue and choose the issue. It then shows a preview of the design, the last change, and whether it is ready for development.
- See linked issues: the plugin lists the issues of the selected layer, or all issues of the file when nothing is selected. Without a token, it lists those of the page, if an administrator has turned on Show the issue in Figma in the app.
- Work on an issue: see its fields, description and comments next to the design, change the state or the assignee, and write a comment. For this, connect the plugin with a YouTrack token.
- Works in the design editor and in Dev Mode, in English and Turkish.

How to start: paste the address of any page of your YouTrack, and the link to the file. Both are saved in the file, so colleagues only have to confirm them. YouTrack Cloud and YouTrack Server both work.

With or without a token: without one, the plugin sends no requests. It opens YouTrack in your browser, where you are signed in, also behind a VPN. To work inside Figma, create a permanent token in your YouTrack profile and paste it into the plugin. An administrator has to allow requests from all origins in YouTrack for this, and the address has to begin with https.

Privacy: the token stays in Figma on your computer, and the plugin sends it only to the address of YouTrack that you entered. It changes no layers. It stores the address of your YouTrack, the ID of a project and the link to the file in the Figma file, and your answers on your computer. The vendor receives nothing.

Open source under the Apache License 2.0. Developed by Oğuzhan Cengiz, Codeo.

Figma is a trademark of Figma, Inc. YouTrack is a trademark of JetBrains s.r.o. (www.jetbrains.com). This plugin is not affiliated with or endorsed by Figma or JetBrains.

# Issue Cards for YouTrack

Upload `issue-cards-for-youtrack-public.zip` (unpacked).

| Field | Text |
| --- | --- |
| Name | Issue Cards for YouTrack |
| Tagline | Bring YouTrack issues to your board, and turn sticky notes into issues |
| Category | Software development |
| Tags | youtrack, jetbrains, issue tracker, project management, planning, sticky notes |
| Icon | `cards-icon-128.png` |
| Cover | `cards-cover-1920x1080.png` |
| Support contact | an email address that the vendor reads |
| Price | Free |

## Description

You need an account in YouTrack, version 2026.2 or later, Cloud or Server.

Issue Cards for YouTrack puts the issues of your team on a FigJam board, for planning, reviews and workshops.

- Add issues: search by ID, words or a YouTrack query, and add one card for each issue you choose. A card shows the summary, the state and the assignee.
- Turn sticky notes into issues: select the notes, choose the project, and each note becomes an issue. A card takes its place.
- Work on an issue: select a card to see the description and the comments, to change fields, and to write a comment.
- Sync cards: brings all cards of the page up to date.
- Project card: shows a project and how many of its issues are unresolved.
- Works in FigJam and in design files, in English and Turkish.

How to start: paste the address of any page of your YouTrack, create a permanent token in your YouTrack profile, and paste it into the plugin. An administrator has to allow requests from all origins in YouTrack, and the address has to begin with https.

Privacy: the token stays in Figma on your computer, and the plugin sends it only to the address of YouTrack that you entered. The plugin does what you may do in YouTrack, and nothing more. Everybody who can open the board sees the text on the cards. The vendor receives nothing.

Open source under the Apache License 2.0. Developed by Oğuzhan Cengiz, Codeo.

Figma and FigJam are trademarks of Figma, Inc. YouTrack is a trademark of JetBrains s.r.o. (www.jetbrains.com). This plugin is not affiliated with or endorsed by Figma or JetBrains.

# Data security questions, for both plugins

| Question | Answer |
| --- | --- |
| Does the plugin host a backend service? | No. |
| Does it send data to a service? | Only to the YouTrack whose address the user has entered, after the user has connected the plugin with a token. Every company has its own address, so `networkAccess` in the manifest is `"allowedDomains": ["*"]` with this reason. Issue Links sends nothing without a token; it opens the address of YouTrack in the browser. |
| Does it use authentication? | A permanent token of YouTrack that the user creates and enters. It goes to YouTrack in the header `Authorization`, over https only. |
| Does it store data from the Figma API? | Issue Links stores the address of YouTrack, a project ID and the link to the file in the file (plugin data), and the token and the user's answers on the computer of the user (client storage). Issue Cards stores in each card which issue it belongs to, the address of YouTrack and what the card shows, and the token on the computer of the user. |
| How are updates and vulnerabilities handled? | By the vendor, at the support contact. |
