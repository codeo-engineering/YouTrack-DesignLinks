# The package for YouTrack Server 2025.3

Design Links for Figma is made for YouTrack Cloud and for YouTrack Server 2026.2 or later. You need this page only if your server still runs version 2025.3. To see the version of your server, add `/api/config?fields=version` to its address in the browser.

YouTrack Server 2025.3 cannot install the app from JetBrains Marketplace, because the app sends its requests in a way that YouTrack knows only since version 2026.2. So there is a second package with the same app: `design-links-server-2025.zip`, on the [release page](https://github.com/codeo-engineering/YouTrack-DesignLinks/releases/latest).

## Install it

Upload the ZIP file under **Administration > Apps > Add app… > Upload ZIP file…**. Then follow [Installation and use](INSTALLATION.md). To update the app, upload the new ZIP file in the same place: the linked designs, the settings and the rules stay. A few things are different in YouTrack 2025.3:

| Where | What is different |
| --- | --- |
| Settings of the app | This version does not fill in default values. Check **Link designs from descriptions and comments**, and enter `Design status` under **Custom field for the design status**. |
| Who sees the app | There is no **Access** tab. The visibility is at the top of **Settings**. |
| **All designs** | The page is at the end of the list **Project Settings**. People who are not administrators see it, too, but only project administrators see the connection and the automation there. |
| Speed | **Sync** and linking a design take a few seconds, until Figma has answered. |
| **Link to issue** in the plugin | On the page **Design Links for Figma**, which the plugin opens, people paste the link themselves. When they have connected the plugin with a token, they do not need this page. |
| Resource Sharing for the plugins | Check **Allow all origins** and save. |

Everything else is the same.

**Known limit:** when somebody links a design and moves the issue to another project within the same minute, an entry with the old issue ID can stay in Figma's Dev Mode. Delete it there.

## When you upgrade your server

After the upgrade to YouTrack 2026.2 or later, install Design Links for Figma from JetBrains Marketplace, or upload `design-links.zip`. It takes the place of this package. The linked designs and the rules stay.

## What was tried

Version 1.1.0 was tried on YouTrack Server 2025.3 with everything that the app can do, with the same test servers for Figma, Slack and Teams as described at the end of [Installation and use](INSTALLATION.md). Version 1.1.1 was installed over it, and the viewer, the only part that changed, was tried again.
