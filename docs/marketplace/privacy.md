# Design Links for Figma privacy statement

Version 1.1. Last updated: December 26, 2026.

This statement covers the YouTrack app Design Links for Figma and two plugins for Figma, Issue Links for YouTrack and Issue Cards for YouTrack. Codeo is responsible for them; Figma, JetBrains, Slack and Microsoft are not.

## Summary

The app stores its data inside your YouTrack. The YouTrack server sends requests to Figma, with the access tokens that your administrator enters, and to Slack and Microsoft Teams if your administrators set them up. The plugins send requests only to your YouTrack, and only after somebody has connected them with a token. Codeo receives nothing and has no access to your YouTrack or to your Figma files.

## What the app stores and where

**On the issue** (extension properties `fdDesigns`, `fdFigma`, `fdDone`, `fdField`, `fdLinked`, `fdNotLinked`, `fdEvents` and `fdNoEvents`), for each linked design:

- the link, the names of the file and the frame, and the note that somebody added in YouTrack
- the status from Dev Mode, the time of the last change in Figma and, if Figma's answer tells it, the name of the person who made it
- the address of the preview picture on Figma's servers
- the time when the design was linked and, if that was in version 1.0.0 of the app, the login of the person who linked it
- the ID of the entry in Figma's Dev resources, and entries there that still have to be deleted
- IDs of designs that somebody removed, so that they are not added again by themselves
- if the project has rules: what happened to the designs, with the login of the person who linked one, and the titles and addresses of new pull requests. This stays after the rules have acted on it, until somebody changes the designs of the issue the next time. The addresses of the last 20 pull requests stay
- what the app wrote into the custom field last

**On the project** (`fdPause`, `fdHeld`, `fdDown`, `fdChecks0` to `fdChecks9`, `fdFiles`, `fdWish`, `fdChainCheck`, `fdChainTalk`, `fdLeft`, `fdLeftDone`, `fdRules` and `fdRuleLog`):

- until when the app waits, after Figma, Slack or Teams asked for fewer requests or did not answer, when it checked each linked file last, and how far it has come
- how many files are linked in the project, how many of them somebody has changed lately, and when something happened that has to go to Figma
- entries of deleted issues that have to leave Figma: the address and the ID of the issue, until the next issue with an entry is deleted
- the rules of the automation with their fields, tags, channels and texts, and for each rule when and in which issue it acted last, or why it could not

**For the whole app** (`fdTurnsCheck`, `fdTurnsTalk`, `fdFiles`, `fdOpened` and `fdServices`): when the projects have their turns, how many requests the app has sent to Figma, how many files are linked in all projects, how many requests people have caused in this minute by opening issues, and since when Figma, Slack or a Teams workflow has not answered. A workflow is only a number there, not its address. No names and no content.

**In the profile of a person:**

- `fdSeen`: for the 100 issues whose designs this person looked at last, when these designs had changed last. It is used for the mark "Updated".
- `fdView`: whether this person prefers large previews, and designs that fill the width of the viewer.

**In the settings of the app:** the Figma access tokens, the Slack token and the signature of the Teams workflow, as secrets that YouTrack does not show again; the address of the Teams workflow and your choices.

**In issues:** the status in a custom field, if the project has one, and the fields, tags and comments that your rules ask for. Comments contain the names and the links of the designs or pull requests and the names of the Figma files, for everybody who can read the issue. When you save a rule that adds a tag and you see no tag with this name, the app creates one in your name, visible to everybody, unless the rule still has its own shared tag.

**Not stored:** comments and annotations from Figma. When somebody who can update the issue opens them in the viewer, the app asks Figma for them, with the names of the people who wrote the comments, and shows them to this person only.

## What leaves YouTrack

- **To Figma (`api.figma.com`):** the access token, the keys of the linked files and frames and, only if you turn on **Show the issue in Figma**, the ID, the summary and the address of each linked issue. They are stored in the Dev resources of the design, where everybody who can open the file can see them. Issues with restricted visibility appear without their summary. Notes stay in YouTrack.
- **To Slack (`slack.com`) and to your Microsoft Teams workflow, only if you make rules for them:** the secret, the ID, the summary and the address of the issue, the names and addresses of the designs or pull requests, the names of the Figma files, the name of the person who changed the design, and the text of the rule. Everybody in the channel sees them. About issues with restricted visibility only the ID, the address and what happened. When a project administrator sends a test message, it contains the name of the project.
- **By e-mail, only if you make rules for it:** the same and the name of the project, through the mail server of your YouTrack, to people who can see the issue. These e-mails contain the summary and the designs also when the visibility of the issue is restricted. E-mails to the reporter leave out the name of the person who changed the design.
- **To Figma's servers, from the browser:** the browser of the person who looks at an issue loads the previews there, and the live view, if somebody added one to a comment. Figma sees the IP address and the browser of that person, as with every picture on a website. The live view is a page of Figma, so Figma also knows who looks at it when this person is signed in there.
- **To Codeo or other companies:** nothing. The app has no telemetry, analytics or license check, and loads no code from the internet.

The privacy policies of Figma, Slack and Microsoft apply to the data that they receive.

## The plugins for Figma

- **Without a connection** Issue Links for YouTrack sends no requests. It opens pages of your YouTrack in your browser. The address of the page contains the names and the links of the layers that you chose, and the name of the file or the ID of the project for the new issue. Your browser keeps it in its history. Issue Cards for YouTrack needs a connection.
- **With a connection** a plugin sends requests to the address of YouTrack that you entered, and to no other. They contain your YouTrack token, what you search for, and what you enter or change in the plugin. Issue Links also sends, by itself, the key of the open file when you start the plugin or come back to it, to find the issues of this file. When you link layers, it sends their names and links and the name of the file. Issue Cards sends the IDs on the cards, and the link and the name of the board when it links a new issue to it. The plugin shows only what you may see in YouTrack.
- **Your token** is saved in Figma's storage on your computer, not in the file. Figma keeps this storage apart from other plugins, but does not call it safe for secrets. **Disconnect** deletes the token there; it stays valid until you delete it in YouTrack, too.
- **In the Figma file**, where everybody who can open the file can use it, Issue Links saves the address of your YouTrack, the ID of the project for new issues and, if Figma does not tell it, the link to the file. Issue Cards draws the cards: the ID, summary, state, assignee, priority and type of an issue, or the name of a project with the number of its unresolved issues, and the address of your YouTrack. Everybody who can open the board sees them, whatever they may see in YouTrack. All this stays in the file and in its copies. Issue Links has no button that deletes the address; another address that somebody saves replaces it.
- What you entered yourself, and which addresses and links from files you agreed to, is also saved for you on your computer.

## Who can see the data

- Everybody who can read an issue sees its linked designs with their previews and notes and the name of the person who changed them last, also without access in Figma.
- People who can update the issue can read the open comments and the annotations of its designs from Figma, also without access there.
- The address of a preview works for anybody who has it, until Figma lets it expire.
- The **All designs** tab shows only designs of issues that the reader may see. Only project administrators see the rules of the automation.
- An administrator can limit the app to some groups, teams or people, in YouTrack under **Administration > Apps**, on the **Access** tab of the app. Everybody else gets no data from it then.

## Retention and deletion

- **Remove** deletes a design from the issue, and its entry from Figma's Dev resources. If Figma does not answer, the app tries again for 30 days.
- Turning off **Show the issue in Figma** deletes the app's entries in Figma, about 1,000 an hour in a project, and about 2,000 to 3,000 an hour in all projects together. Do this before you remove the app, or delete or archive a project or all of its issues, and wait until they are gone.
- Cards of Issue Cards change only when somebody opens or syncs them in the plugin. A card stays as it is when its issue was deleted, or when this person may not see it anymore. Delete the card in Figma then.
- Removing the app from YouTrack deletes its data. Entries in Figma's Dev resources, comments, tags, messages and the custom field stay until you delete them.
- Revoke the access tokens in Figma and Slack, and delete the Teams workflow, when you no longer need them.

## Contact

For questions about this statement, contact Codeo at the email address shown on the vendor profile of Design Links for Figma on JetBrains Marketplace.
