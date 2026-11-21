# The state of the art in reading documents into data

Written 2026-11-21 from eight web searches. This is a first pass, not a survey.

**How to read this file.** Every claim about another tool carries a link to where it was found. Most of what exists online on this subject is written by vendors about themselves or about their rivals; where that is the case it is said. Where something could not be checked, it says **unknown**. No tool was installed or run for this file, so nothing here is a measurement of ours. Prices and star counts are left out unless a source is given, and those should be checked again before anyone repeats them.

## 1. What the field is made of

There are four layers, and most tools do one or two of them.

| Layer | What it does | Examples |
|---|---|---|
| Parse | Turn a file into text, tables and layout | Docling, Unstructured, Marker, MinerU, Camelot, pdfplumber, cloud OCR |
| Extract | Fill a schema from the parsed text | LlamaExtract, Reducto, LangExtract, the cloud "custom extractors" |
| Ground | Say where each value came from | Citations with page, text span or bounding box |
| Shape | Make the rows fit for analysis: types, units, time, validation | pandera, Polars, DuckDB, Parquet, linearmodels |

Reader does Extract and Ground, does a plain version of Parse, and starts on Shape (types, units, trust order). It does not do OCR.

## 2. Open-source parsers

**Docling** (IBM Research). MIT-licensed toolkit for document conversion; parses PDF, images, MS Office formats and HTML; exports Markdown, JSON and HTML ([technical report](https://arxiv.org/pdf/2408.09869), [paper](https://arxiv.org/pdf/2501.17887)). Its table model, TableFormer, recognises a table's structure and the bounding boxes of its content, and its predictions are matched back to the PDF's own cells ([technical report](https://arxiv.org/html/2408.09869v5)). Version 2 has one document model, `DoclingDocument`; its JSON form is lossless, Markdown and HTML are lossy ([paper](https://arxiv.org/html/2501.17887v1)). One secondary source says the default model weights are under apache-2.0, cdla-permissive-2.0 and mit ([Nutrient, a vendor](https://www.nutrient.io/blog/docling-alternatives/)). Whether `DoclingDocument` carries page and box for every element: **unknown** from these sources; likely, not verified.

**Marker.** One secondary source says its code moved to Apache 2.0 in version 2.0.0 (older versions were GPL-3.0), but that the Surya model weights it loads are under a modified OpenRAIL-M licence with revenue-based terms ([Nutrient](https://www.nutrient.io/blog/docling-alternatives/)). Not checked against the repository. This matters: a tool can be open in code and restricted in weights.

**MinerU.** Sources disagree about its licence: one calls its code restricted with mostly Apache-2.0 weights, another lists it as Apache ([Nutrient](https://www.nutrient.io/blog/docling-alternatives/), [a comparison post](https://dev.to/nameetp/pdfmux-vs-llamaparse-vs-docling-vs-unstructured-which-pdf-extractor-for-rag-in-2026-3agj)). **Unknown** until the LICENSE file is read. One writer picks it for formula-heavy documents that must not leave the network ([Particula](https://particula.tech/blog/docling-vs-mineru-vs-marker-pdf-parser)).

**Unstructured.** Described as the choice when one ingestion path must cover many file types beyond PDF ([Particula](https://particula.tech/blog/docling-vs-mineru-vs-marker-pdf-parser)). Licence and current feature set: **unknown** from these searches.

**Camelot.** MIT licence. Two modes: "lattice" for tables with ruled lines, "stream" for tables without ([repository](https://github.com/camelot-dev/camelot), [comparison page](https://camelot-py.readthedocs.io/en/latest/user/comparison.html)). **pdfplumber**: licence **unknown** from these searches.

**How good are they?** No independent, repeatable benchmark covering these tools on tables was found. One independent blog benchmark concludes Docling and MinerU were the best of those it tried, "though still many problems" ([harningle](https://harningle.github.io/2025/06/11/pdf-parsers-a-benchmark.html)). Other numbers found were run by a vendor on its own product and are not repeated here. The honest summary is the one every source ends on: test on your own documents.

## 3. Paid extraction services

**LlamaExtract (LlamaIndex).** Schema-driven extraction. Citations are opt-in and off by default; when on, each field gets a page number, the matched source text, and a bounding box with the page size. It also returns a confidence score per field between 0 and 1, described in its own documentation as uncalibrated, and turning citations and scores on "will significantly slow down" processing ([documentation](https://developers.llamaindex.ai/llamaparse/extract/guides/extensions/)).

**Reducto.** Schema-driven extraction. With citations on, each extracted field comes with bounding boxes (normalised 0 to 1), and by default in its v3 a numeric confidence split in two: how sure the model is of its reading, and how sure the OCR is of the text. Citations turn chunking off. A field's citations can be empty when the value was inferred, or found but not located ([documentation](https://docs.reducto.ai/configs/extract/citations)).

**The three clouds.**
- **AWS Textract** returns text, fields, tables and cells with confidence scores; low-confidence values can go to human review; a "queries" feature takes plain-language questions about fields, with a cap per page ([InfoWorld review](https://www.infoworld.com/article/2271149/review-document-parsing-in-aws-azure-and-google-cloud.html), [a comparison](https://invoicedataextraction.com/blog/aws-textract-vs-google-document-ai-vs-azure-document-intelligence)). AWS itself says table extraction works best when tables are visually separate and text is upright (same comparison). No self-hosted option ([Nutrient](https://www.nutrient.io/blog/best-document-ai-platforms/)).
- **Azure Document Intelligence** has prebuilt models, custom template models and custom neural models, table extraction, and a paid "query fields" add-on; it is the only one of the three with a container that can run disconnected ([Nutrient](https://www.nutrient.io/blog/best-document-ai-platforms/)).
- **Google Document AI** has a custom extractor built on generative models, including schema generation from sample documents ([Nutrient](https://www.nutrient.io/blog/best-document-ai-platforms/)).
- **Prices:** the sources found disagree with each other on the same product, so none is repeated here. **Unknown**; read each vendor's price page.

## 4. Open-source extraction with grounding

**LangExtract (Google).** Apache 2.0. A Python library that extracts structured data from text with a language model and maps every extraction to its exact place in the source text; an extraction it cannot locate has `char_interval = None`. Works with Gemini, OpenAI and local models through Ollama, has an interactive viewer, and processes long documents in parallel ([repository](https://github.com/google/langextract), [announcement](https://developers.googleblog.com/en/introducing-langextract-a-gemini-powered-information-extraction-library/)).

This is the closest open-source neighbour to Reader. The differences, from its own description: it works on text (not on files, pages or spreadsheets), grounds to a character span (not a page), and has no store, no units, no cross-file trust order and no parser cache. It supports several model vendors; Reader supports one.

## 5. The libraries behind real enterprise data work

The owner asked for this tied to a real use: **repeated reports turned into a typed data set over time, so that correlational analysis can run on it.** A monthly price list, a quarterly inspection, a weekly stock export: each is one "wave"; the rows across waves are a panel.

| Library | What it is, from its own documents | Where it fits after Reader | Proof of fit |
|---|---|---|---|
| **Apache Parquet** | "An open source, column-oriented data file format designed for efficient data storage and retrieval" ([site](https://parquet.apache.org/)) | The file to hand analysts: typed columns, one file per schema or per wave | Reader's values are already typed per field; a Parquet export keeps the types that CSV loses. Not built yet |
| **DuckDB** | Reads Parquet directly in a `FROM` clause ([guide](https://duckdb.org/docs/current/guides/file_formats/query_parquet)); its SQLite extension reads and writes a SQLite file with `ATTACH` ([extension](https://duckdb.org/docs/current/core_extensions/sqlite)). SQLite does not enforce types; DuckDB does and raises on a mismatch (same page) | Query Reader's own `reader.db` in place, join waves, pivot long to wide | Reader's store is a SQLite file, so this should work today with no code of ours. Not tried; a task |
| **pandera** | Data-frame validation with a native Polars backend; `validate_lazy()` collects every error before returning; validates DuckDB tables through Ibis ([Polars](https://pandera.readthedocs.io/en/latest/polars.html), [Ibis](https://pandera.readthedocs.io/en/latest/ibis.html)) | A second check on the analyst's side: a Reader schema can be written out as a pandera schema | Both describe the same things (type, allowed values, nullability). Generator not built |
| **Pointblank** | Validation that works with Polars, pandas and DuckDB ([Posit](https://posit.co/blog/introducing-pointblank-for-python)) | Same role as pandera, with reports | Not tried |
| **linearmodels** | Panel regression. `PanelOLS` takes a data frame with a two-level index, entity then time; entity effects are absorbed by demeaning; at most two effects; a regressor that never changes over time cannot be used with entity effects ([docs](https://bashtage.github.io/linearmodels/panel/panel/linearmodels.panel.model.PanelOLS.html), [data formats](https://bashtage.github.io/linearmodels/panel/examples/data-formats.html)) | The analysis itself: does lead time move with price, within one item, over months? | Reader's key (the entity) plus the document's date (the time) is exactly that two-level index. Reader keeps every reading with its date in `readings`. The export in that shape is not built |
| **statsmodels** (mixed models, repeated measures) | **Unknown**: the search returned nothing usable | Would be the alternative when waves are uneven | To research |

**What a longitudinal data set needs that Reader has, and has not.**

- Has: one typed value per field per reading; the reading's date (`observed_on`, from the document's own stated date); a stable key; units converted to one unit per field; "not stated" kept apart from zero; every reading kept, never overwritten.
- Has not: an export of readings as one row per key per date (today's exports give the row that shows, not the history); a rule for two readings of one key on one date; a check that a schema did not change between waves; a statement of which waves are missing for which keys; Parquet. These are month-6 work in `ROADMAP.md`.

A caution that belongs here: a data set made this way shows that two things moved together in the reports that were read. It does not show why. Any worked example in this repository will say so.

## 6. What the best tools do that Reader does not

| # | Gap | Who does it | How much it matters for Reader |
|---|---|---|---|
| 1 | Has been run on real documents | Everyone | Everything. Reader's real-model path is unrun |
| 2 | Bounding boxes on the page, not only page numbers | LlamaExtract, Reducto, Textract | High. A page number sends a person to a page; a box sends them to the value |
| 3 | A confidence figure per value | LlamaExtract (uncalibrated, by its own words), Reducto, Textract | Medium. Reader has flags, which are exact but few. An uncalibrated number is not an honest thing to ship; a calibrated one needs a test set first |
| 4 | OCR for scans | All the parsers and clouds | High. Many real files are scans. Reader refuses them |
| 5 | Table structure from layout (merged cells, spans) | Docling's TableFormer, Camelot | Medium. Reader hands the file to a model that writes a parser; untested on hard tables |
| 6 | Many file kinds (Word, slides, HTML, images, email) | Docling, Unstructured | Medium |
| 7 | More than one model vendor, and local models | LangExtract | High for adoption and for anyone who cannot send files out |
| 8 | Runs fully offline | Docling, MinerU, Azure's container | High for enterprise |
| 9 | Human review routed by confidence | Textract with Augmented AI | Medium. Reader holds a whole file for review; it has no per-value review |
| 10 | A published benchmark | Few, and mostly self-run | High. Nobody has a trusted one; an honest, repeatable one would be a contribution |
| 11 | Hosted service, accounts, audit | The paid services | Later |

## 7. What Reader does that was not found elsewhere

Said carefully: "not found in eight searches" is not "does not exist".

- **A parser written once per layout and kept.** The tools found run a model or a pipeline over every document. Reader has the model write a program for a layout and reuses it. Whether this is cheaper or better in practice is **unknown**: it has not been run.
- **"Not stated" as a stored fact**, separate from empty, zero and wrong-type, with the printed words kept when a value could not be typed.
- **Units and basis as part of every value**, with conversion done by a table in code.
- **A trust order across files**, field by field, with every disagreement recorded and the reason one value shows.
- **Rows straight into a queryable table**, with history, not a JSON blob per document.

## 8. Where this leaves the plan

The order that follows from the gaps: prove it on real files and measure it (gap 1, 10); spreadsheets and PDFs done properly, with boxes and an OCR plug-in (2, 4, 5); review by a person (9); time series out (section 5); more vendors and offline (7, 8); then scale, controls and connectors (11). That is `ROADMAP.md`.

## Sources

Primary (a project's or vendor's own pages): [Docling technical report](https://arxiv.org/pdf/2408.09869), [Docling paper](https://arxiv.org/pdf/2501.17887), [LangExtract repository](https://github.com/google/langextract), [LangExtract announcement](https://developers.googleblog.com/en/introducing-langextract-a-gemini-powered-information-extraction-library/), [LlamaExtract metadata extensions](https://developers.llamaindex.ai/llamaparse/extract/guides/extensions/), [Reducto citations](https://docs.reducto.ai/configs/extract/citations), [Camelot](https://github.com/camelot-dev/camelot), [Camelot comparison](https://camelot-py.readthedocs.io/en/latest/user/comparison.html), [Parquet](https://parquet.apache.org/), [DuckDB Parquet guide](https://duckdb.org/docs/current/guides/file_formats/query_parquet), [DuckDB SQLite extension](https://duckdb.org/docs/current/core_extensions/sqlite), [pandera Polars](https://pandera.readthedocs.io/en/latest/polars.html), [pandera Ibis](https://pandera.readthedocs.io/en/latest/ibis.html), [Pointblank](https://posit.co/blog/introducing-pointblank-for-python), [linearmodels PanelOLS](https://bashtage.github.io/linearmodels/panel/panel/linearmodels.panel.model.PanelOLS.html), [linearmodels data formats](https://bashtage.github.io/linearmodels/panel/examples/data-formats.html).

Secondary (reviews and comparisons; several are by vendors of rival products): [InfoWorld](https://www.infoworld.com/article/2271149/review-document-parsing-in-aws-azure-and-google-cloud.html), [Nutrient on Docling alternatives](https://www.nutrient.io/blog/docling-alternatives/), [Nutrient on document AI platforms](https://www.nutrient.io/blog/best-document-ai-platforms/), [Particula](https://particula.tech/blog/docling-vs-mineru-vs-marker-pdf-parser), [harningle benchmark](https://harningle.github.io/2025/06/11/pdf-parsers-a-benchmark.html), [pdfmux comparison](https://dev.to/nameetp/pdfmux-vs-llamaparse-vs-docling-vs-unstructured-which-pdf-extractor-for-rag-in-2026-3agj), [invoice extraction comparison](https://invoicedataextraction.com/blog/aws-textract-vs-google-document-ai-vs-azure-document-intelligence).
