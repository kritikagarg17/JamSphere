# Story gallery

`/story` shows the six rows of `services/core-api/data/story_chapters.csv` (via `GET /api/story`) in three views: a walk-through 3D corridor, framed cards on a paper wall (Gallery), and a plain List.

## What it does
- Movement: native sideways scroll (trackpad, shift + wheel), pointer drag through Motion `onPan`, the left and right arrow keys (Home and End too) when the gallery has focus, and the two 44px arrow buttons. The arrow buttons work on their own; no drag is needed.
- Phones: the drag area sets `touch-action: pan-y`, so a vertical swipe over the gallery still scrolls the page and only sideways swipes move the frames. After a drag the gallery settles on the nearest frame, or the next one after a quick flick. A drag never opens a chapter by accident.
- Parallax: each frame's sketch drifts up to 18px inside its mat and the label card up to 6px the other way, driven by Motion `useScroll({ container, target, axis: 'x' })`. There is no parallax and no smooth scrolling under prefers-reduced-motion.
- 3D / Gallery / List toggle, kept in `?view=` (`3d`, `gallery`, `list`). 3D is the default only when WebGL2 works and prefers-reduced-motion is off; otherwise Gallery, or List under reduced motion. Without WebGL2 the 3D option is not offered. A browser cannot detect a screen reader, so the first focusable item on the page is a visually hidden link, "Read the chapters as a list", that switches to the list and moves focus to it.
- States: hatched skeleton while loading, a sketch with a note when there are no chapters, and the error message with Try again.

## Content rules
- No year or photo column exists, and none is invented. Each card shows the chapter title and the opening words of that chapter's own `history`, cut at a word boundary with an ellipsis.
- The sketches (steel works, roundabout, Dalma) come from `SketchPlaceholder`, in turn. They are decoration only: `aria-hidden`, and captioned "Pen sketch, decoration only", so a card never suggests the sketch shows the real place.
- Chapter photos: `data/story_chapter_media.csv` (`chapter_id, place_id, order`) holds ids only. Caption, credit, licence and source come from `place_media.csv`, the one source of truth (the first valid row for a place). The API returns `photos: [{place_id, order, photo}]` on `/api/story` and `/api/story/:id`; `photo` is null when the place has no valid photo row, and that frame shows the chapter's sketch. `validate_places.py` checks every mapping row: known chapter, a `place_media.csv` row, and the file in `frontend/public/media`.
- The chapter page shows each photo with caption, credit, licence and source link. The 2D gallery shows each chapter's order-1 photo, cropped with object-fit cover in the fixed 4:3 frame so every card is the same size, with the credit, licence and source link under it. A chapter without an order-1 photo keeps its sketch and the "Pen sketch, decoration only" label. The frame repeats the plaque's link for pointer users and is hidden from keyboard and screen readers, so the source link is never nested inside a link. The List view shows no photos.

## 3D corridor
A first-person walk round a ring-shaped gallery: outer wall, inner pillar, floor and ceiling in paper gradients, unlit `MeshBasicMaterial`, paper fog, a sepia picture rail and a leaf skirting. Frames alternate between the two walls and repeat the chapter photos round the ring: 11 photos, repeated twice, give 22 frames, with 11 photo textures and 6 label textures. Each frame has a card plaque reading "Chapter n of 6" and the title.

- Loading: `three` is imported only by `src/story/corridor/scene.ts`, which `StoryCorridor` loads with `import()`. It ships as its own chunk (about 134 KB gzipped) that only the 3D view downloads.
- Photos: each file is drawn once to a canvas at most 1024 px wide, cropped to 4:3, and that canvas is the texture. One texture per photo is shared by every frame that shows it. The full-size image is dropped after drawing, and the files on disk are never changed.
- Movement: the wheel, a sideways drag and the arrow keys walk with a smoothed follow (0.36 s time constant). The arrow buttons snap to the next frame. Clicking a frame glides to it in 0.95 s: the ring angle eases in-out cubic, the sideways step eases out-quart and the head turn eases in-out sine, so the camera steps across and then turns. Clicking it again opens `/story/:chapter_id`. Esc, the wheel, a drag or the Step back button returns to walking.
- Phones: the stage uses `touch-action: pan-y`, so a vertical swipe scrolls the page and only sideways drags walk. A one-line hint under the corridor says so. Pixel ratio is capped at 1.5 on phones (2 elsewhere).
- Cost: rendering happens on demand (only while the camera moves or a texture arrives) and stops while the tab is hidden. Geometries, materials, textures and the renderer are disposed on unmount, and the context is released.
- Accessibility: the canvas is `aria-hidden`. The caption under it (chapter number and a link to the chapter) and the buttons are ordinary DOM. A visually hidden first link, "Read the chapters as a list", switches to the list.
- Fallback: if `three` fails to load, the WebGL context cannot be created or it is lost, the page switches to the Gallery with a one-line note.
- Code: `story/corridor/geometry.ts` (pure pose and angle maths, tested), `frames.ts` (chapter-to-photo mapping), `webgl.ts` (WebGL2 probe), `scene.ts` (three.js) and `StoryCorridor.tsx` (input and DOM).
