# Every limit in the code

The rule (QUALITY.md, J4): cost and size are measured and warned about; they are never used to cut off a user's work without a word. This is the written list of every limit in `src/`, what happens when it is reached, and how the user is told. It was made by reading the output of:

```bash
git grep -n -E "_MOST\b|MAX_|\.slice\(0, *[0-9A-Z_]+\)|max_tokens" -- src
```

Reviewed 2026-11-21 at commit `e4e748f`. A limit added later must be added here.

## Limits that can stop or shorten work

| Limit | Where | Chosen by | When it is reached | How the user is told |
|---|---|---|---|---|
| 3 fix rounds, 12 minutes, for the model to write and fix a parser | `src/prompt.ts` (`FIX_ROUNDS_MOST`, `FIX_MINUTES_MOST`; `READER_FIX_MINUTES_MOST`) | Reader; the minutes by the operator | The parser call is ended. Pages the parser did not read well are read one at a time. If no round finished in time, the read is held for review and nothing is saved | A flag on the read names the cap and the rounds; a held read says it is held and why |
| Spending cap for one read | `READER_MAX_USD_PER_READ` (`src/settings.ts`) | The operator. Off unless set | The call is ended before a sandbox step that would pass the cap, and its output is limited to what the cap can pay for; hidden thinking cannot be seen, so this is an estimate. A finished answer is kept even if its final report passes the cap, and that is said. No further call is made for that read. A read with a cap and no price on file for its model is not started | The failure or flag names the cap, the estimate so far and the setting to raise |
| The most the model may write in one message: 64,000 tokens while writing a parser, 32,000 for one page | `src/model/anthropic.ts` (`PARSER_TOKENS_MOST`, `PAGE_TOKENS_MOST`) | Reader | A page answer that was cut off is not used at all (part of an answer could pass for the whole). A parser message that was cut off: the files written by then go through the usual check | The page is flagged as not read, with the limit; a note on the read says the message was cut off |
| A stream that sends nothing for 10 minutes | `READER_STUCK_MS` | The operator; 600,000 ms unless set | The call is given up as stuck and the read fails. Nothing is saved from a failed read | The read's failure says so |
| Retries on a timeout, rate limit or overload | `READER_MAX_RETRIES` | The operator; 2 unless set | After them the read fails | One sentence saying what the vendor answered and whether trying again can help |
| 50 MB for one file dropped on the web screen | `src/web/server.ts` (`MAX_FILE_MB`) | Reader | The upload is refused whole. The command and the library have no such limit | "That is over 50 MB, the most this screen takes." |
| A PDF with no text layer | `src/text.ts` | By design: there is no OCR | The file is refused; a page with no text in a PDF that has text is flagged and not read | The refusal or the flag says which pages |

## Shortened for display only (the stored value is whole)

| What | Where | Said? |
|---|---|---|
| `reader rows` prints the first 8 fields | `src/cli.ts` | Yes: the fields not printed are named, with the command that gives all |
| A read's report prints the first disagreements | `src/cli.ts` (`MOST_SHOWN`) | Yes: "and N more", with the command |
| A flag about a line passed over quotes its first 80 characters | `src/mapread.ts` | The line number is given; the file has the rest |
| A vendor's error message is quoted to 200 characters | `src/model/errors.ts` | The cause is kept on the error |
| A progress line from the model is shown to 140 characters | `src/model/anthropic.ts` | Progress only; nothing is stored from it |
| The web screen's first look at a file shows its first 60 lines | `src/web/server.ts` | A preview for choosing headings; the read takes the whole file |
| The sheet summary lists the most common values of a column | `src/sheetSummary.ts` | A summary; the read takes every row |

## Shortened names (not user data)

A file's name sent to the vendor's sandbox is cut to 200 characters (`src/extract.ts`); a run log's file name to 80 (`src/runlog.ts`); hashes are shown by their first characters. The stored file name is whole.

## What is not limited

Rows per file, files per store, characters in a value, a flag, a unit, a basis or a failure sentence. A comment is at most 2,000 characters, and a longer one is refused with its length, never cut.

**Proof that a long read is whole:** `test/quality.test.ts`, "a long read is not cut short": 20,000 rows and a 9,999 character value, each stored and read back whole.

**What this list does not cover:** memory. A very large file is held in memory while it is read (about 486 MB at 100,000 rows, measured in `docs/PERFORMANCE.md`), and a machine with less will fail the read with the operating system's own error. That is in `KNOWN_ISSUES.md`.
