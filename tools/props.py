# Top-down Unity prop renders -> sticker webps (white die-cut edge + soft drop shadow).
# usage: py -I tools/props.py <SteamArt/raw/reddit/props> public/img/props
import sys, os
from PIL import Image, ImageFilter, ImageChops

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
MAX = 256          # longest side in px (board tiles are ~40 px, x3 dpr x2 tiles)
EDGE = 5           # white border thickness at MAX scale
PAD = 14

for f in sorted(os.listdir(src)):
    if not f.endswith('.png'):
        continue
    im = Image.open(os.path.join(src, f)).convert('RGBA')
    a = im.getchannel('A').point(lambda v: 255 if v > 8 else 0)
    im = im.crop(a.getbbox())
    # rugs (dc_) lie flat: no die-cut edge, barely a shadow; clutter (cl_) gets a thin edge
    flat = f.startswith('dc_')
    edge_px = 0 if flat else (3 if f.startswith('cl_') else EDGE)
    shadow_k = 0.12 if flat else 0.45
    im.thumbnail((MAX, MAX), Image.LANCZOS)
    w, h = im.size
    W, H = w + PAD * 2, h + PAD * 2
    alpha = Image.new('L', (W, H)); alpha.paste(im.getchannel('A'), (PAD, PAD))
    # die-cut outline: dilate alpha
    edge = alpha.filter(ImageFilter.MaxFilter(edge_px * 2 + 1)).filter(ImageFilter.GaussianBlur(0.8)) if edge_px else alpha
    # shadow: offset, blurred
    sh = Image.new('L', (W, H)); sh.paste(edge, (3, 5))
    sh = sh.filter(ImageFilter.GaussianBlur(4)).point(lambda v: int(v * shadow_k))
    canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    canvas.putalpha(sh)
    canvas = Image.composite(Image.new('RGBA', (W, H), (40, 26, 16, 255)), Image.new('RGBA', (W, H), (0, 0, 0, 0)), sh)
    if edge_px:
        white = Image.new('RGBA', (W, H), (255, 251, 240, 255)); white.putalpha(edge)
        canvas.alpha_composite(white)
    body = Image.new('RGBA', (W, H)); body.paste(im, (PAD, PAD))
    canvas.alpha_composite(body)
    name = f[:-4] + '.webp'
    canvas.save(os.path.join(out, name), 'WEBP', quality=86, method=6)
    print(name, canvas.size, 'body', (w, h))
