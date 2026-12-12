# Integration (after the owner sends the selection back)

1. **Read & hash-verify the selection.** It comes as an attached `sound-selection.json`, pasted text, or the local review server's autosaved selection JSON. Before copying ANY kept clip, compute `sha256(file)[:16]` on disk and verify it matches `content_hash` in `sound-selection.json`! If a kept clip's bytes changed since approval (hash mismatch), refuse to copy it and reopen ONLY that cue for confirmation. Summarise the verified selection back in a few lines before changing code.
2. **Branch and PR** per the repository's rules (milestone branch, one PR, the check command, the reviewer).
3. **Assets:**
   - copy the kept clips (and voice sprites) into the game's asset folder under stable names, such as
     `audio/<cue>.mp3` or `audio/voices/<set>.mp3`;
   - if the repo bans binaries, use its git-ignored asset folder and document how to rebuild it (the scripts and the
     selection file);
   - never commit library material.
4. **One data map:** cue id → file, volume, loop, ambience flag; voice row → sets, dropped lines; effect id → recipe
   parameters. Swapping a sound must not need a code change.
5. **One player,** hooked where the game already consumes events (the animation queue or the store's dispatch). Don't
   add a second consumer of the event stream.
   - Play from the redacted, player-visible event stream.
   - Collapse bursts and honour the frequency settings, cooldown and priority rules.
   - Decode once and loop through Web Audio.
   - Start the audio context on the first user gesture: browsers block audio before one.
6. **Settings:** master volume, mute, ambience volume, voice volume, and a voice frequency per side. If the game's
   settings type is a shared contract, follow its process for changing it (a decision file, a migration).
7. **Silence in automation:**
   - unit tests and simulations never load the player;
   - headless browser tests mute when `navigator.webdriver` is true;
   - undo and replays mute while they rebuild;
   - instant animation speed collapses or skips cues.
8. **"Find more" cues:** pick the next candidates (other files, other segments), cut them, and publish a second review
   page or a new version with only those cues.
9. **Verify:**
   - run the project's checks;
   - run the game, play through the main chains, and read the console;
   - in the report, separate the cues you verified by running from the ones verified only by reading.
10. **Clean up:** after the owner confirms the integration, delete the review artifact. Ask first: deleting is
    permanent.
