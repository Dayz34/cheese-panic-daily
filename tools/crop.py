import sys
from PIL import Image
# crop.py out.png in1.png in2.png ... : side-by-side alpha-cropped preview on grey
ims=[]
for p in sys.argv[2:]:
    im=Image.open(p).convert('RGBA'); bb=im.getchannel('A').point(lambda a:255 if a>8 else 0).getbbox()
    im=im.crop(bb); im.thumbnail((240,240)); ims.append(im)
W=sum(i.width+10 for i in ims); H=max(i.height for i in ims)
o=Image.new('RGBA',(W,H),(128,128,128,255)); x=0
for i in ims: o.alpha_composite(i,(x,H-i.height)); x+=i.width+10
o.save(sys.argv[1])
