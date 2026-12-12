# Gotchas met in practice

## Environment (Windows especially)
- **Long working paths.** Windows refuses to start programs (Python included) when the current directory path is
  too long, which happens in deep scratch folders. Work from a short folder such as `%TEMP%\<game>sfx`, and keep
  intermediate files there or in the repo's git-ignored folders.
- **`python -I` hides user-site packages.** Packages installed with `pip install --user` (UnityPy often) vanish under
  `-I`. Run those scripts without `-I`, from a folder that holds only your own scripts.
- **`pip` may be missing from PATH.** Use `python -m pip install --user <pkg>`.
- **faster-whisper's PyAV decoder can break** on a version mismatch (`open() got an unexpected keyword argument`).
  `transcribe.py` decodes with soundfile and resamples with scipy to avoid this.
- **CPU transcription is slow** with `small.en` (about 10 files a minute). `base.en` is about 3× faster and good
  enough for barks.
- **MSYS paths inside an argument** (`--video "/c/...::caption"`) are not converted by Git Bash. Write `C:/...` there.
- **Backslashes in heredocs.** Python fed through a bash heredoc turned `\v` and `\t` in Windows paths into control
  characters, which went into a written file. Write Python to a `.py` file with the Write tool when strings contain
  Windows paths, and use raw strings.
- **ffmpeg from winget** sits in a long `WinGet\Packages\...` path; `which ffmpeg` finds it.

## Audio
- **Same duration and loudness is not the same file.** Compare hashes before calling two files duplicates.
- **MP3 encoder padding** puts a gap in `<audio loop>`. Loop from a decoded AudioBuffer instead, and give sprites a
  50 ms lead-in.
- **One target loudness** makes interface ticks as loud as horns; the page's volume slider is how the owner tames
  them. Very short clips can't reach the target under the −1 dBFS limiter; report how many.
- **Whisper invents words** on grunts and screams.

## The review page and serving / publishing
- **Preferred route:** serve locally / over Tailscale via `review_server.mjs` (autosaves directly to disk JSON; no upload size cap).
- **Hosted publish limits (when publishing externally):** at most **256 files** (including `index.html`), **32 MiB per file**, and **64 MiB total per publish call**. `assemble_review.py` splits `publish-files.json` by BOTH count (<=250) and size (<=60 MiB), placing `index.html` in batch 1 and warning on any file over 32 MiB.
- **Saved progress:** storage keys include the round (`<storage_key>::r<round>`) and decisions key on `content_hash` (not filenames or array indices), so unchanged clips keep their choices across renames/reorders while changed bytes surface as `"earlier choice, confirm"`.
- **Local check:** serve the folder with `python -m http.server` (`fetch` for sprites fails on `file://`). Add
  `?v=N` after each rebuild, because the browser caches the old page.
- **Local copies** lack the artifact's skeleton, so the template carries its own `<meta charset>` and `[hidden]` rule.
  Without them accents turn into "Ã" and hidden tabs show.
- **Effect images** sit on a fixed near-black tile in both themes, because most are made for additive blending on
  black.
- **Stale console errors:** the browser pane's console keeps messages from earlier loads. Check the URL in the
  message.
