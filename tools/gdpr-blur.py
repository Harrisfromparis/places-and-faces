"""Blur personal data in the 360 photos (people, names, screens, notices).
Boxes are pixel rectangles (x0, y0, x1, y1) in the 2576x1288 panoramas."""
import sys
from PIL import Image, ImageFilter, ImageDraw

BOXES = {
    'first-floor': [(1062, 568, 1175, 750)],          # doctors' name plates
    'reception':   [(2036, 696, 2140, 764),           # back-office screen and person
                    (2470, 682, 2524, 732),           # head behind the desk
                    (2272, 832, 2340, 908),           # desk notice
                    (1885, 684, 1932, 860),           # wall poster
                    (2266, 648, 2306, 686),           # wall notice
                    (2402, 656, 2446, 708)],          # wall notice
    'corridor':    [(1228, 702, 1288, 746),           # desk notice
                    (1334, 704, 1378, 758),           # yellow notice
                    (1192, 604, 1220, 624)],          # papers on the desk
    'in-lift':     [(680, 465, 772, 532),             # lift card with a person's photo
                    (680, 622, 775, 698)],            # lift plate
}

def blur(im, box, pad=6):
    x0, y0, x1, y1 = box
    x0, y0, x1, y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
    region = im.crop((x0, y0, x1, y1))
    w, h = region.size
    small = region.resize((max(1, w // 14), max(1, h // 14)), Image.BILINEAR)
    region = small.resize((w, h), Image.BILINEAR).filter(ImageFilter.GaussianBlur(6))
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=6, fill=255)
    im.paste(region, (x0, y0), mask.filter(ImageFilter.GaussianBlur(2)))

for name, boxes in BOXES.items():
    path = f'{sys.argv[1]}/{name}.jpg'
    im = Image.open(path).convert('RGB')
    for b in boxes:
        blur(im, b)
    im.save(path, quality=88, optimize=True)
    print('blurred', name, len(boxes))
