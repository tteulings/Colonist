from PIL import Image,ImageFilter
import os
S="/tmp/claude-1000/s/981030981086/scratchpad/w83/raw/";O="/home/tijs/colonist-w83/exp/start83/img/";os.makedirs(O,exist_ok=True)
for suf in ("","-night"):
    t=0
    for k in "island fog double seafarers lake isthmus shape randsea".split():
        im=Image.open(S+k+suf+".png").convert("RGB").crop({"isthmus":(48,56,744,541),"shape":(8,40,744,552)}.get(k,(0,0,792,552))).resize((396,276),Image.LANCZOS).filter(ImageFilter.UnsharpMask(.8,50,1))
        im.save(O+k+suf+".webp",quality=74,method=6);z=os.path.getsize(O+k+suf+".webp");t+=z;print(k+suf,z)
    print("total",suf,t)
