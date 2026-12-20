# Review

## Creative calls

- The miss stays in. The automatic pass holds the right foot (0.70 mm) and misses the left (240.39 mm); the film says so before it shows the report.
- The camera holds the floor still through each plant, so what moves in frame during a plant is the shoe.
- The mark is drawn beside the shoe, not under it, with ticks back to the sole's line. This is said in the README.
- Storylines B (three lanes throughout) and C (result first) were not built; see `STORYLINES.md`.
- Silent on purpose: no licensed music source. `film_silent` is kept.

## Measured

- `measure.mjs`: shipped GLB and a live rerun of `report-example.mjs` agree within 0.01 mm on all six readings.
- `check`: 0 errors. Layout, contrast (40 of 40) and runtime clean.
- Rendered file: 1920×1080, 30 fps, 876 frames, 29.2 s, H.264 High yuv420p, no black frames (ffmpeg blackdetect).
- Looked at: a 23-frame beat sheet, the camera step at 1.15-1.85 s, and 12 frames taken from the rendered MP4.
- Not checked: playback at full speed by a person; phone-width sheet; sound (there is none).

## Warnings kept

- `timeline_track_too_dense` (stage, report, claim, end): the live gauges share the stage's state and stay with it.
- `line_unread` on the second code line (about 2.4 s) and on the credit (3.4 s for 12 words): both are reference text, not the argument.
- `film_silent`: see above.

## Notes still open

- P2 · 10.4 s · auto · the toe of the trailing shoe comes within a few pixels of the left gauge → move the gauge column 30 px right or the camera `lead` to -0.36 · keep the type sizes.
- P2 · 14.0 s · report · the code card's lower-left corner is close to the trailing shoe → raise the card 20 px.
- P1 · 7.0-18.4 s · auto + report · 11 s in two similar framings at 0.3× is the slowest stretch → try 0.35× and trim 1 s.
- Weakest shot: the end card. It is correct and plain; with more time the walker would carry the mark in.
