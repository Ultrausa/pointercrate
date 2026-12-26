# Pointercrate on GitHub Pages

Run `node site/build.mjs` from the repository root with Node.js 22 or later. Serve the generated `site/dist` directory under `/pointercrate/`, or pass a separate output directory as the first argument. Publish only that output to the root of the `gh-pages` branch. Leave the source and database tools on `master`.

## How the UI works

- The build copies styles, fonts, flags, the SVG map, translations and JavaScript from the checked-out `pointercrate-core-pages/static` and `pointercrate-demonlist-pages/static` directories. It adjusts absolute paths and API requests in the build output. The Rust app can still run with the original files.
- The English and Russian fragments in `templates/` capture the rendered public navigation, list menus, team sidebar, history table and Stats Viewer layouts from Pointercrate. They omit the upstream site's scripts, login forms, submission forms and dynamic list entries. Refresh these fragments when the upstream templates or team change.
- `app.js` renders the dynamic parts of `overview.rs` and `demon_page.rs` in the browser. It uses the fork's Fluent messages and the points formula from `pointercrate-demonlist/src/demon/mod.rs`. The original Stats Viewer code handles player and nation selection, sorting, and the map.
- `api.js` handles public GET requests and refreshes visible pages every five minutes. The list also updates on navigation and on return to a stale tab. The browser stores the last complete list locally. The site's read-only API integration never sends login credentials.
- `facts.json` contains supplementary public Geometry Dash metadata from the level information panels, keyed by demon ID and checked against level ID before display. This file is a snapshot. New levels still receive live positions, requirements, credits, and records. Level description text is omitted.
- User Area links to the dedicated [Ultrausa account service](https://ultrausa-demonlist-accounts.mostfamousorauser.chatgpt.site/). Visitors register with a username and a unique password and can save a public player. The service stores the profile in D1. It runs separately from GitHub Pages and does not share credentials with Pointercrate. The optional guest bookmark stays in this browser and is never uploaded automatically.
- Guidelines and time machine links open Pointercrate. Record Submitter opens the Ultrausa form. Manage records remains available in the administrator’s User Area. The independent wordmark and footer identify the mirror.

## Submitting a record

Open the [Record Submitter](https://ultrausa-demonlist-accounts.mostfamousorauser.chatgpt.site/?submit=demonlist) or use the link on a level page to preselect that level. Sign in with an Ultrausa account and enter the progress and an HTTPS proof link. The server checks the signed-in account, active list, minimum progress and URL format. Qualifying runs are approved immediately. The server does not watch the proof or verify the run. A higher percentage replaces the previous approved run from the same account. Equal or lower progress is rejected.

The Stats Viewer provides a direct [UltraUSA profile](https://ultrausa.github.io/pointercrate/demonlist/statsviewer/?player=-1754202538) and username search. Mirror player IDs are separate from upstream IDs. The viewer calculates local points from approved runs and verifications with the fork’s scoring formula. The individual leaderboard merges positive local scores with live Pointercrate players, independently for Demonlist and Rated+. Equal scores share a rank. A zero score stays searchable without occupying a ranked spot. Opening a ranked mirror profile locates its row. The viewer checks for record changes when the tab regains focus and every 20 seconds while visible.

`leaderboard.mjs` uses the packaged scores as a hint to locate each insertion point, then checks the relevant live ranking pages. The browser falls back to the saved roster when the public API is unavailable. Ranks on the mirror can differ from official Pointercrate ranks. No scores or records are sent upstream.

## Editing your mirror

Sign in to [the list editor](https://ultrausa-demonlist-accounts.mostfamousorauser.chatgpt.site/?edit=demonlist#list-editor) with the UltraUSA account. Select Demonlist or Rated+, search for a level, edit its fields, then save. Placement follows the selected list. Changing a rated entry can move entries in both views because the Demonlist is the rated subset of Rated+. Removed levels can be restored from the Removed view. Reset to source discards all overrides for the selected upstream level, including local records.

Under Records, enter the player name, progress, optional proof and approval status. Only approved runs appear publicly. Editing a synced record overrides it by its source ID. Removing a synced record hides it until restored. New records use a mirror ID. Public player pages include these changes. Official players keep their Pointercrate scores. Nation standings and position history still come from Pointercrate.

The separate account service stores versioned level changes in D1. Admin access is checked against the authenticated member ID on every write. Public pages request the approved changes from `/api/list` and use `mirror.mjs` to merge them with the latest upstream data. Keep this module identical to the editor copy. Newer placement decisions take precedence in a conflict. Concurrent edits to a level prompt a reload.

The browser caches successful public responses for five minutes. A 429 pauses upstream reads for at least ten minutes. During outages, the mirror can use a previous response or the compressed public snapshot in `site/baseline.json.gz`. To intentionally refresh the packaged fallback, verify your imported `mirror/snapshot.json`, set `REFRESH_BASELINE=1` for one build, then update the editor's `public/catalog.json` and `db/fallback.json` from the generated `data/list.json`. This does not modify admin changes.

Run `node --test site/merge.test.mjs site/leaderboard.test.mjs` to check the merge rules.
