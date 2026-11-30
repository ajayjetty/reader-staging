# How we score a document reader, and why "invented" is the number that matters

_Draft. Not published. Every figure is from `eval/scorecards/` or `docs/FIRST-REAL-READ.md` in this repository._

Ask how good a document reader is and you will usually be given one number. Reader is an open-source tool that turns messy files into typed rows, and I do not think one number is honest, because there are very different ways to be wrong.

So every field of every row lands in exactly one of five places:

- **Right.** The file states it and we stored it, or the file does not state it and we said so.
- **Kept as printed.** The file says "Call for quote" where a price goes. There is no price to store, so we store none and keep the words.
- **Wrong.** The file says one thing and we stored another.
- **Missed.** The file states it and we stored nothing. Bad, but you can see the gap.
- **Invented.** The file does not state it and we stored a value anyway.

The last one is the one that frightens me. A missed value is a hole in a table, and someone will notice a hole. An invented value looks exactly like a real one. It will be added up, charted and signed off. So a scorecard with any invented value is a failing scorecard, whatever else it says.

That is also why twelve of our 51 test documents are traps: a blank under a filled cell, a total that could be worked out but is not printed, a unit that only a neighbour states. The right answer to each is dull. Leave it blank.

## What the scores are today

Reading sheets, CSVs and text tables by a map the user writes, with no model at all: 969 values right, 9 kept as printed, none wrong, missed or invented, over 24 documents. Those maps were made by the same generator as the documents, so that is the best case, and it should be near perfect.

Reading with a real model, we have three files. 213 values right, 3 kept as printed, none wrong, missed or invented. Three short, tidy files we made up ourselves. I would not buy anything on the strength of that, and you should not either. None of the traps has been read by a real model yet.

Three earlier tries at the third file failed, and they are in the write-up beside the successes.

## What a score cannot tell you

A score on made-up documents is a score on made-up documents. Yours are messier in ways we have not thought of. Make a few answer keys from your own files and run the same scorer on them. It is one command, and it will tell you more than our table does.
