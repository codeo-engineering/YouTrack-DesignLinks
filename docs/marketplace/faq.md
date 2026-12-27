# Design Links for Figma FAQ

**Does everybody need a Figma account?**
No. Only the account behind the access token. Everybody who can read an issue sees the previews, names and statuses of its designs in YouTrack. For Figma's live view in a comment, and to open the file in Figma, people need access in Figma.

**Do our Figma files have to be public?**
No. They can stay private. Only the account of the token needs access to them, and the previews in YouTrack come from there.

**Who can see a design in YouTrack?**
Everybody who can read the issue. The app asks Figma with the account of its token, whoever is reading, so the access rights of the reader in Figma do not matter. Use an account that can open only the files your YouTrack users may see. A link to a single frame shows only this frame. The other frames are shown only for links to a file, a page or a section. Guests see the preview, but not the other frames.

**Who can read the comments and annotations from Figma?**
People who can update the issue. The viewer gets them from Figma when somebody clicks **Comments**, and the app does not store them. It shows open comments with their replies, and the annotations of the frame. To answer, go to Figma with **Reply in Figma**. The token needs the scope `file_comments:read` for the comments.

**Can we use the app in some projects only?**
Yes. An administrator selects the projects under **Administration > Apps**. In all others there is no panel in the issues, and links in descriptions and comments do nothing. Each project can also have a token, settings and rules of its own. Only the page **Design Links for Figma** in the main menu is there for everybody who can update issues; it links designs to issues of the selected projects only.

**Can we limit the app to some people?**
Yes. Under **Administration > Apps**, select the app, open **Access** and choose groups, teams or people under **Visibility**. Everybody else sees nothing of the app and gets no data from it, neither in YouTrack nor through the plugins. The regular checks, the automation and links in descriptions and comments go on for all issues of the selected projects.

**Who can link and remove designs?**
Everybody who has the permission **Update Issue** in the project. Links to designs that these people write in the description or in a comment are added, too, if the setting **Link designs from descriptions and comments** is on. Reporters without this permission can write a link, but it does not appear in the panel. A design stays linked when its comment is deleted or restricted later; remove it in the panel then.

**Which links work?**
Links to design files, branches, prototypes, FigJam boards, Slides and Make files on figma.com, to a whole file, a page, a section or a frame. Names, previews and statuses come from Figma's API; not every kind of file has all of them.

**Can I link several designs at once?**
Yes. Copy the links, paste them together into **Add design** and click **Link**. An issue can have up to 30 designs. When you link a whole file, a page or a section, the viewer shows its frames, and you can link single ones from there.

**Can I choose the order of the designs, and say what they are for?**
Yes. **Move to the front** in the menu of a design puts it first, and **Add a note** adds up to 200 characters below its name. Everybody who can read the issue sees the note.

**How do I get a small preview above the fields of the issue?**
Add the field "Design status" to the project (Getting Started, step 6). When it has a status, the issue shows its first design above the fields. The name of the field must contain "design" (or "tasar", for Turkish names), and its value must be Linked, Ready for dev or Completed. If you do not want the preview, use a field with another name: enter it in the settings of the app under **Custom field for the design status**.

**How up to date are the designs?**
When somebody who can update the issue opens it or comes back to it, the app asks Figma, and the newest state is usually there after a few seconds. When several people do so in the same minute, it can take a few minutes. In the background, it checks the linked files by itself, first those that somebody is working on. Up to about 120 linked files, a change usually arrives within one to three minutes. Figma limits the number of requests for each account, so it takes longer when more files are linked: about five minutes with 500 files, sometimes up to 20. With a hundred projects, it takes about ten minutes, and in rare cases more than an hour. The app then checks designs that nobody has changed for two hours less often, but usually at least every half hour. The first round takes longer, too, when many designs are linked at once. **Sync** checks all designs of an issue at once. Designs of resolved issues are checked once a day. In the other direction, a new summary or a changed visibility of an issue reaches its entry in Figma after about a minute.

**Why is there no live Figma file in the panel?**
YouTrack shows apps in a protected frame in which Figma's embed stays empty. In comments and descriptions, YouTrack embeds Figma itself. So the panel has a viewer with pictures, and the live view goes into a comment.

**Why does the name of the person sometimes not appear next to the last change?**
Figma tells only who changed the file last. The app shows the name when that change is the one of the design, and leaves it out when somebody has changed another part of the file since.

**What does "Ready for dev" mean?**
It is the status that designers set in Figma's Dev Mode for a frame or a section. The app reads it and shows it in the issue, in the All designs tab and in the field "Design status".

**An issue has several designs. What does the field "Design status" show?**
"Ready for dev" if at least one design is ready. Otherwise "Completed" if at least one is completed, and "Linked" in all other cases. The panel shows the status of each design. The app writes the field when this status changes; if you choose another value by hand, it stays until the next change.

**What can the automation do?**
A project administrator makes rules in the **All designs** tab, under **Automation**. A rule acts when a design is linked, becomes ready for development, is completed or changes, or when there is a new pull request for an issue with a design. It changes a field, adds a tag or a comment, sends an e-mail, or posts to Slack or Microsoft Teams. It can have a condition, for example only while the State is In Progress.

**Who gets the messages of a rule?**
Comments: everybody who can read the issue, in help desk projects also the person who asked. E-mails: the assignee, the reporter or the person in another field, but only people who can see the issue. Slack and Teams: everybody in the channel. About issues with restricted visibility, a channel learns only the ID, the address and what happened.

**Does the app work with Slack without a server of its own?**
Yes. You create a small Slack app in your own workspace, and YouTrack writes to Slack with its token. It can write only to channels to which somebody has invited it.

**What happens to messages when Slack or Teams is down?**
They wait for up to a day and go out a few minutes after the service answers again. The other rules go on in the meantime.

**What does the app write to our Figma files?**
Nothing, until you turn on **Show the issue in Figma**. Then it writes one entry in the Dev resources for each linked issue: its ID, summary and address. It appears in Dev Mode next to the design. Issues with restricted visibility appear without their summary. When you turn the setting off, the app deletes its entries. It never changes the design itself, and it writes no comments in Figma.

**What data leaves our YouTrack?**
What Figma needs: the keys of the linked files and frames, and, if you turn on **Show the issue in Figma**, the ID, the summary and the address of the linked issues. With the plugin *Issue Cards*, people put the ID, summary, state, assignee, priority and type of issues into a file at Figma, too; everybody who can open the file sees them. If you make rules for Slack or Teams: the ID, summary and address of the issue, the names and addresses of the designs or pull requests, the names of the Figma files, the name of the person who changed a design, and your own words. A test message contains the name of the project. The YouTrack server sends requests only to `api.figma.com`, `slack.com` and your Teams workflow. Browsers load previews and the live view from Figma's servers. The vendor receives nothing.

**Are the tokens safe?**
They are secret settings: YouTrack does not show them again and does not give them to browsers. The app sends each of them only to its own service. Give the Figma token only the scopes that Getting Started lists, and revoke it in Figma when you remove the app.

**Why does the Figma token stop working after some time?**
Figma lets personal access tokens expire after 90 days at the latest. The panel then says that Figma refused the token. Create a new one and enter it in the settings; the linked designs stay.

**We work with several Figma accounts. Is that possible?**
Yes, in two ways. The settings have a place for a second token: the app asks the first account for a file, and then the second one. And each project can have tokens of its own: enter them in the settings of the app for the project. There they replace the ones of the whole YouTrack. This also helps when a busy project uses up the requests that Figma allows an account.

**Does it work with YouTrack Server?**
Yes, with version 2026.2 or later. You install it from this page, as on YouTrack Cloud. If the server cannot reach JetBrains Marketplace, download the ZIP file from the **Versions** tab and upload it under **Administration > Apps**. The server must reach `api.figma.com` over HTTPS, through a proxy if you have one. Nothing has to be opened from the outside, so a server behind a VPN works.

**Do we need the plugins for Figma?**
No. The app works without them. *Issue Links for YouTrack* is for designers who want to create, link and change issues without leaving their file. *Issue Cards for YouTrack* brings issues to FigJam boards. To link designs, both need the app. Getting Started says where you download them.

**What do the plugins send?**
*Issue Links* sends nothing until you connect it: it opens YouTrack in your browser and puts the names and links of the selected layers into the address, and the name of the file or the project for the new issue. When you connect a plugin with a YouTrack token, it sends requests to the address of your YouTrack that you have entered, and to no other. *Issue Links* then asks for the issues of the open file by itself, with the key of the file. An address that somebody else stored in a file is never used before you agree.

**What does "All origins: Allow" change in YouTrack?**
Browsers let a website read answers of another address only when that address allows it. Plugins in Figma have no address of their own, so YouTrack can only allow all or none. With the setting, any website can send requests to your YouTrack from the browser of its visitors, but without their sign-in: it learns what guests can see, and the version of YouTrack. With a token, it could do what the owner of the token can do. YouTrack does not recommend the setting for general use. The app itself and *Issue Links* in the browser work without it.

**What are the plugins allowed to do in Figma?**
*Issue Links* reads the selection, the names of layers and the Dev resources of the file, and it stores its settings. It changes no layers. *Issue Cards* adds cards to the page, changes them, and replaces the sticky notes that you turn into issues.

**What does it cost?**
Nothing. The app and the plugins are free and open source under the Apache License 2.0.
