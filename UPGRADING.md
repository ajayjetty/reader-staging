# Upgrading

Reader has not had a release yet. This page says what upgrading means, what is tested, and what to do.

## What is promised

A store made by an older version of the code is opened by the newer one with nothing to run by hand. Tables and columns are only ever added; nothing is renamed, removed or rewritten. Rows read by the old version stay readable.

## What is tested

`test/upgrade.test.ts` builds a store from the table definitions of the first version (`test/fixtures/store-0.1.0.sql`), opens it with the current code, and checks that its document, page, run, reading and row are unchanged and that a new read, a disagreement, a settlement, a comment and the series all work on it. It runs in CI on every push.

That is one old version and a few rows. It is not a test against a large store that has been in use.

## What to do

1. Stop anything that is reading (the web screen, a watched folder).
2. Take a backup. It is a whole copy and it is the only way back:

   ```bash
   npm run reader -- backup ./reader-backup
   ```

3. Get the new code and install exactly what it names:

   ```bash
   git pull
   ```

   ```bash
   npm ci
   ```

4. Check the setup, then open the store with any command:

   ```bash
   npm run reader -- doctor
   ```

   ```bash
   npm run reader -- files
   ```

## Going back

There is no downgrade. A store opened by newer code has columns older code does not know; older code ignores them, but that is not tested. To go back, check out the older code and restore the backup into an empty data folder:

```bash
npm run reader -- restore ./reader-backup
```

## Changes that need your attention

See `CHANGELOG.md`. So far there is one: since the change "a re-read supersedes", reading a file again keeps its earlier readings on file, marked as superseded, where before they were deleted. Nothing you query changes. The database grows with each re-read; `reader forget` removes a file and all its readings.
