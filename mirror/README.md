# Import the public Demonlist

Run these commands at the repository root with Node.js 22 or newer. The downloader uses the public [Demonlist](https://pointercrate.com/documentation/demons/) and [player](https://pointercrate.com/documentation/players/) endpoints. It needs no account, API key, or npm packages.

1. Follow [Database Setup](../README.md#database-setup) through `cargo sqlx migrate run` with an empty PostgreSQL database. Keep `DATABASE_URL` set in the shell.
2. Download the current list and create the SQL file. This takes several minutes. Skip these two commands if you already have a generated `mirror/seed.sql`.

   ```sh
   node mirror/download.mjs
   node mirror/seed.mjs
   ```

3. Import the SQL once. Use the same database for the app and for compilation.

   ```sh
   psql -X -v ON_ERROR_STOP=1 -d "$DATABASE_URL" -f mirror/seed.sql
   ```

   On PowerShell, use `$env:DATABASE_URL` in place of `$DATABASE_URL`.

4. Complete [configuration](../README.md#pointercrate-configuration), matching `LIST_SIZE` and `EXTENDED_LIST_SIZE` to the values printed by the generator. Run `cargo run -p pointercrate-example` and open [the local list](http://127.0.0.1:1971/demonlist/).

## What matches

- Both the rated and Rated+ positions, including main, extended, and legacy levels. The source keeps the requirement percentage separate from the rule that only completions count on the extended list.
- Level IDs, publishers, verifiers, creators, video URLs and thumbnails. A verifier stays separate from the approved records.
- Every public approved record returned per level, including 100% completions and partial progress in display order.
- The public player directory, scores, countries, subdivisions and linked player identities. The import refreshes player ranks and recalculates national and subdivision scores.

## Refresh and limitations

Each run takes a snapshot. The downloader checks the list again at the end and stops if level details changed. Individual records and rankings can still change between requests. To refresh, repeat the process with a fresh database. The importer refuses to overwrite existing list data. The JSON and SQL stay local and are excluded from Git.

Level responses omit submission dates. To maintain the original ordering for equal progress, dates use the import time plus a small offset. The database uses a single placeholder submitter with a reserved example IP address. Original accounts, claims, moderation data, and historical movements are outside this import.

## Optional verification

With a downloaded `mirror/snapshot.json`, run this check against an isolated in-memory PostgreSQL database. It applies the repository migrations, imports the snapshot, compares levels, credits, players, rankings and ordered records, then verifies that a second import is refused.

```sh
npm install --prefix mirror --no-save --ignore-scripts @electric-sql/pglite@0.6.4
node mirror/verify.mjs
```
