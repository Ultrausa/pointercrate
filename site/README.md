# Pointercrate on GitHub Pages

Run `node site/build.mjs` from the repository root with Node.js 22 or later. Serve the generated `site/dist` directory under `/pointercrate/`, or pass a separate output directory as the first argument. Publish only that output to the root of the `gh-pages` branch. Leave the source and database tools on `master`.

## How the UI works

- The build copies styles, fonts, flags, the SVG map, translations and JavaScript from the checked-out `pointercrate-core-pages/static` and `pointercrate-demonlist-pages/static` directories. It adjusts absolute paths and API requests in the build output. The Rust app can still run with the original files.
- The English and Russian fragments in `templates/` capture the rendered public navigation, list menus, team sidebar, history table and Stats Viewer layouts from Pointercrate. They omit the upstream site's scripts, login forms, submission forms and dynamic list entries. Refresh these fragments when the upstream templates or team change.
- `app.js` renders the dynamic parts of `overview.rs` and `demon_page.rs` in the browser. It uses the fork's Fluent messages and the points formula from `pointercrate-demonlist/src/demon/mod.rs`. The original Stats Viewer code handles player and nation selection, sorting, and the map.
- `api.js` handles public GET requests and refreshes visible pages every five minutes. The list also updates on navigation and on return to a stale tab. The browser stores the last complete list locally. The site's read-only API integration never sends login credentials.
- `facts.json` contains supplementary public Geometry Dash metadata from the level information panels, keyed by demon ID and checked against level ID before display. This file is a snapshot. New levels still receive live positions, requirements, credits, and records. Level description text is omitted.
- User Area links to the dedicated [Ultrausa account service](https://ultrausa-demonlist-accounts.mostfamousorauser.chatgpt.site/). Visitors sign in with ChatGPT, register their own mirror username and optionally save a public player. The service stores the profile in D1. It runs separately from GitHub Pages and does not share credentials with Pointercrate. The optional guest bookmark stays in this browser and is never uploaded automatically.
- Guidelines, time machine and submission links open Pointercrate directly. The independent wordmark and footer identify the mirror.
