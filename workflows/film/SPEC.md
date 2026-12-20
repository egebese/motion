# Spec

```text
GOAL:    A developer believes the number because they watched it accumulate, and knows the next step
         when the automatic pass misses: report the foot and the frames.
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps, H.264, silent.
TIME:    29.2 s x 30 = 876 frames. No music, so no beat grid.
LOOK:    Ground #e9e7e1 studio backdrop, floor #efede8 with a 100 mm grid (1 m lines heavier), fog 7-26 m.
         Ink #14171a, secondary #4b5156. One accent, #d1320f, only on slide: the drawn path and the
         figures that are the problem. End card paper #f2f1ed, mark stroke #00675e as on the site.
         Display Roboto Condensed 700 at 80 px (7.4% of height), figures 700 at 116-190 px tabular,
         labels 700 at 36 px caps +0.09em, notes 500 at 32 px, code JetBrains Mono 500 at 29-36 px.
         3D studio: warm key from the camera side with a soft shadow, cool rim, neutral tone mapping.
OBJECTS: The Hiker as shipped (teal jacket, red pack, brown shoes). The floor grid. The slide mark: a red
         line along the sole's path with a black tick where it landed and one where it is now.
         The walk-cycle bar: 24 frames, frames 3-11 filled, a red playhead at the current phase.
MOTION:  Arrivals blur to sharp in 0.13-0.22 s on power4.out, no travel. Exits blur out in 0.15 s on power2.in.
         Camera moves power2.inOut, 0.7-0.9 s. The locked camera steps between plants in 3 frames of the
         walk cycle (smoothstep). Code is typed with steps(). No springs.
SHOTS:   0-99     hook    shoes, 01 Raw, 0.3x; gauge 0.00 -> 240.40; reads title + gauge; pull back
         99-210   name    whole walk at game speed; "Motion Ground", README line, the autoRepair call; hard cut
         210-372  auto    shoes, 02 Automatic, 0.3x; right gauge -> 0.70, left gauge -> 240.39
         372-435  report  same shot; title, cycle bar with playhead, two source lines
         435-552  report  new angle, 03 Left foot report; gauge -> 3.65; earlier marks stay on the floor
         552-642  proof   three bands, one camera, 0.4x; three gauges count together; bands close
         642-747  claim   whole walk at game speed; from 240.40 mm to 3.65 mm; paper wipes in from behind her
         747-876  end     mark draws, name wipes in, version, "Repair your own GLB", command, credit
BANNED:  dark void; glow, bloom, particles; gradients, glass; serif display, italic accents, pills;
         everything centred (only the end card is); fade-and-slide-up; titles that move after landing;
         corner HUD; three cards; a docked logo; any figure not in measured.json; any claim of first or only;
         text over the walker's legs.
QA:      0 s poster reads alone. 1.25 s gauge 240.40. 8.4 s right 0.70. 10.4 s left 240.39. 17.4 s 3.65.
         19.7 s three bands agree with the table. 23.4 s claim. 28.9 s end card. No black frame.
```
