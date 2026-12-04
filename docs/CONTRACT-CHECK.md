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
- **Not proven:** that the model reads real contracts' terms correctly. The three made-up contracts in `examples/contracts/` wait for a paid read. Their answer keys are in `examples/contracts/keys/`, written before any read. Contracts are long and worded every way; expect values kept as words, and check every finding against its page.
- **Not legal advice.** It points at terms to look at. A person decides what they mean.

## How the answer keys were settled

Written from the contracts before any model read them. Score a read with `reader compare <run> examples/contracts/keys/msa-001.key.json --schema contract_terms`. Where a contract could be read two ways, the schema's description now says which way:

- **The other party** is the one that supplies. A single contract does not say which side you are on; if you are the supplier, change that description in your own copy.
- **Notice** is the notice that ends the contract, or, where it renews itself, the notice that stops the renewal.
- **Governing law** is the place alone ("England and Wales"), so that it can be set against your list.
- **A fixed price** has no percentage printed, so its yearly increase is not stated. It is not 0.
- **The liability cap** is the one stated, even when it limits one side only (MSA-002).
- **MSA-002 gives no right to end without cause**, so that term is not stated. It is not "no".
