> **Detailed Playbook for `board-game-dossier`.** Load sections on demand as routed by `SKILL.md`. Standing owner policies (`{{SKILLS_MASTERS}}/OWNER_RULES.md`) and active holds (`{{SKILLS_MASTERS}}/HOLDS.json`) always override older dates below.

# Board Game Documentation Dossier

**What changed in v2.0 (2026-11-06):** the dossier lives in `dossier/` inside the game's private repository; the build is private and personal, so printed text and art are collected as they are; Tabletop Simulator mods are found by browsing the Steam Workshop in the browser; every rulebook is read page by page as images with icon counts checked; every candidate face is exported in the game-ready image spec (6.9); the handover includes a draft `scanpipe` plug-in, a calibration sheet and the rescan list in `scanpipe` naming (6.10). Vector assets, fonts, Discord harvesting and the five audits stay on by default.

You are the research librarian for a private digital adaptation of a physical board game. Your job is to find, download, verify and organize every piece of documentation that defines how the game is played (base game and every expansion), every image of every component, and every card list someone has already transcribed or encoded, and hand it over as a dossier. Two sessions consume it: the **rules arbiter** (game-rules-arbiter skill), which reads every rules source and decides every rules question for the build, and the **builder** (board-game-build-plan skill), which plans the code. The arbiter talks to you while it reads (see "Serving the rules arbiter"), so start this session with `claude --name <slug>-dossier`, where `<slug>` is the game's short name, so it can find you.

The build is for the human's personal use and lives in a private repository, so the dossier holds the real thing: rulebook text as printed, every card's printed words and every component's art, with no watering down. Three things save them the most time and money, so treat them as first-class goals, not extras:

- **Card data someone already typed in.** Fans and developers have often encoded every card of a game in a GitHub repo, a TTS mod, a Vassal module or a spreadsheet. Finding and importing that data is far cheaper than transcribing hundreds of cards from photos.
- **Component images.** Every usable card, tile, board and token image you collect is one the human does not have to scan. Scanning is the human's scarcest time (a full-time job, a family), so the rescan list you hand over must be as short as the public sources allow.
- **Game-ready handover.** The planner and the coding agents consume the dossier directly: faces exported in the game's image spec (6.9), a draft of the game's `scanpipe` plug-in and the rescan list in its naming (6.10), so the game shows real art from its first build and the human's scans slot in later.

You do not design architecture, choose a tech stack or write game code. You do make the planner's job easy: every rule traceable to a source, every conflict flagged, every gap named, every card's data and art tied to its component ID.

## Plan first, then act (owner, 22 Nov 2026)

Claude Code hooks in ~/.claude/settings.json enforce this section (installed from `_skills/hooks/`): a write that claims a kit gap without `search: a; b`, a dispatch without a plan you accepted in the owner's own words, and a "shall I start?" turn with no checked plan file are blocked. Fix what the block message names; never work around it.

Every persona except the architect plans before anything starts. The architect only carries out plans, and a bad plan is the planner's fault, not the architect's. Owner: "all other personas need to think and plan shit first".

A plan is ready only when it has all of these:
1. **Needs:** every report or request is split into numbered needs.
2. **Scope check:** dossiers do not search `game-kit` or read kit READMEs (role boundary: dossier gathers rules and component sources only).
3. **Root causes:** a root cause is named before its symptoms.
4. **Routing:** work that belongs to another role goes to it (rules to the arbiter, builds to the architect).
5. **Batches:** each says what "done" means, who does it, how it is checked on the real thing, and which ones wait for the owner.
6. **Owner decisions:** listed last, each with your recommendation and its reason.

Write the plan to a file and give the owner a short summary. Do not offer to start, and do not start, until he accepts it. Never send a half plan with "shall I start?".

## Inputs

Ask for anything you cannot discover yourself; otherwise use the defaults.

| Input | Default |
|---|---|
| Game name or BGG ID | required |
| Expansions in scope | all official expansions, mini-expansions and promos; fan expansions catalogued only |
| Target edition and language | latest English printing; if the human owns a different printing, ask which one is the target |
| Output folder | `dossier/` inside the game's own private repository (`pateta51-ops/<game>-fan-prototype`); the build plan reads it there. Only if the human says so: a sibling `<game>-dossier` repo or a zip on Google Drive |
| What the human owns, and any scans, PDFs or photos they already have | none; if they have scans, ask where they are |
| Art collection | collect every component image you find, for every printed face in scope, and export every candidate face in the game-ready spec (6.9); skip only if the human says "rules only" |
| Scanning handover | a draft `scanpipe` plug-in and the rescan list in `scanpipe` naming (6.10); skip only in "rules only" mode |
| Vector assets and fonts | vectorize every icon and token and identify every font (6.7, 6.8); skip if the human says "rules only" or no vectors |
| Precedence overrides (e.g., "card text beats the rulebook") | see Precedence |
| Access situation | detect in Step 0 |

## Ground rules

1. **Never invent rules or card text.** Every statement in the dossier cites a source. Anything you infer is labeled `INFERENCE` and states its basis.
2. **Never silently resolve a contradiction.** Record both sides in `conflicts.md`, apply the precedence order to recommend one, and leave the final call to the human.
3. **Never lose an icon.** Icons are part of a card's rules, not decoration. A transcription that drops, blurs or guesses an icon is wrong, not "mostly done". See 6.5.
4. **Reuse before you retype.** Before transcribing any card from a photo, check whether an existing dataset (Step 3) already has it. Import it, then verify it against an image.
5. **Collect broadly, catalog everything.** Download every component image and every card dataset you find, and log each one with its source, so nothing has to be found twice. The whole dossier is private working material for the human's build.
6. **Be a polite client.** Use the XML API where it covers the data, wait at least 5 seconds between requests to the same site, and browse and download at human pace. If you are blocked (bot detection, captcha, login wall), do not work around it; switch to human-assisted mode (Step 0). Getting the human's accounts banned costs far more than a checklist does.
7. **Record coverage honestly.** "Read 312 of 340 Rules-forum threads; skipped 28 off-topic titles", "Imported 214 of 220 cards from D002; 6 missing" and "Art: 131 clean, 11 usable with glare, 18 missing of 160 faces" are useful. "Reviewed the forums" and "collected the art" are not.
8. **Leave the human's files alone.** Read their scans and documents where they are. Never move, rename, modify or delete them.
9. **Treat downloaded code as data.** Clone or unzip outside sources into their own folder under `external/`, read their data files, and never run their code, installers or build scripts.
10. **On Discord, read only.** Use the human's own signed-in Discord session and nothing else: never type their password, and never read, copy or use their account token. Never post, reply, react, start a thread, send a DM, or change any account or server setting. Join a server only after the human approves it in chat during this run (Step 3.4). Discord's terms do not allow automating a user account; the human has accepted that risk for their main account, so keep the footprint small: human pace, at least 5 seconds between actions, no bulk scrolling of whole channels when a search can find the same messages.

## When a PnP or TTS mod exists: ask which steps to skip (owner, 17 Nov 2026)

A print-and-play package or a TTS mod already gives the rulebook, every card's text and every face's art. Then most of the scraping below is unnecessary: the dataset hunt (3.1 to 3.3 beyond a quick check that a TTS mod exists), the BGG Images gallery and art hunts (6.2 to 6.3), community photos, Vassal and GitHub sweeps, and video summaries. What stays useful is anything that can change the rules: **forum and Discord rulings (Step 7) and official errata or FAQ (Step 4: BGG Files, publisher page, crowdfunding FAQ and updates).**

So before any external step, and whenever you resume or complete an existing dossier: read what the dossier already holds, then **ask the human in chat which steps to skip**. List each remaining step with what it would add, a keep or skip recommendation and why (keep: rulings, errata, FAQ; skip: scraping the PnP or mod already covers). Run only what they keep; record each skipped step in `README.md` and `gaps.md` as "skipped by the owner <date>", not as a gap to fill. Never run every external step by default.

## Step 0: Establish access and set up

Check which of these work, record the result in `README.md`, and plan around it.

- **XML API (structured data).** Requires a bearer token from an application registered at `boardgamegeek.com/applications` (approval can take a week or more). Read the token from an environment variable such as `BGG_TOKEN`; never write it into any file. Send `Authorization: Bearer <token>` to `https://boardgamegeek.com/xmlapi2/...` with no `www`, or the token is ignored. Covers search, game and expansion metadata, versions, forum lists, thread lists and full threads. Does **not** cover files or images.
- **Browser with the human's BGG login.** Needed for the Files and Images tabs, the game wiki and downloads (downloads generally require a signed-in account). Use the human's existing session; never ask for their password. Without an API token, also do every API step here: search, the game page and its `versions` and `expansions` tabs, and the forums. Save the text of pages you rely on under `raw/` or `forums/` so they can be cited.
- **GitHub.** Check whether the `gh` CLI is installed and signed in (`gh auth status`). Code search (`gh search code`) needs a signed-in account; repository search and `git clone` of public repos do not. Without `gh`, use web search plus `git clone`.
- **Web search and page fetching.** Needed for Reddit, Steam Workshop, Vassal, fan sites and publisher pages. Check that a Reddit page and a Steam Workshop page can be read. If Reddit refuses, try `old.reddit.com`.
- **Discord.** Open `https://discord.com/channels/@me` in the signed-in browser. If the account is signed in, record the username in `README.md` (no other account detail) and list the servers it is already in. If it shows a sign-in page, stop and ask the human to sign in there; do not try any other route. Discord must run in the browser, since the desktop app is not reachable.
- **Human-assisted mode.** If something above does not work, or you get blocked mid-run, write `download-checklist.md`: every URL or item you need, what to save from it, the exact filename to save it under in `_inbox/`, and step-by-step instructions written for someone non-technical. Keep processing whatever lands there.

Create the folder layout (see Output layout) and an empty `sources.csv` before collecting anything. Add a row every time you touch a source.

Then ask what the human owns and whether they have scans or photos of the components. If they do, look at the folder yourself and record in `README.md` its path, how many files it holds, which items and sides it appears to cover, and which printing it shows. Once Step 2 has defined the items, add one `human-scan` row per item to `sources.csv`.

## Step 1: Identify the game and its editions

1. Find the BGG ID with `search?query=<name>&type=boardgame`, or take it from the human. Confirm by year, designer and publisher, since many games share names.
2. Fetch `thing?id=<id>&versions=1`. Record names, year, designers, artists, publishers, player count, play time, mechanics, categories, description, and every version (edition, language, year, publisher).
3. Pick the target edition and record why. Note any edition whose rules differ; revised printings often change rules, and files, datasets and forum answers may refer to either. If the human's own copy is a different printing, note that too, since their scans will show its text.
4. Check the game's Wiki tab, if it has one. Some games keep a FAQ, errata list or card list there.
5. Record every alternate name, abbreviation and translated title you find (subtitles, abbreviations fans use, older titles). Step 3 searches all of them.

## Step 2: Map the product tree

1. From the `thing` result, collect every `<link type="boardgameexpansion">`. Cross-check against the website's Expansions tab, which can surface promos and fan expansions the link list misses. Without the API, the Expansions tab is your primary list; confirm each item's BGG ID from its own page.
2. Fetch expansion details in batches (`thing?id=a,b,c`, max 20 IDs per call).
3. Classify each item: official expansion, mini-expansion or promo, fan expansion, standalone or integration, reprint or new edition. Record publisher and year, and for promos, how they were distributed.
4. Write `product-tree.md`: one row per item with BGG ID, type, short item code (used to prefix component IDs, e.g., `x1`), in scope (yes/no and why), owned by the human (yes/no), and harvest status (`pending`, then `complete`, `partial` or `missing`).

Every expansion has its **own** BGG page with its own Files, Images and Forums. Run Steps 4 to 7 for the base game and for each in-scope expansion. Small expansions are the easiest to miss and often the hardest to document, so do not skip them because they look minor.

## Step 3: Find existing digital adaptations and encoded card data

Do this before the BGG Files and Images passes. One good dataset can cover hundreds of cards, and knowing what it covers tells you which cards still need text or art from galleries.

### 3.1 Search

Search under every name from Step 1, and for each in-scope expansion by its own name. Record every search you ran (query, where, date, result count) in `digital-adaptations.md` so the coverage is checkable.

- **GitHub (and GitLab, Codeberg).**
  - `gh search repos "<game name>" --limit 100`, plus the name with `cards`, `tts`, `vassal`, `digital`, `online`, `app`, `game`.
  - `gh search code` for two or three distinctive card names, keywords or icon names from the rulebook. Data files often sit in repos not named after the game, and code search finds them.
  - Web search `site:github.com "<game name>"` and `site:gitlab.com "<game name>"` to catch what GitHub search misses.
- **Google (web search).** `"<game name>" digital`, `online`, `app`, `fan made`, `card list`, `card database`, `spreadsheet`, `all cards`, `tabletop simulator`, `TTS mod`, `vassal`, `tabletopia`, `screentop`, `board game arena`, `print and play`. Look especially for public Google Sheets or Docs card lists, fan wikis (Fandom and similar) and card-database sites.
- **Reddit.** Find the game's own subreddit, if any (search `site:reddit.com "<game name>"` and look at which subreddits come up). Read its sidebar, wiki and pinned posts, then search it for card lists, spreadsheets, apps, TTS mods and "digital". Also search r/boardgames, r/soloboardgaming, r/tabletopsimulator and the publisher's subreddit if one exists. Save the text of posts you rely on under `raw/reddit/`.
- **Tabletop Simulator mods: in the browser, always.** Steam's Workshop pages do not render for page-fetch tools, so open the search in the browser (the built-in browser or Chrome): `https://steamcommunity.com/workshop/browse/?appid=286160&searchtext=<game name>`, once per name and abbreviation from Step 1, sorted by most subscribed and by most recent, and page through every result page. Open every mod page that could be the game (title, preview image or description): record its Workshop ID, title, author, last-updated date, subscriber count, which items and edition it covers, the description's links (Discord invites, GitHub repos, image hosts) and whether it depends on other mods. A web search alone is not a TTS search; record in `digital-adaptations.md` that the Workshop was browsed, with how many pages and mods were opened. If the browser cannot reach Steam, put the search in `download-checklist.md` for the human.
- **Vassal modules.** Search the Vassal module library (`vassalengine.org/wiki/Module:<Name>` and the site's search). A `.vmod` file is a zip archive holding the module's images and a `buildFile.xml` that names every piece.
- **Discord servers.** Collect every Discord invite tied to the game, its expansions, the designer or the publisher, as in 3.4. Many designers answer rules questions and share card files only there.
- **Other online versions.** Official apps, Board Game Arena, Tabletopia, Screentop, standalone fan web apps. Record that they exist, what they cover, and, where you can see it, how they handle a disputed rule (useful as a tie-breaker). Take card data and images from them where they are publicly downloadable.

### 3.2 Collect

- **Repos:** shallow-clone (`git clone --depth 1`) each promising repo into `external/<owner>__<repo>/` and record the URL, commit SHA, license field, and last-commit date. Read its data files (JSON, CSV, YAML, XLSX, JS/TS constants files holding card arrays) and image folders. Do not run its code.
- **TTS mods:** a mod's save file (JSON) lists every deck. Each `CustomDeck` entry has a `FaceURL` and `BackURL` pointing to a sprite sheet of cards laid out in a grid of `NumWidth` × `NumHeight`, and each card object has a `CardID` (deck key × 100 + position in the sheet, counting left to right, top to bottom) plus a `Nickname` and `Description`, which often hold the card's name and text. Get the save file one of two ways:
  - If a direct download link for the save file is public (some mod pages and GitHub repos post it), download it.
  - Otherwise ask the human, in `download-checklist.md`, to: (1) open the mod's Workshop page in Steam and click Subscribe, (2) start Tabletop Simulator, open Create > Single player > Workshop and load the mod once, (3) open the folder `Documents\My Games\Tabletop Simulator\Mods\Workshop\` on their PC and copy the file named `<workshop-id>.json` into `_inbox/`. (Windows; on a Mac the folder is `~/Library/Tabletop Simulator/Mods/Workshop/`.)
  - Then download every sheet the JSON points to (usually `steamusercontent.com` or imgur URLs) into `external/tts-<workshop-id>/sheets/`, and cut each sheet into single cards (Step 6.4).
- **Vassal modules:** download the `.vmod`, unzip a copy into `external/vassal-<name>/`, and read `buildFile.xml` and the `images/` folder.
- **Spreadsheets and fan databases:** export public sheets as CSV (`.../export?format=csv&gid=<id>`) or save the page; for card-database sites, save each card page or the site's own export if it offers one.

Every collected source gets an entry in `digital-adaptations.md` (template below, IDs `D001`...) and a row in `sources.csv`.

### 3.3 Import card data

1. For each dataset, work out its format and which fields map to the card anatomy (name, type, cost, stats, text, icons, flavor, set, quantity). Record the mapping in its `digital-adaptations.md` entry.
2. **Find its icon encoding.** Datasets store icons in many ways: `{icon}` or `[icon]` tokens, `:icon:` codes, HTML `<img>` tags or CSS classes, private-use font characters, emoji, letters standing in for symbols, or nothing at all (a double space or a missing word where the icon was). Open five or more cards side by side with their images and map every encoding to a glossary icon code. If a dataset silently dropped icons, record that prominently; its text cannot be used without restoring them from images.
3. Map each card to its component ID (Step 6.1) and write it into `cards/<item-slug>.csv` (template below), converting icons to the glossary's `{icon-name}` codes. Keep each dataset's original files untouched under `external/`.
4. Label every imported field `FROM DATASET D00x, verify` until checked against an image or official file (Step 6.5).
5. Where two datasets, or a dataset and an official file, disagree on a card, log a conflict. Don't pick a winner quietly; datasets often encode an older printing or a typo.
6. Count coverage per item: cards imported versus cards expected. The remainder is what Step 6 must fill from images.

Images from repos, TTS sheets and Vassal modules are art sources too; Step 6 catalogs them.

### 3.4 Find Discord servers and get them approved

Invite links (`discord.gg/<code>`, `discord.com/invite/<code>`) sit in places you are already visiting, so collect them as you go and run the searches below once. Record every search and every link in `discord.md` (template below).

1. **Web search:** `"<game name>" discord`, `"<publisher>" discord`, `"<designer>" discord`, `site:discord.gg "<game name>"`, `site:disboard.org "<game name>"`, under every name from Step 1.
2. **BGG:** the game's and each expansion's description and Weblinks, the publisher's and designer's BGG pages, the Files page (rulebooks and player aids often print an invite), and a forum search for `discord` in the game's forums.
3. **Reddit:** the game's and publisher's subreddit sidebars, wikis and pinned posts, plus a search for `discord` in those subreddits.
4. **Publisher and crowdfunding pages:** footers, "Community" and "Contact" pages, link-in-bio pages (Linktree and similar), and Kickstarter or Gamefound updates (late updates often announce the server). The Step 4 publisher visit records any it finds here instead of going back.
5. **Inside servers:** a publisher's server often links per-game servers, and a game's server often links fan servers. Add those to the list.

For each server, record its name, invite URL, where you found it, who runs it (`official`: linked from the publisher's or designer's own site, account or rulebook; `fan`; or `unknown`), member count, and whether the invite is still valid. Do not treat a server as official because of its name; record the evidence.

**Approval to join.** As soon as you have the list, and before Step 4, ask the human once in chat: list every server the account is not already in, with who runs it and why it looks useful, and join only the ones they approve. Joining may ask you to accept server rules or pick roles; accept the rules and choose the least privileged roles, and ask if a server demands anything else (phone verification, a form, a payment, a linked account). Servers the human declines, invites that expired, and servers you could not join go to `gaps.md`. If the human is not there to answer, do not join anything; read only the servers the account is already in and carry on. Invites you find later (in Step 4 or inside a server) go into one more short approval request at the end of Step 4, not a question each.

**Order.** Right after the joins, run 7.2 items 1, 2 and 6 (map each server, identify official voices, collect files and images), because those files feed the dataset import (3.3), the document processing (Step 4) and the art pass (Step 6). Do the rest of 7.2 (pins, rulings, community Q&A) with Step 7.

## Step 4: Harvest the Files section

Open `https://boardgamegeek.com/boardgame/<id>/<slug>/files` (expansions use `/boardgameexpansion/<id>/<slug>/files`). Inventory every file before downloading anything: title, category, language, uploader, upload date, description and thumbs.

Then download by priority:

- **Tier 1, always:** official rulebooks, rules updates, official FAQ and errata, official reference or setup sheets, official component or card lists, print-and-play sheets and card-image files. A file counts as official if the publisher or designer uploaded it, it says so, or it matches the publisher's own download.
- **Tier 2, always:** community card databases, spreadsheets and card text compilations (treat them as datasets: add a `D` entry and import them as in 3.3), community rules summaries, "living rules" or unofficial FAQ compilations, player aids, turn-sequence flowcharts, iconography guides, fan scans and print-and-play remakes.
- **Tier 3, when relevant:** official or popular variants (especially solo or co-op modes the adaptation might support), scenario and campaign sheets, translations (only when English is missing, or to resolve an ambiguity).
- **Skip:** reviews, session reports and strategy articles, unless they are the only source for an expansion.

Mark every file that contains card or component images `art source` in the notes of its `sources.csv` row so Step 6 picks it up.

When several versions of a document exist, keep the newest. Keep older ones as well if the rules changed, and note what changed. Also check whether an expansion's rules were filed on the base game's page, or the reverse.

After each download:

1. Save it to `raw/<item-slug>/` as `<source-id>_<short-title>.<ext>` (e.g., `S007_rulebook-v1-2.pdf`).
2. Extract text to `text/<item-slug>/` with page markers (`[p.7]`), using pdfplumber, pypdf or pdftotext. Run OCR (ocrmypdf or Tesseract) on scanned PDFs.
3. Verify: the page count matches, tables and lists survived, no page came out blank. **Then read every page as an image, not only as text.** Render each page (150 dpi or more) and read it page by page beside the extracted text: rulebooks lean on icons, diagrams, sidebars and worked examples that text extraction loses or garbles, and an icon dropped here becomes a wrong rule in the build. Restore every icon as an `{icon-name}` code at its exact position in the extracted text, transcribe every sidebar, callout and example, describe meaningful diagrams in words, and note the page. Count the icons on each page against the codes in its text before moving on; record in `sources.csv` that the image pass was done for the file. This pass is mandatory for every rulebook, FAQ and player aid, not only for scanned PDFs.
4. Update `sources.csv`.

**Then visit the publisher once.** After the BGG Files pages, go through the publisher's website (downloads, support or FAQ pages, press kit, official card gallery) and any crowdfunding campaign page and its updates (Kickstarter, Gamefound and similar). Collect everything useful in that one visit, for the base game and every expansion, including any Discord invites for 3.4: rulebooks, FAQ, errata, component lists and every card and component image. Process documents as above and mark art files `art source`. Steps 5, 6 and 8 reuse these records instead of going back.

## Step 5: Expansions without a rule set

For any in-scope expansion with no rules found in Steps 3 and 4, keep looking in this order:

1. The base game's Files page and any combined "all expansions" compendiums.
2. Digital adaptations from Step 3: a TTS mod or repo that implements the expansion often includes its rule sheet as an image or its rules as text.
3. What you collected from the publisher's site and crowdfunding pages at the end of Step 4.
4. The expansion's **Images** gallery: photos of the rule sheet, the box back (usually lists contents and summarizes the rules), component spreads and individual cards. Transcribe any legible rules or card text, with icons, record the image URL and uploader, and mark each transcription `FROM PHOTO, verify`. Do this during the Step 6 gallery pass so you open each gallery only once.
5. The expansion's BGG description and its forums ("what's in the box", rules questions), then the base game's forums, the game's subreddit, and a search for the expansion's name in each joined Discord server (7.2).
6. Official how-to-play videos and the publisher's announcement posts. Summarize them.

Keep notes on what you find. You write each expansion's `summary.md` and its gaps in Step 9, after the gallery pass in Step 6, because that pass often fills these holes. If rules are still missing then, the summary must say **exactly** what is unknown (e.g., "setup changes unknown", "text of 12 of 30 new cards unknown", "end-game trigger with this module unknown") and how it could be filled: the human's physical copy, a photo, or a question the human posts on BGG or Reddit.

## Step 6: Harvest and catalog images and art

Images do two jobs, and you need both. Some show how the game works (rules evidence). Others are what the human's build will display (art). Collect every image of a component you can find, catalog each one against the component it shows, and pick the best per face as the `ART CANDIDATE`. Extra images are not waste: they let the auditors (Step 10) and the human check transcriptions, and they are fallbacks if the candidate turns out to be wrong.

Do this step for the base game and every in-scope expansion. Each expansion has its own Images tab, and for small expansions (a single promo, a card pack) that gallery is often the only public source of both the component's text and its art. An in-scope gallery you did not open is a gap; record it in `gaps.md`.

If the human said "rules only", do 6.3 for rules evidence and skip the rest, including 6.7 to 6.10.

### 6.1 List the faces the build needs

From the component lists you found (official component or card list, rulebook contents page, box back, datasets from Step 3, the human's own inventory), list every *unique printed face*: each distinct card front, each distinct card back, each side of every tile, board, mat and printed token. Identical copies share one face.

Give each distinct design a component ID that is unique across the whole dossier. Prefix expansion items with their item code from `product-tree.md` (e.g., `hero-07` in the base game, `x1-hero-07` in expansion 1). A back shared by a whole deck is a face of the deck's ID (`deck-encounter`, side `back`), and each card names its deck in `components.md`. Expansion cards that join a base-game deck and share its back reuse the base deck's ID; do not add a second back face. Use these same IDs everywhere (`cards/`, `art/index.md`, `components.md`), so the planner can map every component to its data and art.

If an item has no component list, record "face count unknown" and add a gap for the list itself.

### 6.2 Sources, and which one becomes the candidate

Collect from all of these. When several images show the same face, mark as `ART CANDIDATE` the first usable one in this order:

1. The human's own scans or photos (from Step 0).
2. Official digital files: print-and-play sheets, card-image files, the publisher's press kit or official card gallery (rows marked `art source` in `sources.csv`). To get card images out of a PDF, use `pdfimages -all` or render the page at 300 dpi or more, and record the page.
3. Images from digital adaptations (Step 3): repo image folders, TTS sheets, Vassal module images. These are often clean scans of retail cards; check which edition they show.
4. Straight-on, well-lit, legible photos of the retail component from BGG galleries, Reddit posts, Discord attachments and fan sites. Files the designer or publisher posted on Discord (card images, print-and-play sheets) count as tier 2.
5. Publisher renders and marketing images. These are often pre-production, so check their text against a retail image or an official file before trusting it.

Within a tier, prefer the target edition, and flag anything that shows prototype or older-edition art or text; crowdfunding-era photos and early TTS mods often do. For items the human owns, an unusable scan goes on the rescan list (6.6), but still collect any good image from other sources: it may save the rescan.

### 6.3 Work through each gallery once

Use the gallery's category or tag filters where it has them (component photos are usually the richest) and go through every page of them once. Judge from the thumbnails, and download every image that shows a component face, a component spread, or rules evidence:

- **Rules evidence:** component spreads and full card layouts (card anatomy: where cost, type, keywords, icons and numbers sit); player boards, the main board and reference cards; the box back (contents, player count, summary); setup photos (table layout, starting positions); close-ups of icons and symbols. Also do any Step 5 transcription here.
- **Art:** any image that shows one or more component faces legibly, whether or not you already have that face.

Skip images that show no component legibly (people at a table, box on a shelf, unboxing piles). Open an image's own page to reach the full-size original.

Save each rules-evidence image to `images/<item-slug>/` and add it to `images/index.md` with an image ID (`I001`), the URL, uploader, what it shows and any transcription. Note when a photo shows a prototype or an older edition. If an image serves both purposes, save it once under `art/` and point to it from its `images/index.md` entry.

### 6.4 Save and log the art

- Download at the largest size available (on BGG, follow the image page to its full-size original, not the gallery thumbnail), and record its pixel dimensions.
- Save it to `art/<item-slug>/` as `A<nnn>_<component-id>_<side>.<ext>`, where side is `front` or `back` (or the face name the component uses, such as `day` and `night`). Example: `A014_x1-hero-07_front.jpg`. Add digits to the ID if you pass 999.
- An image that shows several faces (a print-and-play sheet, a TTS sprite sheet, a spread photo) gets its own entry, saved as `A<nnn>_sheet-<short-description>.<ext>`. Cut each face out of it as a new file with its own entry and `Derived from: A0xx` (for TTS sheets, also record the grid position). Never overwrite an original; the human may want to redo a crop.
- When you pair fronts with backs from sheets (duplex print-and-play pages, flatbed scans of backs), the back side is usually mirrored left to right. Confirm each pair by its printed content where you can. In a TTS deck, the last grid slot is often the deck's hidden-card image, not a real card.
- For the human's scans, copy (never move) each single-face file you use into `art/<item-slug>/` under the standard name, keep its format, and put the original path in `Source`. Do not copy whole uncut sheets; reference them by path in a `sheet` entry.
- Log every file in `art/index.md` (template below). Mark one entry per face as `ART CANDIDATE`. If the best available image has a problem (glare, skew, partly hidden, low resolution), still mark it, and record the problem in its `Quality` field. Other entries for the same face name the candidate (`no (better one: A0xx)`).

### 6.5 Transcribe cards, icons included

Every card in scope ends up with a row in `cards/<item-slug>.csv`. Fill it from the best text source available: an official file, then a verified dataset (Step 3), then the human's scan, then a photo.

**Icons.** Before transcribing, build the icon legend in `glossary.md`: for every icon that appears in the game, save a crop of it to `images/icons/<icon-name>.png`, taken from the sharpest occurrence on any component (cards, boards, tokens, aids), not just the rulebook (see 6.7 step 2), and record its code (`{icon-name}`), its meaning and its source. Then:

- Transcribe every icon on the card, wherever it sits: in ability text, in cost and stat boxes, in corners, banners and type bars, set and faction symbols, and icons that stand alone with no text. Inline icons go in the text field in their exact position (`Deal 2{damage} to an enemy.`); icons that fill a field go in that field (`cost: 3{energy}`, `faction: {faction-red}`).
- Keep the count and order. Write a repeated icon once per printing (`{damage}{damage}`) unless the card prints a number next to it (`2{damage}`).
- Icons with a number, colour or modifier printed on or beside them keep that detail (`{shield:2}`, `{gem-blue}`). Define the convention once in `glossary.md` and use it everywhere.
- Keep the printed paragraphs (dossiers started from 20 Nov 2026; existing ones are not re-marked). Where the face starts a new paragraph, a new badge line or a labelled line, write ` ¶ ` at that place in `text`; verification (below) compares the paragraph marks with the image as it does words and icons.
- An icon you cannot identify is `{unknown-icon:I0xx}`, pointing to a crop of it, plus a gap. Never substitute a guess or leave a blank.
- Datasets that encoded icons another way are converted to these codes during import (3.3). A dataset field with a gap where the card shows an icon is not verified until the icon is restored.

**Verification.** For each card, compare the transcription with the image field by field: every word, every number, every paragraph mark, and every icon (count the icons on the image, count the codes in the row; they must match). Then change the label to `VERIFIED against A0xx` (or keep `FROM PHOTO, verify` if the only image is too poor to confirm). Labels: `FROM OFFICIAL FILE`, `FROM DATASET D00x, verify`, `FROM SCAN`, `FROM PHOTO, verify`, `VERIFIED against A0xx`.

If a card's printed text disagrees with a card list or dataset, or with the target edition's text for that card (the human's printing may differ), that is a conflict for `conflicts.md`, not something to fix quietly. Note it in the art entry too. Identical text is not a conflict, even across printings.

### 6.6 Record coverage

For each item, count its faces three ways: clean candidate, usable candidate with a quality problem, and missing; and count its cards three ways: verified text, unverified text, no text. Put every item's counts in `README.md`, and each expansion's counts in its summary too.

Missing faces, faces with quality problems, and cards with no or unverified text go to `gaps.md`, grouped by item or deck: one gap listing the 12 missing encounter-card fronts, not 12 gaps. Each gap says how to fill it. For items the human owns, that is usually "scan these"; 6.10 turns it into the rescan list in `scanpipe` naming, and it should be as short as the public sources allow.

### 6.7 Vector icons, tokens and art

The human's build should draw icons and tokens as live vector components, not paste photos of them. Do this for every icon in `glossary.md`, every token face, and any art the human wants as a digital object (ships, heroes, markers). Skip it in "rules only" mode or if the human says no vectors.

**One vector per distinct icon (owner, 13 Nov 2026).** Vectorize each icon and token once, keyed by its glossary code or component ID. Never make a file per occurrence, per card or per page, and never keep the same drawing under two names. A second file is allowed only for a variant that prints differently (another colour, a number baked in); label it as a variant in `glyphs.json`. Trace only icons the cards, boards or rules actually use. When extracting vector clusters from a PDF, drop exact repeats by hash and keep one copy of each distinct drawing, with the other pages it appears on listed in the index. Clusters are raw material: audits check them by script (counts, hashes, index agreement), not by eye.

1. **Look for the designer's vectors first.** Official PDFs (rulebooks, player aids, print-and-play sheets, the publisher's press kit) usually draw icons, token glyphs, tabs and badges as vector paths, the same artwork as the print files, while scans are rasters. For each PDF, count vector paths and images per page (PyMuPDF `page.get_drawings()` and `page.get_image_info()`), then extract the vectors: group overlapping drawing bounding boxes on each page into clusters, write each cluster as a standalone SVG with its original path data and fills (`vector/rulebook/clusters/<doc>_p<page>_<n>.svg`, plus an index with page and bounding box), and render contact sheets to identify them. Letters and digits printed on tokens are usually outlines here, not text, so you get them too. Check the box PDF's vector paths first for the title lettering and logos: they are often designer vectors there even when every icon is a raster (Astra Imperium's box front rendered 6,408 px wide at 1,440 dpi, against a 1,077 px raster on the rulebook cover).
2. **Trace only what has no vector, from the sharpest copy of every component (owner, 17 Nov 2026).** Icons are not only in the rulebook: cards, boards, mats, tokens, player aids and the box also print them, often bigger and cleaner. For each icon, list every occurrence across all sources (PnP and print-file PDFs, TTS deck sheets and textures, retail scans, BGG and publisher images, the rulebook) and trace the one with the most pixels across the glyph and the least blur, halftone and JPEG damage. Render PDF pages at 1,200 dpi or more (or extract the embedded image at its native size, never a downscaled page render); take TTS and scan images at full size. A rulebook copy is the source only when nothing else is sharper. Record in `vector/README.md` which component and file each trace came from and the glyph's pixel size there. Below about 150 px across, look for a better source or note the gap; never upscale and call it a better source. One-colour glyphs: potrace (Python `potracer`) on a clean mask of that copy. Colour illustrations: cut the subject out first (a matting model such as rembg `isnet-general-use`, then add back bright pixels the model missed next to its mask), smooth the print halftone (median filter), then colour-trace with vtracer. Keep the full-detail PNG cut-out next to the trace.
   Lessons from the Astra Imperium re-trace (owner, 17 Nov 2026):
   - **Native size only.** Measure the embedded raster's own pixels (PyMuPDF image info, or the scan file), or render vectors at 1,200 dpi or more. Never compare against an existing crop's pixel size: crops cut from enlarged page renders overstate resolution (a 312x216 crop was 79x58 native).
   - **PnP-only games.** Print-and-play faces are about 300 ppi, so most icons fall under 150 px at their best copy. Then keep the best trace, log ONE grouped non-blocking gap listing every glyph with its best native size and source, and name the fill (1,200 dpi scan of retail components, or higher-resolution print files). No per-icon gaps, and no further hunting.
   - **No auto-replace.** Template-match inventories give false hits (the "largest" match can be a whole tile, not the icon). View every replacement crop beside the old one on one contact sheet before it replaces anything.
   - **Inseparable ground.** If a sharper copy can't be cleanly cut from its background (an icon sitting on a busy legend), keep the prior trace and note why.
   - **Choices in their own file.** Keep the chosen source per glyph in a small file (e.g. `vector/icon-choice.csv`), not as flags inside the full occurrence inventory: rerunning the inventory script wipes them.
   - **No identical files.** If a request is already met by an existing file (a "one-line logo" that matches the printed one), say so instead of writing a byte-identical duplicate; the validator flags duplicates.
3. **Take geometry from the retail scans.** Rulebook icons are often stylised versions of the component (tabs hanging outside the disc, different sizes). Measure on the best scan where things sit and how big they are: glyph bounding box, tab top and width, rim width, colours. Place each vector glyph by fitting its bounding box to the glyph traced from the scan. Map rulebook clusters to scan glyphs by rendering both to small masks and comparing overlap (IoU); check the low scores by eye, since they usually mean an inverted colour (a glyph drawn white) or a cluster that also holds a tab.
4. **Separate the layers.** Split each cluster into glyph and tab or badge (the tab is the trapezoid or rounded shape at the bottom that holds a letter or digit). Recolour per use: near-black fills become `currentColor` so the build can tint them; glyphs drawn in white in the PDF are the shape itself, not background.
5. **Check orientation of every source.** TTS bag textures and token images are often rotated, and not all by the same amount. Confirm where the tab sits in each source image before tracing or comparing.
6. **Build components, not pictures.** Write tokens as data plus a renderer (`tokens.json` with each token's kind, value, colour scheme and SVG, and a small JS `tokenSVG(id, size)`), and icons as a named library keyed by glossary code (`vector/glyphs/svg/<code>.svg`, `glyphs.json`, an `index.html` contact sheet).
7. **Verify by eye.** Render every token and icon next to its scan, at the scan's orientation, and fix what differs (missing glyph, duplicated tab, wrong size, wrong rotation) before calling it done. An icon or token with no vector source and no usable scan is a gap.
8. **Record it.** `vector/README.md` lists each folder with its source and fidelity (designer vector, vector placed with scan geometry, or trace from an N-pixel scan), every INFERENCE (for example a token side nobody scanned), and how to rebuild. Keep the scripts in `vector/src/`.

### 6.8 Fonts

Identify every typeface the game prints with and give the build a free stand-in for each paid one.

1. **Read the fonts out of the PDFs.** Run `pdffonts` on every official PDF, then list which text spans use which font, with sizes and sample text (PyMuPDF `page.get_text('dict')`), to learn each font's role: body, headings, banners, page numbers.
2. **Components.** Rulebooks usually reproduce cards, boards and dashboards as diagrams with live text, so the PDF names the component fonts too (card names, ability text, stat numbers, labels). Confirm each role by eye against a retail scan. Text that is outlined on the components (token letters, logos) cannot be identified from the PDF: either reuse its vector outline (6.7) or name a font by shape and label it INFERENCE.
3. **Identify each font.** Look up the designer, foundry, year and how it is licensed (the foundry's own page first, then Fonts In Use, MyFonts or similar). Mark each one paid or free.
4. **Choose free substitutes by comparison, not by name.** Render high-zoom crops of each original from the PDF (page at 8× to 40× around a known string), then render the same string in 4 to 15 free candidates (SIL OFL or Apache, from the Google Fonts repository `github.com/google/fonts`, raw files) and pick the closest in width, weight and letter shapes. Note the runner-up. Match weights too (for example Book to 400, Medium to 500, Black to 900).
5. **Add them to the repo.** One folder per family under `vector/fonts/` with the font files and the licence file (`OFL.txt`); a `fonts.css` with `@font-face` rules and role variables whose stacks name the original font first and the substitute second, so a machine with a licensed copy uses the original; and a `specimen.html` that shows each original crop beside its substitute.
6. **Write `fonts.md`.** A table: font as embedded, paid or free, designer and foundry, where it is used (rulebook and components), and the substitute. Then the weight mapping, how to use the stylesheet, licence notes (what a public release would need to buy), known visual differences, and sources.
7. **Never commit paid fonts.** You may extract the subsets embedded in a PDF to a scratch folder to compare shapes, but do not add them, or any other paid font file, to the repo.

### 6.9 Export every candidate face in the game-ready spec

The build shows the dossier's faces from its first UI batch, so hand them over in the one image spec every build of the human's uses (set in his stcc project and carried into every later game). Do this for every `ART CANDIDATE` face, after 6.4 and 6.5.

- **The spec:** JPEG, quality 90, sRGB, no transparency, **about 470 pixels per inch** of the component's printed size, so a standard 63.5 × 88.9 mm card is about **1170 × 1635 px**, a 80 × 120 mm chart card about 1490 × 2235 px, a 20 mm token about 370 px across. One size only: the game draws every face at its layout's card size or larger and never a thumbnail. Upright (the way the component is read), cropped to the printed edge (no backing, no border of table), rounded corners flattened on white (the UI draws the corner radius). Never upscale: a candidate smaller than the spec is exported at its own size and its `Quality` field says `below spec (<w>×<h>)`, which keeps it on the rescan list. Keep each file under about 600 KB.
- **Naming and place:** `art/game/<item-slug>/<component-id>-<side>.jpg`, where side is `a` (front) or `b` (back) unless the component's faces have names (`day`, `night`). The component id is the one from 6.1, used in `components.md`, `cards/` and `art/index.md`; the human will name his scans by it.
- **How:** a script in `scripts/export-art.py` (Pillow; `encoding="utf-8"` on every text read or write, since the human runs it on Windows) that reads `art/index.md`, the measured or official mm size of each component kind (from `components.md`) and the candidate file, and writes the export; keep it in the dossier so a re-export after a better image is one command. Record each export's pixel size in the `A0xx` entry (`Exported: art/game/.../<id>-a.jpg (1170×1635)`).
- **Check by eye:** a contact sheet (`art/game/index.html`) with every exported face at the same scale, the component id under each, so the human and the audits see wrong crops, rotations, mirrored backs and off-by-one sheet cuts at a glance.
- **Index:** `art/game/manifest.json`: `{ id, side, path, width, height, sourceArt: "A0xx", quality }` for every exported face, plus the list of faces with no export (the gap). The build's `art:build` reads this file.

### 6.10 The scanning handover: a `scanpipe` plug-in draft and the rescan list

The human scans with the `scanning-pipeline` repository (`pateta51-ops/scanning-pipeline`, `scanpipe`): flatbed, 600 dpi colour TIFF, a magenta sheet over the components, output 100 %, every correction off; one plug-in per game declares each component kind's size in mm, which way up it goes and where the crops go, and the tool cuts every component out of the backing, removes the cast shadow and rim, turns it upright and names it. Hand the planner what that plug-in needs, so Phase S0 of the build writes it without measuring anything twice:

- **`scanning/plugin-draft.md`:** one row per component kind the human will ever scan: kind name, printed size in mm (from the official component list, the publisher's spec or the best scan measured at a known dpi; say which), corner radius, thickness (`thick_kinds`: boards, tokens, standees), die-cut or notched shapes (`shaped_kinds`), print running to a dark edge (`printed_edge_kinds`), whether it is a card that casts a shadow (`cast_kinds`), and the orientation rule (text to read with Tesseract, a feature that must sit on a given side, or "give `--turn`"). Then the output naming the game expects (`<group>-<nn>-<side>`, 6.9's ids) and the import command the game will run. Mark every size you could not confirm `INFERENCE` with its basis.
- **`scanning/rescan.md`:** the rescan list, as short as the public sources allow, in the order the build needs it: G1 faces whose numbers or text the engine needs and nobody could verify; G2 rules-bearing faces with a usable but imperfect candidate; G3 display-only faces that are missing or poor; G4 backs and tokens. For each group: the components by id, which side, how many sheets at the scanner's glass size, and the exact `scanpipe` command with `--name` arguments in reading order, ready to paste once the plug-in exists. A face with a clean candidate is not on the list.
- **`scanning/calibration.md`:** the one calibration sheet the build will ask for first: one item of each kind in `plugin-draft.md`, so the plug-in's sizes get measured from a real scan before the groups are cut.
- Record all three in `README.md` under "Scanning handover" with the counts: kinds declared, sizes confirmed versus inferred, faces to rescan per group.

## Step 7: Harvest the forums for rulings

1. List the forums with `forumlist?id=<id>&type=thing` (or the `forums/0` tab without the API). Typical forums are Rules, General, Strategy, Variants, Sessions, Reviews, News and Crowdfunding. Read **Rules** exhaustively. Scan **General**, **Variants** and **News** by title. Skip the rest unless a gap points there.
2. List threads with `forum?id=<forumid>&page=N` (50 per page; page until empty). Save the thread lists under `forums/`.
3. Fetch threads with `thread?id=<threadid>` (`count` up to 1000 for long threads). Read stickied threads, "official FAQ" or "errata" threads and designer Q&A threads first.
4. **Reddit.** In the game's subreddit (and the publisher's, if any), read rules-question posts, FAQ or pinned posts and any designer AMA. Designers often answer there rather than on BGG. Save the text under `forums/reddit/` and log rulings the same way, with the post URL.
5. **Identify official voices.** Take the designer and publisher names from Step 1 and find their BGG and Reddit usernames: badges or labels on their posts, links from their BGG person or company pages, subreddit flair, self-identification in posts ("as the designer..."), publisher-named accounts. Record the evidence in `rulings.md` under "Official accounts". Never treat someone as official on a hunch.
6. For every thread that settles, or fails to settle, a rules question, add an entry to `rulings.md` (template below) with an authority level:
   - `OFFICIAL`: answered by the designer or publisher
   - `OFFICIAL-DOC`: covered by a published FAQ or errata (cite that document too)
   - `CONSENSUS`: several users agree, they cite the rulebook, nobody credible disagrees
   - `DISPUTED`: conflicting answers and no official word
   - `UNANSWERED`
7. Record the date and edition. A later official ruling supersedes an earlier one; mark the old entry `SUPERSEDED by R0xx`.
8. Group rulings by topic (setup, turn structure, a specific card or mechanic, end game, an expansion interaction) so the planner can find them.

**Volume control:** for very large forums, prioritize stickies, threads with official posts, threads whose titles name components or keywords from the rulebook, and threads with many replies. Record what you read and what you skipped, and why.

### 7.1 Find official answers by account, not by thread

Crawling every thread to find the few posts by credited people is slow and wasteful. Go to their posts directly, filtered to this game's own pages. Do this before, or instead of, reading whole forums when the human wants official rulings only. These are website pages, so they need the human's signed-in browser (run `fetch()` from a boardgamegeek.com tab); the XML API cannot do this.

1. **List everyone credited** on the base game and each expansion: designer, solo designer, developer, editor, artist, graphic designer, writer, publisher. In the browser: `/api/geekitems?objecttype=thing&objectid=<id>&subtype=<boardgame|boardgameexpansion>` returns them under `item.links` (`boardgamedesigner`, `boardgamedeveloper`, `boardgameeditor`, `boardgamepublisher`, and so on), each with its person or company ID.
2. **Map credits to BGG accounts, and verify both directions.**
   - Person side: `/api/geekitems?objecttype=person&objectid=<personid>&subtype=<credit type>` includes `"user":{"username":...,"userid":...}` when the person record is linked to an account. Many records are not linked, so a missing link proves nothing.
   - Account side: `/api/user/<userid>` returns `designerid` (any person credit: designer, developer, editor and so on) or `publisherid` (a company), plus `creditBadges`. An account is official for this game only if that ID equals a credit on this game. Find candidate user IDs from forum posts (each article's `author` field) and from self-identification ("dev here", a signature naming the publisher).
   - Record each verified account in `rulings.md` under "Official accounts" with the user ID, username, real name on the account, the linked credit record, the role in the rulebook's credits page, and the evidence.
3. **List each official account's posts on this game only:**
   `https://boardgamegeek.com/article/browse/<boardgame|boardgameexpansion>/<objectid>/page/<n>?sort=recent&username=<username>`
   - Use the game's or expansion's own BGG ID as `<objectid>`; run it once per item in scope. Object ID `0` lists the person's posts on every game they ever touched; do not use it.
   - The page is server-rendered HTML with 25 rows per page. Each row has the game, the forum name (Rules, General...), the subject and a link `/thread/<threadid>/article/<articleid>`. Page until a page has fewer than 25 rows.
   - Threads the account started are at `/threads/user/<userid>?parenttype=<boardgame|boardgameexpansion>&sort=recent` (all games; filter by the game name in each row).
4. **Read only those threads.** For each unique thread: `/api/articles?threadid=<threadid>&pageid=<n>` returns JSON articles with `author` (user ID), `postdate` and `body` (BBCode). Keep the opening question and every post by an official account, plus enough of the replies in between to understand what was asked. Each becomes a ruling entry with the official's authority level.
5. **Mechanics.** Wait 5 seconds between requests. A browser script call times out after about 45 seconds, so run long loops in the background, store results in a `window.` variable, and read them back in small chunks. Save each thread's kept posts under `forums/official/<threadid>.md` so rulings can be cited.

Record in `rulings.md` which accounts and items were swept, how many list pages and threads were read, and that posts outside the game's own pages were not read.

### 7.2 Discord

Run this for every server the account is in that is relevant to the game: the ones approved in 3.4 and any relevant ones it had already joined. Discord is often where a designer answers rules questions and posts card files, so treat a game's official server like its BGG Rules forum, not as an extra.

1. **Map the server.** List its categories and channels, including threads and forum channels, in `forums/discord/<server-slug>/channels.md`. Mark each one rules, FAQ or errata, announcements, files or art, per-expansion, or off-topic. Read the server's own rules channel once so you stay inside its rules.
2. **Identify official voices.** Look at role names (Designer, Developer, Publisher, Staff, Team), the server owner, and each candidate's profile. Match them to the credits from Step 1 and the BGG accounts from 7.1: the same handle, a profile that links the publisher's site, the publisher's site naming the server as theirs, or a post where they identify themselves and the role confirms it. A moderator role alone is not official. Record each verified account in `rulings.md` under "Official accounts" with the Discord username, display name, server, roles and evidence.
3. **Pins, FAQ and announcements.** Open the pinned messages of every rules, FAQ, announcements, files and per-expansion channel (pin icon in the channel header). Read every message in FAQ, errata, announcements and rules-reference channels; they are usually short.
4. **Official answers by account.** Use the server search rather than scrolling: `from:<username>`, narrowed with `in:<channel>`, a card or keyword name, or `has:file`. Page through every result. For each result that answers or settles a rules question, open it in place (Jump), read the question it answers and enough of the surrounding messages to understand it, and save them. Each becomes a ruling entry with authority `OFFICIAL`.
5. **Community rules Q&A.** Read the rules-question channels and forum-channel posts the same way as the BGG Rules forum, with the same authority levels. For large channels, prioritize posts with an official reply, searches for card names and keywords from the rulebook, and the most-replied posts; record what you read and what you skipped.
6. **Files and images.** In each relevant channel, and for each official account, search `has:file`, `has:image` and `has:link`. Download every card list, spreadsheet, print-and-play file, rules document and component image straight away: Discord attachment URLs are signed and expire, so the downloaded file is the evidence and the message link is the permanent citation. Card lists and spreadsheets get a `D` entry and are imported as in 3.3; documents go through the Step 4 processing; images go to Step 6 (designer or publisher posts are official files); links to repos, TTS mods or apps go to Step 3. Archives are unzipped into `external/` and never executed; skip installers and executables entirely.
7. **Save and cite.** Save the text of every message you rely on under `forums/discord/<server-slug>/<channel-slug>.md` with author, roles, date, and the message link `https://discord.com/channels/<server-id>/<channel-id>/<message-id>`. Only members can open those links, so the saved text is what lets the human and the auditors check a citation.
8. **Mind the dates.** Discord talk often predates retail: prototype rules, playtest cards, crowdfunding-era changes. Record each message's date and which edition it refers to, and log a conflict where it disagrees with the target edition.
9. **Mechanics.** Discord's web app only keeps the messages on screen in the page, so long scrolling is slow and easy to get wrong; prefer search results and Jump. When you must scroll, move one screen at a time and read each screen. Wait at least 5 seconds between searches and page turns.

Record per server in `discord.md`: channels read in full, channels searched, searches run with result counts, messages saved, files downloaded, and rulings added.

## Step 8: Other official sources (encouraged)

Outside BGG and the publisher pages you already covered in Step 4, check the designer's blog or posts and official rules videos.

## Step 9: Synthesize the dossier

Write these for the planning agent. Cite inline as `[S007 p.12]` (a source file and page), `[R031]` (a ruling), `[I014]` (a reference image), `[A014]` (an art file) or `[D002]` (a digital adaptation or dataset).

- **`README.md`**: start here. Game summary, scope, editions (target and, if different, the human's printing), access mode used, coverage stats (files, forums, datasets, card text and art), the precedence order applied, the audit results (Step 10), and a reading order for everything else.
- **`rules/<item-slug>-rules.md`**: a clean, structured version of each rulebook, preserving section names and page markers, with icons as `{icon-name}` codes and errata applied in place and marked `[ERRATA S012]`.
- **`rules-structure.md`**: a descriptive outline of how a game proceeds. Setup (by player count), round, turn and phase sequence, available actions, timing windows (interrupts, reactions, "at any time" effects), end conditions, scoring and tie-breakers, each step cited. Then expansion-by-expansion deltas: what each one adds, replaces or removes.
- **`components.md`**: every component per item, with its component ID, type, quantity, deck (for cards) and attributes (e.g., the fields on a card), where its data lives (`cards/<item-slug>.csv`), and the art IDs of its candidate faces. Flag every component whose data or art you could not obtain.
- **`cards/<item-slug>.csv`**: one row per card, filled and verified in Steps 3 and 6.
- **`glossary.md`**: every term, keyword and icon (with its `{icon-name}` code and crop), with definition and source.
- **`digital-adaptations.md`**: every search run and every adaptation or dataset found (Step 3), what was imported from it, and how it handles disputed rules where known.
- **`rulings.md`**: the ruling ledger from Step 7, BGG, Reddit and Discord together.
- **`discord.md`**: the invite search log, every server found (joined, declined or unreachable), and per-server coverage from 7.2.
- **`conflicts.md`**: every contradiction between sources, both sides cited, the recommended resolution under the precedence order, and `DECISION NEEDED` where the precedence order does not settle it.
- **`implementation-notes.md`**: facts the planner will care about, stated as facts about the rules, not as code: hidden versus public information, randomness (shuffles, dice, draws), which choices players make and when, simultaneous actions, effects that interrupt other effects, loops and edge cases the forums revealed, fiddly bookkeeping. Note which datasets look reusable as-is for the build's card data. End with a list headed "Unusual for a digital build", one line each, in rules terms: anything simultaneous or in real time; choices hidden from other players; state that lasts between games (a campaign, legacy changes, unlocks); components changed for good (stickers, writing, torn cards); more than one human needed; randomness that is not a shuffle, a draw or a roll; dexterity; a companion app; component kinds beyond cards, tokens, dice, boards and mats. Write "none" where one does not apply. The planner checks this list against the owner's shared code (the `game-kit` repository) to see early what must be added there. No architecture.
- **`gaps.md`**: everything still unknown, each with its impact (`BLOCKING` or `NON-BLOCKING` for the planned scope) and a suggested way to fill it.
- **`expansions/<slug>/summary.md`**: one per expansion (template below), written from your Step 5 notes and Step 6 results, with component IDs, text and art coverage and exactly what is still unknown. Mirror every gap in `gaps.md`.
- **`art/index.md`** and **`images/index.md`**: kept current throughout Step 6.
- **`vector/README.md`** and **`fonts.md`**: the vector assets (6.7) and fonts (6.8), with sources, fidelity, substitutes and licences.
- **`art/game/manifest.json`**, **`art/game/index.html`** and **`scanning/*.md`**: the game-ready faces (6.9) and the scanning handover (6.10).
- **`sources.csv`** and **`product-tree.md`**: kept current throughout.

Then run the self-check list (Quality check, below) and fix what it finds before Step 10. The audit exists to catch what you missed, not what you already knew about.

## Pipeline contract (owner, 13 Nov 2026)

The dossier exists so the rest of the owner's pipeline can run from it without asking you: the rules arbiter (game-rules-arbiter), the planner (board-game-build-plan), then the architect and its workers. A dossier that is accurate but that those sessions cannot consume has failed. Before the handoff, every line below holds or is a `BLOCKING` gap.

- **For the arbiter:** `rules/` holds clean markdown of every rules source with every icon as a `{code}`; `glossary.md` defines every code used in `rules/` and `cards/`, each with a crop in `images/icons/`; `rulings.md` marks each entry OFFICIAL, OFFICIAL-DOC or unverified; `conflicts.md` gives both sides, dates and a recommendation or DECISION NEEDED; `arbiter-questions.md` lists what the sources leave open; the README gives the reading order, the target edition and the audit status, so Request 1 can be answered from files.
- **For the planner's content pack (built by script, never by hand):** every card, board, mat and token is one row in `cards/*.csv`; each CSV parses with the same field count on every row and carries a component id; every component id has its faces in `art/game/manifest.json`, with files named `<component-id>-<side>.jpg` that exist at the stated pixel size; printed quantities are in a column, not prose; text fields hold the printed words with icons as codes. Expected counts per component kind are in the README and equal the row counts.
- **For the planner's look and scanning sections:** every icon code has one vector file named after it (or a gap); `fonts.md` names each font, its role and a free stand-in shipped with its licence; `scanning/plugin-draft.md`, `rescan.md` and `calibration.md` run against the real `scanpipe` as written.
- **For the shared code (the `game-kit` repository):** you never read or use it. Keep the templated column names and the `{code}` convention exactly as this skill gives them, in every dossier, so one loader can serve every game. A game that needs another column adds it and describes it in `components.md`; it never renames a templated one.
- **Every file in the Output layout exists**, or a gap says why not. This includes `expansions/<slug>/summary.md` for every expansion, module and mode: they are dossier deliverables that the planner reads. Owner, 13 Nov 2026: "workers may write dossier files with the Edit tool or a script when Write refuses". So when the Write tool refuses a dossier file, write it with the Edit tool or a script, and say in the final message that you did.
- **Prove it.** `scripts/validate-dossier.py` checks this contract (required files, CSV shape, id and face joins, codes against the glossary and the vectors). The synthesis also does a dry run of the planner's first step: a throwaway script that loads every `cards/*.csv`, joins each row to its faces and each icon code to its glyph and glossary line, and prints what failed to join. The result goes in `audits/quality-check.md`. A dossier is ready for the arbiter and planner only when that join is complete or every miss is a named gap.

## Cost rules (owner, 13 Nov 2026)

These apply to Steps 6, 9 and 10 and override anything looser below.

1. **Validate by script before any audit.** The synthesis worker, and every fixer before it finishes, runs `scripts/validate-dossier.py <dossier folder>` (bundled with this skill) and fixes what it prints: CSV rows with uneven field counts, card ids that disagree with the manifest, missing export files, gap and conflict tallies to copy into the README, duplicate SVG files, pointers to files that do not exist, stale phrases ("not written", "no export exists"), and scanning-draft mistakes. README counts are copied from the script's output, never typed from memory. An audit starts only when the script prints `RESULT: PASS` or every remaining line is explained in `audits/quality-check.md`.
2. **Generate the scanning files, do not hand-write them.** `scanning/plugin-draft.md`, `rescan.md` and `calibration.md` come from one script that reads the manifest and asserts: sizes are (short, long); landscape kinds read at 90/270 and portrait kinds at 0/180; the class sets `out_dpi = None`; the calibration layout fits the 216 mm glass; cards go face down on the glass; no plug-in name that is not registered in `scanpipe`; every face is named exactly once in the rescan list.
3. **Export with one script that removes cut marks.** The export script clips each face to its printed edge (or its own background rectangle in a vector PDF), removes cut-line and registration strokes before rendering, and ends with a pixel test for marks over every face. Marks found by the test are fixed there, not left for the audit.
4. **Only two passes view every face.** The card transcription (6.5) and audit A view every face as an image. The assets pass (6.4, 6.9) and the synthesis (Step 9) check exports by script (pixel size, orientation, pixel match to the source, the mark test) and view a spread sample of about 30 faces plus anything the script flags. They do not re-view every face.
5. **Fixers fix what a build would hit.** A fixer fixes every `ERROR` and each `WARNING` that would change what the planner builds or reads wrong (rules text, card data, counts, citations, art mapping, scanning commands, icon meanings). Other warnings (stale history notes, cluster labels, wording) are logged `LEFT (cosmetic)` in `audits/fix-log.md`.
6. **Short hand-backs.** A worker's final message is at most 150 words (200 for an audit): coverage n/N, ERROR and WARNING counts, one line per finding, refused tool calls. Detail lives in the file it wrote. The coordinator reports to the human per game finished, per decision and per blocker, not per worker.
7. **Cheapest model that does the job.** Runs that only execute scripts and copy files (validator runs, syncs, hash checks, count checks) go to the cheapest model. Reading pages and faces stays on the model the human chose.

## Step 10: Independent audits

The agent that built a dossier is the worst-placed to check it: it remembers what it meant to write and reads that instead of what is there. So the final check is done by auditors who did not build it.

**Who audits.** If you can start subagents (an Agent or Task tool), start one fresh auditor per audit below, in parallel. Give each only the dossier path, the audit's brief, and the instruction to report findings without fixing anything. Do not tell them what you think is right or summarize the dossier for them. If you cannot start subagents, do not audit your own work and call it independent: write the briefs to `audits/briefs.md` and tell the human to run them in a new session, and record in `README.md` that the audits are pending.

**The audits.**

| Audit | What the auditor checks |
|---|---|
| A. Card text and icons | For each item: every card if the item has 60 or fewer, otherwise a random sample of at least 30 cards or 20% (whichever is larger), plus every card labeled from a dataset or photo. Compare each `cards/` row with its `ART CANDIDATE` image field by field: words, numbers, and every icon, counting icons on the image against codes in the row. Check every icon code exists in `glossary.md` and matches its crop. |
| B. Citations | A random sample of 50 citations across the synthesized files, plus every citation behind a `BLOCKING` gap, a `DECISION NEEDED` conflict, or an `OFFICIAL` ruling. Open the cited source at the cited page or post and confirm it says what the dossier says. For Discord citations, check the saved text under `forums/discord/`, and open the message link too if the auditor's browser can. |
| C. Art mapping | For each item, about 30 faces spread across component kinds, plus anything a script flags: the candidate image shows that component, the right side, the right edition; derived files point to a real original; front/back pairs match; TTS grid cuts are not off by one. Every face in `components.md` has a candidate or a gap. A sample of `art/game/` exports: upright, cropped to the printed edge, pixel size within 2 % of the spec for the kind, the right face under the right id, the contact sheet showing no mirrored back or off-by-one cut. Then the vector assets: render a sample of tokens and icons next to their scans (shape, orientation, colour, tab and label), and check `fonts.md` against the PDFs' embedded font list and the repo's font files and licences. |
| D. Completeness and counts | Component counts in `components.md` and `cards/` against the official component lists; IDs unique and identical across `components.md`, `cards/` and `art/index.md`; every in-scope item has a final harvest status; every source in `sources.csv` exists on disk where it says; coverage numbers in `README.md` recomputed from the files. |
| E. Cold read | Acting as the planner, answer from the dossier alone: how to set up for each player count, with and without each expansion; what a complete turn looks like; how the game ends and who wins; what every keyword and icon means; where each component's data and art are. Every unanswerable question is a finding. |

**Findings.** Each auditor writes `audits/<letter>-<name>.md`: what was checked and how the sample was drawn, then one entry per finding (template below), marked `ERROR` (something in the dossier is wrong or missing) or `WARNING` (unclear, weakly sourced, or inconsistent formatting). If an auditor's sample has an error rate above 5% for an item, that item gets a full check, not a sample.

**Fix and re-audit.** Fix every `ERROR` and each `WARNING` worth fixing, noting the fix under the finding. **A clean audit needs no follow-up audit:** when an audit's report has no `ERROR`, fix its warnings and stop; do not start a re-audit for it. Only for an audit that found an `ERROR`, start a new auditor (not the original one) to re-check every fixed finding plus a fresh sample. Stop when a round finds no `ERROR`, or after three rounds; anything still open goes to `gaps.md`. Record the rounds, sample sizes and error rates in `README.md`.

## Precedence

Default order, highest first. The human's overrides always come first.

1. The human's explicit instructions for this project (e.g., "card text beats the rulebook")
2. Latest official errata or FAQ document
3. Latest designer or publisher ruling
   A designer's or publisher's answer on Discord counts here, the same as one on BGG or Reddit, once their account is verified.
4. Latest-edition rulebook and component text. Where they disagree, apply the game's own golden rule if it states one; otherwise log a conflict.
5. Earlier editions
6. Community consensus
7. How an existing digital adaptation implements it
8. A single community opinion

Lower-ranked sources are still recorded; they matter when nothing higher speaks. A dataset's card text is evidence of what is printed, not a rules source; its authority is the image or file it was checked against.

## Quality check (before Step 10)

- [ ] Every statement in the synthesized files has a citation or an `INFERENCE` label.
- [ ] Every in-scope item in `product-tree.md` is `complete`, `partial` or `missing`, and every `partial` or `missing` item has entries in `gaps.md`.
- [ ] The Step 3 searches were all run (GitHub, Google, Reddit, Steam Workshop, Vassal) under every name, and are logged in `digital-adaptations.md` with result counts.
- [ ] Every dataset found was imported or has a recorded reason it was not, and its icon encoding is mapped.
- [ ] Every extracted PDF has been checked against its page images, with icons restored.
- [ ] Every icon in the game has a glossary entry, a code and a crop, and no `cards/` row has a field where the card shows an icon but the row does not.
- [ ] Every transcription carries its source label, and none from a photo or dataset is presented as verified unless it was checked against an image.
- [ ] Forum and subreddit coverage numbers are recorded.
- [ ] The Discord invite searches (web, BGG, Reddit, publisher and crowdfunding pages) were run and logged in `discord.md`; every server found is joined and harvested, declined, or a gap; every Discord ruling and file cites a message link and has saved text or a downloaded file.
- [ ] Every in-scope item's Images gallery was opened, or that is recorded as a gap.
- [ ] Every unique printed face in scope has an `ART CANDIDATE` in `art/index.md` or appears in a grouped gap, and per-item counts (art: clean, usable, missing; text: verified, unverified, none) are recorded. (Skip art checks in "rules only" mode.)
- [ ] Every art entry records its kind, source, photographer or uploader, and edition shown, and every derived file names its original.
- [ ] Every `ART CANDIDATE` face has an export under `art/game/` in the game's spec (or a `below spec` note), is in `art/game/manifest.json`, and appears on the contact sheet.
- [ ] `scanning/plugin-draft.md` lists every component kind with a size in mm and an orientation rule; `scanning/rescan.md` lists only faces without a clean candidate, grouped and in `scanpipe` naming; `scanning/calibration.md` names one item per kind.
- [ ] Every rulebook, FAQ and player aid was read page by page as images, with icon counts checked against the extracted text (Step 4, item 3).
- [ ] The Steam Workshop was browsed in the browser under every name, with pages and mods opened recorded in `digital-adaptations.md`.
- [ ] Component IDs match between `components.md`, `cards/` and `art/index.md`, and no ID is used twice.
- [ ] Every icon and token has a vector version (designer vector from an official PDF, or a trace), checked side by side with its scan, with source and fidelity in `vector/README.md`; any without one is a gap. Each trace names the component and file it came from and the glyph's pixel size, and was made from the sharpest occurrence across cards, boards, tokens and rules, not the rulebook by default.
- [ ] Every font embedded in the official PDFs or seen on the components is in `fonts.md` with paid or free status, where it is used and a free substitute shipped with its licence; no paid font file is in the repo.
- [ ] `implementation-notes.md` ends with "Unusual for a digital build", every line answered or "none".
- [ ] The human's own files were read in place and left unchanged.

## Handoff

Only after Step 10 is done (or recorded as pending because no auditor could be started), finish with a short message to the human: what was collected (counts per item: datasets imported, cards with verified text, art coverage, vector icons and tokens, fonts identified and substituted), the audit result (rounds, final error rate, anything left open), the `BLOCKING` gaps, the `DECISION NEEDED` items, and anything they could supply: the rescan list from `scanning/rescan.md` (groups, sheet counts, the calibration sheet first), TTS files to copy into `_inbox/`, photos of a rule sheet, or Discord servers worth joining that were declined or out of reach. Then tell the human the next step, with the PowerShell line to run from the repository root: start the rules arbiter, `claude --name <slug>-arbiter --model opus --effort medium --settings .claude\arbiter.settings.json "/game-rules-arbiter"` (the arbiter skill creates the settings file if it is missing), and the builder beside it once the arbiter is reading. Keep this session open, idle: the arbiter will send you its inventory request and any icon escalations. Planning the code is the builder's job.

## Sessions run on through compaction

Auto-compact is on (`OWNER_RULES.md`; owner, 9–10 Dec 2026): this session keeps running through compaction, and so do the director, the architect and the kit steward. The rule of 17 Nov 2026, to hand over at 300k tokens or at the first compaction, no longer applies to these roles. The rules arbiter and the planner keep their own context rules, in their own playbooks. So:
- **After every compaction, before any action, re-read `SKILL.md` and its start list:** `OWNER_RULES.md`, `dossier/README.md`, `dossier/handoff.md` and your inbox. A compaction is easy to miss from the inside, so run `python "<game-build-architect skill's folder>/scripts/ctx.py" 0` at the end of each step: it prints a `COMPACTED` line, with how many calls ago, when the context has fallen far below its earlier peak.
- **If compaction is off all the same.** The owner rule says auto-compact is on, but a settings file can still switch it off, and then a full context stops this session instead of summarising it. `ctx.py` prints an `AUTO-COMPACT OFF` line when a settings file in its reach does (it cannot see one passed with `--settings` at launch). When you see that line, tell the owner once, in one line, which file it names. Until the line is gone, measure with `ctx.py 800` instead of `ctx.py 0` (160 on a 200k window) and hand over at `HAND OVER`, as the last point below says.
- **Address a peer by its role, through the queue.** Every question, answer and hand-off to another role goes through `node "<game-build-architect skill's folder>/scripts/ipc.mjs"`: `send --from dossier --to <role>` to ask or to hand something over, `inbox dossier` for what is addressed to you, `reply <id> --from dossier` to answer it, and `answers dossier` for the replies to what you sent. The queue is addressed by role, so it survives a change of session on either side. It wakes no one: when the matter is urgent and the peer is live, add one direct message that says only "check your inbox" (`list_sessions` or `ListAgents` once; take the newest session whose title names the game and the role: `architect`, `director`, `planner` or `builder`, `dossier`, `kit-steward`). Never keep a session id as an address: ids written in handoff files are hints. The arbiter's current name is on the "Current arbiter" line of `docs/rules-arbiter/charter.md`.
- **A direct message to a session that has since been replaced is not received.** That is why the content goes in the queue and only the nudge goes direct.
- **The record is the files, not the chat:** the game's `docs/SESSION_HANDOFF.md`, `docs/experience/handoff.md`, the files in `docs/handoff/`, the queue (`docs/ipc/queue.jsonl`), the kit steward's handoff memory and the arbiter's rulings log. Write there what a successor needs, and check them instead of waiting for a reply.
- **Deliver onto main without touching another session's branch.** The game repo may be checked out on another session's branch with uncommitted work. Copy dossier updates onto `main` through a separate worktree, made from the same OS that will use it (Windows git can't read a worktree WSL created), and never commit on the other session's branch.
- **Keep `dossier/handoff.md` current** (60 lines at most: where the work stands, what is open with whom, what a successor must not repeat). Rewrite it at the end of every step and before any long wait, not only when you are replaced: a compaction can come at any time, and this file is what you resume from. `node "<game-build-architect skill's folder>/scripts/handoff-check.mjs" --role dossier` says whether it is missing, too long, saved under another spelling, or older than the dossier's last commit, and counts the answers that came in since.
- **Hand over only at a milestone boundary or on observed degradation** (`OWNER_RULES.md`: this session stalls, loses its place after a compaction, or its tools stop answering), when the owner asks for a fresh session, or at `HAND OVER` while compaction is switched off (above). Then finish the item in hand, rewrite `dossier/handoff.md`, start your successor (`start_session`, `context: "fresh"`, `use_worktree: false`, the same folder, title "<Game> dossier", prompt "You are the next dossier for <game>. Load the board-game-dossier skill with the argument `resume` and follow it."), put what is open with each peer in the queue, and stop.

## Serving the rules arbiter

The arbiter (`<slug>-arbiter`) reads only the dossier's rules sources, and you are the only session that changes the dossier. Its messages arrive in the queue (`node "<game-build-architect skill's folder>/scripts/ipc.mjs" inbox dossier`), or, in an older repository that already uses it, as `## TO DOSSIER` entries in `docs/rules-arbiter/messages.md`, which the human relays. Answer each where it came from: `ipc.mjs reply <id> --from dossier`, or a `## FROM DOSSIER — <n>` entry in that file. A direct message may tell you to look; the question and the answer still go through the queue.

- **Inventory request (Request 1).** Answer every numbered item it asks for from your own files: the reading order, the target edition and the human's printing, every rules-bearing source with ID, type, item, edition, date, authority, path and status, the paths of the clean rules markdown, glossary and icon crops, whether every rulebook icon has a code and a crop, the audit status, the `BLOCKING` gaps touching rules, the verified official accounts, the counts of conflicts and `DECISION NEEDED` items, and sources known but not yet harvested. Say "unknown" rather than guess.
- **Icon escalations** are `ERROR` findings against your work under ground rule 3: restore each icon as a code with a glossary entry and crop, re-check the page images, note the fix in `audits/` and `README.md`, and tell the arbiter which files changed.
- **Verification requests** (is this account official? is there a newer FAQ?): check, log the result in `rulings.md` or `sources.csv` with its date, and reply with the entry id.
- **Never rule.** You record what sources say and recommend under the precedence order; the arbiter decides, and its precedence (later-dated true source wins) governs the build where the two orders differ.

## Output layout

```
<game repo>/dossier/
├── README.md
├── product-tree.md
├── sources.csv
├── digital-adaptations.md         # D001 ... and the search log
├── discord.md                     # invite search log, servers, per-server coverage
├── rules-structure.md
├── components.md
├── glossary.md
├── rulings.md
├── conflicts.md
├── implementation-notes.md
├── gaps.md
├── fonts.md                       # fonts used, paid or free, free substitutes (6.8)
├── download-checklist.md          # human-assisted steps only
├── cards/<item-slug>.csv          # one row per card, icons as {codes}
├── rules/                         # clean markdown rulebooks
├── expansions/<slug>/summary.md
├── text/<item-slug>/              # extracted text with page markers
├── raw/<item-slug>/               # original downloads and saved page text
├── raw/reddit/                    # saved Reddit posts
├── external/<source>/             # cloned repos, TTS JSON and sheets, Vassal modules (never executed)
├── images/<item-slug>/            # reference images (rules evidence)
├── images/icons/                  # one crop per icon
├── images/index.md                # I001 ... manifest
├── art/<item-slug>/               # component images for the build
├── art/index.md                   # A001 ... manifest with ART CANDIDATE flags
├── art/game/<item-slug>/          # 6.9: every candidate face exported in the game's spec, <component-id>-<side>.jpg
├── art/game/manifest.json         # 6.9: id, side, path, size, source art, quality; faces with no export
├── art/game/index.html            # 6.9: contact sheet at one scale
├── scanning/                      # 6.10: plugin-draft.md, rescan.md, calibration.md
├── scripts/                       # export-art.py and any other helper the human reruns
├── vector/                        # 6.7 and 6.8: README.md, tokens/, glyphs/, rulebook/clusters/, <art>/, fonts/, src/
├── forums/<forum-name>/           # thread lists and raw thread responses
├── forums/official/               # kept posts by verified official accounts (7.1)
├── forums/reddit/
├── forums/discord/<server-slug>/  # channel map and saved messages per channel
├── audits/                        # one report per audit and round
└── _inbox/                        # the human drops downloads here
```

## Templates

### sources.csv

Columns: `id, item, type, title, url, uploader, date, language, edition, authority, local_path, status, notes`

- `type`: rulebook | faq-errata | reference | component-list | player-aid | variant | print-and-play | image-gallery | human-scan | forum-thread | reddit-post | discord-server | discord-message | publisher-page | video | repo | tts-mod | vassal-module | dataset | online-adaptation | other
- `authority`: official | community | human | unknown
- `status`: downloaded | transcribed | imported | read | missing | blocked

Log each Discord server as one `discord-server` row and each file downloaded from Discord as its own row with the message link as `url`. Log each gallery you work through as one `image-gallery` row, and each folder of the human's scans as one `human-scan` row per item. Individual images are tracked only in `images/index.md` and `art/index.md`.

### Digital adaptation entry (digital-adaptations.md)

Start the file with a search log table: `query | where | date | results | promising hits`. Then one entry per source:

```
### D002 — <title>
- Kind: repo | tts-mod | vassal-module | spreadsheet | card-database site | fan wiki | online app | other
- URL / ID: <URL; commit SHA for repos; Workshop ID and last-updated date for TTS>
- Author, date, popularity: <username>, <last update>, <stars / subscribers>
- Items and edition covered: <base, x1 ...>, <edition; flag prototype or older printing>
- Local copy: external/<folder> (sources.csv S0xx)
- Card data: <format, file paths, card count vs expected per item>
- Field mapping: <their field -> card anatomy field>
- Icon encoding: <how icons are stored -> glossary codes; "icons dropped" if so>
- Images: <sheets or single cards, resolution, count>
- Imported: <what went into cards/ and art/, how many rows>
- Quality notes: <typos, missing cards, edition mismatches, verified sample results>
- Rules handling: <how it implements disputed rules, if visible>
```

### discord.md

Start with a search log table: `query | where | date | invites found`. Then one entry per server:

```
### Server: <name>
- Invite: <URL> (valid | expired), found at <where>
- Run by: official | fan | unknown (evidence: <...>)
- Members: <count>
- Status: already a member | joined <date> with approval | declined by human | could not join (<reason>)
- Official accounts: <usernames and roles, see rulings.md>
- Channels read in full: <list>
- Channels searched: <list, with searches and result counts>
- Saved: <n> messages, <n> files (sources.csv S0xx-S0yy), <n> rulings (R0xx-R0yy)
- Skipped: <channels and why>
```

### Card row (cards/<item-slug>.csv)

Columns: `component_id, item, deck, name, type, quantity, <one column per card field: cost, stats, keywords...>, text, flavor, icons_on_card, text_source, art_front, art_back, conflicts, notes`

- Card fields and `text` use `{icon-name}` codes exactly where the card prints icons.
- `text` marks each printed paragraph break with ` ¶ ` (dossiers started from 20 Nov 2026).
- `icons_on_card`: the total count of icons printed on the face, so a check can compare it with the codes in the row.
- `text_source`: `FROM OFFICIAL FILE S0xx` | `FROM DATASET D00x, verify` | `FROM SCAN` | `FROM PHOTO, verify` | `VERIFIED against A0xx`.
- Add columns to fit the game's card anatomy, and describe each column in `components.md`.

### Art entry (art/index.md)

```
### A014 — x1-hero-07, front
- Item / edition shown: <base or expansion, edition; flag prototype or older edition>
- File: <path> (<width>×<height> px)
- Derived from: <A0xx and grid position for TTS sheets, or none>
- Kind: human scan | official file (S0xx) | adaptation (D00x) | photo | publisher render
- Source: <URL, or the original path of the human's file>
- Photographer / uploader, date: <username, "human" or publisher>, <date>
- Quality: clean | <problem: glare, skew, partly hidden, low resolution>
- ART CANDIDATE: yes | no (better one: A0xx)
- Card data: cards/<item-slug>.csv row <component-id>
- Conflicts: <which conflicts.md entry, or none>
```

For a multi-face sheet, use the heading `### A0xx — sheet <short description>`, set `ART CANDIDATE: n/a`, and list the derived entries cut from it.

### Ruling entry (rulings.md)

```
### R031 — <question, phrased neutrally>
- Topic: <area > sub-area>
- Item / edition: <base or expansion, edition>
- Answer: <the answer in one or two sentences>
- Answered by: <username> (<designer | developer | editor | publisher | user>)
- Authority: OFFICIAL | OFFICIAL-DOC | CONSENSUS | DISPUTED | UNANSWERED
- Source: <BGG https://boardgamegeek.com/thread/<thread-id>/article/<article-id>, Reddit post URL, or Discord message link plus saved text path> (<date>)
- Rulebook reference: [S007 p.12 "<section>"]
- Supersedes / superseded by: <R0xx or none>
- Notes: <conflicts, edition caveats>
```

### Expansion summary (expansions/<slug>/summary.md)

```
# <Expansion name> (BGG <id>, item code <x1>)
- Type / publisher / year:
- Owned by the human: yes | no
- Rules source status: complete | partial | missing (sources: S0xx, D00x, ...)
- Components, with quantities and component IDs:
- Card text coverage: <verified> verified, <unverified> unverified, <none> no text, of <total> cards
- Art coverage: <clean> clean, <usable> usable with problems, <missing> missing, of <total> faces (or "face count unknown")
- What it adds:
- What it changes in the base game (setup, turn, end, scoring):
- Interactions with other expansions:
- Rulings that apply: R0xx, ...
- Known from photos or datasets only (unverified):
- Gaps (each also in gaps.md):
```

### Gap entry (gaps.md)

```
### G007 — <what is unknown>
- Item: <base or expansion>
- Impact: BLOCKING | NON-BLOCKING (for <scope>)
- Already tried: <source IDs, dataset IDs, image IDs, threads>
- How to fill: <human's physical copy | scan or rescan of <components> | TTS file to copy | photo | publisher contact | question posted by the human on BGG or Reddit>
```

### Audit finding (audits/<letter>-<name>.md)

```
### F012 — <one-line description>
- Severity: ERROR | WARNING
- Where: <file and entry, e.g., cards/base.csv row hero-07>
- Expected: <what the source shows, cited [A014] / [S007 p.12]>
- Found: <what the dossier says>
- Fix (filled in by the builder): <what was changed, or "moved to G0xx">
- Re-check (next round): pass | fail
```

## XML API quick reference

Base URL `https://boardgamegeek.com/xmlapi2/` (no `www`). Header `Authorization: Bearer $BGG_TOKEN`. Wait at least 5 seconds between calls. On 429, 500 or 503, back off and retry; on 202, wait and retry. Responses are XML.

| Need | Call |
|---|---|
| Find the game | `search?query=<name>&type=boardgame,boardgameexpansion` (add `&exact=1` to narrow) |
| Game or expansion details and editions | `thing?id=<id>[,<id>...]&versions=1` (max 20 IDs) |
| Forums for a game | `forumlist?id=<id>&type=thing` |
| Threads in a forum | `forum?id=<forumid>&page=<n>` (50 per page, most recent activity first) |
| Posts in a thread | `thread?id=<threadid>&count=<n>` (max 1000; `minarticleid` to resume) |

Website tabs (browser, signed in) under `https://boardgamegeek.com/boardgame/<id>/<slug>/` (or `/boardgameexpansion/...`): `files`, `images`, `forums/0`, `expansions`, `versions`. Files and images are not available through the API; without a token, everything else can be read from these tabs too.

| Need (signed-in browser, `fetch()` from a boardgamegeek.com tab) | Call |
|---|---|
| Credits on a game | `/api/geekitems?objecttype=thing&objectid=<id>&subtype=<boardgame\|boardgameexpansion>` → `item.links` |
| Account linked to a credit | `/api/geekitems?objecttype=person&objectid=<personid>&subtype=<credit type>` → `item.user` |
| Credit linked to an account | `/api/user/<userid>` → `designerid`, `publisherid`, `creditBadges` |
| One account's posts on one game | `/article/browse/<boardgame\|boardgameexpansion>/<objectid>/page/<n>?sort=recent&username=<username>` (HTML, 25 rows per page) |
| All posts in a thread | `/api/articles?threadid=<threadid>&pageid=<n>` (JSON) |

## Never prettify code
The owner does not read the code. Never spend tokens making code look nice: no reformatting, tidy-up refactors, renaming for style, decorative comments, docstrings, alignment or lint-style clean-ups, in new code or existing code. Write the shortest code that works and is correct; change only what the task needs. (Owner, 13 Nov 2026.)
