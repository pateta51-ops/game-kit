# Content pipeline: from printed items to game data

1. **Scan:** `scan-ingest` (flatbed scans to one upright image per item).
   When backs may have moved across scan sheets, run `propose_back_pairs` on the independently identified crops, review the candidates and shared designs, then apply the approved pairs in the game. [Scan-ingest guide](../../components/scan-ingest/README.md#propose-pairs-across-sheets-k862)
2. **Transcribe twice**, independently; `transcription-check` diffs the two and the owner checks the physical item. Nothing enters the real pack before that.
   For a shared board face or crop, `picture: 'source'` binds A's picture and optional pixel region to verification. Add `requirePicture: true` to report missing pictures.
3. **Patch, never edit:** corrections go in `card-patches` files, one per reason; the source stays as transcribed.
4. **Load as a checked pack:** `content-pack` `load` / `loadText` (CSV or JSON) with one zod schema per record kind; it refuses duplicate ids, dangling references, schema failures and unknown verbs, all problems at once. Load at start-up and in a test, so a bad file fails CI.
5. **Glossary:** `glossary` links terms and icon codes in shown text; `checkGlossary` fails when the game shows a word it does not cover.
   Use `GlossaryText once` for first-occurrence links in a single text or `GlossaryOnce` across an ordered block of lines; `LookupHost once` does the same for the lookup's own summary and body and never links the entry's own term (`GlossaryOnce skip`).
   For a log line, pass game-log's `cardNames(row.parts, resolve)` as `GlossaryText`'s `cards` and use the provider's `onCard(id, anchor, el)` to open the game's card view.
   For a full-page glossary, mount `GlossaryScreen` in the game's screen frame under `GlossaryProvider` and pass the kind order and any entry id from the route as `initial`.
   For related links or other content after the entry text, pass `renderExtra(entry)` to `LookupHost` and `GlossaryScreen`. Return `null` for entries without extras.
6. **Show it:** `card-zoom` shows the full transcription ([card-face-zoom.md](card-face-zoom.md)); effects are tested on real cards ([card-effect.md](card-effect.md)).

Proof: the pack loads (`loadOrThrow` in a test), `transcriptionCheck` clean, `checkGlossary` clean, patch log in the PR.

- Stage, verify and publish a complete art set with its manifest. [`art-pipeline`](../../components/art-pipeline/README.md)
- Set `maxPixels` in the publish config for oversized scans or exports so they fit the screen's pixel needs before the byte-cap search. [`art-pipeline`](../../components/art-pipeline/README.md#rules-for-agents)
- Enlarge source art offline before publishing assets that need more resolution. [`picture-upscale`](../../components/picture-upscale/README.md)
- Review a pack’s faces alongside transcribed fields and generated text. [`proof-sheet`](../../components/proof-sheet/README.md)
- Parse card filter expressions against the game’s declared field table. [`card-query`](../../components/card-query/README.md)
