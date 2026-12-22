# Design Links for Figma

A YouTrack app that links Figma designs to issues, modelled on Figma for Jira, and **Issue Links for YouTrack**, a plugin for Figma that creates and links issues from Figma. Both work with YouTrack Cloud and YouTrack Server, from version 2026.2. Setup and a comparison in Turkish: [docs/KURULUM.md](docs/KURULUM.md).

- **Designs panel** in every issue: preview, name, last change, "Ready for dev" / "Completed", and "Updated" when a design changed since your last visit.
- **Viewer** with zoom and the frames of a linked file, page or section.
- **Live view**: adds Figma's own embed to the issue as a comment.
- **Automatic links** from descriptions and from comments that everybody can read, written by people who may update issues.
- **Dev resources** (off by default): the issue appears in Figma's Dev Mode.
- **Design status** field, comments and a command when a design becomes ready for development.
- **All designs tab** in the project: all linked designs, with search and a status filter.
- **Plugin for Figma**: create an issue from the selected layers, link them to an existing one, and see the issues of a layer or page.

## How it works

| File | Purpose |
| --- | --- |
| `figma-core.js` | links, stored data, texts; shared with the widgets (`build.py` copies it) |
| `figma-api.js` | requests to api.figma.com, errors, pause after "too many requests" |
| `design-sync.js` | checks designs in chains of async requests, Dev resources, status field, announcements |
| `backend.js` | endpoints for the widgets |
| `server-2025/` | what is different in the package for YouTrack Server 2025.3, which has no async requests |
| `autolink.js`, `sync.js` | rules: links from texts; update every 10 minutes |
| `widgets/` | `designs` (issue), `project` (project tab), `link` (page where the plugin's users choose an issue), `common` |
| `figma-plugin/` | the Figma plugin; `build.py` puts it into one HTML file and `code.js` |

Three limits of the platforms shaped the design:

- YouTrack shows widgets in a sandbox without `allow-same-origin`. In it, embed.figma.com stays empty (tried with Figma's public sample file). So the viewer shows pictures from Figma's API, and the live view goes into a comment, where YouTrack embeds it itself.
- YouTrack accepts requests to an app only from signed-in users, so Figma's webhooks cannot reach it. The app checks designs every 10 minutes, and when somebody who can edit the issue opens it.
- Figma plugins have no origin of their own, and YouTrack answers such requests only when an administrator allows all origins, which JetBrains advises against. A YouTrack Server behind a VPN or without https would be out of reach even then. So the plugin sends no requests: it opens YouTrack in the browser, where people are signed in, and reads the linked issues from the Dev resources of the file.

`GET /v1/files/:key` is called with `depth=0` and `node_last_modified`. Figma's REST reference does not describe these; Atlassian's open-source Jira app uses them. The address of the link page (`/app/<app>/<widget>?app_…`) and the parameters of `/newIssue` were read in the front end of YouTrack 2026.4; without parameters the link page asks for a Figma link.

## Security

- The token is a secret setting. It goes only to api.figma.com and never to the browser.
- Everybody who can read an issue sees previews of its designs, whatever their access in Figma. Use a Figma account that can open only what your YouTrack users may see.
- A link to one frame shows only this frame. The other frames are available only for links to a file, page or section; the server checks this.
- Only people who may update issues of the project can link designs, in the panel and through texts. Only links that their own edit adds count.
- Nothing about issues goes to Figma until an administrator turns on **Show the issue in Figma**. Issues with restricted visibility appear there without their summary.
- Names from Figma and from addresses are texts of strangers: they are cut, cleaned of invisible characters and never become HTML or Markdown.
- A file, an answer or a limit that causes trouble holds up only itself. The project pauses only when Figma asks for a short wait, which concerns the whole account.
- The plugin keeps the address of YouTrack in the Figma file, so that colleagues only have to confirm it. An address or a file link that somebody else stored is a question first, and the plugin shows it the way the browser reads it.
- The address of a preview works for anybody who has it, until Figma lets it expire.

## Development

`python build.py` makes `design-links.zip` for JetBrains Marketplace, `design-links-server-2025.zip` for YouTrack Server 2025.3, `issue-links-for-youtrack.zip`, and the same plugin for Figma Community. `python dev/test.py` runs all tests in headless Edge or Chrome, `python dev/server.py` serves a fake YouTrack at `dev/host.html` and a fake Figma at `dev/figma.html`. No Node.js, no dependencies.

Not made or endorsed by Figma, Inc. Apache License 2.0.

The license does not cover the design "Grand Antalya" that is visible in the pictures under `docs/marketplace/screenshots`. All rights to it stay with its owner.
