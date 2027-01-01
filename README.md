# Windowsill

A gentle daily check-in for you and your plants, on a cozy windowsill on your phone. Hang how you feel in the window, tap your mug for each cup, and see which plant needs a soil check: it droops a little. A small familiar keeps you company.

No account, no ads, no streaks. What you enter stays on your phone.

![Three phone screens: a finished windowsill, choosing a plant, and choosing its pot and spot](docs/windowsill.jpg)

## Get it on your phone

**iPhone** (in Safari)

1. Open **[Windowsill](https://racmdavis.github.io/cozy-windowsill/)**.
2. Tap Share (it may be under the ··· button), then **Add to Home Screen**, then **Add**.
3. Open Windowsill from its new icon. The setup starts by itself.

Do this before you choose anything: on an iPhone, Safari and the Home Screen app keep separate data, and Safari [may clear](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) what a page saved after a week without a visit.

**Android** (in Chrome)

1. Open **[Windowsill](https://racmdavis.github.io/cozy-windowsill/)**.
2. Tap the ⋮ menu, then **Add to Home screen**, then **Install**.
3. Open Windowsill from its new icon.

After the first time, it also works without internet.

## Make it yours

A short setup asks what you'd like. Skip any of it; everything can be changed later.

| You choose | From |
|---|---|
| What to track | mood, water, plants, or any mix |
| Your familiar | 8 familiars, and any name you like |
| Your mug | 12 mugs |
| Your plants | up to 3 of 14 kinds: a name (optional), how often to check the soil, one of 12 pots, and a spot on the sill or the swing |
| Your city (optional) | any town: the window then follows its real sunrise, sunset and weather, down to how cloudy it is |

**Changed your mind, or got a new plant?** Tap the gear for Settings. There are switches for mood, cups and each extra plant, **Change** buttons for your familiar, your mug and every plant, and colors for the tape on the notes. A shortcut for looks only: press and hold the mug, a pot or your familiar to swap it.

**When to check the soil.** Each kind starts with a recommended number of days for winter (November to March; south of the equator, April to October) and for summer. Pick any other number from 1 to 30 and it counts all year; in Settings, winter and summer can each have their own. The days come from plant guides and garden centers, linked in each plant's tips (where the guides give no clear number, the tips call it an estimate). They are a time to *look*, not a rule: each plant's note says how dry the soil should be before you water, like the top half for a pothos. The reminder is the plant drooping and a small note in the app; there are no phone notifications.

## Your data

- What you enter is saved on your phone and isn't sent anywhere. There is no server and no account.
- If you choose a city, its name and its place on the map go to [Open-Meteo](https://open-meteo.com/), a free weather service. Nothing else does.
- Save a backup now and then: Settings → **Save backup file**. Deleting the app deletes what's in it. Anyone who has the backup file can read it.
- **New phone?** Put Windowsill on the Home Screen first and open it there. In the setup tap **Used Windowsill before?**, then **Restore from file**, choose your backup, check what it shows, and tap **Replace**.

## Add a kind of plant that isn't there

This part needs a computer, about half an hour, and a free GitHub account. You make your own copy of Windowsill with its own address. **Your copy is public:** anyone can see the pictures, names and tips you add, and the name you use on GitHub.

1. **Copy it.** Sign in to GitHub, press **Fork** at the top of this page, then **Create fork**.
2. **Give your copy an address.** In your copy: **Settings → Pages**. Under **Deploy from a branch** choose `main` and `/ (root)`, then **Save**. A few minutes later that page shows your address: `https://<your GitHub name>.github.io/<your copy's name>/`.
3. **Install two programs:** [GitHub Desktop](https://desktop.github.com/) and [Python 3](https://www.python.org/downloads/). (On Linux, use `git clone` instead of GitHub Desktop.)
4. **Get your copy onto the computer.** In GitHub Desktop sign in, choose **File → Clone repository**, and pick your copy.
5. **Make a picture** of the plant: a PNG with a see-through background, without its pot, the stems ending at the bottom. (A photo works: many photo apps can remove the background; then cut the pot away.) Call it `happy.png` and put it *next to* the copy's folder, not inside it, so the original isn't published. A droopy and a night picture are nice to have (without a droopy one it can't droop; the small note still comes up).
6. **Add the plant.** In GitHub Desktop choose **Repository → Open in Terminal** (Windows: **Open in Command Prompt**). On a Mac or Linux, run these one by one, with your plant's name, days between soil checks, how dry it likes to be before you water (`--step`), and a tip:

   ```
   python3 -m venv .venv
   .venv/bin/pip install pillow
   .venv/bin/python tools/add_plant.py --happy "../happy.png" --name "cactus" --winter 30 --summer 14 --step "Dry all the way down: water it." --tip "Full sun."
   ```

   On Windows:

   ```
   py -m venv .venv
   .venv\Scripts\pip install pillow
   .venv\Scripts\python tools\add_plant.py --happy "..\happy.png" --name "cactus" --winter 30 --summer 14 --step "Dry all the way down: water it." --tip "Full sun."
   ```

   It fits the picture to the pots and adds the plant. If something is wrong it says what, and changes nothing. Add `--help` for the rest: droopy and night pictures, more tips, baby plants.
7. **Put it online.** GitHub Desktop now lists five changed files: three pictures, `js/plants.js` and `sw.js`. Type a few words under **Summary**, press **Commit to main**, then **Push origin**.
8. **Open your own address** from step 2 on your phone a few minutes later and add it to the Home Screen. Your plant is in the list. Entries from the first address don't move by themselves: save a backup there and restore it in yours.

Keep one Windowsill per GitHub name: two copies under the same `github.io` address would share what they save.

Other mugs, pots or familiars: their pictures are in `assets/`, and `js/skins.js` lists them.

## For people who code

Plain HTML, CSS and JavaScript. No build step, nothing to install: run `python3 -m http.server --bind 127.0.0.1 8000`, then open `http://localhost:8000`.

| File | What's in it |
|---|---|
| `js/plants.js` | every kind of plant: pictures, days, tips |
| `js/skins.js` | mugs, pots and familiars |
| `js/setup.js` | the first setup and the **Change** notes |
| `js/store.js` | saving, backups and the rules for the data |
| `js/weather.js`, `js/moon.js`, `js/clouds.js` | the city's sky, tonight's moon, and the clouds that sail past |
| `js/main.js` | everything on the screen |
| `sw.js` | working offline. Raise `VERSION` with every change, or phones may mix old and new files (`add_plant.py` does it for you) |

## Thanks

- Weather by [Open-Meteo](https://open-meteo.com/) (free for non-commercial use, data CC BY 4.0); places by [GeoNames](https://www.geonames.org/).
- The moon is drawn from [NASA's moon map](https://science.nasa.gov/svs/cgi-moon-kit) (NASA's Scientific Visualization Studio), lit the way the real one is tonight.
- Plant care from [NC State Extension](https://plants.ces.ncsu.edu/) and the guides linked in each plant's tips. Not advice for pets: check whether a plant is safe for yours.
- The other pictures were made with AI image generation.

License: [MIT](LICENSE), for the code and the pictures made for Windowsill. The moon map is NASA's, which [generally isn't under copyright](https://www.nasa.gov/nasa-brand-center/images-and-media/).
