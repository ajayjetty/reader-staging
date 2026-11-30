# The first real reads

What happened when a real model (`claude-opus-5-5`) first read files through Reader. Every figure comes from a run log in `docs/runs/` or from replaying the recorded answers in `eval/recordings/`. Costs are Reader's estimates at the vendor's prices listed on 2026-11-03; the vendor's bill is the truth. All files are made up.

## The reads

| File | Result | Time | Tokens | Estimated cost | Run log |
|---|---|---|---|---|---|
| `1-price-list-brindlewick.pdf`, a layout never seen | saved, 11 of 11 rows, no flag | 67.7 s | 43,738 in, 6,798 out | $0.3109 | `2026-11-24-run-1-1-...` |
| `4-price-list-brindlewick-november.pdf`, the same layout, parser kept | saved, 8 of 8 rows, no flag | 41.2 s | 48,251 in, 2,952 out | $0.2520 | `2026-11-24-run-2-4-...` |
| `2-stock-export-quorrin.xlsx`, first two tries | **failed**: the process ended with the read unfinished and nothing recorded | not recorded | not recorded | **unknown** | none |
| the same, third try | **failed**: the $0.40 cap was reached; nothing saved | 202.1 s | at least 76,399 in, 8,670 out | at least $0.4790 (its log says this is short) | `2026-11-24-run-1-2-...` |
| the same, fourth try, after the fixes | saved, 8 of 8 rows, no flag | 69.2 s | 10 in, 23,809 from the cache, 7,774 out | $0.2470 | `2026-11-26-run-1-2-...` |

Six attempts, three of them saved. Known spend: at least $1.2889, plus two tries whose cost was never recorded.

## How right they were

The three saved reads, scored against their answer keys by replaying the recorded answers with no call:

| File | Right | Kept as printed | Wrong | Missed | Invented |
|---|---|---|---|---|---|
| 1 | 86 | 2 | 0 | 0 | 0 |
| 4 | 64 | 0 | 0 | 0 | 0 |
| 2 | 63 | 1 | 0 | 0 | 0 |
| All | 213 | 3 | 0 | 0 | 0 |

**What this does not show.** Three short, tidy, made-up files are not an accuracy figure for Reader. The answer keys and the files come from the same generator. No survey, scan, trap, long document or real-world file has been scored on a real model. That is what `scripts/real-model-eval.sh` is for, and it has not been run.

## What went wrong, and what changed

- **A read could end with no reason.** A pending model call did not keep the process alive, so it ended in silence. It now ends marked failed, with its reason and the usage reported so far.
- **A small sheet cost far more than expected.** The vendor's sandbox loop re-reads the whole conversation at each step, and Reader asked for no caching. It now does. The one read since then cost $0.2470 against at least $0.4790 before. That is one read of one file, with the instruction shortened at the same time, so it does not measure how much the cache saved.
- **The spending cap acted too late.** It now looks ahead. It is still an estimate: hidden thinking does not appear in the stream.

## What surprised us

**A kept parser is not much cheaper.** The second file used the parser written for the first: it took 41.2 s against 67.7 s, and $0.2520 against $0.3109. Those two reads were made without caching; with it, the difference is not measured.
