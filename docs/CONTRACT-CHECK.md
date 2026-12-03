# Contract check

Reads contracts and lists the dates, amounts and terms that differ from what you treat as usual, each beside the words as printed and the page.

```bash
npm run reader -- read examples/contracts/*.txt --schema contract_terms
```

```bash
npm run reader -- contract-check --usual examples/contracts/usual.json
```

- **The terms read** are those of the starter schema `schemas/contract_terms.json`: dates, renewal and notice, payment days, the annual value and its increase, the liability cap, the governing law, termination for convenience. Add or remove fields in your own copy.
- **Usual** is your own file, a rule per field: `least`, `most`, `is`, `oneOf`, `stated` (see `examples/contracts/usual.json`). A field you give no rule is set against the other contracts on file: a value that differs from what more than half of at least three others say.
- **Code only compares typed values.** The model reads each clause and types its value; nothing here reads words to decide what a clause means. A clause the model could not type is kept as its words and is not a finding.

## What is proven and what is not

- **Proven, with no key** (`test/contract.test.ts`): given terms as a model would hand them back, every difference from the rules and from the other contracts is found, with its printed words and page; a rule for a field the schema has not is refused.
- **Not proven:** that the model reads real contracts' terms correctly. The three made-up contracts in `examples/contracts/` need a key to read, and no answer keys exist for them yet. Contracts are long and worded every way; expect values kept as words, and check every finding against its page.
- **Not legal advice.** It points at terms to look at. A person decides what they mean.
