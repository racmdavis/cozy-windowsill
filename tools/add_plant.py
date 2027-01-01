#!/usr/bin/env python3
"""Add your own kind of plant to Windowsill. It fits your pictures to the pots, then adds the plant to the app.

  (Pillow first; the README shows how: "Add a kind of plant", step 6)
  python3 tools/add_plant.py --name "cactus" --happy ../happy.png --droopy ../droopy.png --night ../night.png \\
      --winter 30 --summer 14 --tip "Full sun." --tip "Let the soil dry out completely."

Pictures: PNG or WebP of the plant only (no pot), with a see-through background; the stems end at the bottom.
Keep the originals outside this folder: only the three fitted pictures belong in it.
Only --happy is needed: without the other two, the happy picture is used for them (then it can't droop when a soil check is due).
--base X Y   where the stems leave the soil, in the happy picture (when it isn't the middle of the lowest part)
--small      a baby plant (drawn smaller on the swing)
--step       what "is it dry?" means for this plant, e.g. "Dry all the way down: water it."
Nothing is changed if something is wrong. Run it again with exactly the same name to replace that plant.
"""
import argparse, io, json, os, re, sys, tempfile
try:
    from PIL import Image
except ImportError:
    sys.exit('This needs Pillow. The README shows how to get it ("Add a kind of plant", step 6).')

BOX, ROOT, WIDE, TALL, LEAST = (440, 468), (209, 322), 344, 312, 40   # the pots' picture size, and where their soil is
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument('--name', required=True, help='what this kind of plant is called, e.g. "cactus"')
p.add_argument('--happy', required=True); p.add_argument('--droopy'); p.add_argument('--night')
p.add_argument('--winter', type=int, default=10, help='days between soil checks, November to March (1 to 30)')
p.add_argument('--summer', type=int, default=7, help='days between soil checks, April to October (1 to 30)')
p.add_argument('--step', default='As dry as this plant likes it \u2192 water.')
p.add_argument('--tip', action='append', default=[]); p.add_argument('--base', type=int, nargs=2, metavar=('X', 'Y'))
p.add_argument('--small', action='store_true')
for out in (sys.stdout, sys.stderr):      # an older Windows window that can't show a letter shows a ? instead
    if hasattr(out, 'reconfigure'): out.reconfigure(errors='replace')
a = p.parse_args()


def stop(why): sys.exit(f'Nothing was changed: {why}')


label = ' '.join(a.name.split()).lower()
key = re.sub(r'[^a-z0-9]+', '-', label).strip('-')
if len(label) > 24: stop('that name is too long (24 letters at most)')
if not re.fullmatch(r'[a-z][a-z0-9-]{1,30}', key): stop('the name needs at least two plain letters')
if not all(1 <= d <= 30 for d in (a.winter, a.summer)): stop('days are 1 to 30')


def read(path):
    if not os.path.isfile(path): stop(f'there is no picture at {path}')
    try: im = Image.open(path); im.load(); im = im.convert('RGBA')
    except Exception as e: stop(f'{path} can\'t be read as a picture ({type(e).__name__})')
    alpha = im.getchannel('A').point(lambda v: 255 if v > 40 else 0); box = alpha.getbbox()
    if not box: stop(f'{path} is empty')
    if min(box[2] - box[0], box[3] - box[1]) < LEAST: stop(f'the plant in {path} is too small (at least {LEAST} dots each way; about 1000 looks best)')
    if alpha.histogram()[0] < im.width * im.height * .05: stop(f'{path} has no see-through background')
    low = alpha.crop((0, max(box[1], round(box[3] - (box[3] - box[1]) * .04)), im.width, box[3])).getbbox()
    return im, box, ((low[0] + low[2]) // 2, box[3])


happy = read(a.happy)
if a.base:
    if not (0 <= a.base[0] <= happy[0].width and 0 < a.base[1] <= happy[0].height and a.base[1] > happy[1][1]): stop('--base is outside the plant')
    happy = (*happy[:2], tuple(a.base))
size = None; fitted = {}
for mood, path in (('perky', None), ('droopy', a.droopy), ('night', a.night)):
    im, b, (x0, y0) = read(path) if path else happy
    size = size or min(WIDE / (b[2] - b[0]), TALL / (y0 - b[1]))      # one size for all three, so the plant doesn't grow when it droops
    k = size * min(1, 436 / ((b[2] - b[0]) * size), (ROOT[1] - 2) / ((y0 - b[1]) * size), (BOX[1] - 2 - ROOT[1]) / max(1, (b[3] - y0) * size))
    s = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS); x, y = round(ROOT[0] - x0 * k), round(ROOT[1] - y0 * k)
    x += round(max(0, 2 - (x + b[0] * k)) - max(0, x + b[2] * k - (BOX[0] - 2)))                       # every leaf tip stays inside
    c = Image.new('RGBA', BOX, (0, 0, 0, 0)); c.alpha_composite(s, (max(0, x), max(0, y)), (max(0, -x), max(0, -y))); fitted[mood] = c

files = {n: os.path.join(APP, *n.split('/')) for n in ('js/plants.js', 'sw.js')}
try: text = {n: open(f, encoding='utf8').read() for n, f in files.items()}
except OSError as e: stop(f'the app is not where it should be ({e.filename})')
known = set(re.findall(r"^  '?([a-z][a-z0-9-]*)'?: \{$", text['js/plants.js'], re.M)); mark = f'  // added with add_plant.py: {key}\n'
pictures = {m: os.path.join(APP, 'assets', f'plant-{key}-{m}.webp') for m in fitted}
if mark in text['js/plants.js']:      # added before: only the very same name replaces it
    was = json.loads(re.search(re.escape(mark) + r'''  '[^\n]*\n    label: ("(?:[^"\\]|\\.)*"),''', text['js/plants.js'])[1])
    if was != label: stop(f'"{label}" would replace "{was}", because their files would have the same name. Pick another name.')
elif key in known: stop(f'Windowsill already has a "{key}"')
elif any(os.path.exists(f) for f in pictures.values()): stop(f'there are already pictures called plant-{key}. Pick another name.')
q = lambda s: json.dumps(s, ensure_ascii=False).replace('\u2028', ' ').replace('\u2029', ' ')
entry = (f"{mark}  '{key}': {{\n    label: {q(label)}, size: '{'baby' if a.small else 'full'}', art: art('plant-{key}'),\n"
         f"    days: {{ winter: {a.winter}, summer: {a.summer} }}, step: {q(a.step)},\n    tips: [{', '.join(map(q, a.tip))}],\n  }},\n")
plants = re.sub(re.escape(mark) + r"  '[^\n]*\n(?:    [^\n]*\n)+  \},\n", '', text['js/plants.js'])
end = plants.rfind('\n};\n', 0, plants.find('export const DEFAULT_KIND'))
version = re.search(r"^const VERSION = PREFIX \+ 'v(\d+)\.(\d+)\.(\d+)';$", text['sw.js'], re.M)
if end < 0 or not version or "  'js/plants.js',\n" not in text['sw.js']: stop('js/plants.js or sw.js looks different from what this script knows')
plants = plants[:end + 1] + entry + plants[end + 1:]
sw = text['sw.js'].replace(version[0], f"const VERSION = PREFIX + 'v{version[1]}.{version[2]}.{int(version[3]) + 1}';")      # phones then fetch the new version
lines = ''.join(f"  'assets/plant-{key}-{m}.webp',\n" for m in fitted)
if lines not in sw: sw = sw.replace("  'js/plants.js',\n", "  'js/plants.js',\n" + lines)
# everything is made first, next to where it belongs, under names nothing else has; then the files change places. If that fails half-way, the old ones come back.
new, old, made = {}, {}, {}
for mood, c in fitted.items(): b = io.BytesIO(); c.save(b, 'WEBP', quality=88, method=6); new[pictures[mood]] = b.getvalue()
for n, t in (('js/plants.js', plants), ('sw.js', sw)): new[files[n]] = t.encode('utf8')
try:
    for f, data in new.items():
        old[f] = open(f, 'rb').read() if os.path.exists(f) else None
        fd, made[f] = tempfile.mkstemp(prefix='.adding-', dir=os.path.dirname(f))
        with os.fdopen(fd, 'wb') as w: w.write(data)
        os.chmod(made[f], 0o644)
    for f in new: os.replace(made[f], f)
except OSError as e:
    for f, data in old.items():
        try:
            if f in made and os.path.exists(made[f]): os.remove(made[f])
            if data is None and os.path.exists(f): os.remove(f)
            elif data is not None and open(f, 'rb').read() != data:
                with open(f, 'wb') as w: w.write(data)
        except OSError: pass
    stop(f'a file couldn\'t be written ({e})')
print(f'"{label}" is in. Open the app and pick it under Settings > Kind, pot and spot > Change (or in the first setup).')
