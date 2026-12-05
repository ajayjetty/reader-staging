# Build 14: Contract check

Branch `build/b14-contract-check`, cut from Reader `work/next` at cec9c2f (2026-12-05). Owner of the lane: the b14 session. Controller: the "Project recovery and reconstruction" session.

## What it does

Reads a contract and lists the dates, amounts and terms that differ from what you treat as usual, each beside the words as printed and the page. Runs as `reader contract-check --usual <file>` over terms read with the starter schema `schemas/contract_terms.json`. Full description: `docs/CONTRACT-CHECK.md`.

## Where it stands

| Item | State |
|---|---|
| Built | Yes, in Reader `work/next` (command, schema, usual-rules file, docs). |
| Free test (no key) | `test/contract.test.ts`: the comparison against rules and against other contracts, on terms given as a model would return them. Not rerun on this branch yet. |
| AI test (real model) | Not run. Three made-up contracts in `examples/contracts/` with answer keys in `examples/contracts/keys/`, written before any read. |
| Real-data test | Not run. No real contract set on file. |
| Hand test | Not done. |
| Open or closed | Open: not proven on real contracts. |

## What is next

1. Rerun the free test on this branch through `run-heavy.sh`, when the Mac is under 60% memory.
2. Find a licensed public contract set (candidate: SEC EDGAR filing exhibits, e.g. EX-10 material contracts, which are public records). Write the source, licence and file list here; download only on Ajay's yes through the controller.
3. Write answer keys for the chosen real contracts before any model reads them.
4. A paid read of the three made-up contracts, then the real set: exact command, model and cost estimate go to the controller first.
5. Record every measured result in METRICS.md with date, data, baseline and pass or fail against a rule written before the run.

## What only Ajay decides

- Downloading any public contract set.
- Any paid model run and its cost.
- Making anything public.
