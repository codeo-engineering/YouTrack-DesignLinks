# Design Links for Figma privacy statement

Version 1.0. Last updated: December 22, 2026.

This statement covers the YouTrack app Design Links for Figma and Issue Links for YouTrack, a plugin for Figma. Codeo is responsible for both; Figma and JetBrains are not.

## Summary

The app stores its data inside your YouTrack. The YouTrack server sends requests only to Figma, with the access token that your administrator enters. Codeo receives nothing and has no access to your YouTrack or to your Figma files. The plugin sends no requests.

## What the app stores and where

**On the issue** (extension properties `fdDesigns` and `fdLinked`), for each linked design:

- the link, and the names of the file and the frame
- the status from Dev Mode, the time of the last change in Figma and, if Figma's answer tells it, the name of the person who made it
- the address of the preview picture on Figma's servers
- the login of the person who linked the design, and the time
- the ID of the entry in Figma's Dev resources
- IDs of designs that somebody removed, so that they are not added again by themselves
- entries in Figma's Dev resources that still have to be deleted

**On the project** (extension properties `fdPause` and `fdChecks`): until when the app waits, after Figma asked for fewer requests, and when it checked each linked file last.

**In the settings of the app:** the Figma access token, as a secret that YouTrack does not show again, and your choices.

**In the browser:** when you last saw the designs of an issue, for the mark "Updated". It stays in the app's storage of that browser.

**In issues, if you turn it on:** the status in a custom field, and comments about designs that are ready for development or changed.

## What leaves YouTrack

- **To Figma (`api.figma.com`):** the access token, the keys of the linked files and frames and, only if you turn on **Show the issue in Figma**, the ID, the summary and the address of each linked issue. They are stored in the Dev resources of the design, where everybody who can open the file can see them. Issues with restricted visibility appear without their summary.
- **To Figma's servers, from the browser:** the browser of the person who looks at an issue loads the previews there, and the live view, if somebody added one to a comment. Figma sees the IP address and the browser of that person, as with every picture on a website.
- **To Codeo or other companies:** nothing. The app has no telemetry, analytics or license check, and loads no code from the internet.

Figma's privacy policy applies to the data that Figma receives.

## The plugin for Figma

- The plugin sends no requests: its manifest allows none. It opens pages of your YouTrack in your browser. The address of the page contains the names and the links of the layers that you chose.
- It stores the address of your YouTrack, the ID of the project for new issues and, if Figma does not tell it, the link to the file. They are saved in the Figma file, so that everybody who uses the plugin in this file can use them. What you entered yourself, and which addresses and links from files you agreed to, is also saved for you in Figma's storage on your computer.

## Who can see the data

- Everybody who can read an issue sees its linked designs with their previews, also without access in Figma.
- The address of a preview works for anybody who has it, until Figma lets it expire.
- The **All designs** tab shows only designs of issues that the reader may see.

## Retention and deletion

- **Remove** deletes a design from the issue, and its entry from Figma's Dev resources. If Figma does not answer, the app tries again for 30 days.
- Turning off **Show the issue in Figma** deletes the app's entries in Figma.
- Removing the app from YouTrack deletes its data. Entries in Figma's Dev resources, comments and the custom field stay until you delete them.
- Revoke the access token in Figma when you no longer need it.

## Contact

For questions about this statement, contact Codeo at the email address shown on the vendor profile of Design Links for Figma on JetBrains Marketplace.
