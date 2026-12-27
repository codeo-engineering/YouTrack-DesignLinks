# Design Links for Figma: features

Version 1.1.1, for YouTrack Cloud and YouTrack Server 2026.2 or later. The limits come from the code. The panel, the viewer, the All designs tab, the automation and the plugins are in English and Turkish; the page with the settings is in English. Each rule of the automation says in which language it writes.

## In the issue: the Designs panel

- A preview, the name, the file and the time of the last change for each linked design. The name of the person appears, too, but only when Figma's answer makes it clear: Figma tells only who changed the file last.
- The status from Figma's Dev Mode: **Ready for dev**, **Completed**. **Updated** marks designs that changed since you last looked; the mark follows you to every browser.
- Links that work: design files, branches of a file, pages, sections, single frames, prototypes, and FigJam, Slides and Make files. Up to 30 designs for each issue.
- **Many links at once:** paste them together. The panel says how many it added and how many were linked already.
- Links from the panel, from the description or from a comment. Links in texts count only when a person with the permission **Update Issue** writes them; comments that not everybody can read are left out.
- **Notes:** a short text of up to 200 characters below each design (**Add a note**).
- **Order:** **Move to the front** puts a design first.
- **Large previews:** a button at the top of the panel switches between small and large pictures. YouTrack remembers the choice of each person.
- **Always up to date:** if you can update the issue, open it or come back to it: the panel gets the newest state from Figma after a few seconds. In the background, the app checks up to about 40 linked files every one or two minutes, and more files every few minutes.
- **Sync:** checks all designs of the issue at once.
- **Live view:** adds Figma's own live view, or the prototype, as a comment.
- **Remove:** deletes the design, and its entry in Figma if there is one. If Figma does not answer, the app tries again for 30 days.
- Files do not have to be public. It is enough that the Figma account of the token can open them.

## In the issue: the viewer

- Click a picture to open it. Zoom (100% is one click), drag, **Fit** and **Fill the width**; YouTrack remembers your choice.
- **Fast, also with large designs:** the design is on the screen at once, and a sharper picture comes when the window or the zoom needs it. Figma needs up to ten seconds to draw a large picture for the first time.
- **Previous and next:** arrows lead to the other designs of the issue.
- **Frames:** for a link to a file, page or section, a list shows the frames (up to 200). **Link this frame** links the one on the screen to the issue. Figma allows only a few questions about pictures in a minute, for all people together. So in a long list the last pictures can take a minute; the frame that you choose does not wait for them.
- **Comments:** the open comments from Figma with their replies, and the annotations for developers with sizes, colors and fonts, beside the picture. Numbers in the picture show their places. Up to 100 comments and 100 annotations for each frame. Only people who can update the issue see them, and the app does not store them. To answer, choose **Reply in Figma**.
- **Open in the whole window:** the design on a page of its own, with the whole browser window. YouTrack can make the windows of apps as narrow as 600 pixels, so use this for wide designs. Only people who can update the issue have this button.
- **Inspect in Figma** opens Dev Mode, **Open as prototype** the prototype.

## In the issue: a small preview above the fields

- When the project has a status field (with "design" in its name, or "tasar" in Turkish) and the field shows Linked, Ready for dev or Completed, the first design appears as a small picture above the fields. Arrows lead to the others, and a click opens the viewer.
- If you do not want it, give the field another name, and enter this name in the settings under **Custom field for the design status**.

## In the project

- **Only in the projects that you choose:** in all others the app shows no panel and adds no links. Each project can have tokens, settings and rules of its own. An administrator can also limit the app to some groups, teams or people.
- **All designs tab:** all linked designs, with search and a filter for the status. It covers the 500 issues that were updated last.
- **Design status field:** Linked, Ready for dev, Completed, for searches, boards and workflows. A project administrator adds missing values with one click. The app writes the field only when the status changes; a value that you choose by hand stays until the next change. If a workflow does not let you change this field, the design is linked all the same, and the field follows within a minute.
- **Automation:** rules for each project, up to 30.
  - When: a design is linked, becomes ready for development, is completed, changes, or changes while it is ready; an issue with a design gets a pull request.
  - Condition (optional): the value of a field, for example "State is In Progress".
  - What: change a field, add a tag, write a comment, send an e-mail, post to Slack or Microsoft Teams. You can add words of your own.
  - Each rule can be switched off. Its row says when and in which issue it acted last, or why it could not. Slack and Teams have a button for a test message.
- **Two Figma accounts:** the second token is for files that the first account cannot open, for example those of an agency.

## In Figma

- **Show the issue in Figma (off at first):** the issue appears in Dev Mode next to the design. The summary of restricted issues is not sent. When you turn it off, the app deletes what it wrote; when an issue is deleted, its entry goes, too. A new summary or a changed visibility reaches Figma after about a minute.
- **Issue Links for YouTrack** (design files and Dev Mode): create an issue from the selected layers, link them to an existing issue, see linked issues, change the state, the assignee and other fields, read the description and comments, and write a comment.
  - It works without a connection, too: then it sends no requests, and people work in a YouTrack tab of their browser.
- **Issue Cards for YouTrack** (FigJam): search for issues and put them on the board as cards, project card, turn sticky notes into issues, see and change the issue of a card on the board, sync the cards of the page.

## Security and privacy

- The tokens for Figma, Slack and Teams are secret settings. Each goes only to its own service, and never to a browser.
- A link to one frame shows only this frame; the other frames of the file, and their comments, cannot be opened. The server checks this.
- Names, comments and notes are plain text. They cannot act as formatting, links, mentions (@) or code.
- Only project administrators see and change the rules. E-mails go only to people who can see the issue. For issues with restricted visibility, a channel in Slack or Teams learns only the ID, the address and what happened.
- An error in one file, or a long limit on requests, holds up only that file. When Figma limits all requests for a short time, the scheduled check comes first, and then people.
- The plugins never use a YouTrack address that somebody else saved in the file before you agree. Your token goes only to the address that you entered, and has only your own rights.
- The app has no server of its own, no counters and no tracking. What is stored where, and what goes where: [privacy statement](marketplace/privacy.md).

## Known limits

- YouTrack does not allow Figma's live view in the panels of apps. So the panel shows pictures, and the live view goes into a comment.
- Figma's instant notifications (webhooks) cannot reach apps in YouTrack, so the app has to ask Figma. While nobody opens the issue, a change usually arrives within one to three minutes with up to about 120 linked files. With 500 files it takes about five minutes, and sometimes up to 20. With a hundred projects it takes about ten minutes, and in rare cases more than an hour. In such a large installation, designs that nobody has changed for two hours are checked less often, but usually at least every half hour. Whoever opens the issue and can update it usually sees the newest state after a few seconds. When several people open issues with something new in the same minute, some of them wait for a few minutes. The designs of resolved issues are checked once a day.
- YouTrack does not let apps add icons to the cards of a board. Show the field **Design status** on the cards.
- All people share the Figma account of the app: one or two for the whole YouTrack, or those of the project if it has tokens of its own. People do not sign in to Figma one by one. Everybody who can read an issue sees the previews, whatever they may open in Figma.
- A link in a text does not turn into a small preview there; YouTrack does not offer this to apps. The design appears in the panel.
- To connect the plugins to YouTrack, an administrator has to choose **All origins: Allow**, and the address has to be `https`. The FigJam plugin does not work without a connection.
- The plugin does not find sticky notes inside a group: ungroup them, or select the notes one by one.
- A design that came from a comment stays linked when the comment is deleted or restricted later. Remove it in the panel.
