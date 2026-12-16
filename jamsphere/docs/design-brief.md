# JamSphere Design Brief

The goal: JamSphere should look like it was made for Jamshedpur by someone who knows it, not like a template. Edit the parts marked **[YOUR CALL]** to match your taste before Sprint 3.

## Mood
**Steel city meets Dalma forest.** Planned, orderly, and industrial, with deep green hills behind it. Calm and warm, never corporate-cold, never neon.

## Colour tokens (starting point, **[YOUR CALL]** to adjust)
| Token | Hex | Use |
|---|---|---|
| `--paper` | `#F6F1E7` | Page background (warm off-white, not pure white) |
| `--ink` | `#1B1A17` | Body text |
| `--forest` | `#1F3D2B` | Primary: headers, key buttons, map accents |
| `--rust` | `#B5502A` | Accent: highlights, "local favorite" tags, CTAs |
| `--steel` | `#5B6770` | Secondary text, dividers, icons |
| `--sal-gold` | `#C99A2E` | Sparingly: ratings, "hidden gem" |

Support a dark mode only if time allows. Check text contrast (WCAG AA) for every pairing.

## Typography **[YOUR CALL]**
- Display: a characterful serif (suggestion: Fraunces) for headings and the hero line.
- Body/UI: a clean humanist sans (suggestion: Instrument Sans or DM Sans).
- Not Inter, not system defaults. Load with `font-display: swap`, max two families.

## Local identity
- Use pattern ideas inspired by Jharkhand's Sohrai and Paitkar art traditions for dividers, borders, and empty states. Keep them simple and geometric, credit the inspiration in the README, and do not copy any specific artist's work.
- Use **your own photos** of Jamshedpur wherever possible. Where none exist, use a flat colour block with a pattern, never a generic stock photo.
- Copy has a human voice: "Go before 7am, the lake is empty and the light is good." Not "Discover amazing experiences!"

## Rules (what makes it look AI-generated, so we avoid it)
- No purple-to-blue gradients, no glassmorphism everywhere, no glowing blobs.
- No emoji as icons. Use one icon set (Lucide) consistently, at one stroke weight.
- No identical three-card grid on every page. Vary layout: a big featured place, a compact list, a map-led view.
- Custom empty, loading, and error states with real wording.
- Motion: purposeful only. Use at most 3-4 React Bits components (for example a text reveal on the hero, one background, one hover effect). Respect `prefers-reduced-motion`.
- Real data in every mockup. No lorem ipsum, no "John Doe".

## Screens
1. **Discover:** featured place at the top, category chips, "Best right now" row (time and season aware), toggle between list and map.
2. **Plan My Day:** a short, friendly form (arrival and departure time, where you're staying, who's with you, interests). Result is a vertical timeline with times, travel legs (mode, minutes, approximate fare), and a "why this stop" line. Map alongside on desktop, below on mobile.
3. **Ask JamSphere:** chat with answers that show the places they used as small cards, plus a visible note when AI is unavailable.
4. **Place detail:** photos, practical info, last-verified badge, report button.

## Layout and behaviour
- **Mobile first** (design at 375px, then scale up). Most visitors will be on a phone, likely on patchy signal.
- Large tap targets (44px minimum). Thumb-reachable primary actions.
- Offline-friendly: a saved itinerary must open without network.

## Reference screenshots **[YOUR CALL]**
Add 3 screenshots to `docs/references/` of sites or apps whose feel you like (Mobbin, Awwwards, Pinterest), with one line each on what you like about it. Claude Code can read these as visual targets.

1. `ref-1.png`: ...
2. `ref-2.png`: ...
3. `ref-3.png`: ...
