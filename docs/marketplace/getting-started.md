# Getting started with Design Links for Figma

Design Links for Figma needs YouTrack 2026.2 or later, Cloud or Server, and a Figma access token. An administrator sets it up once. After that, everybody who can edit an issue can link designs.

## Set up (administrators)

1. **Create a Figma access token.** In Figma, open **Settings > Security > Personal access tokens** and generate a token with the scopes `file_content:read`, `file_metadata:read` and `current_user:read`. Add `file_comments:read` to read the comments from Figma in YouTrack, and `file_dev_resources:read` and `file_dev_resources:write` for step 7. The files can stay private: only the account of the token needs access to them. Everybody who can read an issue sees the previews of its designs, so use an account that can open only the files your YouTrack users may see. It needs a Full or Dev seat.
2. **Install the app.** At the top of this page, enter the address of your YouTrack, click **Install**, and confirm it in YouTrack. YouTrack Cloud and YouTrack Server work the same way. You can also begin in YouTrack: **Administration > Apps**, **Add app… > Browse JetBrains Marketplace…**. If your server cannot reach JetBrains Marketplace, download the ZIP file from the **Versions** tab of this page, and choose **Add app… > Upload ZIP file…** in YouTrack. Do not unpack it.
3. **Enter the token.** In **Administration > Apps**, open **Design Links for Figma**, go to **Settings**, paste the token into **Figma access token** and click **Save**. If some files belong to another account, for example to the one of an agency, enter its token under **Figma access token of a second account**.
4. **Choose your projects.** Go to **Projects**, click **Manage projects** and select the projects that should have the Designs panel. In all other projects the app shows nothing in the issues, and designs cannot be linked there. To show the app only to some groups, teams or people, open **Access** and choose them under **Visibility**.
5. **Check the connection.** Open a project and choose **All designs** in the list on the left. Project administrators see "Connected to Figma" and the name of the account there, or the reason why it does not work.
6. **Add the status field (optional).** Add a custom field of the type enum (single value) with the name **Design status** to the project. Then open the **All designs** tab and click **Add missing values**: the app adds Linked, Ready for dev and Completed. For an issue with several designs, the field shows Ready for dev if one of them is ready, otherwise Completed if one of them is completed. With this field, issues also show a small preview of their first design above the fields.
7. **Show issues in Figma (optional).** Turn on **Show the issue in Figma** in the settings. Each linked issue then appears in the Dev resources of its design, with its ID, summary and address. Everybody who can open the file sees them. The account of the token must be able to edit the file.

## Link a design

8. **Copy the link in Figma.** Select a frame or a section, or nothing at all for the current page, and choose **Share > Copy link**. To link the whole file, delete the question mark and everything after it from the link.
9. **Paste it into the issue.** In the **Designs** panel, click **Add design**, paste the link and click **Link**. You can paste many links at once. The designs appear at once; their names and previews follow after a few seconds. You can also just write the links in the description or in a comment. That works for people with the permission **Update Issue**. A link in the description of a new issue appears in the panel after the issue is created. Links in comments that not everybody can read stay out of the panel.
10. **Look at the design.** Click the preview to open the viewer. Drag or scroll to move, hold Ctrl or Cmd and scroll to zoom, or choose **Fit** or **Fill the width**. The arrows lead to the other designs of the issue. For a link to a file, a page or a section, the list on the side shows its frames, and **Link this frame** adds the one on the screen to the issue. **Comments** shows the open comments and the annotations from Figma. **Inspect in Figma** opens Dev Mode, **Open as prototype** starts the prototype, and **Open in the whole window** gives the design a page of its own.

## Everyday tasks

- **Get the latest state:** open the issue, or come back to it. If you can update the issue, the panel asks Figma by itself and shows what is new after a few seconds. **Sync** checks all designs of the issue at once. In the background, the app checks up to about 40 linked files every one or two minutes, and more files every few minutes.
- **Say what a design is for:** open its menu and choose **Add a note**.
- **Change the order:** open the menu of a design and choose **Move to the front**. The first design is also the one above the fields.
- **See more of the designs:** click **Large previews** at the top of the panel. YouTrack remembers your choice.
- **Show the live file:** open the menu of a design and choose **Add live view as a comment** or **Add prototype as a comment**. YouTrack shows Figma's own view in the comment. People need access to the file in Figma.
- **Remove a design:** open its menu and choose **Remove**. Its entry in Figma's Dev resources goes, too. When Figma does not answer, the app deletes the entry later.
- **Find designs:** the **All designs** tab of the project lists all linked designs. To find issues, search for `Design status: {Ready for dev}`. To see the status on a board, show the field on its cards.

## Automation (project administrators)

11. **Add a rule.** Open the **All designs** tab of the project and go to **Automation**. Choose one of the ready-made rules or make your own, and click **Save rule**. When the project has rules already, click **Add rule** first. A rule says when it acts, for example "When a design becomes ready for development", and what it does: change a field, add a tag or a comment, send an e-mail, or post to Slack or Microsoft Teams.
12. **Connect Slack (optional).** At `api.slack.com/apps`, click **Create New App**, choose **Pick features** (Slack called it **From scratch** before) and create the app. On its page **OAuth & Permissions**, add the scope `chat:write`, install the app to your workspace, and paste its Bot User OAuth Token into **Slack: bot token** in the settings of the app. Leave token rotation off, because the app cannot renew the token. In each channel, enter `/invite @` and the name of your Slack app. Then enter the channel in the rule: its name, or its ID if the channel is private.
13. **Connect Microsoft Teams (optional).** In Teams, open the menu of the channel, choose **Workflows**, and take the template **Send webhook alerts to a channel**. The templates for specific people and for people in an org do not work, because they accept only people who are signed in with a Microsoft account. Enter the part of its address before `&sig=` into **Microsoft Teams: address of the workflow**, and the part after `sig=` into **Microsoft Teams: signature**. A project can have a workflow of its own: enter both in the settings of the app for this project.

- Rules act within a few minutes: fields, tags, comments and e-mails first, then the messages to Slack and Teams. A change counts when the design has rested for 15 minutes, or after two hours of work, so that not every save sends a message.
- Rules act as YouTrack's workflow account. When another workflow does not allow a change, the rule tries it several times, gives it up, and says so in its row. When Slack or Teams does not answer, the messages wait for up to a day and go out a few minutes after it answers again. When it answers with a problem of its own, the app tries again for about five hours. When the answer to a message does not come in time, or when Slack reports an internal error, the message may have arrived all the same. So the app sends it only one more time.
- Comments of rules show the name and the link of the design or pull request to everybody who can read the issue, in help desk projects also to the person who asked.
- When a rule adds a tag that does not exist yet, the app creates the tag in your name as soon as you save the rule. Everybody sees this tag, and anybody who can change an issue can take it off. If you want to use a tag that exists already, share it with everybody first.
- The rule for pull requests needs a connection between the project and its Git server: project settings, **Version Control**.
- **Send a test message** in the form of a rule posts to the channel at once. Teams confirms a message before it is in the channel: if nothing comes, the run history of the workflow in Power Automate says why.
- A workflow in Teams belongs to the person who makes it. Add a second owner in Power Automate, so that the messages do not stop when this person leaves the company. Without a premium license, Microsoft may switch a workflow off when no message has come for 90 days; its owners get a notice before and can switch it on again.

## Work from Figma

Two free plugins for Figma belong to the app. **Issue Links for YouTrack** is for design files and Dev Mode, **Issue Cards for YouTrack** is for FigJam. The app works without them. Each designer who wants a plugin adds it to Figma:

14. **Download the plugin.** Get `issue-links-for-youtrack.zip` or `issue-cards-for-youtrack.zip` from the [release page](https://github.com/codeo-engineering/YouTrack-DesignLinks/releases/latest), and unpack it to a folder that stays where it is.
15. **Add it to Figma.** Open a file in the Figma desktop app, choose **Plugins > Development > Import plugin from manifest…**, and select `manifest.json` in the folder. In this window you can choose only a manifest file, not the ZIP file. If you find none, unpack the ZIP file first.
16. **Start it.** Paste the address of any page of your YouTrack. To work inside Figma, connect the plugin to YouTrack as described below.

What you can do then:

- **Create an issue:** in *Issue Links*, select one or more layers and click **Create issue**. The design is linked to the new issue.
- **Link to an issue:** select layers and click **Link to issue**.
- **See linked issues:** the plugin lists the issues of the selected layer, or all issues of the file when nothing is selected (without a connection: those of the page). Click an issue to see its description and comments, to change its fields, and to write a comment.
- **Put issues on a board:** in *Issue Cards*, click **Add issues**, search, and add the cards. Select a card to change its issue. **Sync cards** brings all cards of the page up to date. **Project card** shows how many issues of a project are unresolved.
- **Turn sticky notes into issues:** select the notes and click **Turn … notes into issues**. A card takes the place of each note.

**Connect the plugins to YouTrack.** *Issue Links* also works without a connection: it then sends no requests and opens YouTrack in your browser, where you are signed in. To do everything inside Figma, and for *Issue Cards*, two things are needed:

- **An administrator allows requests from Figma.** Plugins have no address of their own, so YouTrack answers them only when all origins are allowed: **Administration > Server Settings > Global Settings > Server Configuration > Resource Sharing**, **All origins: Allow**, and then **Save** at the bottom of the page. YouTrack does not recommend this for general use. Other websites can then send requests to your YouTrack from the browser of a visitor, but without the visitor's sign-in: they learn only what guests can see. Decide whether this is right for you; the app and *Issue Links* work without it.
- **Everybody uses a token of their own.** In YouTrack, open your profile, go to **Account Security** and create a token with the scope YouTrack. In the plugin, click **Connect** and paste it. The plugin can do what you can do in YouTrack, and nothing more. The token stays in Figma on your computer and goes only to the address that you entered. This address must begin with `https`.

## YouTrack Server

- **Firewall:** the server must reach `api.figma.com` on port 443, and `slack.com` or the address of your Teams workflow if you use them. Nothing has to be opened from the outside.
- **Proxy:** add `-Dhttps.proxyHost=…` and `-Dhttps.proxyPort=…` to `conf/youtrack.jvmoptions` and restart YouTrack.
- **Certificates:** if your proxy opens HTTPS traffic with its own certificate, import it under **Administration > Server Settings > SSL Certificates**.
- **Base URL:** it must be the address that people open in their browser. The links in Figma, Slack, Teams and e-mails are made from it.
- **Previews:** browsers load the pictures directly from Figma. On computers without internet access the pictures are missing; everything else works.

## When something does not work

- **"The app has no Figma access token yet":** enter the token in the settings of the app (step 3).
- **"Figma refused the access token of the app":** the token expired, was revoked or lacks a scope. Personal access tokens expire after 90 days at the latest. Create a new one and enter it in the settings.
- **"The Figma account of the app has no access to this file":** share the file with the account of the token and click **Sync**, or enter the token of an account that can open it as the second one (step 3). Until then the design stays linked without a preview.
- **"The access token of the app lacks the scope file_comments:read":** create a token with this scope, too, and enter it in the settings. Without it everything works, except for the comments from Figma.
- **"Figma limits the number of requests":** the app waits until the time that Figma names and then continues by itself. If it happens often, give busy projects a token of another account: enter it in the settings of the app for the project.
- **"The YouTrack server cannot reach api.figma.com":** see "YouTrack Server" above. The All designs tab says whether it is the address, the certificate or a proxy, and the log of the app has the details.
- **No small preview above the fields:** the project needs the field from step 6, and its name must contain "design" (or "tasar", for Turkish names). The preview appears while the field shows Linked, Ready for dev or Completed.
- **No issue in Figma's Dev resources:** check that **Show the issue in Figma** is on and that the base URL of YouTrack is not `localhost`. The account of the token must be able to edit the file, and the scopes `file_dev_resources:read` and `file_dev_resources:write` are needed. The All designs tab says when they are missing.
- **A rule does not act:** look at its row under **Automation**. It says when the rule acted last, or why it could not.
- **The plugin gets no answer from YouTrack:** see "Connect the plugins to YouTrack" above.

## Before you remove the app

The linked designs, their notes and the rules are stored in the app's own data and are deleted with the app. Links in descriptions and comments stay. Entries in Figma's Dev resources would stay, too: turn off **Show the issue in Figma** first, and the app deletes its entries, about 1,000 an hour in a project, and about 2,000 to 3,000 an hour in all projects together. Wait until they are gone. Do the same before you remove the app from a project, delete or archive a project, or move an issue to a project without the app. Revoke the access token in Figma afterward.
