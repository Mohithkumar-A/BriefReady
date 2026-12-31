export interface SketchTrait {
  id: string;
  label: string;
}

export interface LayoutSketch {
  id: string;
  name: string;
  variant: "editorial" | "showcase" | "conversion" | "booking" | "catalogue" | "story";
  summary: string;
  altDescription: string;
  traits: SketchTrait[];
}

export const LAYOUT_SKETCHES: LayoutSketch[] = [
  {
    id: "editorial",
    name: "Calm and simple",
    variant: "editorial",
    summary: "Starts with words, one column, and plenty of open space.",
    altDescription:
      "A narrow top bar with the name and three links. Below it, a large heading in the middle, one short paragraph and one button. Then two quiet sections of text with lots of space, and one wide picture.",
    traits: [
      { id: "ed_whitespace", label: "Lots of open space" },
      { id: "ed_text_hero", label: "Big words at the top, no photo" },
      { id: "ed_single_col", label: "One column to read down" },
      { id: "ed_quiet_cta", label: "Only one small button" },
    ],
  },
  {
    id: "showcase",
    name: "Pictures first",
    variant: "showcase",
    summary: "Starts with one big picture, then a grid of your work.",
    altDescription:
      "A wide picture fills the top, with a short title on it. Below it are three pictures side by side, each with a very short caption.",
    traits: [
      { id: "sh_full_hero", label: "One big picture at the top" },
      { id: "sh_grid", label: "A grid of pictures" },
      { id: "sh_compact_text", label: "Short captions, not much text" },
      { id: "sh_gallery_feel", label: "Pictures come before the text" },
    ],
  },
  {
    id: "conversion",
    name: "Straight to the offer",
    variant: "conversion",
    summary: "Shows what you offer, the prices, and a quick way to book or call.",
    altDescription:
      "The top is split: a promise on the left and a short form on the right. Below it are three blocks with services and prices, then a bar at the bottom for calling or booking on a phone.",
    traits: [
      { id: "cv_split_hero", label: "A form right at the top" },
      { id: "cv_price_blocks", label: "Prices shown side by side" },
      { id: "cv_mobile_cta", label: "A button that stays in view on phones" },
      { id: "cv_dense_scan", label: "More on the screen at once" },
    ],
  },
  {
    id: "booking",
    name: "Book a time",
    variant: "booking",
    summary: "A calendar comes first, so visitors can pick a day and time.",
    altDescription:
      "A short title on the left says what can be booked. On the right is a month calendar with one day chosen, and below it a row of times and one button to book.",
    traits: [
      { id: "bk_calendar", label: "A calendar at the top" },
      { id: "bk_times", label: "Free times to tap" },
      { id: "bk_one_action", label: "One clear button to book" },
    ],
  },
  {
    id: "catalogue",
    name: "Browse and pick",
    variant: "catalogue",
    summary: "A neat grid of items with prices, and a way to filter them.",
    altDescription:
      "A search bar and a row of filters at the top. Below them are two rows of four items, each with a picture, a name and a price.",
    traits: [
      { id: "ct_grid", label: "Many items on one screen" },
      { id: "ct_prices", label: "Prices under every picture" },
      { id: "ct_filters", label: "Filters and search at the top" },
    ],
  },
  {
    id: "story",
    name: "One long story",
    variant: "story",
    summary: "One page to scroll, with pictures and words taking turns.",
    altDescription:
      "A single page. The first part has a picture on the left and words on the right. The next part has words on the left and a picture on the right, and so on, joined by a thin line.",
    traits: [
      { id: "st_scroll", label: "Everything on one page" },
      { id: "st_turns", label: "Pictures and words taking turns" },
      { id: "st_pace", label: "One thing at a time" },
    ],
  },
];

interface ProjectType {
  /** Completes "chosen for ..." */
  label: string;
  words: RegExp;
  sketches: [string, string, string];
}

/** The first type whose words appear decides, so the narrower ones come first. */
const PROJECT_TYPES: ProjectType[] = [
  {
    label: "a restaurant or cafe",
    words: /\b(?:restaurants?|caf[eé]s?|bakery|bakeries|menu|catering|food\s+truck)\b/i,
    sketches: ["showcase", "catalogue", "booking"],
  },
  {
    label: "a clinic",
    words: /\b(?:clinics?|dental|dentists?|doctors?|hospitals?|patients?|physio\w*)\b/i,
    sketches: ["booking", "conversion", "editorial"],
  },
  {
    label: "an online shop",
    words: /\b(?:e-?commerce|online\s+(?:store|shop)|web\s?shop|sell(?:ing)?\s+(?:\w+\s+){0,3}online|product\s+catalog(?:ue)?|shopping\s+cart|checkout)\b/i,
    sketches: ["catalogue", "showcase", "conversion"],
  },
  {
    label: "a portfolio",
    words: /\b(?:portfolio|photograph(?:er|y)|architects?|illustrators?|artists?|designers?\s+website)\b/i,
    sketches: ["showcase", "story", "editorial"],
  },
  {
    label: "a product or app",
    words: /\b(?:saas|software|startup|start-up|web\s+app|mobile\s+app|landing\s+page|platform)\b/i,
    sketches: ["conversion", "story", "editorial"],
  },
  {
    label: "bookings",
    words: /\b(?:book(?:ing)?s?|appointments?|reservations?|salon|spa|gym|yoga|classes|tuition)\b/i,
    sketches: ["booking", "editorial", "conversion"],
  },
];

/**
 * The three sketches that suit a project, by fixed rules. Things the client
 * does not want are left out first: "no online booking" is not a booking site.
 */
export function sketchesFor(
  texts: string[],
  notWanted: string[] = []
): { ids: string[]; label: string | null } {
  let text = texts.join("\n").toLowerCase();
  for (const phrase of notWanted) text = text.replaceAll(phrase.toLowerCase(), " ");
  const type = PROJECT_TYPES.find((t) => t.words.test(text));
  return type
    ? { ids: type.sketches, label: type.label }
    : { ids: ["editorial", "showcase", "conversion"], label: null };
}

/** Sketches in the order asked for. Unknown ones are left out. */
export function sketchesById(ids: string[]): LayoutSketch[] {
  return ids.flatMap((id) => LAYOUT_SKETCHES.find((s) => s.id === id) ?? []);
}

export function getSketchTraitMeta(
  sketchId: string,
  traitId: string
): { sketchName: string; label: string } | null {
  const sketch = LAYOUT_SKETCHES.find((s) => s.id === sketchId);
  if (!sketch) return null;
  const trait = sketch.traits.find((t) => t.id === traitId);
  if (!trait) return null;
  return { sketchName: sketch.name, label: trait.label };
}
