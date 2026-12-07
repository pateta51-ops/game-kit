# Upgrade a game's kit

1. `node kit/kit.mjs outdated [../game-kit]`: your tag, the latest, the PLAN rows between, and any marked `breaking`.
2. Upgrade only if a row you need is there. Read each README note marked breaking.
   For a specific release, use the [upgrade preview](../../tools/package-plan/README.md#preview-a-specific-upgrade) before pulling. Inspect changed component trees, package declarations and available checks against the independently verified release commit.
3. `node ../game-kit/kit.mjs pull ../game-kit <tag>`: one tag per game; this moves the whole kit, not one component.
4. If the selected components change npm requirements, run `node ../game-kit/tools/package-plan/plan.mjs .` to compare the pinned package declarations with the game's manifest. Review each conflict or unresolved item before changing a package. See the [package plan](../../tools/package-plan/README.md).
5. `node kit/kit.mjs check`, then the game's `npm run check`; fix what a breaking row lists.
   From the game root, use `node ../game-kit/kit.mjs check --source ../game-kit` with a trusted checkout. It checks the locked commit, verifies the tracked source, and reconstructs the installed Markdown. It can detect missing or changed `kit/kit.mjs`. The installed CLI can run the same check when you trust it. Tag releases with annotated tags.
6. Commit `kit/` and any updated kit-managed block in `AGENTS.md` together, with the tag in the message. Never edit `kit/` by hand.

If an interrupted upgrade leaves `kit.old/`, keep it as the recovery copy and inspect the pull error before retrying. Pull refuses to overwrite that backup.

## Owner gate (K877)

Add `owners.json` at the game root to enforce write or calculation rules for shared quantities through `kit.mjs check`.

```json
[
  {
    "id": "stock",
    "owner": ["src/engine/stock.ts"],
    "match": "state\\.stock\\s*\\+=",
    "hook": "call grantStock / takeStock in src/engine/stock.ts"
  }
]
```

List owner paths relative to the game root. End a folder path with `/` to cover its files and subfolders. Set `match` to a JavaScript regex string and add `flags` if needed. Both CLI copies scan the same `src/` files as the component bypass check, which skips tests and kit code. Each match outside the listed owners fails as `file:line id (owner): hook`. An exception needs `// kit-allow <id>: <reason>` on the matching line or the line above. An `id` holds only letters, digits, `_` and `-`. Invalid configuration or missing owner paths fail the check.

The check matches text, not code. `match` runs over each whole file, so a pattern can cover a call wrapped over several lines: use `\s*` between tokens, or `"flags": "s"`. It cannot see a field taken by destructuring (`const { shared: { cursor } } = state`, or `({ stock } = state)`), a rest spread (`const { ...s } = state; s.stock`), or an alias it does not list. Add a destructuring pattern such as `\{[^}]*\bcursor\b[^}]*\}\s*=` for each guarded field, and keep a reviewer's bypass check for the rest. A `kit-allow` text inside a string or a block comment also waives a line, so a reviewer checks every `kit-allow` in a diff. An owner path is skipped whole, so keep owner lists narrow.

## Support files and legacy locks

New locks cover the CLI, worker script, catalog, recipes, component files, and the managed worker-rules block in `AGENTS.md` when the pin provides one. Game instructions outside that block are editable. The support manifest records source paths, source and installed SHA-256 digests, and the renderer version. Installed text hashes tolerate CRLF checkouts. Links to installed files use their game paths, and links to available components and checkout-only docs use the pinned source commit. The renderer handles simple relative Markdown link destinations and reference definitions. The checkout files keep their original links.

A lock catches accidental edits. Trusted source checking also rejects an edit paired with a recomputed local hash. For integrity against a malicious change to both the files and the selected pin, obtain the expected pin independently and verify it with a trusted checkout and checker.

Older pins keep their files and legacy locks. The current checker reports that their coverage is limited to the recorded files, and `--source` checks those recorded files against the pin. Very old per-component locks support the ordinary check and need an explicit pull to select a single pin before source checking. An old installer may copy a new pin's CLI and produce an incomplete lock. Re-pull that same ref using the checkout CLI from the new pin or later, for example `node ../game-kit/kit.mjs pull ../game-kit <same-ref>`. Games remaining on older pins can retain their legacy lock and apply a new pin when they need it.

[Earlier breaking migrations](../upgrade-history.md) covers the Node and effect-module transitions.
