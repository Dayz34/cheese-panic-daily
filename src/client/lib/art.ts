import type { MouseClass, Theme } from '../../shared/game';

export type Sprites = {
  cat: HTMLImageElement;
  heads: Record<MouseClass, HTMLImageElement>;
  food: Partial<Record<'crumb' | 'sausage' | 'cheese', HTMLImageElement>>;
  props: Record<string, HTMLImageElement>;
};

/** Top-down renders of the game's own props (Unity, public/img/props), picked by footprint. */
export type ThemeProps = {
  sq: string[];
  long: string[];
  one: string[];
  knock: string;
  launch?: string;
  /** flat things on the floor, under everything */
  rugs: string[];
  /** small odds and ends left by the walls */
  clutter: string[];
};

export const THEME_PROPS: Record<Theme, ThemeProps> = {
  house: { sq: ['h_dining', 'h_bed'], long: ['h_couch', 'h_stove', 'h_couch2', 'h_sink', 'h_bed1'], one: ['h_armchair'], knock: 'h_vase', launch: 'h_toaster', rugs: ['dc_rug_str', 'dc_rug_ova'], clutter: ['cl_books', 'cl_slippers'] },
  factory: { sq: ['f_pallet', 'f_pallet2'], long: ['f_bench', 'f_barrels'], one: ['f_pallet2', 'f_pallet'], knock: 'f_can', rugs: [], clutter: ['cl_planks', 'cl_wrench', 'cl_hammer'] },
  dungeon: { sq: ['d_crates', 'd_boxes', 'd_bed'], long: ['d_table', 'd_barrels', 'd_chest'], one: ['d_chest', 'd_crates'], knock: 'd_bottle', rugs: [], clutter: ['cl_bone'] },
  bakery: { sq: ['b_table', 'b_oven'], long: ['b_case', 'b_counter', 'b_closet'], one: ['b_flour'], knock: 'b_stand', launch: 'h_toaster', rugs: ['dc_rug_bake'], clutter: ['cl_roller'] },
  bathroom: { sq: ['w_bath', 'w_cabinet'], long: ['w_bath', 'w_cabinet'], one: ['w_toilet', 'w_plant', 'w_towels'], knock: 'w_cup', rugs: ['dc_mat', 'dc_rug_ovb'], clutter: ['cl_ducky', 'cl_slippers', 'cl_roll'] },
  market: { sq: ['m_fruit', 'm_register'], long: ['m_shelfa', 'm_freezer', 'm_shelfb'], one: ['m_bread', 'm_cart', 'm_fruit'], knock: 'm_basket', rugs: [], clutter: [] },
  picnic: { sq: ['p_blanket_r', 'p_blanket_b'], long: ['p_cooler', 'p_basket', 'p_radio'], one: ['p_basket', 'p_cooler'], knock: 'p_tea', rugs: ['dc_blanket'], clutter: ['cl_frisbee'] },
  christmas: { sq: ['x_tree', 'x_chair'], long: ['x_chair', 'x_presents'], one: ['x_presents', 'x_ginger'], knock: 'x_cocoa', launch: 'x_jack', rugs: ['dc_carpet', 'dc_rug_str'], clutter: ['cl_cane', 'cl_mistletoe'] },
  diner: { sq: ['r_round', 'r_stove', 'r_fridge'], long: ['r_table', 'r_sink', 'r_crates'], one: ['r_fridge'], knock: 'r_pot', rugs: [], clutter: ['cl_plate', 'cl_bowl'] },
};

const propCache = new Map<Theme, Promise<Record<string, HTMLImageElement>>>();

export function loadProps(theme: Theme): Promise<Record<string, HTMLImageElement>> {
  let p = propCache.get(theme);
  if (!p) {
    const t = THEME_PROPS[theme];
    const names = [...new Set([...t.sq, ...t.long, ...t.one, ...t.rugs, ...t.clutter, 'cl_bell', t.knock, ...(t.launch ? [t.launch] : [])])];
    p = Promise.all(names.map((n) => load(`/img/props/${n}.webp`).then((img) => [n, img] as const))).then((list) => {
      const out: Record<string, HTMLImageElement> = {};
      for (const [n, img] of list) if (img) out[n] = img;
      return out;
    });
    propCache.set(theme, p);
  }
  return p;
}

function load(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

const spriteCache = new Map<Theme, Promise<Sprites>>();

export function loadSprites(theme: Theme): Promise<Sprites> {
  const hit = spriteCache.get(theme);
  if (hit) return hit;
  const p = (async () => {
    const [props, cat, scout, hauler, trickster, crumb, sausage, cheese] = await Promise.all([
      loadProps(theme),
      load('/img/cat_head.webp'),
      load('/img/scout_head.webp'),
      load('/img/hauler_head.webp'),
      load('/img/trickster_head.webp'),
      load('/img/food_crumb.webp'),
      load('/img/food_sausage.webp'),
      load('/img/food_cheese.webp'),
    ]);
    const blank = new Image();
    const food: Sprites['food'] = {};
    if (crumb) food.crumb = crumb;
    if (sausage) food.sausage = sausage;
    if (cheese) food.cheese = cheese;
    return {
      cat: cat ?? blank,
      heads: { scout: scout ?? blank, hauler: hauler ?? blank, trickster: trickster ?? blank },
      food,
      props,
    };
  })();
  spriteCache.set(theme, p);
  return p;
}

export const CLASS_INFO: Record<MouseClass, { name: string; power: string; img: string; head: string }> = {
  scout: {
    name: 'Scout',
    power: 'Two dashes: leap 2 tiles in one move.',
    img: '/img/scout.webp',
    head: '/img/scout_head.webp',
  },
  hauler: {
    name: 'Hauler',
    power: 'Heavy cheese never slows you down.',
    img: '/img/hauler.webp',
    head: '/img/hauler_head.webp',
  },
  trickster: {
    name: 'Trickster',
    power: 'Two pebbles: toss one to lure the cat away.',
    img: '/img/trickster.webp',
    head: '/img/trickster_head.webp',
  },
};

export { THEME_NAME } from '../../shared/game';

export const FOOD_EMOJI = { crumb: '🥐', sausage: '🌭', cheese: '🧀', golden: '👑' } as const;
