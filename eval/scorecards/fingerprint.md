# The layout fingerprint, measured

Counted by `npm run measure:fingerprint` over the generated golden layouts and their twins (the same layout with other data and one more row). Every document is made up; real templates will differ, so read these as a floor on the problem, not a forecast.

## Two files of one layout: do they share a fingerprint?

**30 of 30** pairs match.

| Kind of file | Pairs that match |
|---|---|
| pdf-table | 10 of 10 |
| pdf-blocks | 3 of 3 |
| xlsx | 7 of 7 |
| csv | 6 of 6 |
| txt | 4 of 4 |
| one page | 27 of 27 |
| two pages or more | 3 of 3 |

Layouts whose twin did not match: none.

## Two different layouts: do they share a fingerprint?

**2 of 1173** pairs of different layouts collide. They are: eq-01 and eq-09; trap-06 and trap-09.

## Before and after, and why not to trust the after too much

The first count, on 2026-11-21 with the fingerprint as first built (line shapes; for a one-page file its first six lines), was **8 of 30** pairs matching and 2 of 663 colliding. The rule was then rebuilt on the template's own words (lines with no digit, and labels before a colon), which gives the counts above.

That rebuild was made after looking at the first count, on these same documents. So the count above shows the new rule fits the layouts it was shaped on. It does not show how it does on layouts nobody has made yet. The fair test is a set of layouts made after the rule was fixed; that is still to do.

## A harder set, made after the rule was fixed

Ten more pairs (`eval/make/fair.ts`), written on 2026-11-21 after the rule above was settled and not used to change it. Two are plain; eight are built to break the rule the way a real sender's next file would.

**4 of 10** pairs share a fingerprint. That was the count on the day the set was made.

| Pair | What differs between the two files | Same fingerprint? | Found by fingerprint or headings? |
|---|---|---|---|
| fair-01-plain-sheet | control: a plain sheet, other rows | yes | yes |
| fair-02-plain-pdf | control: a plain PDF table over two pages, other rows | yes | yes |
| fair-03-month-in-words | the title names the month in words, so it changes every month | **no** | yes |
| fair-04-subtotal-comes-and-goes | a subtotal line with no digit in it is in one file and not the other | **no** | yes |
| fair-05-rows-with-no-digit | the rows of data carry no digit at all: a code in letters and a name | **no** | **no** |
| fair-06-note-that-changes | a note under the table says something different each time | **no** | yes |
| fair-07-sections-from-the-data | section names come from the data, and differ between the two files | **no** | yes |
| fair-08-footer-with-a-name | a PDF footer names who printed it, in words | yes | yes |
| fair-09-cards-with-gaps | PDF cards where the second file leaves a field blank on every card, so one label never prints | **no** | **no** |
| fair-10-fixed-width-text | a text table, other rows of other widths | yes | yes |

## The second key: the row of headings

After that count, a second and looser key was added for when the fingerprint misses: the row of headings alone (`headingKeyOf` in `src/pages.ts`). A kept parser or a saved column map is looked up by the fingerprint first, then by the headings.

With both keys, **8 of 10** of the harder pairs are found, and 30 of 30 of the first thirty.

The looser key also brings together layouts that the fingerprint keeps apart: **1 of 1173** pairs of different golden layouts share a row of headings and no fingerprint (trap-05 and trap-12). Each such pair is two layouts of one table, where a kept parser has a fair chance and is checked like any other.

The harder set has now been looked at while changing the lookup, so it too is spent as a fair test. What still misses is said in the table: a PDF's cards and a table of two columns have no row of headings to go by.

The person who wrote the rule also wrote these, so this is still not an outsider's test. But each miss here is a real kind of file, and each one costs a full first read of a layout Reader has already seen.

A miss costs a full first read of a layout that was already known. A collision costs one wasted round: the kept parser is run through the same checks and fixed when it fails.
