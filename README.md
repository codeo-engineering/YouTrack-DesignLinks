# Design Links for Figma

A YouTrack app that shows Figma designs in issues, and two plugins that bring the issues into Figma: **Issue Links for YouTrack** for design files and Dev Mode, and **Issue Cards for YouTrack** for FigJam. They work with YouTrack Cloud and with YouTrack Server from version 2026.2.

- **Download:** the app and the plugins are on the [release page](https://github.com/codeo-engineering/YouTrack-DesignLinks/releases/latest).
- **Set up, step by step:** [Getting Started](docs/marketplace/getting-started.md) and, with more detail, [Installation and use](docs/INSTALLATION.md).
- **All features and limits:** [Features](docs/FEATURES.md).
- **Your server still runs YouTrack 2025.3?** There is a [package of its own](docs/YOUTRACK-SERVER-2025.3.md).

![All features in short](docs/marketplace/screenshots/demo.gif)

## Features

In YouTrack:

- **Designs panel** in every issue of the projects that you choose: preview, name, last change, "Ready for dev" / "Completed", and "Updated" when a design changed since your last visit. Notes for each design, the most important one first, small or large previews.
- **Viewer**: zoom, fill the width or the whole window, go from one design to the next and through the frames of a linked file, page or section, and on to Dev Mode or the prototype.
- **Comments and annotations** from Figma beside the picture, with numbers at their places.
- **Preview above the fields** of the issue, in projects with the field "Design status".
- **Live view** or prototype: adds Figma's own embed to the issue as a comment.
- **Automatic links** from descriptions and from comments that everybody can read, written by people who can update issues. The panel takes many links at once.
- **Automation**: rules for each project. When a design is linked, becomes ready for development, is completed or changes, or when there is a new pull request, a rule changes a field, adds a tag or a comment, sends an e-mail, or posts to Slack or Microsoft Teams.
- **Design status** field for searches, boards and workflows.
- **All designs tab** in the project: all linked designs, with search and a status filter.
- **Dev resources** (off by default): the issue appears in Figma's Dev Mode.
- **Two Figma accounts**, and others for single projects.

In Figma:

- **Issue Links for YouTrack**: create an issue from the selected layers, link them to an existing one, and see which issues belong to a layer. People who connect the plugin with their own YouTrack token do all of this without leaving Figma, see all issues of the file, change their fields and write comments.
- **Issue Cards for YouTrack**: put issues and projects on a board as cards, change them there, keep the cards up to date, and turn sticky notes into issues.

## How it works

| File | Purpose |
| --- | --- |
| `figma-core.js` | links, stored data, texts; shared with the widgets and the plugins (`build.py` copies it) |
| `web.js`, `server-2025/` | sends all requests. The package for YouTrack Server 2025.3, which has no async requests, gets a function that waits |
| `figma-api.js` | requests to api.figma.com, errors, the pause after "too many requests", the turns of the projects, the second account |
| `design-sync.js`, `sync.js`, `checks.js` | checks designs in chains of requests. A rule runs every minute and asks Figma for the files that are due, first for those that somebody works on |
| `paces.js` | how often files are due, as far as Figma's limits allow: up to every minute while somebody works on them, and at least every five minutes in most installations. With very many files, those that nobody works on have fewer turns. Also how many requests may be sent because people open issues |
| `turns.js` | which project comes first. The chains of all projects run one after the other, and a project with many files gets up to five in a minute. In the package for 2025.3 they run inside the rule, and YouTrack would stop it after three minutes. So each run ends before the next one is due, and the projects that have waited longest come first |
| `status-field.js` | the custom field with the status |
| `automation.js`, `automation-rule.js`, `messages.js`, `pull-requests.js` | the rules of the projects, what they write, and the rule that carries them out every minute |
| `autolink.js`, `removed.js`, `changed.js` | links from texts; entries of deleted issues leave Figma; entries of changed issues change there, too |
| `remarks.js` | reads comments and annotations of a frame for the viewer; nothing of them is stored |
| `backend.js`, `editor.js` | endpoints for the widgets and for the plugins |
| `widgets/` | `designs` (panel of the issue), `preview` (above the fields), `project` (project tab), `link` (page where people choose an issue, and the viewer in the whole window), `common` (viewer, texts, look) |
| `figma-plugin/`, `figjam-plugin/`, `plugin-common/` | the two plugins and what they share; `build.py` puts each into one HTML file and `code.js` |

Limits of the platforms that shaped the design:

- YouTrack shows widgets in a sandbox without `allow-same-origin`. In it, embed.figma.com stays empty (tried with Figma's public sample file). So the viewer shows pictures from Figma's API, and the live view goes into a comment, where YouTrack embeds it itself.
- YouTrack 2026.3 gives the large window of a widget 600 pixels. So the viewer works in this width, and has a button that opens the design on the app's own page, which has the whole window.
- YouTrack accepts requests to an app only from signed-in users, so Figma's webhooks cannot reach it. So the app asks Figma: every minute while people work on designs, and when somebody who can update the issue opens it or comes back to it.
- What an app stores on an issue starts no rules of other scripts, and when several scripts write at the same moment, the last one wins. So people, checks and the automation have a store each, and a custom field follows with the next run of the scheduled rule.
- When two scripts make the same extension property of an issue at the same moment, YouTrack undoes the second one and answers with an error. The widgets and the plugins send such a request again.
- YouTrack keeps the results of searches by extension property and does not notice when the value of a property changes, only when somebody makes or removes one. So each mark that searches look for has a second property that comes and goes with it (`mark` in `common.js`).
- Only the owner of a tag and people with whom it is shared can take it off an issue, and scripts cannot share tags. So the project tab makes a new tag in the name of the person who saves the rule, before the rule is stored.
- Figma plugins have no origin of their own, and YouTrack answers their requests only when an administrator allows all origins. JetBrains advises against it, so nothing depends on it: without a token *Issue Links* sends no requests and opens YouTrack in the browser, where people are signed in. *Issue Cards* needs the permission.
- An app cannot add icons to the cards of a board. Show the field "Design status" on the cards instead.

`GET /v1/files/:key` is called with `depth=0` and `node_last_modified`. Figma's REST reference does not describe these. If Figma refuses them, the app goes on without.

## Security

- The tokens and the signature of the Teams workflow are secret settings. Each goes only to its own service (api.figma.com, slack.com, Power Automate) and never to the browser.
- Everybody who can read an issue sees previews of its designs, whatever their access in Figma. Use a Figma account that can open only what your YouTrack users may see.
- A link to one frame shows only this frame, and only its comments and annotations. The other frames are available only for links to a file, page or section; the server checks this. Comments and annotations are only for people who can update the issue.
- Only people who can update issues of the project can link designs, in the panel and through texts. Only links that their own edit adds count. Only project administrators see and change the rules of the automation.
- The app sends nothing about issues to Figma until an administrator turns on **Show the issue in Figma**. Issues with restricted visibility appear there without their summary, and channels in Slack and Teams learn only their ID, their address and what happened. The cards of *Issue Cards* are part of the board: everybody who can open the board reads them.
- Rules act as YouTrack's workflow account, and e-mails go only to people who can see the issue. What a rule writes contains names and addresses of designs, and everybody who can read the comment or the channel sees them. In channels and in e-mails to colleagues it also names the person who changed the design last.
- Names, comments and annotations from Figma are texts of strangers: they are cut, cleaned of invisible characters and never become HTML, Markdown, mentions or commands.
- A file, an answer or a limit that causes trouble holds up only itself. The project pauses only when Figma asks for a short wait, which concerns the whole account; then the scheduled check comes first. When Figma does not answer, the scheduled check rests for a few minutes, and people who link a design or click Sync still ask at once.
- The plugins keep the token of a person in Figma's storage on their computer and send it only to the address that this person has entered. Figma says that this storage is private to the plugin but no safe for secrets, so give the token only the scope YouTrack. The address of YouTrack is stored in the Figma file, so that colleagues only have to confirm it. An address or a file link that somebody else stored is a question first, and the plugin shows it the way the browser reads it.
- The address of a preview works for anybody who has it, until Figma lets it expire.

What is stored where, and what leaves YouTrack: [privacy statement](docs/marketplace/privacy.md).

## Development

`python build.py` makes `design-links.zip` for JetBrains Marketplace, `design-links-server-2025.zip` for YouTrack Server 2025.3, `issue-links-for-youtrack.zip` and `issue-cards-for-youtrack.zip`, and both plugins once more for Figma Community. `python dev/test.py` runs all tests in headless Edge or Chrome, `python dev/server.py` serves a fake YouTrack at `dev/host.html` and fakes of Figma at `dev/figma.html` and `dev/figjam.html`. No Node.js, no dependencies.

Not made or endorsed by Figma, Inc. Apache License 2.0.

The license does not cover the design "Grand Antalya" that is visible in some of the pictures under `docs/marketplace/screenshots`. All rights to it stay with its owner.
