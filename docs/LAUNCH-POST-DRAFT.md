# Draft launch post (not published)

Status: a draft for the owner to rewrite in his own words. Nothing here is published, and nothing should be until he says so. Every figure below is from a file in this repository; the places that need figures from real runs are marked **[TO FILL]** and must not be filled with guesses.

---

## I got tired of numbers with no home

I have spent a lot of hours on one dull job: taking a file somebody sent me and getting what is in it into a table.

A supplier's price list as a PDF. A stock export with three title rows, the headings on row four, and the word "TBD" where a price should be. A report that gathers quotes from two sources who do not agree. Every tool I tried could get most of it out. None of them could answer the question I always ended up asking a week later, staring at a figure in my table:

**Where did this number come from?**

So I am releasing the piece of our own software that answers it. It is called Reader. It is open source, under the MIT licence.

## What it does

You say what rows you want. You drop in PDFs and spreadsheets. You get typed rows back.

The part I care about is what comes with each value:

- its **unit**
- its **basis** (a list price or a net price, per month or per year)
- the **words exactly as they were printed**
- the **page**
- the **file**

And when the file does not say, Reader stores **"Not stated"**. It does not guess. It does not work a total out from the quantity and the price. It does not copy the cell above. If the file prints "Call for quote" where a price should be, you get no price, and the words "Call for quote" kept beside it.

That one rule is the product. A table with a gap in it is honest. A table with a made-up number in it is a trap, because it looks exactly like the numbers that are real.

## Three things I think are different

**It keeps the receipts.** In the web screen you click a value and see the page it came from, with the words marked. Click a price that changed and you see every file that ever stated it, newest first.

**It does not settle arguments behind your back.** When two files disagree, both readings are kept. One shows, by a rule you can read (the newer file; on the same day, the source you said you trust more), and the disagreement goes on a list with both values and the reason. When one file prints the same item twice with two prices, it tells you instead of choosing.

**It learns a layout once.** The first time it sees a layout, a model writes a small parser for it, runs it, checks its own work and fixes it. The parser is kept. The next file of that layout starts from the kept parser. Most of what a business reads is the same report again next month.

## You can use it today with no AI key at all

This surprised me while we built it. For a spreadsheet or a CSV, you often do not need a model. You tell Reader which heading is which field, once, and plain code reads the file the same way every time. No key, no cost, nothing leaves your machine. There is a screen for it: drop the file, tie each heading to a field, read.

We scored that path on 24 made-up sheets, CSVs and text tables with answer keys: 969 values right, 9 kept as printed words where no typed value fit, none wrong, none missed, none invented. Those maps were written by the same program that made the test files, so read that as the best case, not a promise.

## What I will not tell you

I will not tell you how accurate it is on PDFs with a real model, because as I write this draft **we have not run it with one**. **[TO FILL: the first real scorecard, from `eval/scorecards/`, with the model's name and the date. Wrong, missed and invented counts in full, not only the right ones.]**

I will not tell you what it costs per document. **[TO FILL: measured time and estimated cost per read from `docs/runs/`, for a first read of a layout and for a repeat, on the named model.]**

Here is what I can tell you, because it is in the repository and you can re-run it:

- There is a test set of 51 made-up documents with answer keys, twelve of them traps built to tempt a reader into inventing a value. `npm run eval` scores any reader against it.
- The score has five outcomes: right, kept raw, wrong, missed and invented. We publish all five. Invented is the one we are trying to hold at zero.
- When we first measured how well Reader recognises a layout it has seen before, it got 8 out of 30. That was bad, so we rebuilt it and it now gets 30 out of 30 on the same documents. We also say, in the same file, that tuning a rule on the documents you then test it on proves less than it looks, and that the fair test is still to do.

## What it is not

- It has no OCR of its own. A scan with no text layer is refused, with a sentence saying so.
- It works with one model vendor today.
- The first read of a new layout is slow and uses a capable model. It is for layouts you will see again.
- It has no accounts and no access control. It runs on your machine and keeps its data on your disk. Put it behind your own controls.
- It is not for decisions nobody checks. A model can misread a page. The page, the words and the flags are there so a person can check, and you should.

The full list is in `KNOWN_ISSUES.md`, and it is longer than this one.

## Who I think it is for

**If you build software:** it is a file-import step you do not have to design. One small dependency list, no hosted service, and the model sits behind two functions you can replace.

**If you run a young company:** your customers' files become your rows, and when one of them asks where a figure came from, you can show them.

**If you work in a large one:** it runs inside your walls and its data stays on your disk. Read the limits before you plan around it.

## What comes next

The plan for the next twelve months is public in the repository: `ROADMAP.md`, and 200 numbered tasks in `TASKS.md`, each with the proof that will count as done. The short version: prove it on real files and publish the numbers, good and bad; do spreadsheets and PDFs properly, with the value boxed on a picture of the page; let a person correct a value and have that correction win; turn the same report read month after month into a data set you can analyse; run with any model, or with none online.

If you try it and it reads something wrong, that is the most useful thing you can send us. Make a made-up copy of the file that shows the fault, and it goes into the test set forever.

**[TO FILL: the repository link, once the owner has said yes to publishing.]**

---

## Notes for the owner, not for publication

- The sentence "we have not run it with one" must be true or deleted on the day of posting. If the first real runs have happened, replace that section with the scorecard.
- Three places are marked **[TO FILL]**. Each names the file the figure must come from.
- The name "Reader" is a working name; the npm name is taken (`KNOWN_ISSUES.md` item 26).
- Before posting: the real-name sweep (`scripts/name-sweep.sh`), and `MANUAL_TEST.md` part D.
