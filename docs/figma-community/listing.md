# Figma Community listing: Issue Links for YouTrack

Upload `issue-links-for-youtrack-public.zip` (unpacked): Figma gives the plugin its ID when you publish it for the first time. Put that ID into `figma-plugin/manifest.json` afterwards.

| Field | Text |
| --- | --- |
| Name | Issue Links for YouTrack |
| Tagline | Create YouTrack issues from your layers and link designs to them |
| Category | Software development |
| Tags | youtrack, jetbrains, issue tracker, project management, handoff, dev mode |
| Icon | `icon-128.png` |
| Cover | `cover-1920x1080.png` |
| Support contact | an email address that the vendor reads |
| Price | Free |

## Description

You need YouTrack 2026.2 or later with the free app Design Links for Figma, and an account in that YouTrack.

Issue Links for YouTrack is a plugin for Figma that connects your designs with the issues of your team.

- Create an issue: select one or more layers and click Create issue. YouTrack opens in your browser with the names and the links filled in.
- Link to an issue: click Link to issue and choose the issue in YouTrack. It then shows a preview of the design, the last change, and whether it is ready for development.
- See linked issues: the plugin lists the issues of the selected layer or of the whole page. For this, an administrator turns on "Show the issue in Figma" in the app Design Links for Figma.
- Works in the design editor and in Dev Mode, in English and Turkish.

How to start: paste the address of any page of your YouTrack, and the link to the file. Both are saved in the file, so colleagues only have to confirm them. YouTrack Cloud and YouTrack Server both work, also behind a VPN.

Privacy: the plugin sends no requests and needs no password or token. It opens pages of your YouTrack in your browser; the address of the page contains the names and links of the layers that you chose. It changes no layers. It stores the address of your YouTrack, the ID of a project and the link to the file in the Figma file, and your answers on your computer.

Open source under the Apache License 2.0. Developed by Oğuzhan Cengiz, Codeo.

Figma is a trademark of Figma, Inc. YouTrack is a trademark of JetBrains s.r.o. (www.jetbrains.com). This plugin is not affiliated with or endorsed by Figma or JetBrains.

## Data security questions

| Question | Answer |
| --- | --- |
| Does the plugin host a backend service? | No. |
| Does it send data to a service? | No network requests; the manifest allows none (`"allowedDomains": ["none"]`). It opens the YouTrack address that the user entered in the browser. |
| Does it use authentication? | No. |
| Does it store data from the Figma API? | In the file (plugin data) and on the computer of the user (client storage): the address of YouTrack, a project ID, the link to the file. |
| How are updates and vulnerabilities handled? | By the vendor, at the support contact. |
