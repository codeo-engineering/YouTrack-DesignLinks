# Getting started with Design Links for Figma

Design Links for Figma needs YouTrack 2026.2 or later, Cloud or Server, and a Figma access token. An administrator sets it up once. After that, everybody who can edit an issue can link designs.

## Set up (administrators)

1. **Create a Figma access token.** In Figma, open **Settings > Security > Personal access tokens** and generate a token with these scopes: `file_content:read`, `file_metadata:read`, `file_dev_resources:read`, `file_dev_resources:write`, `current_user:read`. Everybody who can read an issue sees the previews of its designs, so use a Figma account that can open only the files your YouTrack users may see. The account needs a Full or Dev seat. You need the scope `file_dev_resources:write` only for step 7.
2. **Install the app.** Click **Install** on this page and enter the address of your YouTrack, or go to **Administration > Apps** in YouTrack and choose **Add app… > Browse JetBrains Marketplace…**.
3. **Enter the token.** In **Administration > Apps**, open **Design Links for Figma**, go to **Settings** and paste the token into **Figma access token** and click **Save**.
4. **Attach the app to your projects.** Go to **Projects**, click **Manage projects** and select the projects that should have the Designs panel. Designs can be linked only in these projects.
5. **Check the connection.** Open the **All designs** tab of a project. Project administrators see "Connected to Figma" and the name of the account there, or the reason why it does not work.
6. **Add the status field (optional).** Add a custom field of the type enum (single value) with the name **Design status** to the project. Then open the **All designs** tab and click **Add missing values**: the app adds Linked, Ready for dev and Completed. For an issue with several designs, the field shows Ready for dev if one of them is ready, otherwise Completed if one of them is completed.
7. **Show issues in Figma (optional).** In the settings of the app, turn on **Show the issue in Figma**. The ID, the summary and the address of each linked issue then appear in the Dev resources of the design, and the plugin for Figma can list them. Everybody who can open the file sees them. Issues with restricted visibility appear without their summary.

## Link a design

8. **Copy the link in Figma.** Select a frame or a section, or nothing at all for the current page, and choose **Share > Copy link**. To link the whole file, delete the question mark and everything after it from the link.
9. **Paste it into the issue.** In the **Designs** panel, click **Add design**, paste the link and click **Link**. The design appears at once; its name and preview follow after a few seconds. You can also just write the link in the description or in a comment. That works for people with the permission **Update Issue**. A link in the description of a new issue appears in the panel after the issue is created and opened. Links in comments that not everybody can read stay out of the panel.
10. **Look at the design.** Click the preview to open the viewer. Scroll to zoom and drag to move. For a link to a file, a page or a section, the list on the side shows its frames.

## Everyday tasks

- **Get the latest state at once:** click **Sync** in the panel. Without it, the app checks the designs every 10 minutes and when somebody who can edit the issue opens it.
- **Show the live file:** open the menu of a design and choose **Add live view as a comment**. YouTrack shows Figma's live view in the comment. People need access to the file in Figma.
- **Remove a design:** open its menu and choose **Remove**. Its entry in Figma's Dev resources goes, too. When Figma does not answer, the app deletes the entry later.
- **Find designs:** the **All designs** tab of the project lists all linked designs. To find issues, search for `Design status: {Ready for dev}`.
- **Tell the team when a design is ready:** in the settings of the app, turn on the comments, or enter a command such as `State Open`. It runs on unresolved issues when a design becomes ready for development, with the rights of YouTrack's workflow account.

## Work from Figma

**Issue Links for YouTrack** is the free plugin for Figma that belongs to the app.

- **Connect it:** start the plugin in a design file, paste the address of any page of your YouTrack and, if the plugin asks for it, the link to the file (**Share > Copy link**). Both are saved in the file, so colleagues only have to confirm them.
- **Create an issue:** select one or more layers and click **Create issue**. YouTrack opens in your browser with the name and the link of the design filled in. The design appears in the panel after you create the issue, if you have the permission **Update Issue**.
- **Link to an issue:** click **Link to issue** and choose the issue in YouTrack. YouTrack asks once whether the app may make the change; **Approve and don't ask again** answers it for good.
- **See linked issues:** the plugin lists the issues of the selected layer, or of the page when nothing is selected. It reads them from the Dev resources, so **Show the issue in Figma** must be on (step 7).

## YouTrack Server

- **Firewall:** the server must reach `api.figma.com` on port 443. Nothing has to be opened from the outside.
- **Proxy:** add `-Dhttps.proxyHost=…` and `-Dhttps.proxyPort=…` to `conf/youtrack.jvmoptions` and restart YouTrack.
- **Certificates:** if your proxy opens HTTPS traffic with its own certificate, import it under **Administration > Server Settings > SSL Certificates**.
- **Base URL:** it must be the address that people open in their browser. The links in Figma are made from it.
- **Previews:** browsers load the pictures directly from Figma. On computers without internet access the pictures are missing; everything else works.

## When something does not work

- **"The app has no Figma access token yet":** enter the token in the settings of the app (step 3).
- **"Figma refused the access token of the app":** the token expired, was revoked or lacks a scope. Personal access tokens expire after 90 days at the latest. Create a new one and enter it in the settings.
- **"The Figma account of the app has no access to this file":** share the file with the account of the token and click **Sync**. Until then the design stays linked without a preview.
- **"Figma limits the number of requests":** the app waits until the time that Figma names and then continues by itself.
- **"The YouTrack server cannot reach api.figma.com":** see "YouTrack Server" above. The All designs tab says whether it is the address, the certificate or a proxy, and the log of the app has the details.
- **No issue in Figma's Dev resources:** check that **Show the issue in Figma** is on and that the base URL of YouTrack is not `localhost`. The account of the token must be able to edit the file, and the scope `file_dev_resources:write` is needed. Click **Sync** to try again.

## Before you remove the app

The linked designs are stored in the app's own data and are deleted with the app. Links in descriptions and comments stay. Entries in Figma's Dev resources would stay, too: turn off **Show the issue in Figma** first, and the app deletes its entries, checking each file as usual. For resolved issues that takes up to a day. Revoke the access token in Figma afterwards.
