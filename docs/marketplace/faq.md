# Design Links for Figma FAQ

**Does everybody need a Figma account?**
No. Only the account behind the access token. Everybody who can read an issue sees the previews, names and statuses of its designs in YouTrack. For Figma's live view in a comment, and to open the file in Figma, people need access in Figma.

**Who can see a design in YouTrack?**
Everybody who can read the issue. The app uses one Figma account for all, so the access rights of the reader in Figma do not matter. Use an account that can open only the files your YouTrack users may see. A link to a single frame shows only this frame. The other frames are shown only for links to a file, a page or a section.

**Who can link and remove designs?**
Everybody who has the permission **Update Issue** in the project. Links to designs that these people write in the description or in a comment are added, too, if the setting **Link designs from descriptions and comments** is on. Reporters without this permission can write a link, but it does not appear in the panel.

**Which links work?**
Links to design files, prototypes, FigJam boards, Slides and Make files on figma.com, to a whole file, a page, a section or a frame. Names, previews and statuses come from Figma's API; not every kind of file has all of them.

**How up to date are the designs?**
The app checks the linked designs every 10 minutes, and when somebody who can edit the issue opens it. A new status usually arrives within 40 minutes, later in projects with many linked files, because Figma limits the number of requests. **Sync** gets it at once. Designs of resolved issues are checked once a day.

**Why is there no live Figma file in the panel?**
YouTrack shows apps in a protected frame in which Figma's embed stays empty. In comments and descriptions, YouTrack embeds Figma itself. So the panel has a viewer with pictures, and the live view goes into a comment.

**Why does the name of the person sometimes not appear next to the last change?**
Figma tells only who changed the file last. The app shows the name when that change is the one of the design, and leaves it out when somebody has changed another part of the file since.

**What does "Ready for dev" mean?**
It is the status that designers set in Figma's Dev Mode for a frame or a section. The app reads it and shows it in the issue, in the All designs tab and in the field "Design status".

**An issue has several designs. What does the field "Design status" show?**
"Ready for dev" if at least one design is ready. Otherwise "Completed" if at least one is completed, and "Linked" in all other cases. The panel shows the status of each design. The app writes the field when this status changes; if you choose another value by hand, it stays until the next change.

**What does the app write to our Figma files?**
Nothing, until you turn on **Show the issue in Figma**. Then it writes one entry in the Dev resources for each linked issue: its ID, summary and address. It appears in Dev Mode next to the design. Issues with restricted visibility appear without their summary. When you turn the setting off, the app deletes its entries. It never changes the design itself.

**What data leaves our YouTrack?**
Only what Figma needs: the keys of the linked files and frames, and, if you turn on **Show the issue in Figma**, the ID, the summary and the address of the linked issues. The YouTrack server sends requests only to `api.figma.com`. Browsers load previews and the live view from Figma's servers. The vendor receives nothing.

**Is the access token safe?**
It is a secret setting: YouTrack does not show it again and does not give it to browsers. The app sends it only to `api.figma.com`. Give it only the five scopes that Getting Started lists, and revoke it in Figma when you remove the app.

**Why does the token stop working after some time?**
Figma lets personal access tokens expire after 90 days at the latest. The panel then says that Figma refused the token. Create a new one and enter it in the settings; the linked designs stay.

**Can projects use different Figma accounts?**
Yes. Enter a token in the settings of the app for the project. It replaces the one of the whole YouTrack there.

**Does it work with YouTrack Server?**
Yes, with version 2026.2 or later. The server must reach `api.figma.com` over HTTPS, through a proxy if you have one. Nothing has to be opened from the outside, so a server behind a VPN works.

**Do we need the plugin for Figma?**
No. The app works without it. The plugin is for designers who want to create and link issues without leaving their file for long. The plugin does not work without the app.

**What does the plugin send?**
Nothing by itself: its manifest allows no network requests. It opens YouTrack in your browser and puts the names and links of the selected layers into the address. The address of your YouTrack is stored in the Figma file, so that colleagues only have to confirm it. An address that somebody else stored in a file is never used before you agree.

**What is "Issue Links for YouTrack" allowed to do in Figma?**
It reads the selection, the names of layers and the Dev resources of the file, and it stores its settings. It changes no layers.

**Does it replace Figma's app for another issue tracker?**
It brings the same ideas to YouTrack: designs in the issue, "Ready for dev", the issue in Dev Mode and a plugin. It is an independent app and shares no code or service with Figma's app for another issue tracker.

**What does it cost?**
Nothing. The app and the plugin are free and open source under the Apache License 2.0.
