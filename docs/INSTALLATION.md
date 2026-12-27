# Installation and use

Design Links for Figma is made for YouTrack Cloud and for YouTrack Server 2026.2 or later. Both use the same file. There are three parts. The first one is enough; the plugins are for designers who want them.

| Part | File | Where it goes |
| --- | --- | --- |
| **Design Links for Figma** (app for YouTrack) | `design-links.zip` | YouTrack Cloud or YouTrack Server, version 2026.2 or later |
| **Issue Links for YouTrack** (plugin for design files and Dev Mode) | `issue-links-for-youtrack.zip` | Figma desktop app |
| **Issue Cards for YouTrack** (plugin for FigJam: cards and sticky notes) | `issue-cards-for-youtrack.zip` | Figma desktop app |

**Where are the files?** On the [release page](https://github.com/codeo-engineering/YouTrack-DesignLinks/releases/latest). Unpack only the plugins, not the app.

**Watch it first:** [installation.gif](marketplace/screenshots/installation/installation.gif) shows the installation without sound, and the [pictures beside it](marketplace/screenshots/installation/) show each step. Three videos with a voice, about the installation, about all features, and about Slack and Microsoft Teams, are on the page of the app on JetBrains Marketplace as soon as it is published there.

**Which version of YouTrack do you have?** Add `/api/config?fields=version` to its address in the browser. The app needs 2026.2 or later. For the older YouTrack Server 2025.3 there is a [package of its own](YOUTRACK-SERVER-2025.3.md).

**Coming from version 1.0?** Upload the new ZIP in the same place. The linked designs stay, and the menu gets the new name and logo. The settings for comments and for the command are gone; **Automation** takes their place, so make a rule for the same (part 3). To see comments from Figma, the access token needs the scope `file_comments:read`: create a new token if yours does not have it.

## 1. Install the app in YouTrack (administrator)

1. **Get an access token in Figma.** In Figma, open **Settings > Security > Personal access tokens** and generate a token with the scopes `file_content:read`, `file_metadata:read` and `current_user:read`.
   - Add `file_comments:read` to show the comments from Figma in YouTrack.
   - Add `file_dev_resources:read` and `file_dev_resources:write` to show issues in Figma (step 7).
   - Your files can stay private; only this account has to be able to open them. If you can, use a separate Figma account and share only the files that are needed with it: everybody who can read an issue sees the previews of its designs.
   - The account needs a Full or Dev seat. With a View seat, Figma allows only a few file requests a month.
   - The token expires after 90 days at the latest. The panel says so when it happens. Enter a new one as in step 3.
2. **Install the app.** In YouTrack, open **Administration > Apps** and click **Add app…** at the top right. YouTrack Cloud and YouTrack Server work the same way.
   - **Upload ZIP file…:** select `design-links.zip`. Do not unpack it.
   - **Browse JetBrains Marketplace…:** as soon as the app is on JetBrains Marketplace, this is the better way, because YouTrack then tells you about new versions. On the page of the app, enter the address of your YouTrack, click **Install**, and confirm it in YouTrack. If your server cannot reach the Marketplace, download the ZIP file from the **Versions** tab of this page, and upload it.
3. **Enter the token.** Under **Administration > Apps**, open **Design Links for Figma**, go to **Settings**, paste the token into **Figma access token** and click **Save**.
   - If some files belong to another account, for example to the one of an agency, enter its token under **Figma access token of a second account**. The app tries the first account, and then the second one.
   - A project can have tokens of its own: enter them in the settings of the app for this project.
4. **Choose the projects.** On the **Projects** tab, click **Manage projects**, select the projects and click **Save**. In all other projects there is no panel, and no design can be linked. If only some people should see the app, choose them on the **Access** tab under **Visibility**.
5. **Check the connection.** Open the project and choose **All designs** in the list on the left. The page must say "Connected to Figma …". If it does not, it says why.
6. **Add the status field (optional, recommended).** In the settings of the project, use **Custom Fields > Add field to project …** to add a field with the name `Design status` and the type `enum` with a single value. Then open the **All designs** tab and click **Add missing values**: the app adds Linked, Ready for dev and Completed. When an issue has several designs, the field shows what needs attention: Ready for dev if one of them is ready, otherwise Completed if one of them is completed, otherwise Linked. To see it on the cards of a board, show the field in the card settings of the board. With this field, issues also show a small preview of their first design above the fields.
7. **Show issues in Figma (optional).** **Show the issue in Figma** is off until you turn it on. Then the app sends the ID, the summary and the address of the issue to Figma, where it appears in Dev Mode next to the design. Everybody who can open the file sees it. The summary of issues with restricted visibility is not sent. Everybody with the permission **Update Issue** can add such an entry to the files that the Figma account of the app can edit.

### YouTrack Server only

| Topic | What to do |
| --- | --- |
| Firewall | The server must reach `api.figma.com` on port 443. If you use Slack, it must also reach `slack.com`; for Teams, the address of every workflow that you use (`….logic.azure.com` or `….api.powerplatform.com`). Nothing has to be opened from the outside. |
| Proxy | If the server uses a proxy, add `-Dhttps.proxyHost=…` and `-Dhttps.proxyPort=…` to `conf/youtrack.jvmoptions` and restart YouTrack. |
| Certificates | If the proxy opens HTTPS traffic with its own certificate, import this certificate under **Administration > Server Settings > SSL Certificates**. |
| Base URL | The base URL of YouTrack must be the address that people open in their browser, with its path if it has one, such as `/youtrack`. The links to issues in Figma, Slack and Teams are made from it. If it is `localhost`, the app writes no links to Figma. |
| E-mail | The e-mails of the automation go out with YouTrack's own settings: **Administration > Server Settings > Global Settings > Notifications**. |
| Previews | The browser of each person loads the pictures directly from Figma. On computers without internet access the pictures are missing; everything else works. |

If the server cannot reach Figma, the **All designs** tab of the project says why: address, certificate, timeout or proxy. The log of the app has the details.

## 2. Use it in YouTrack

- **Link a design:** in Figma, select a frame or a section, or nothing at all for the current page, and choose **Share > Copy link**. For the whole file, delete the `?` and everything after it from the link. In the **Designs** panel of the issue, click **Add design**, paste, and click **Link**. You can paste many links at once. The names and pictures come within a few seconds.
- **Link by writing:** it is enough to write the link in the description or in a comment. You need the permission **Update Issue** for this; links from people who can only create issues are not added. If you have a shared account that creates issues from e-mails, do not give it **Update Issue**, or every link from outside is added.
- **Look at a design:** click the picture to open the viewer. Scroll or drag to move, and hold Ctrl or Cmd while you scroll to zoom. **Fill the width** uses the whole width, and the arrows lead to the other designs of the issue. The list on the left shows the frames of a file, page or section, and **Link this frame** links the one on the screen to the issue. **Inspect in Figma** opens Dev Mode, **Open as prototype** the prototype, and **Open in the whole window** a page with the design alone.
- **Read the comments from Figma:** in the viewer, **Comments** shows the open comments and the annotations beside the picture. Only people who can update the issue see them.
- **Notes and order:** in the menu of a design (three dots), **Add a note** adds a short text, and **Move to the front** puts the design first. **Large previews** at the top of the panel makes the pictures bigger.
- **Live view:** choose **Add live view as a comment** or **Add prototype as a comment** in the menu of the design.
- **Updates:** when you open an issue that you can update, or come back to it, the panel gets the newest state from Figma after a few seconds. In the background, the app checks up to about 40 linked files every one or two minutes, and more files every few minutes. With 500 linked files, a change can take up to 20 minutes. With a hundred projects, it takes about ten minutes, and in rare cases more than an hour. **Sync** checks all designs of the issue at once. A design that changed since you last looked has the mark **Updated**.
- **All designs:** the **All designs** tab of the project. To search for issues, use `Design status: {Ready for dev}`.
- **Remove:** in the menu of the design. Its entry in Figma goes, too; when Figma does not answer, the app tries again later.

## 3. Automation (project administrator)

Open **Automation** in the **All designs** tab of the project. Choose one of the ready-made rules or make your own. When the project has rules already, click **Add rule** first.

| When | What happens |
| --- | --- |
| A design is linked, becomes ready for development, is completed, changes, or changes while it is ready; or the issue gets a new pull request | Change a field (for example State = Open), add a tag, write a comment, send an e-mail (to the assignee, the reporter or the person in a field), post to Slack, post to Teams |

- Rules act within a few minutes: fields, tags, comments and e-mails first, then Slack and Teams. A change counts when nobody has touched the design for 15 minutes, or after two hours of work. So not every save sends a message.
- Rules act as YouTrack's workflow account. If another workflow does not accept a change, the rule tries it several times, gives it up, and says why in its row. When Slack or Teams does not answer, the messages wait for up to a day and go out a few minutes after it answers again. When it answers with a problem of its own, the app tries again for about five hours. When the answer to a message does not come in time, or when Slack reports an internal error, the message may have arrived all the same. So the app sends it only one more time.
- If you see no tag with the name that you enter, the app creates one in your name when you save the rule. Everybody sees this tag, and anybody who can change an issue can take it off. If YouTrack does not let you create it, the rule creates a tag of its own, which nobody can take off an issue. A tag that is not shared cannot be used, and the form says so. The rule keeps its tag, also when somebody changes the rule who does not see this tag, or makes another one with the same name. When its tag is deleted or no longer shared, the rule takes another shared tag with this name. If there is none, it creates its own, but only if nobody has a tag with this name, not even a private one. Otherwise it adds no tag and says so in its row. Save the rule again to choose another one.
- Comments show the name and the link of the design or pull request to everybody who can read the issue, in help desk projects also to the customer.
- The rule for pull requests needs a project that is connected to its Git server: project settings, **Version Control**.

**Watch it first:** [slack-and-teams.gif](marketplace/screenshots/installation/slack-and-teams.gif) shows how to connect both services, make a rule and send a test message.

**Slack (once, administrator):**

1. At `https://api.slack.com/apps`, click **Create New App**, choose **Pick features** (Slack called it **From scratch** before) and click **Continue**. Enter a name and choose your workspace, click **Continue** until the page **Review your app**, and then **Create**. If Slack warns that the app cannot do anything yet, click **Create Anyway**: the next step adds the permission.
2. On the page **OAuth & Permissions**, add `chat:write` under **Bot Token Scopes**, click **Install to Workspace**, and copy the **Bot User OAuth Token**, which begins with `xoxb-`. Do not turn on token rotation in Slack: the token would expire after 12 hours, the app cannot renew it, and Slack does not let you turn rotation off again.
3. In YouTrack, paste it into **Slack: bot token** in the settings of the app.
4. In Slack, enter `/invite @` and the name of your app in the channel. The app can write only to channels to which somebody has invited it. The project administrator enters the channel in the rule: its name, or its ID if the channel is private or the Slack app is installed for a whole organization. The ID is at the bottom of the channel's details.

**Microsoft Teams (once, administrator):**

1. In Teams, open **More options (…)** next to the channel, choose **Workflows**, and search for the template **Send webhook alerts to a channel**. Choose the team and the channel, click **Save**, and copy the address of the webhook. Do not take the templates "from specific people" and "from people in an org": they accept only requests from people who are signed in with a Microsoft account, and YouTrack cannot sign in. Their address has no `&sig=`. If you build the workflow yourself, set **Who can trigger the flow?** to **Anyone**.
2. Split the address that you get: the part before `&sig=` goes into **Microsoft Teams: address of the workflow**, the part after `sig=` into **Microsoft Teams: signature**. The signature is a password, so YouTrack keeps it separately and secret.
3. A project that writes to another channel gets these two values in its own settings of the app.
4. The workflow belongs to the person who makes it, not to the team. Add a second owner in Power Automate, who can repair it when this person leaves the company. Otherwise the messages can stop, and YouTrack does not learn of it. If the owner has no premium license, Microsoft may switch the workflow off when no message has come for 90 days. Its owners get a notice 30 days before and can switch it on again.

**Send a test message** in the form of a rule posts to the channel at once. Teams confirms a message before it is in the channel. If nothing has come, open the workflow in Power Automate: its run history says why. Teams takes about 25 messages in five minutes. So the app sends up to 24 in five minutes, for all projects together, and the others after that.

## 4. Install the plugins for Figma

1. Download `issue-links-for-youtrack.zip`, and `issue-cards-for-youtrack.zip` if you want it, from the [release page](https://github.com/codeo-engineering/YouTrack-DesignLinks/releases/latest). Unpack them to a folder that stays where it is.
2. Open a file in the Figma desktop app, choose **Plugins > Development > Import plugin from manifest…** and select `manifest.json` in the folder. In this window you can choose only a manifest file, not the ZIP file. If you find none, unpack the ZIP file first. Figma reads the plugin from this folder each time, so do not move or delete it. Issue Links works in design files, Issue Cards on FigJam boards (cards can go into design files, too).
3. Start the plugin and paste the address of any page of your YouTrack, for example `https://example.youtrack.cloud` or `https://example.com/youtrack`.

The address is saved in the Figma file: colleagues who use the plugin in the same file only confirm it. An address that somebody else saved in the file is never used before you agree.

### Connect a plugin to YouTrack

**Issue Links** also works without a connection: people then create and choose issues in a YouTrack tab of the browser in which they are signed in. With a connection, everything happens inside Figma, and people also see and change the fields of an issue, read its comments and write new ones. **Issue Cards** works only with a connection.

1. **Administrator, once:** under **Administration > Server Settings > Global Settings > Server Configuration > Resource Sharing**, choose **All origins: Allow**, and click **Save** at the bottom of the page. There is no other way, because plugins in Figma have no address of their own.
   - YouTrack warns: "Not recommended for general use due to significant security risk". What we measured: with this setting, other websites can send requests to your YouTrack from the browser of a visitor and read the answers. But the visitor's sign-in does not go with them, so they get only what guests can see, and the version number. Keep this in mind if guests can sign in, or if your YouTrack is reachable only in your internal network. If you are not sure, leave the setting off: linking in the browser works without it.
2. **Each person:** in YouTrack, open your profile > **Account Security > New token…**. The scope **YouTrack** is enough. Paste the token into the **Connect** page of the plugin.
   - The plugin works with your rights in YouTrack, and nothing more. The token stays in Figma on this computer and goes only to the address that you entered. Figma says that this storage is not a safe for secrets: when you stop using the computer, click **Disconnect** and delete the token in YouTrack.
   - Figma allows only `https` addresses. If your YouTrack uses plain `http`, the plugin cannot connect and goes on working through the browser.

**Who can use it this way?** Everybody who uses a plugin like this needs the desktop app and a copy of the folder. On the Organization and Enterprise plans of Figma, a company can publish the plugins for its own people instead. As soon as the plugins are in Figma Community, you find them there by their names. In the versions from Figma Community, Figma does not tell the plugin the address of the file: Issue Links asks for it once in each file, and Issue Cards cannot link new issues to the board.

### Use the plugins

**Issue Links for YouTrack**

- **Create issue:** creates an issue for the selected layers and links the design to it. You fill in the project, summary, description and fields in the plugin; without a connection, YouTrack opens its page for a new issue with the texts filled in.
- **Link to issue:** finds an existing issue and links the selected layers to it. Without a connection, a page of YouTrack opens where you choose the issue. If YouTrack asks whether the app may do this, choose **Approve and don't ask again**.
- **Linked issues:** the issues of the selected layer, of the frames around it and of the whole file. When nothing is selected, all issues of the file. Click an issue to see its state, assignee, description and comments, to change fields, and to write a comment. Without a connection, the list shows the issues of the selected layer or of the page, it needs **Show the issue in Figma**, and issues open in the browser.

**Issue Cards for YouTrack**

- **Add issues:** finds issues by ID, by words or with a YouTrack query, and puts them on the board as cards. **Project card** shows a project and how many of its issues are unresolved.
- **Turn notes into issues:** each selected sticky note becomes an issue, and a card takes its place.
- Select a card to open its issue in the plugin; when you change the issue, the card changes, too. **Sync cards** brings all cards of the page up to date.

## 5. Before you remove the app

The linked designs, their notes and the rules are part of the app's own data and are deleted with it. The entries in Figma would stay: turn off **Show the issue in Figma** first. The app then deletes its entries, about 1,000 an hour in a project, and about 2,000 to 3,000 an hour in all projects together. Wait until they are gone. Do the same before you remove the app from a project, delete or archive a project, or move an issue to a project without the app. Then revoke the token in Figma.

## 6. What was tried

Version 1.1.0 was tried on YouTrack Server 2026.3: installation and update, every way to link a design, the viewer, the status field, the **All designs** tab, the automation with e-mails, Slack, Teams and pull requests, both plugins, and what happens when something goes wrong: no answer, an expired token, the limits of Figma, a workflow that refuses a change. A project with 600 issues and 1,800 designs worked without trouble.

On YouTrack Cloud (2026.3), the app was tried with a real Figma account and real design files: linking, names, previews, who changed a design last, the viewer with all pages and frames, **Link this frame**, the page with the whole window, the live view in a comment, and changes in the files, which the app noticed by itself. Both plugins were used in the real Figma app.

Version 1.1.1 changes only how the viewer gets its pictures. It passed all automatic tests, and the viewer was tried again on YouTrack Cloud with the real files: a frame that took up to 20 seconds before is on the screen at once, or after a few seconds when Figma has to draw it first.

In the tests on YouTrack Server, Figma and the Git server were test servers that answer as the documentation of these services describes, and so were Slack and Teams in most of the tests. The real Slack and the real Power Automate received messages from the app, too, but with made-up keys, and the app understood their answers. Not tried yet with the real services: comments and annotations in a design file, the status from Dev Mode, **Show the issue in Figma**, and channels in Slack and Teams.
