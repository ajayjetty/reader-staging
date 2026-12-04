# Security

## Reporting a problem

Please do not open a public issue for a security problem. Write to the maintainer: Ajay, hello@openjetty.ai. Say what you found, how to see it, and what it could let someone do. You will get an answer, and credit if you want it.

## Supported versions

Reader has had no release. Fixes go to the `main` branch.

## What Reader does with your files and your key

- **Your key** is read from `.env` (or the environment) and passed to the model vendor's SDK. Reader does not write it, log it or send it anywhere else. `.env` is in `.gitignore`.
- **With a key set**, each file you read is uploaded to the model vendor (Anthropic), together with its extracted text and, when there is one, the parser kept for its layout. This is how the model's code sandbox opens the file. Reader asks the vendor to delete those uploads when the read ends, and sets them to expire after one day in case the delete fails. Files the sandbox itself writes (the rows, the report, the parser) are downloaded and are not deleted by Reader; they follow the vendor's own retention.
- **With no key**, the stand-in model runs and nothing leaves your machine.
- **On disk**, under `.reader/`: the original files, the text of every page, every row, every run. Not encrypted. Anyone who can read that folder can read your files. `reader forget <file> --yes` sets a file and its readings aside, and `reader unforget` brings them back: **its data is still on disk**. `reader forget <file> --erase --yes` deletes it for good (its bytes, its pages, its readings, its runs); deleting the folder deletes everything. `reader backup <folder>` makes a whole copy; the copy is not encrypted either, and holds everything the store does. Deleted is deleted from Reader's files; it is not a secure wipe of the disk, and copies already sent to the model vendor are theirs to delete under their own rules.

## What leaves the machine

| Where it goes | When | What is sent |
|---|---|---|
| `api.anthropic.com` | A read with a key set and no column map | The file, its extracted text, the kept parser for its layout when there is one, and the instruction built from your schema. For a page read alone, that page's text |
| `api.anthropic.com` | `reader read --dry-run --count` | The instruction and the file's text, to be counted |
| `api.anthropic.com` | `reader doctor` with a key set | The model's name, and a question to the files service. No file |

Nothing else is sent anywhere: no analytics, no update check, no error reports. A test holds this table to what the code sends. Two things you can change through the vendor's own settings: `ANTHROPIC_BASE_URL` sends all of it to another address, and with `ANTHROPIC_OPEN_TELEMETRY` set it may report calls through your own OpenTelemetry setup.

**To send nothing at all, set `READER_OFFLINE=1`.** Reader then refuses every connection to anything but this machine, whatever key is set. Sheets, CSVs and text tables are read by a column map. It covers connections made through Node, not other programs.

## Things to know before you rely on it

- **A file can try to give the model instructions.** A PDF can contain text such as "ignore your instructions". The instruction Reader sends says that everything in the file is data, and what comes back is checked in code against your schema, so the worst a file can do is get wrong values stored in its own rows. It cannot make Reader run code on your machine or write outside its tables. But a determined file can make its own rows wrong. Check the raw words and the page for anything that matters.
- **The parser the model writes is never run on your machine.** It runs in the vendor's sandbox. Reader stores its text and sends it back to the sandbox for the next file of that layout. If you change this to run parsers locally, you are running code written by a model from a file a stranger may have made. Do not do that without a sandbox of your own.
- **The web screen has no sign-in.** It listens on 127.0.0.1 only, refuses requests that name another host, and refuses writes that do not carry its own header. Anyone who can use your machine can use it. Do not put it behind a public address.
- **Table and column names come from your schema** and are held to lower-case letters, digits and underscores before they reach SQL. Values go in as parameters.
- **CSV export** writes a cell that begins with `=`, `+`, `-` or `@` as text, so a spreadsheet does not run it as a formula.
- **Size.** The web screen takes files up to 50 MB. The command has no limit of its own.

## Not covered

No accounts, no roles, no encryption at rest, no audit of who read what. If you need those, put Reader behind a system that has them.
