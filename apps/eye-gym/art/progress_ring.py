"""Generate complete, device-sized timer images with a permanent outline."""
from pathlib import Path
from math import atan2, hypot, tau
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / 'res' / 'ring'
W, H, CX, CY = 32, 26, 20, 14
STEPS = 60

def build():
    OUT.mkdir(exist_ok=True)
    for step in range(STEPS+1):
        # Draw inside the asset on all sides; keep the same reference circle on
        # a one-bit display where luminance differences can disappear.
        frame = Image.new('RGBA',(W*4,H*4))
        pixels = frame.load()
        for y in range(4*H):
            for x in range(4*W):
                dx,dy = (x+.5)/4-CX,(y+.5)/4-CY
                r = hypot(dx,dy)
                if r > 9: continue
                active = (atan2(dx,-dy)%tau)/tau < step/STEPS
                if r >= 7.4 or (active and r >= 5.1):
                    pixels[x,y] = (48,112,66,255) if active else (33,78,46,255)
        # Box-filter coverage keeps the exterior transparent and the rim legible.
        frame.resize((W,H),Image.Resampling.BOX).save(OUT / f'p{step}.png')

if __name__ == '__main__': build()
