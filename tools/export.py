import sys, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
def crop(p):
    im = Image.open(os.path.join(src, p)).convert('RGBA')
    return im.crop(im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox())
def full(p, name, h):
    im = crop(p); im.thumbnail((h * 2, h), Image.LANCZOS); im.save(os.path.join(out, name), 'WEBP', quality=84, method=6)
def head(p, name, frac=1.0, dx=0.0, dy=0.0):
    im = crop(p); w, h = im.size; s = int(w * frac)
    x0 = int((w - s) / 2 + dx * w); y0 = int(dy * w)
    sq = Image.new('RGBA', (s, s)); sq.alpha_composite(im.crop((x0, y0, x0 + s, y0 + s)))
    sq = sq.resize((192, 192), Image.LANCZOS); sq.save(os.path.join(out, name), 'WEBP', quality=84, method=6)
def food(p, name):
    im = crop(p); s = max(im.size); sq = Image.new('RGBA', (s, s)); sq.alpha_composite(im, ((s - im.width) // 2, (s - im.height) // 2))
    sq.resize((160, 160), Image.LANCZOS).save(os.path.join(out, name), 'WEBP', quality=86, method=6)
full('reddit/r_scout.png', 'scout.webp', 300)
full('reddit/r_hauler.png', 'hauler.webp', 300)
full('reddit/r_trickster.png', 'trickster.webp', 300)
full('ach/c_idle.png', 'cat.webp', 360)
head('reddit/r_scout.png', 'scout_head.webp', 0.95, 0, 0.0)
head('reddit/r_hauler.png', 'hauler_head.webp', 0.78, 0.02, 0.0)
head('reddit/r_trickster.png', 'trickster_head.webp', 0.8, 0.0, 0.08)
head('ach/c_idle.png', 'cat_head.webp', 1.0, 0, 0.0)
food('reddit/f_cheese.png', 'food_cheese.webp')
food('reddit/f_sausage.png', 'food_sausage.webp')
food('reddit/f_croissant.png', 'food_crumb.webp')
print('ok')
