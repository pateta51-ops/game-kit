"""Prepare extracted effect images for the review page: a filtered thumbnail atlas, animated flipbooks, numbered frame
sequences joined into strips, and small preview videos.

usage: python fx_review_assets.py <vfx dir> <out dir> [--junk REGEX] [--video PATH::CAPTION ...] [--grid NAME=COLSxROWS ...]

<vfx dir> is extract_unity_vfx.py's output (textures/<bundle>/*.png, effects.json) or any folder with textures/<group>/.
Writes into <out dir> (keep it git-ignored): atlas-<n>.png, flip/<name>.png, video/<name>.mp4 and fx-assets.json
({cell, cols, items[name, bundle, w, h, atlas, x, y], flips[name, cols, rows, w, h, label], videos[name, file, caption]}).
- Duplicates (same bytes) and the ".sprite" cut of a texture already shown are dropped; JUNK removes engine leftovers.
- Flipbook grids come from effects.json (particle texture-sheet settings), names ending _<C>x<R>, or --grid.
- Numbered frames (name_00000, name_00001, ... at least 6) become one strip played as an animation.
- Videos are re-encoded to 480 px H.264 without sound for the page; keep the originals for the game.
"""
import argparse, hashlib, json, os, re, subprocess
from collections import defaultdict
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("vfx"); ap.add_argument("out")
ap.add_argument("--junk", default="")
ap.add_argument("--video", action="append", default=[])
ap.add_argument("--grid", action="append", default=[])
a = ap.parse_args()

JUNK = re.compile(r"^(LDR_LLL\d+_\d+|AreaTex|SearchTex|UV_Checker|Fallback_.*|Monotype_.*|.*Font.*|Mesh_.*|"
                  r"SpriteAtlasTexture.*|white|black|FakeAO|Default-Particle|DefaultParticleReplacement|"
                  r"Normal.*|.*_N|.*_Normal|.*_Mask)(\.sprite)?$" + (("|" + a.junk) if a.junk else ""))
CELL, COLS, PER = 128, 16, 256
out = a.out
for d in ("flip", "video"):
    os.makedirs(os.path.join(out, d), exist_ok=True)
for f in os.listdir(out):
    if f.startswith("atlas-"):
        os.remove(os.path.join(out, f))

grids = {}
fx_json = os.path.join(a.vfx, "effects.json")
if os.path.exists(fx_json):
    for e in json.load(open(fx_json, encoding="utf-8"))["effects"]:
        for p in e["particles"]:
            if p.get("sheet") and p.get("texture") and p["sheet"] != [1, 1]:
                grids[p["texture"]] = tuple(p["sheet"])
for g in a.grid:
    n, v = g.split("="); c, r = v.lower().split("x"); grids[n] = (int(c), int(r))

root = os.path.join(a.vfx, "textures")
files = sorted((b, f) for b in os.listdir(root) for f in os.listdir(os.path.join(root, b)) if f.endswith(".png"))
plain = {f[:-4] for b, f in files if not f.endswith(".sprite.png")}
FRAME = re.compile(r"^(.*?)[_-]?(\d{3,6})$")
series = defaultdict(list)
for b, f in files:
    m = FRAME.match(f[:-4])
    if m:
        series[(b, m.group(1))].append((int(m.group(2)), f))
series = {k: sorted(v) for k, v in series.items() if len(v) >= 6}

def in_series(b, name):
    m = FRAME.match(name.removesuffix(".sprite"))
    return bool(m) and (b, m.group(1)) in series

items, seen, names = [], set(), set()
for b, f in files:
    name = f[:-4]
    base = name.removesuffix(".sprite")
    if JUNK.match(name) or in_series(b, name):
        continue
    if name.endswith(".sprite") and base in plain:
        continue
    p = os.path.join(root, b, f)
    h = hashlib.sha1(open(p, "rb").read()).hexdigest()
    if h in seen or name in names:
        continue
    seen.add(h); names.add(name)
    im = Image.open(p)
    items.append({"name": name, "bundle": b, "w": im.width, "h": im.height, "file": f"textures/{b}/{f}"})

for n in range(0, len(items), PER):
    page = items[n:n + PER]
    atlas = Image.new("RGBA", (COLS * CELL, ((len(page) + COLS - 1) // COLS) * CELL), (0, 0, 0, 0))
    for i, it in enumerate(page):
        t = Image.open(os.path.join(a.vfx, it["file"])).convert("RGBA")
        t.thumbnail((CELL - 4, CELL - 4))
        x, y = (i % COLS) * CELL, (i // COLS) * CELL
        atlas.paste(t, (x + (CELL - t.width) // 2, y + (CELL - t.height) // 2))
        it.update(atlas=n // PER, x=x, y=y)
    atlas.save(os.path.join(out, f"atlas-{n // PER}.png"), optimize=True)

flips = []
for it in items:
    base = it["name"].removesuffix(".sprite")
    m = re.search(r"_(\d+)x(\d+)$", base)
    grid = grids.get(base) or ((int(m.group(1)), int(m.group(2))) if m else None)
    if grid and tuple(grid) != (1, 1):
        im = Image.open(os.path.join(a.vfx, it["file"])).convert("RGBA")
        k = min(1.0, 1024 / max(im.width, im.height))
        im = im.resize((round(im.width * k), round(im.height * k)))
        im.save(os.path.join(out, "flip", base + ".png"), optimize=True)
        flips.append({"name": base, "cols": grid[0], "rows": grid[1], "w": im.width, "h": im.height})
for (b, stem), frames in series.items():
    ims = [Image.open(os.path.join(root, b, f)).convert("RGBA") for _, f in frames]
    fw = 160
    fh = round(ims[0].height * fw / ims[0].width)
    strip = Image.new("RGBA", (fw * len(ims), fh), (0, 0, 0, 0))
    for i, im in enumerate(ims):
        strip.paste(im.resize((fw, fh)), (i * fw, 0))
    name = re.sub(r"[^A-Za-z0-9_-]", "_", f"{b}_{stem}_frames")
    strip.save(os.path.join(out, "flip", name + ".png"), optimize=True)
    flips.append({"name": name, "cols": len(ims), "rows": 1, "w": strip.width, "h": strip.height,
                  "label": f"{stem} ({len(ims)} frames)"})

videos = []
for v in a.video:
    path, _, caption = v.partition("::")
    name = os.path.splitext(os.path.basename(path))[0]
    dst = os.path.join(out, "video", name + ".mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-vf", "scale=480:-2", "-c:v", "libx264", "-crf", "28",
                    "-preset", "slow", "-an", "-movflags", "+faststart", dst], check=True)
    videos.append({"name": name, "file": f"video/{name}.mp4", "caption": caption or name})

json.dump({"cell": CELL, "cols": COLS, "items": items, "flips": flips, "videos": videos},
          open(os.path.join(out, "fx-assets.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print(len(items), "images in the atlas;", len(flips), "flipbooks;", len(videos), "videos")
