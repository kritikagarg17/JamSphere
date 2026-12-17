# Story gallery

`/story` shows the six rows of `services/core-api/data/story_chapters.csv` (via `GET /api/story`) as framed cards on a paper wall.

## What it does
- Movement: native sideways scroll (trackpad, shift + wheel), pointer drag through Motion `onPan`, the left and right arrow keys (Home and End too) when the gallery has focus, and the two 44px arrow buttons. The arrow buttons work on their own; no drag is needed.
- Phones: the drag area sets `touch-action: pan-y`, so a vertical swipe over the gallery still scrolls the page and only sideways swipes move the frames. After a drag the gallery settles on the nearest frame, or the next one after a quick flick. A drag never opens a chapter by accident.
- Parallax: each frame's sketch drifts up to 18px inside its mat and the label card up to 6px the other way, driven by Motion `useScroll({ container, target, axis: 'x' })`. There is no parallax and no smooth scrolling under prefers-reduced-motion.
- Gallery / List toggle, kept in `?view=`. List is the default under prefers-reduced-motion. A browser cannot detect a screen reader, so the first focusable item on the page is a visually hidden link, "Read the chapters as a list", that switches to the list and moves focus to it.
- States: hatched skeleton while loading, a sketch with a note when there are no chapters, and the error message with Try again.

## Content rules
- No year or photo column exists, and none is invented. Each card shows the chapter title and the opening words of that chapter's own `history`, cut at a word boundary with an ellipsis.
- The sketches (steel works, roundabout, Dalma) come from `SketchPlaceholder`, in turn. They are decoration only: `aria-hidden`, and captioned "Pen sketch, decoration only", so a card never suggests the sketch shows the real place.
- A site photo may appear only where a photo row exists, with author, licence and source link. No chapter has a photo row today, so the gallery shows sketches only.

## Possible later upgrade: a three.js corridor
The wall could become a walk-through 3D corridor with the frames on its walls. It is not built, because the costs on phones are high:
- Bundle: three.js adds about 150 to 180 KB gzipped (more with a loader or post-processing), roughly doubling the JavaScript on this page for a mid-range Android phone on 4G.
- GPU and battery: a continuous WebGL render loop keeps the GPU awake. That means heat, dropped frames on low-end Mali and Adreno chips, and battery drain while the page is open. Rendering on demand only reduces this.
- Memory: each frame texture lives in GPU memory, and iOS Safari can drop the WebGL context under memory pressure, which leaves a blank canvas.
- Accessibility: a canvas has no text or focus order. The list view and a DOM fallback would still be needed, so the cost is spent twice.
- Input: walking with touch conflicts with vertical page scroll, the same problem `touch-action: pan-y` solves here, and it is harder to get right in 3D.
If it is ever built, load it lazily behind the Gallery toggle on wide screens only, keep this 2D gallery as the default on phones, and respect prefers-reduced-motion.
