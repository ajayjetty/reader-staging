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

A miss costs a full first read of a layout that was already known. A collision costs one wasted round: the kept parser is run through the same checks and fixed when it fails.
