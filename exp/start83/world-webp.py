# the stills of world-still.cjs as the pictures on the map cards: python3 exp/start83/world-webp.py STILLDIR [id:yaw ...]
# (island-world.webp was made by hand in w97 with its own crop and stays as it is)
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import os, sys, json, numpy as np
S = sys.argv[1]; O = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../assets/start3d/")
for job in sys.argv[2:] or ["seafarers:0.2", "randsea:0.2"]:
    id, yaw = job.split(":"); land = json.load(open(f"{S}/{id}-land.json"))
    for suf, light in (("", 1.04), ("-night", 1.18)):
        im = Image.open(f"{S}/{id}-{yaw}{suf}.png").convert("RGB").resize((792, 552))
        if not suf:  # the glare of the sun on the open sea, softer; nothing on or near an island changes
            m = Image.new("L", im.size, 255); d = ImageDraw.Draw(m)
            for h in land: d.polygon([(x * 2, y * 2) for x, y in h], fill=0)
            open_ = np.asarray(m.filter(ImageFilter.GaussianBlur(7))).astype(float) / 255
            a = np.asarray(im).astype(float); lum = a.mean(2); base = np.array([74, 152, 178.]) + (lum[..., None] - 150) * .22
            k = (open_ * np.clip((lum - 128) / 60, 0, 1) * .88)[..., None]; im = Image.fromarray(np.clip(a * (1 - k) + base * k, 0, 255).astype("uint8"))
        im = ImageEnhance.Brightness(im.resize((396, 276), Image.LANCZOS).filter(ImageFilter.UnsharpMask(.8, 50, 1))).enhance(light)
        for q in range(74, 40, -4):
            im.save(f"{O}{id}-world{suf}.webp", quality=q, method=6); z = os.path.getsize(f"{O}{id}-world{suf}.webp")
            if z < 20000: break
        print(id + suf, "quality", q, z)
