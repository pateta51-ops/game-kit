"""Extract a Unity game's effect images and effect recipes from its asset bundles (read-only on the install).

usage: python extract_unity_vfx.py <bundle dir> <out dir> <prefab bundles,comma,separated> [texture-only bundles,...]
(needs UnityPy and Pillow; UnityPy is often a per-user install, so run without -I)
Find the bundles first: names with vfx / fx / effect / particle / prefab in StreamingAssets or *_Data.
Writes <out dir>/textures/<bundle>/<name>.png (Sprites get ".sprite"), and <out dir>/effects.json: one entry per root
prefab of the prefab bundles with its particle systems (texture, duration, loop, lifetime, speed, size, colour,
emission rate and bursts, shape, flipbook grid), its animators' clip names and its sprites, so each effect can be
rebuilt by hand in another engine. Unity sizes are world units, not pixels.
"""
import json, os, re, sys
import UnityPy

src, out = sys.argv[1:3]
PREFABS = [b for b in sys.argv[3].split(",") if b]
BUNDLES = PREFABS + [b for b in (sys.argv[4].split(",") if len(sys.argv) > 4 else []) if b]
os.makedirs(out, exist_ok=True)

def safe(s):
    return re.sub(r"[^A-Za-z0-9_.-]+", "_", s).strip("_") or "unnamed"

def curve(c):
    """MinMaxCurve -> a constant, or [min, max], or 'curve'."""
    try:
        mode = c.minMaxState
        if mode == 0:
            return round(c.scalar, 3)
        if mode == 3:
            return [round(c.minScalar, 3), round(c.scalar, 3)]
        return "curve x" + str(round(c.scalar, 3))
    except Exception:
        return None

def colour(g):
    try:
        mode = g.minMaxState
        if mode == 0:
            k = g.maxColor
            return "#%02x%02x%02x/%.2f" % (int(k.r * 255), int(k.g * 255), int(k.b * 255), k.a)
        if mode == 2:
            a, b = g.minColor, g.maxColor
            return ["#%02x%02x%02x" % (int(a.r * 255), int(a.g * 255), int(a.b * 255)),
                    "#%02x%02x%02x" % (int(b.r * 255), int(b.g * 255), int(b.b * 255))]
        return "gradient"
    except Exception:
        return None

tex_index, effects = {}, []
for b in BUNDLES:
    env = UnityPy.load(os.path.join(src, b))
    tdir = os.path.join(out, "textures", b)
    os.makedirs(tdir, exist_ok=True)
    for o in env.objects:
        if o.type.name in ("Texture2D", "Sprite"):
            try:
                d = o.read()
                img = d.image
                name = safe(d.m_Name) + ("" if o.type.name == "Texture2D" else ".sprite")
                path = os.path.join(tdir, name + ".png")
                if not os.path.exists(path):
                    img.save(path)
                tex_index.setdefault(d.m_Name, os.path.relpath(path, out).replace("\\", "/"))
            except Exception as e:
                print("skip", b, o.type.name, e)
    if b not in PREFABS:
        continue
    # material -> main texture name
    mat_tex = {}
    for o in env.objects:
        if o.type.name == "Material":
            try:
                m = o.read()
                texs = m.m_SavedProperties.m_TexEnvs
                items = texs.items() if hasattr(texs, "items") else texs
                for k, v in items:
                    if v.m_Texture and v.m_Texture.path_id:
                        mat_tex[o.path_id] = v.m_Texture.read().m_Name
                        break
            except Exception:
                pass
    for o in env.objects:
        if o.type.name not in ("Transform", "RectTransform"):
            continue
        t = o.read()
        if t.m_Father and t.m_Father.path_id:
            continue
        root = t.m_GameObject.read()
        fx = {"name": root.m_Name, "particles": [], "animations": [], "sprites": [], "children": 0}
        stack = [t]
        while stack:
            node = stack.pop()
            fx["children"] += 1
            go = node.m_GameObject.read()
            for comp in go.m_Component:
                ref = comp.component if hasattr(comp, "component") else comp[1] if isinstance(comp, (list, tuple)) else comp
                try:
                    obj = ref.deref()
                except Exception:
                    try:
                        obj = ref.get_obj()
                    except Exception:
                        continue
                tn = obj.type.name
                try:
                    c = obj.read()
                except Exception:
                    continue
                if tn == "ParticleSystem":
                    init = c.InitialModule
                    p = {"node": go.m_Name, "duration": round(c.lengthInSec, 2), "loop": bool(c.looping),
                         "lifetime": curve(init.startLifetime), "speed": curve(init.startSpeed),
                         "size": curve(init.startSize), "colour": colour(init.startColor),
                         "max": init.maxNumParticles}
                    try:
                        p["rate"] = curve(c.EmissionModule.rateOverTime)
                        p["bursts"] = [curve(x.countCurve) for x in c.EmissionModule.m_Bursts]
                    except Exception:
                        pass
                    try:
                        p["shape"] = ["sphere", "hemisphere", "cone", "box", "mesh", "cone", "", "", "", "", "circle", "",
                                      "edge"][c.ShapeModule.type] if c.ShapeModule.enabled else "point"
                    except Exception:
                        pass
                    try:
                        if c.UVModule.enabled:
                            p["sheet"] = [c.UVModule.tilesX, c.UVModule.tilesY]
                    except Exception:
                        pass
                    fx["particles"].append(p)
                elif tn == "ParticleSystemRenderer":
                    try:
                        mid = c.m_Materials[0].path_id
                        if fx["particles"]:
                            fx["particles"][-1]["texture"] = mat_tex.get(mid)
                    except Exception:
                        pass
                elif tn == "Animator":
                    try:
                        ctrl = c.m_Controller.read()
                        fx["animations"] += sorted({clip.read().m_Name for clip in ctrl.m_AnimationClips})
                    except Exception:
                        pass
                elif tn == "MonoBehaviour":
                    try:
                        if getattr(c, "m_Sprite", None) and c.m_Sprite.path_id:
                            fx["sprites"].append(c.m_Sprite.read().m_Name)
                    except Exception:
                        pass
                elif tn == "SpriteRenderer":
                    try:
                        fx["sprites"].append(c.m_Sprite.read().m_Name)
                    except Exception:
                        pass
            for ch in node.m_Children:
                stack.append(ch.read())
        fx["sprites"] = sorted(set(fx["sprites"]))
        fx["animations"] = sorted(set(fx["animations"]))
        fx["textures"] = sorted({p["texture"] for p in fx["particles"] if p.get("texture")} | set(fx["sprites"]))
        effects.append(fx)

effects.sort(key=lambda e: e["name"])
json.dump({"effects": effects, "textures": tex_index}, open(os.path.join(out, "effects.json"), "w", encoding="utf-8"),
          indent=1, ensure_ascii=False)
print(len(effects), "effects;", len(tex_index), "textures;",
      sum(len(e["particles"]) for e in effects), "particle systems read")
