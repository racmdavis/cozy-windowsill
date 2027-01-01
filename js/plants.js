// Every kind of plant Windowsill knows: its pictures, how often to check the soil, its tips and where they come from.
//
// TO ADD YOUR OWN PLANT (tools/add_plant.py does these three steps for you)
// 1. Three pictures of the plant only (no pot), 440 x 468 px, see-through background, saved as .webp in assets/:
//    perky (happy), droopy (its soil check is due) and night (resting). The stems meet at about x 209, y 322: that's
//    where the pot's soil is, so any pot fits under any plant.
// 2. One entry below. Copy one that's close and change it.
// 3. Add the three pictures to the PRECACHE list in sw.js (so they work offline) and raise VERSION there.
// Nothing else in the app spells out a kind of plant.
//
// size: 'full', or 'baby' (drawn smaller on the swing). low: its leaves stay in the lower part of the picture.
// days: how often to check the soil, in Nov-Mar / Apr-Oct (the other way round south of the equator); everyone can change theirs in Settings. They lie within the watering advice on
// the pages in daysFrom (read in December 2026). A check isn't a drink: water only when the soil is as dry as this plant likes it.
// step: what "is it dry?" means for this plant, and stepFrom: the page that says so (says: other words than "When to water"). artIn: other pictures for one special pot.
// estimate: true (both numbers) or 'winter' where the guides differ or give no number; the tips say so.

const art = (file) => ({ perky: `assets/${file}-perky.webp`, droopy: `assets/${file}-droopy.webp`, night: `assets/${file}-night.webp` });
const NC = (page) => ({ name: 'NC State Extension', url: `https://plants.ces.ncsu.edu/plants/${page}/` });
const STEP = 'Top 2 cm dry → water; empty the saucer after 15 min.';
const HALF = 'Top half dry → water; empty the saucer after 15 min.', DEEP = 'Top 5 cm dry → water; empty the saucer after 15 min.';
const COMMON = 'The 2 cm and 15 min steps are common practice.';
const COMMON_DRY = 'The 15 min step is common practice.';
const from = (name, url) => ({ name, url });
const COSTA = from('Costa Farms', 'https://help.costafarms.com/en/knowledge/how-much-water-do-i-give-my-plant');
const PETS = 'Poisonous if eaten; a problem for cats and dogs.';

export const PLANT_KINDS = {
  'prayer-plant': {
    label: 'prayer plant', size: 'full',
    art: { perky: 'assets/plant-prayer-plant-perky.webp', droopy: 'assets/plant-prayer-plant-droopy.webp', night: 'assets/plant-prayer-plant-night.webp' },
    artIn: { frog: { perky: 'assets/plant-prayer-plant-in-frog-perky.webp', droopy: 'assets/plant-prayer-plant-in-frog-droopy.webp', night: 'assets/plant-prayer-plant-night.webp' } },   // the frog pot's rim is painted into these
    days: { winter: 7, summer: 5 }, estimate: true, step: STEP,
    tips: ['Bright, indirect light; no direct sun.', 'Away from cold glass and drafts.', 'Humid air: a wet pebble tray helps.',
      'Evenly moist in summer, drier in winter.', 'Too much fluoride burns the leaves; try distilled or rain water*.', 'Folding up at night is normal.'],
    source: NC('maranta-leuconeura'), note: '*The water tip and the 2 cm and 15 min steps are common practice.',
    daysFrom: [from('Bloomscape', 'https://bloomscape.com/plant-care-guide/prayer-plant/'), from('Almanac', 'https://www.almanac.com/plant/prayer-plant-care-how-grow-healthy-happy-maranta')],
  },
  'spider-plant': {
    label: 'spider plant', size: 'full', low: true, art: art('plant-spider-plant'),
    days: { winter: 14, summer: 7 }, step: STEP,
    tips: ['Medium light; no direct sun.', 'Likes moist soil, but forgives a dry spell.', 'Water less in winter.',
      'Skip tap water: it can brown the leaf tips.', 'Medium humidity; a wet pebble tray helps.'],
    source: NC('chlorophytum-comosum'), note: COMMON,
    daysFrom: [from('SDSU Extension', 'https://extension.sdstate.edu/spider-plants-houseplant-how'), from('Joy Us Garden', 'https://www.joyusgarden.com/spider-plants-easy-care-durable-can/')],
  },
  'baby-spider-plant': {
    label: 'baby spider plant', size: 'baby', art: art('plant-baby-spider-plant'),
    days: { winter: 3, summer: 2 }, estimate: true, step: 'Top just dry → water; empty the saucer after 15 min.', stepFrom: { ...from('UConn Home & Garden', 'https://homegarden.cahnr.uconn.edu/2026/02/01/spider/'), says: 'Don\'t let a young one dry out' },
    tips: ['Medium light; no direct sun.', 'Newly potted: keep the soil lightly moist, not soggy.', 'Skip tap water: it can brown the leaf tips.',
      'Medium humidity; a wet pebble tray helps.', 'New leaves in the middle mean it\'s settling in*.'],
    source: NC('chlorophytum-comosum'), note: '*This, "top just dry" and the 15 min step are common practice.',
  },
  'peace-lily': {
    label: 'peace lily', size: 'full', art: art('plant-peace-lily'),
    days: { winter: 7, summer: 5 }, estimate: true, step: STEP,
    tips: ['Partial to deep shade; no direct sun.', 'Moist, not soggy; let it dry between waterings.', 'Warm spot: cold drafts slow it down.',
      'Brown tips: too much sun, too dry, or dry air.', 'Poisonous if a lot is eaten; a problem for cats and dogs.'],
    source: NC('spathiphyllum'), note: COMMON,
    daysFrom: [from('Costa Farms', 'https://help.costafarms.com/en/knowledge/how-much-water-do-i-give-my-plant'), from('Bloomscape', 'https://bloomscape.com/plant-care-guide/peace-lily/')],
  },
  pothos: {
    label: 'pothos', size: 'full', art: art('plant-pothos'),
    days: { winter: 14, summer: 7 }, step: HALF, stepFrom: COSTA,
    tips: ['Bright, indirect light; copes with low light.', 'Let the soil dry out between waterings.', 'Too much water: root rot and dark leaf edges.',
      'A wet pebble tray adds humidity.', PETS],
    source: NC('epipremnum-aureum'), note: COMMON_DRY,
    daysFrom: [from('Hortology', 'https://hortology.co.uk/blogs/office-planting-maintenance-care-guides/epipremnum-pothos-maintenance-care-checklist')],
  },
  'snake-plant': {
    label: 'snake plant', size: 'full', art: art('plant-snake-plant'),
    days: { winter: 30, summer: 14 }, step: 'Soil dry → water; empty the saucer after 15 min.',
    tips: ['A few hours of sun, or very low light.', 'Spring to autumn: let the soil dry between waterings.', 'Winter: water only every one to two months.',
      'Don\'t overwater: the roots will rot.', 'Fine with dry air and cool rooms (about 50 °F, 10 °C).', PETS],
    source: NC('dracaena-trifasciata'), note: COMMON_DRY,
    daysFrom: [from('Patch', 'https://www.patchplants.com/pages/plant-care/how-to-look-after-your-snake-plant/'), from('NC State Extension', 'https://plants.ces.ncsu.edu/plants/dracaena-trifasciata/')],
  },
  monstera: {
    label: 'monstera', size: 'full', art: art('plant-monstera'),
    days: { winter: 10, summer: 7 }, step: 'Top third dry → water well; empty the saucer after 15 min.',
    tips: ['Medium light; no direct sun.', 'Water well, then let the top quarter to third dry.', 'Humid air: a wet pebble tray helps.',
      'Warm room, 60 to 85 °F (16 to 29 °C).', 'Poisonous if a lot is eaten; a problem for cats, dogs and horses. The sap can irritate skin.'],
    source: NC('monstera-deliciosa'), note: COMMON_DRY,
    daysFrom: [from('University of Minnesota Extension', 'https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/propagating-monstera-deliciosa'), from('Real Homes', 'https://www.realhomes.com/advice/how-often-to-water-monstera')],
  },
  aloe: {
    label: 'aloe', size: 'full', art: art('plant-aloe'),
    days: { winter: 30, summer: 14 }, step: 'Dry all the way down → water; empty the saucer after 15 min.',
    tips: ['Full sun to partial shade.', 'Let the soil dry out completely between waterings.', 'Water less often in winter.',
      'Too much water rots the roots.', 'Fast-draining soil, and a pot with drainage holes.', PETS],
    source: NC('aloe-vera'), note: COMMON_DRY,
    daysFrom: [from('Almanac', 'https://www.almanac.com/plant/aloe-vera'), from('Illinois Extension', 'https://extension.illinois.edu/news-releases/did-you-forget-water-your-plants-try-low-maintenance-succulents')],
  },
  'inch-plant': {
    label: 'inch plant', size: 'full', art: art('plant-inch-plant'),
    days: { winter: 14, summer: 7 }, step: DEEP, stepFrom: from('Gardeners\' World', 'https://www.gardenersworld.com/house-plants/tradescantia/'),
    tips: ['Also called wandering dude.', 'Filtered sun; low light fades its colors.', 'Let the soil dry out between waterings; water less in winter.',
      'Soggy soil: the roots and stems rot.', 'Happy in normal room air, 65 to 75 °F (18 to 24 °C).', 'Poisonous if eaten; a problem for cats, dogs and children. The sap can irritate skin.'],
    source: NC('tradescantia-zebrina'), note: COMMON_DRY,
    daysFrom: [from('UC Master Gardeners', 'https://ucanr.edu/blog/under-solano-sun/article/tradescantia-vs-calthea'), from('Fine Gardening', 'https://www.finegardening.com/?p=173854')],
  },
  'money-tree': {
    label: 'money tree', size: 'full', art: art('plant-money-tree'),
    days: { winter: 10, summer: 7 }, step: STEP,
    tips: ['Indirect light; strong sun scorches the leaves.', 'Moist soil that drains well; standing water rots the roots.', 'Dropping leaves: the soil may be too dry.',
      'Likes humid air; dry air can turn the leaves yellow.', 'Warm room, 65 to 75 °F (18 to 24 °C).', 'Can make cats sick if eaten; the seeds aren\'t safe to eat.'],
    source: NC('pachira-aquatica'), note: COMMON,
    daysFrom: [from('Costa Farms', 'https://help.costafarms.com/en/knowledge/caring-for-a-money-tree/pachira-aquatica'), from('Ask Extension', 'https://ask.extension.org/kb/faq.php?id=855876')],
  },
  anthurium: {
    label: 'anthurium', size: 'full', art: art('plant-anthurium'),
    days: { winter: 7, summer: 5 }, estimate: true, step: 'Top inch (2.5 cm) dry → water; empty the saucer after 15 min.',
    tips: ['Bright, indirect light; direct sun can scorch the leaves.', 'Too much water rots the roots.', 'Warm and humid: 65 to 80 °F (18 to 27 °C).', 'Away from cold drafts and sudden cold.',
      'Poisonous if eaten; a problem for cats, dogs and children. The sap can irritate skin and eyes.'],
    source: NC('anthurium-andraeanum'), note: COMMON_DRY,
    daysFrom: [from('Thompson & Morgan', 'https://blog.thompson-morgan.com/anthurium-plant-care-guide'), from('The Sill', 'https://www.thesill.com/blogs/plants-101/how-to-care-for-anthuriums')],
  },
  peperomia: {
    label: 'peperomia', size: 'full', art: art('plant-peperomia'),
    days: { winter: 14, summer: 7 }, estimate: 'winter', step: DEEP, stepFrom: from('Lively Root', 'https://www.livelyroot.com/blogs/plant-care/baby-rubber-plant-care'),
    tips: ['Bright, indirect light; copes with low light. No direct sun.', 'Many kinds store water in their thick leaves: don\'t overwater.', 'Yellow or curling leaves: too much water.',
      'Away from cold drafts.', 'Fine in normal room air, unless it\'s very dry.'],
    source: NC('peperomia'), note: COMMON_DRY,
    daysFrom: [from('The Sill', 'https://www.thesill.com/blogs/plants-101/how-to-care-for-a-peperomia')],
  },
  'chinese-evergreen': {
    label: 'Chinese evergreen', size: 'full', art: art('plant-chinese-evergreen'),
    days: { winter: 10, summer: 7 }, step: HALF, stepFrom: COSTA,
    tips: ['Soft, indirect light; good for low-light corners.', 'Let it dry between waterings; water less in winter.', 'Too much water rots the roots.',
      'Warm room, 70 to 80 °F (21 to 27 °C).', 'Very dry or drafty air can brown the leaves.', 'Poisonous if eaten; a problem for cats, dogs and horses. The sap can irritate skin.'],
    source: NC('aglaonema'), note: COMMON_DRY,
    daysFrom: [from('Hortology', 'https://hortology.co.uk/blogs/office-planting-maintenance-care-guides/aglaonema-chinese-evergreen-maintenance-care-checklist')],
  },
  ficus: {
    label: 'ficus', size: 'full', art: art('plant-ficus'),
    days: { winter: 14, summer: 7 }, step: STEP,
    tips: ['The tips are for the rubber plant, the best-known house ficus*.', 'Bright, indirect light; no hot afternoon sun.', 'Water regularly, but not too much; much less from fall to late winter.',
      'Too much water or a cold draft: it drops leaves.', 'Likes to stay in one spot.', 'A problem for cats, dogs and horses.'],
    source: NC('ficus-elastica'), note: '*This and the 2 cm and 15 min steps are common practice.',
    daysFrom: [from('Greenery Unlimited', 'https://greeneryunlimited.co/pages/ficus-elastica-ruby-care'), from('The Sill', 'https://www.thesill.com/blogs/plants-101/how-to-care-for-rubber-tree-ficus-elastica')],
  },
};

export const DEFAULT_KIND = 'prayer-plant';
export function plantKind(id) { return PLANT_KINDS[id] || PLANT_KINDS[DEFAULT_KIND]; }
