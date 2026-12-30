export interface SketchTrait {
  id: string;
  label: string;
}

export interface LayoutSketch {
  id: string;
  name: string;
  variant: "editorial" | "showcase" | "conversion";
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
];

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
