"""Art of a game: python art.py <id> cover <image> | icon <square image> [<image for round crops>]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).parent
Image.MAX_IMAGE_PIXELS = None


def extend(im, left, top, right, bottom):
    """Grow a picture: its own edges mirrored and blurred."""
    w, h = im.size
    out = Image.new('RGB', (w + left + right, h + top + bottom))
    for x, fx in ((left - w, 1), (left, 0), (left + w, 1)):
        for y, fy in ((top - h, 1), (top, 0), (top + h, 1)):
            t = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if fx else im
            out.paste(t.transpose(Image.Transpose.FLIP_TOP_BOTTOM) if fy else t, (x, y))
    r = max(w, h) // 60
    m = Image.new('L', out.size, 0)
    ImageDraw.Draw(m).rectangle((left + (2 * r if left else 0), top + (2 * r if top else 0), left + w - (2 * r if right else 0), top + h - (2 * r if bottom else 0)), fill=255)
    return Image.composite(out, out.filter(ImageFilter.GaussianBlur(r)), m.filter(ImageFilter.GaussianBlur(r)))


def cover(im, cx=.5, cy=.5, grow=0, up=.5):
    """5:7 crop around cx, cy; grow adds that share of height above (up) and below first."""
    if grow:
        g = round(im.height * grow)
        im = extend(im, 0, round(g * up), 0, g - round(g * up))
    w, h = im.size
    cw, ch = (round(h * 5 / 7), h) if w / h > 5 / 7 else (w, round(w * 7 / 5))
    x, y = round((w - cw) * cx), round((h - ch) * cy)
    return im.crop((x, y, x + cw, y + ch))


def save_cover(id, cov):
    (HERE / 'box-art').mkdir(exist_ok=True)
    cov.convert('RGB').resize((750, 1050), Image.Resampling.LANCZOS).save(HERE / 'box-art' / f'{id}.jpg', quality=88)


def save_icon(id, icon, mask=None):
    """mask: the same icon with its subject inside the middle 80%, for Android's round crop; default: the icon with its edges extended."""
    d = HERE / 'icons' / id
    d.mkdir(parents=True, exist_ok=True)
    big = icon.convert('RGB').resize((1024, 1024), Image.Resampling.LANCZOS)
    m = Image.new('L', (1024, 1024), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, 1023, 1023), 225, fill=255)
    r = big.copy()
    r.putalpha(m)
    for n in (32, 192):
        r.resize((n, n), Image.Resampling.LANCZOS).save(d / f'{n}.png', optimize=True)
    r.resize((512, 512), Image.Resampling.LANCZOS).save(d / '512.webp', quality=90)
    big.resize((180, 180), Image.Resampling.LANCZOS).save(d / '180.png', optimize=True)
    e = mask.convert('RGB') if mask else extend(big.resize((410, 410), Image.Resampling.LANCZOS), 51, 51, 51, 51)
    e.resize((512, 512), Image.Resampling.LANCZOS).save(d / '512-maskable.webp', quality=90)


if __name__ == '__main__':
    id, what, *f = sys.argv[1:]
    ims = [Image.open(x).convert('RGB') for x in f]
    save_cover(id, cover(ims[0])) if what == 'cover' else save_icon(id, *ims)
