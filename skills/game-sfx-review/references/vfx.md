# Visual effects

## What carries over
A game's particle systems, shaders and animation curves run only in its own engine. What carries over:
- **The images:** sparkles, rings, smoke, fire, rays, lightning, glows, icons, flipbook sheets and numbered frame
  sequences.
- **Each effect's recipe:** which images it layers, its duration and loop, particle count and rate, lifetime, speed,
  size, colour, emitter shape and flipbook grid. These are starting numbers for a rebuild.
- **The list of named effects,** which is a ready-made checklist of the moments the original game decorates.
- **Pre-rendered videos**, which can be used as overlays.

## Extracting
- **Unity:** look in `StreamingAssets/AssetBundles/<platform>` and `*_Data` for bundles named vfx / fx / effect /
  particle / prefab. Run `scripts/extract_unity_vfx.py <bundle dir> <out> <prefab bundles> [texture bundles]`. It
  needs UnityPy and Pillow; run it without `-I`. A few textures may fail with "Permission denied" on the bundle
  folder: that's streamed data UnityPy can't resolve. Count the failures and report them.
- **Unreal:** `.pak` files need the game's AES key and a tool such as FModel or UModel. Ask before going further,
  and never look for keys on piracy sites.
- **Godot, or a loose folder:** the images and `.tres` / `.json` particle settings may be readable as they are.
- **Videos:** the `StreamingAssets/Video` folder. Check them with ffprobe; mid-video frames tiled with ffmpeg show what
  they are.

## Look before mapping
Make contact sheets of the extracted images on a dark ground and read them with the Read tool. Many images are engine
leftovers:
- blue-noise tiles (`LDR_LLL*`);
- anti-aliasing tables (AreaTex, SearchTex);
- fonts, model skins, normal maps, UV checkers and sprite atlases.

`fx_review_assets.py` removes the usual ones; pass `--junk` for more. Sprite copies of a texture (`.sprite`) and
byte-identical duplicates are dropped too.

## Mapping (fx-map.json)
For each sound cue that deserves something to see, pick the source effect with the right name and layers, list its
images, and write a one-paragraph browser recipe. Mark it must (makes the action readable: selection glows, attack
lines, damage numbers, deaths, reveal lights, phase banners, threat pulses) or nice (mood).

Look for rules the source effect fits directly: ranged versus melee attacks, per-faction attack styles (claws, a stomp,
an axe), protecting another player, area damage (a rain of arrows), random choices, conditions (poison), captures
(cocoons, nets) and keywords such as surge.

## Rebuilding in a browser (the recipe vocabulary)
1. **CSS keyframes:** banners, pops, shakes, glows, number floats. Draw outlines as a nine-slice `border-image` from
   a glow frame.
2. **CSS `steps()`:** flipbook sheets and frame strips, such as fireballs, hit sparks, crackles and glowing doors.
3. **One shared `<canvas>` overlay:** sparkles, dust, smoke, leaves. Draw the source images with
   `globalCompositeOperation = "lighter"`, because most are white-on-black and meant for additive blending.
- **Unity sizes are world units,** not pixels (0.2–4.5 is typical). Effects built in UI space are close to pixels.
  Tune by eye.
- **Effects ride the same event queue and data map as the sounds.** They follow the animation speed setting: instant
  plays none, reduced motion keeps only static highlights, and tests and undo replays play none.

## Another project's theme
If the owner has another game, mark what crosses over thematically. Generic energy, light, smoke, fire, rings, glows
and noise usually cross; runes, emblems, creatures, weapons and named locations don't. Examples that suited a
sci-fi game:
- vertical streaks plus rising sparkles as a transporter;
- horizontal speed streaks as warp;
- fireball flipbooks as explosions;
- lightning as phasers or sparks;
- glowing orbs as torpedoes;
- hexagons and rings as shields;
- a dotted ring as a sensor ping;
- swirls and cloud noise as anomalies;
- anamorphic streaks as lens flares.

Write the picks to `other-project.json` (shown on the page), and as a markdown note next to the extracted files.
Mention any rule in that project, such as needing the owner's approval of a mock before any animation is built. Don't
edit that project's repo unless asked.
