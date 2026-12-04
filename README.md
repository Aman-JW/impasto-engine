# Impasto Engine

A Three.js renderer for animated impasto-style artwork: thick visible brushstrokes, painterly image reveals, painted relief, brush-painted 3D models, frosted-glass reveals, and glossy wet-paint effects.

The engine is packaged as an Antigravity agent skill at `.agents/skills/impasto-render`.

## Showcase

### Painted relief
![Painted relief preview](assets/showcase/painted-relief-preview.jpg)

[Watch the painted relief demo](assets/showcase/painted-relief-demo.mp4)

### Painted 3D
![Painted 3D preview](assets/showcase/painted-3d-preview.jpg)

[Watch the painted 3D demo](assets/showcase/painted-3d-demo.mp4)

## Use in Antigravity

- **One project:** copy `.agents/` into the workspace root (or work inside this repository).
- **All projects:** copy `.agents/skills/impasto-render` to `~/.gemini/config/skills/`.

Then ask: “Use impasto-render to make a 5 second impasto brush title video.”

## Run locally

Requires Node.js 18+ and `ffmpeg` on PATH.

```bash
cd .agents/skills/impasto-render
npm install
npx playwright install chromium
npm run demo
npm run demo:3d
npm run demo:frost
npm run demo:wet
```

## Examples

- `examples/brush-title.json` — procedural brush title.
- `examples/painted-image.json` — repaint an image stroke by stroke.
- `examples/painted-relief.json` — painterly image with depth parallax.
- `examples/painted-3d.json` — brushstrokes on 3D geometry or a GLB model.
- `examples/frosted-glass.json` — frosted pane wiped clear.
- `examples/wet-paint.json` — glossy raised paint with drips and water beads.

See `.agents/skills/impasto-render/references/scene-format.md` for the complete scene format and layer options.

## Limitations

Detailed characters come from supplied artwork or `.glb` models; procedural layers are not a general-purpose character generator. Relief is depth parallax, not full 3D reconstruction. Skeletal animation, a visual editor, and audio are not supported.

## Licensing

The engine source code and software documentation are licensed under the MIT License. Showcase videos and preview artwork are excluded from that license; see `assets/MEDIA-LICENSE.md` for their separate usage terms.
