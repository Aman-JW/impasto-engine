---
name: impasto-render
description: Renders videos and stills in Van Gogh-like painterly and comic-poster brush styles using Three.js, in 2D or 3D (individual brushstrokes on 3D shapes and GLB models, orbit camera, repainting an image stroke by stroke). Use when asked for a painted or Van Gogh style video, 3D brushstroke render, comic-poster video, brushstroke title card, brush-reveal of an illustration, or animated paint transition, frosted glass reveal, or wet paint with dripping droplets.
---

# Impasto Render

Turns a JSON scene file into an MP4 or PNG. Run all commands from this skill folder.

## Setup (once)

Needs Node 18+ and `ffmpeg` on PATH.

    npm install
    npx playwright install chromium

## Choose an approach

- **User has an illustration** (character art, poster): copy `examples/image-reveal.json`, put the image beside it, set `src`, and set `width`/`height` to the image's aspect ratio. This preserves the artwork's detail.
- **Titles, backgrounds, transitions**: copy `examples/brush-title.json` and compose procedural layers.
- **A detailed character from scratch**: procedural layers will not produce illustration-quality figures. Ask for artwork, then use the image approach.

## Painterly and 3D

| Request | Start from |
|---|---|
| Repaint an image stroke by stroke (Van Gogh-like) | `examples/painted-image.json` |
| Same, with 3D camera parallax (keep yaw within about 12 degrees) | `examples/painted-relief.json` |
| Frosted glass wiped clear by brush swipes, droplets, refog | `examples/frosted-glass.json` |
| Wet glossy 3D paint with sliding drips and water droplets | `examples/wet-paint.json` |
| 3D scene or the user's `.glb` model in brushstrokes | `examples/painted-3d.json` |

For painterly work keep `grain`, `halftone` and `boil` at 0. `artwork.png` is not included: copy the user's image beside the scene file and match `width`/`height` to its aspect ratio. To paint a model, use `{"type":"model","src":"thing.glb","fit":4,"count":12000}`. The poster style rules below do not apply to painterly or 3D scenes.

## Workflow

1. Write the scene JSON in the user's project (do not overwrite the examples).
2. Check stills at a few times and look at them:
   `node scripts/render.mjs scene.json --still 2.5 -o out/check.png`
3. Fix composition, then render: `node scripts/render.mjs scene.json -o out/video.mp4`
4. Live preview (optional): `node scripts/server.mjs scene.json`. The scene's folder is served to the page.

Scene format and layer options: `references/scene-format.md`.

## Poster style rules

- Palette: ink `#171010`, deep red `#7d1214`, red `#b3201b`, vermilion `#e54825`, orange `#f59a1f`, cream `#f6e3b8`.
- Layer order: wash (background), large strokes/fills, drybrush, ink, hatch, splatter.
- Paint diagonally (about -30 to -45 degrees) and keep one dominant direction.
- Stagger `start` times so paint builds up; finish by about 70% of the duration and hold.

## Constraints

- Keep `seed` fixed so re-renders are identical.
- `image.src` must be inside the scene file's folder (or a subfolder).
- Video has no audio; add it afterwards with ffmpeg.
