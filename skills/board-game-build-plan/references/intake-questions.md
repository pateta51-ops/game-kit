# Intake questions

Two rounds. **Round 1** runs before deep reading, because the answers decide what you read most closely and what the architecture must allow for. **Round 2** runs after reading, and covers the ambiguities and scope edges the sources raised. The owner's standing preference: ask rather than assume, and keep every question real.

How to ask:
- Use a clickable-choice tool when one exists. Ask 2–4 options per question, recommended option first and labelled "(Recommended)", each with a one-line description of the consequence. Ask at most four questions per batch. Several short batches beat one wall of text. When a project review page already exists, put the questions there instead, blocking ones first.
- Put the "why it matters" in the option descriptions, not in a preamble.
- If an answer can be found in the sources, in the owner's other builds, or has an obvious default, don't ask. State the default in the plan's locked-decisions table and move on.
- Questions the owner skips become recorded assumptions, never silent ones.
- After the answers, restate the resulting decisions in one short list, so misunderstandings surface immediately.

## Defaults that need no question (confirm in one line)

These hold across every build the owner has made. State them; ask only if something in the dossier or the request contradicts them.
- Private repository `pateta51-ops/<game>-fan-prototype`; real rules text and real art in it; never deployed publicly.
- One player: the owner, on a 4K Windows desktop and an iPhone (portrait and landscape). No accessibility work.
- Standard features: glossary and lookups, guided tutorial, offline PWA served from the PC through Tailscale, in-game bug reports, undo modes (Safe / Free), dev cheats (no proof sheet: owner, 23 Nov 2026).
- Models: Opus 5.5 medium at most; Sonnet 5.5 low/medium for small specified work. Large batches, few PRs.
- The owner's self-hosted runner runs the checks; the architect session merges; the owner approves mocks and tags releases.
- Commands for the owner in PowerShell with full paths; replies in English.
- Releases after 1.0: 1.1 visual effects, 1.2 sound effects and music, 1.3 AI voice-over if he wants it, then the Rust engine twin and an AI player. 1.0 has no animation and no sound, but names every beat so the later releases only add files.

## Round 1: alignment (before reading)

### Scope and MVP
- **Which slice is 1.0?** Often "every box I own, solo". *Why:* it bounds the content that must be encoded and so what the effect language must cover first. Default: everything the dossier holds transcriptions and art for.
- **Who does the human play against?** The official solo/automa bot, rules automation with no choices (many solo games), an automated opponent that plays by the players' rules (a multiplayer game with no solo mode: the kit's rule-based `opponent`, which sees only its own seat's view), or two human seats later. *Why:* an official automa is a second rules engine with its own data language. Default: the official solo mode.
- **Is the side assignment fixed or selectable?** *Why:* fixed sides halve the content to encode for 1.0.
- **How many players does the architecture need to support eventually?** *Why:* write the state and rules for N seats from day one, even if 1.0 is solo.
- **The long-term goal:** all expansions, campaign modes, variants? *Why:* this decides the extension points without building them now.

### Editions, expansions, variants
- **Which edition or printing is authoritative,** and is there a source the owner designates as authoritative above the rulebook (an unofficial FAQ he trusts, a card database)? *Why:* the source precedence order (D8).
- **Which expansions and modules are in 1.0, and which only need hooks?**
- **Which variants or difficulty levels are in 1.0?** Usually all difficulty levels of the automa (cheap, since they are data) and none or few optional variants.

### Content and art
- **What does the dossier hold?** Transcribed card data for every component? Game-ready faces for every face (`dossier/art/game/`), and from which source (his scans, a TTS mod, BGG, a community database)? A `scanpipe` plug-in draft and a rescan list? *Why:* decides whether the content build is pure script work, which components need placeholders, and how much of §12 is live. Default: build from the dossier; placeholders only for what it lacks; his scans replace art later through `scanpipe` and the manifest.
- **Will he scan anything for 1.0?** Scanning is his bottleneck; the plan must not wait on it. Ask only about components with no usable art at all, and confirm the scanning setup he will use (the Canon flatbed, the magenta sheet, the folder his scans are saved in), so the §12 commands carry his real paths.
- **game-kit.** The default needs no question: the latest tag, every layer it holds pulled, its stage 2 batches built as this plan needs them. Ask only what is his to decide: a row of the kit's stage 4 the game would use, or kit work of size L. Lift it into the kit now, or port it into this game? *Why:* lifting costs more now and nothing for the next game. Recommend by how soon a second game will need it.
- **Which of his builds is closest in shape,** for what the kit does not cover (the effect-language example, the project shell)? Default: jarl for the shell, and the catalogue's example for each pattern. Get the clone paths (`C:\projects\<repo>`).

### Look and interaction
- **Pictures of any look or layout he wants** (a screenshot, a sketch, another build). They go to the director and the mock workers as files, never as descriptions. *Why:* the look and the layout are settled by the experience director in two gates (grey-box wireframes, then the theme kit with real components), not by a guess in the plan. Default: the director's brief; with no director, the game's own fonts, logo, palette and materials, confirmed by the UW and UK batches.
- **Is the experience director running?** If `docs/experience/BRIEF.md` is missing, give the owner the launch line (`claude --name <slug>-director --model opus --effort medium "/game-experience-director"`) and recommend starting it now, beside the plan's rules sections.
- **Input style:** tap-then-tap (default) with desktop drag as a convenience.
- **AI-turn pacing:** shown step by step (no motion in 1.0), any tap skips, a pace setting (default).
- **Undo:** Safe and Free modes (default); any game-specific reveal to treat specially.

### Process and environment
- **Repository name and where the plan lives** (`docs/BUILD_PLAN.md` on main; the dossier committed beside it).
- **The runner:** which PC hosts it, its label, whether it runs as a service and autostarts, whether it is shared with other games (contention note). *Why:* §4.12 and the fallback.
- **Architect on his PC or in the cloud?** *Why:* paths, the local-CI fallback, worktrees.
- **Which PCs** will he play on? *Why:* each one needs `setup.ps1`; the phone needs a free port and origin distinct from his other games (list the ports already taken).
- **Codex:** mock and look batches go to Codex workers and code goes to Claude (the owner's standing rule). Ask only if he wants otherwise.

## Round 2: after reading (targeted)

Ask only what genuinely needs the owner. Offer your proposed answer as the recommended option.

- **Contested rules:** where official sources disagree or an errata/FAQ changes behaviour. Propose the newest official ruling, or the designated authoritative source.
- **Silent rules that change architecture:** for example whether an optional-sounding step is mandatory, timing of simultaneous triggers, or what the AI does with no legal target. Propose a reading and say you'll make it a config flag.
- **Component facts the dossier cannot settle:** misprints, later printings, tokens with no art. Confirm what he owns; these become VERIFY items.
- **1.0 edges:** variants on or off by default, difficulty levels, what dev mode may show, challenge or scenario selection (random as printed / choose).
- **Teaching:** which pairing or scenario the tutorial should use (default: the beginner pairing the rulebook recommends) and what it must demonstrate.
- **Delivery:** commit the plan on main now? Create the review page now?

## After the plan: offer, don't ask

Once the plan is delivered, offer next steps rather than asking open questions:
- "Start S1 (the scaffold) now?";
- "Start the wireframes (UW) now? They need nothing built.";
- "Set up the runner on <PC>?".
