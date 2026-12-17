# JamSphere Design Brief

Goal: JamSphere looks like it was made for Jamshedpur by someone who knows it, not like a template. Copy the structure and feel of the references in docs/references/, never their names, logos or copy.

## References (look at these images before any UI work)
ref-1-home.jpg: the home page. Split layout. Left, a full-height aerial photo of the city at golden hour. Right, a warm paper panel holding a slightly tilted polaroid, a circular postmark reading JAMSHEDPUR JHARKHAND, a pen-and-ink sketch of the steel works and a roundabout, and typewriter captions with a Hindi line. ref-1-aerial-crop.jpg is the photo half only, low resolution, a placeholder until a real photo exists.
ref-2-planner.jpg: the trip planner. Rounded cards on a cream canvas. Pill nav on top with a Saved trips button. Filter rail on the left (leaf in JamSphere), map in the centre with a dotted route and labelled pins (spark in JamSphere), a Trip ideas list on the right, and a three-step Your journey bar along the bottom.
ref-3-featured.jpg: featured places. A vertical stack of circular photo thumbnails on the right edge with name and area beside each, the active one larger, and dot indicators. Take only this structure. Do not use its script headline font or its dark photo overlay on the whole page.

## Mood
Warm, printed, a little nostalgic, like a postcard from a planned steel city with forest behind it. Paper, leaf and steel, with small sparks of colour. Never neon, never corporate-cold.

## Colour tokens
| token | hex | use |
|---|---|---|
| paper | #F2EADA | page background |
| card | #FAF5EA | cards and panels |
| white | #FFFFFF | input fields, photo frames |
| ink | #231F1A | text |
| sepia | #6B5B45 | secondary text, sketch lines |
| leaf | #2F6B3A | primary buttons, filter rail |
| leaf-deep | #1F4A2A | hover, headings on paper |
| leaf-soft | #DCE8D2 | active nav, soft panels, spot-checked badge |
| steel | #56626B | metadata, steel chips |
| steel-soft | #D9DDDF | unverified badge, skeletons |
| volt | #1D4ED8 | focus ring, route line |
| signal | #C0301C | postmark ink, offline banner |
| spark | #F4E63A | highlight only: map pins, local favourite tag, text selection |

Proportion rule 60/25/10/5: about 60% paper, card and white; 25% the leaf family; 10% ink, sepia and the steel family; 5% accents (volt, signal, spark). Spark is a highlight fill only, always with ink text, never a text colour. Map pins are spark fill with an ink number. The route line is volt and dotted. Postmark ink is signal. Check WCAG AA on every text and background pair; `docs/contrast.md` lists the pairs in use.

## Typography
Display: Bricolage Grotesque, heavy weight, tight tracking, for headlines like Build your day in Jamshedpur. Body and UI: Instrument Sans. Captions, postmark text, timestamps: IBM Plex Mono. No script fonts. Max three families, font-display swap.

## Signature elements
The circular postmark is the brand mark. Use it on the home panel, on a saved itinerary, and as the Last verified badge on place pages. Polaroid-style tilted photos for featured places on the home page only. Pen-and-ink sketches for empty and loading states (steel works skyline, a roundabout, a Dalma ridge). Typewriter captions for small facts: fee, duration, best season. Rounded cards with soft shadow on a cream canvas, generous radius.

## Screens
Home follows ref-1. Hero line and one primary button sit on the paper panel. Mobile: photo on top at about 45vh, paper panel below.
Discover follows ref-3 for the featured stack, then a Best right now row and category chips, with a list and map toggle.
Plan My Day follows ref-2. Filter rail fields: Area, Interest, Group, Time available. Map shows the route as a dotted volt line with numbered spark pins. Right column shows Trip ideas, then the generated timeline with times, travel legs (mode, minutes, approximate fare) and a one-line reason per stop. Bottom bar: Choose places, Shape route, Review plan. Mobile: rail collapses into a bottom sheet, map first, timeline below.
Ask JamSphere is a chat that shows the places it used as small cards and a visible note when the AI service is unavailable.
Place detail: photos, practical info, postmark badge with last verified date, report button.

## Map
react-leaflet with a muted free tile layer tinted toward the water token with CSS. Ask before adding any tile provider that needs an API key. Custom spark pin markers with ink numbers and labels, dotted volt route polyline.

## Motion
Use the Motion library. One entrance sequence per page: after fonts load, headline lines rise one by one inside a clip mask about 90ms apart with an expo ease, nav and secondary text fade up after. Route polyline draws on when a plan is generated. Nothing else loops or floats. At most 3 React Bits components in the whole app. Respect prefers-reduced-motion by showing the finished page with no animation. Riverine (motionsites.ai/design/riverine) is a motion reference only, for the staggered clip-mask headline entrance and the pill nav behaviour. Do not copy its dark teal look, name, logo or video.

## Rules
No purple-to-blue gradients, no glassmorphism everywhere, no glowing blobs. No emoji as icons, use Lucide at one stroke weight. Vary layouts, no identical card grid on every page. Real data and real wording in every mockup, no lorem ipsum. Human voice in copy, for example Go before 7am, the lake is empty and the light is good. Use real photos of Jamshedpur wherever possible; the aerial crop is a placeholder. Mobile first, design at 375px then scale up, 44px minimum tap targets, itineraries must open offline.
