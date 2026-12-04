# Scene format

Coordinates are pixels, origin top-left, y down. Times are seconds.

## Top level
| key | default | meaning |
|---|---|---|
| width, height | 1920, 1080 | output size |
| fps, duration | 30, 6 | timing |
| seed | 7 | randomness |
| background | #171414 | clear colour |
| camera | none | keyframes `{t, x, y, zoom}`; x,y = view centre |
| post | | (grain, halftone and boil default to 0 in 3D and painted scenes) grain .13, halftone .22, dotSize 7, boil 2.5 (px wobble), boilFps 10, vignette .3 (0 disables an effect) |
| layers | [] | drawn in order |

## Every layer
`type`, `start` (0), `duration` (0.8; 0 = instant), `end` (optional, hides layer), `seed` (optional).

## Types
| type | required | options |
|---|---|---|
| stroke | points `[[x,y],...]` (2+) | width, color, opacity, dry 0-1, taper brush/ink/flat, jitter |
| ink | points | same as stroke; thin black pointed line |
| drybrush | points | width (spread), color, fragments |
| wash | rect `[x,y,w,h]` (area of stroke centres) | count, angle, width, length, colors[], dry |
| hatch | rect | count, angle, length, width, color |
| fill | points (polygon) | color, opacity, rough |
| splatter | at `[x,y]` | radius, count, size, color, opacity |
| image | src | rect, fit cover/contain, swipes, angle, opacity |

To add a type, add a builder in `src/layers.js` returning `{ object, update(progress) }`.

## Painterly layer (2D)
`painted`: src, paint (seconds to finish, default 4), optional depth. Use `"duration": 0`.

## 3D mode
Set `"mode": "3d"`; optional `fov`. Only `model`, `sky` and `relief` layers work in it. World units, y up.
Camera keys: `{t, yaw, pitch, dist, tx, ty, tz}` (degrees; orbit around the target).

| type | options |
|---|---|
| model | shape sphere/box/cone/cylinder/torusknot/ground with args (Three.js constructor args; ground = [width, depth, height]), or src (.glb/.gltf) with fit; position, rotation (degrees), scale, spin (deg/s), count, stroke [length, width], colors[] (overrides model colour), flow [x,y,z], light [x,y,z], unlit, under (underpaint colour) |
| sky | radius, count, stroke [length, width], colors[], glow, swirls |
| relief | src, depth (greyscale, white = near), relief (depth strength), paint. Without a depth map, brightness is used as a rough stand-in |

Models are painted in their rest pose: skeletal animation is not supported.

## Frosted glass
Top-level `"frost": {blur (px, 30), amount (tint strength, .34), tint}`. Replaces the `post` effects. Wipe paths and droplets are fixed; their timing stretches with `duration`. The first wipe covers the upper right, so place the subject's face there. Works over any layers, 2D or 3D.

## Wet paint
Top-level `"wet": {relief (px, 9), drips (18), beads (9, water droplets), paint (seconds to paint in, 2.2), gloss (1), tilt (camera degrees, 17), keepClear [x, y, radius] as fractions of the frame: no drips start above this area (default [.57,.24,.2])}`; drips + beads max 30. Needs one `painted` layer; other layers, `camera` and `post` are ignored.
