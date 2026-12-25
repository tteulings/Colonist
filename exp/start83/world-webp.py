from PIL import Image,ImageFilter,ImageEnhance
import os,numpy as np
S="/home/tijs/colonist-tools/w95/still/";O="/home/tijs/colonist-w97/assets/start3d/"
for k,n,b in (("day","island-world",1.04),("night","island-world-night",1.18)):
    im=Image.open(S+k+".png").convert("RGB").resize((792,552))
    if k=="day": # the glare of the sun on the sea, left of the island, softer
        a=np.asarray(im).astype(float); H,W,_=a.shape; y,x=np.mgrid[0:H,0:W]; e=((x-408)/262)**2+((y-255)/212)**2; out=np.clip((e-1)/.12,0,1)
        lum=a.mean(2); base=np.array([74,152,178.])+ (lum[...,None]-150)*.22; m=(out*np.clip((lum-128)/60,0,1)*.88)[...,None]; a=a*(1-m)+base*m; im=Image.fromarray(np.clip(a,0,255).astype("uint8"))
    im=im.crop((44,0,44+728,508)).resize((396,276),Image.LANCZOS).filter(ImageFilter.UnsharpMask(.8,50,1)); im=ImageEnhance.Brightness(im).enhance(b)
    im.save(O+n+".webp",quality=74,method=6); print(n,os.path.getsize(O+n+".webp"))
