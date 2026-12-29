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
    name: "Calm Editorial",
    variant: "editorial",
    summary: "Text-led opening, single reading column, generous open space.",
    altDescription:
      "Wireframe showing a narrow header with brand name and 3 links, a centered large headline above one short paragraph and a single button, followed by two quiet text-first sections with ample vertical spacing and one wide framed image below.",
    traits: [
      { id: "ed_whitespace", label: "Generous open space" },
      { id: "ed_text_hero", label: "Headline-first hero (no banner photo)" },
      { id: "ed_single_col", label: "Single calm reading column" },
      { id: "ed_quiet_cta", label: "One understated primary button" },
    ],
  },
  {
    id: "showcase",
    name: "Visual Showcase",
    variant: "showcase",
    summary: "Full-width lead image, structured work grid, visual-first browsing.",
    altDescription:
      "Wireframe showing a wide hero image container filling the top band with a short title overlay, followed immediately by a 3-column grid of rectangular image tiles with minimal captions underneath.",
    traits: [
      { id: "sh_full_hero", label: "Large lead image at top" },
      { id: "sh_grid", label: "3-column visual tile grid" },
      { id: "sh_compact_text", label: "Short captions over long copy" },
      { id: "sh_gallery_feel", label: "Gallery-first browsing order" },
    ],
  },
  {
    id: "conversion",
    name: "Service & Action",
    variant: "conversion",
    summary: "Clear offer, price blocks side by side, quick booking or contact bar.",
    altDescription:
      "Wireframe showing a split top band with value statement on the left and a compact action card on the right, followed by three crisp rows/columns of service tiers with pricing lines and a prominent bottom contact bar for mobile visitors.",
    traits: [
      { id: "cv_split_hero", label: "Split hero with action panel" },
      { id: "cv_price_blocks", label: "Upfront pricing / service tiers" },
      { id: "cv_mobile_cta", label: "Persistent mobile action button" },
      { id: "cv_dense_scan", label: "Tighter, scannable layout density" },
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
