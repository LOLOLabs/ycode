/**
 * Curated art-direction seeds injected on blank-page/new-site AI runs to ensure
 * visually distinct design proposals instead of default monochrome gray boxes.
 */

const CREATIVE_SEEDS: string[] = [
  'Warm editorial — cream #faf6ef ground, ink #1c1917 text, burnt-orange #c2410c accent; "Fraunces" display / "Inter" body; oversized serif numerals overlapping section edges',
  'Brutalist grid — white ground, #111 text, signal-red #dc2626 accent; "Space Grotesk" display / "IBM Plex Mono" details; 2px borders, zero radius, visible column rules',
  'Quiet luxury — deep green #1a2e22 ground, bone #ece8df text, brass #b08d57 accent; "Cormorant Garamond" display / "Jost" body; thin hairline dividers and generous whitespace',
  'Neon dark — near-black #0a0a0f ground, #f4f4f5 text, electric lime #a3e635 accent; "Sora" display / "Inter" body; subtle glow borders and full-bleed dark bands',
  'Soft pastel tech — lavender-tinted #f6f4fb ground, #2e2a3a text, violet #7c3aed accent; "Plus Jakarta Sans" throughout with 800-weight heroes; pill-shaped badges and elevated cards',
  'Swiss poster — off-white #f5f5f4 ground, #171717 text, cobalt #1d4ed8 accent; "Archivo" display / "Archivo" body; massive left-aligned type, asymmetric 70/30 splits',
  'Retro print — paper #f7f1e3 ground, #292524 text, teal #0f766e + mustard #d97706 duotone; "DM Serif Display" / "DM Sans"; crisp offset borders',
  'Monochrome bold — pure white ground, pure black text, minimal grayscale hierarchy; "Anton" display / "Inter" body; type-driven composition and bold horizontal rules',
  'Dusk gradient — deep indigo-to-plum gradient (#312e81 to #701a75), #fafafa text, peach #fdba74 accent; "Outfit" display / "Inter" body; glassy cards',
  'Organic warm — terracotta #9a3412 and sand #fef3c7 panels, espresso text; "Lora" display / "Karla" body; generous 24px card radii and soft arch framing',
  'Industrial mono — stone #d6d3d1 ground, #1c1917 text, amber #facc15 accent; "Oswald" display / "IBM Plex Sans" body; uppercase eyebrow tags and crisp surfaces',
  'Deep ocean — navy #0c1b33 ground, #e2e8f0 text, cyan #22d3ee accent; "Manrope" 800 display / "Manrope" body; layered depth and high-contrast metrics',
  'Editorial noir — obsidian #0a0a0a ground, warm-white #fafaf5 text, crimson #be123c accent; "Playfair Display" display / "Source Sans 3" body; magazine asymmetric columns',
  'Candy pop — blush #fdf2f8 ground, #500724 text, magenta #db2777 + sky #0ea5e9 accents; "Bricolage Grotesque" display / "Nunito Sans" body; bold bordered cards',
  'Terminal green — #0c0c0c ground, #e5e5e5 text, phosphor #4ade80 accent; "JetBrains Mono" display and body; tabular metric grids',
  'Alpine clean — ice #f8fafc ground, slate #0f172a text, glacier #0284c7 accent; "Albert Sans" display / "Inter" body; airy alternating bands',
  'Art-deco luxe — charcoal #1c1a17 ground, champagne #f3e5c3 text and gold accent; "Marcellus" display / "Figtree" body; refined geometric dividers',
  'Sunset bold — vivid coral-to-rose gradient hero over warm-white body, #1c1917 ink; "Archivo Black" display / "Rubik" body; dynamic directional accents',
];

/**
 * Pick `count` distinct creative directions at random for fresh sites without an existing design system.
 */
export function pickCreativeSeeds(count = 3): string[] {
  const pool = [...CREATIVE_SEEDS];
  const picked: string[] = [];
  while (picked.length < count && pool.length > 0) {
    const index = Math.floor(Math.random() * pool.length);
    picked.push(pool[index]);
    pool.splice(index, 1);
  }
  return picked;
}
