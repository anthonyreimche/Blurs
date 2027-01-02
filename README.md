# Blurs for SafeLight

A [SafeLight](https://github.com/anthonyreimche/SafeLight) extension with an
Orton glow and four everyday blurs. Every effect works on the whole photo or
inside a mask, and each one costs nothing until it is turned on.

![Raising Orton's Mix lays a soft glow over banana leaves while the bird on them keeps its detail.](media/clip-orton.webp)

## What it does

- **Orton.** The dreamy glow of Michael Orton's slide sandwich: a brightened,
  blurred copy of the photo laid over the sharp one, so the detail stays crisp
  inside a soft glow.
  - **Blend.** *Soft light* (the default) glows in the light areas and deepens
    the dark ones, as the sandwich of two overexposed slides does. *Screen*
    only ever lightens, for a brighter, hazier glow.
  - **Blur** (0…100). How soft the glowing copy is.
  - **Brightness** (−100…100). Brightens or darkens the copy, up to two stops.
  - **Saturation** (−100…100). Strengthens or mutes the copy's colour.
  - **Mix** (0…100). How much of the copy lies over the photo. 0 is off.
- **Gaussian.** **Radius** (0…100) sets how far the blur spreads, from a pixel
  or two up to a sigma of 5 % of the long edge; **Mix** blends the blurred
  photo over the sharp one.
- **Motion.** Streaks along a line. **Distance** (0…100) is up to a tenth of
  the long edge, **Angle** (−90…90) the direction in degrees from level.
- **Zoom.** Streaks out from a centre. **Amount** (0…100) sets how far.
- **Spin.** Turns around a centre. **Angle** (0…20) is the turn in degrees.
- **Centre.** Press **Centre** in the Zoom or Spin header, then click the
  photo where the centre goes, or drag its handle. Escape or a second press
  lets go. Each effect keeps its own centre.
- **In masks:** add Blurs to a mask from the Masking panel's Adjust tab to blur
  inside that mask only, with its own controls and centres.
- **Reset** from the panel's dock header menu.

Sizes are shares of the photo's long edge, so a blur looks the same in
Develop, thumbnails and export. Settings persist per photo and take part in
undo and presets.

![Zoom streaks an ostrich outwards, and a click on its eye makes that the centre that stays sharp.](media/clip-zoom.webp)

When Fill Edges fills the corners a straighten leaves empty, the blurs carry on
across the photo's edge without a line (Safelight 3.3.1 or newer).

## The math

- **Gaussian blur.** A cascade of 5×5 B3-spline blurs, each at twice the step
  of the last, which compose to a Gaussian of the asked sigma: SafeLight's
  shared à trous cascade. The sigma is `5 % × (Radius / 100)²` of the long
  edge, so the slider's fine end covers the small blurs.
- **Orton.** The blurred photo (Blur works as Radius does) is multiplied by
  `2^(Brightness / 50)` and its colour scaled about its luminance by
  `1 + Saturation / 100`. Both photo and copy go through the sRGB curve
  (extended both ways), the copy is blended over the photo in soft light (as
  the W3C Compositing and Blending specification defines it) or screen inside
  0…1, anything past 1 carried through, and the result is mixed back by Mix.
- **Streaks.** Motion, Zoom and Spin average a box of samples along the
  streak, drawn as a comb: three draws of 16 samples, each draw's spacing 16
  times the last one's, which compose to 4096 evenly spaced samples, smooth
  however long the streak. Motion's samples step along a line; Zoom's scale
  each pixel's distance from the centre by `e^t` for `t` across
  `0.5 × Amount / 100`; Spin's turn it about the centre across the angle.

### How it maps onto SafeLight

One scene-linear stage per effect, each reading the image as the tools before
it leave it: the everyday blurs run ahead of the looks, and Orton just ahead
of Glow. Each stage works out its draw count for every frame and draws none
while its effect is off, so an untouched photo runs nothing. The cascade draws
26 texture reads per pixel a draw, at most ten draws; a streak draws 17, three
times. SafeLight caches each blur until its size, the source or anything
upstream changes, so dragging Mix, Brightness or Saturation costs nothing.

Gaussian, Orton and Motion measure the photo, not the frame they are drawn
on, so a zoomed-in view of a RAW runs them on a window of the photo's own
pixels and stays sharp at 100 %. Zoom and Spin reach up to half the photo, so
while they are on, the zoomed view stays at the held size.

### Tests

`npm test` runs on the CPU: the model (the slider mappings, the cascade's
sigma, the comb's even spacing, the zoom and spin taps, the blends, the
reaches), the bag bridge, the stage contract with a per-draw texture-fetch
budget on the streak passes, the panel, the centre tool and the activation
contract.

`npm run test:gpu` runs the stages through a SafeLight checkout's WebGL
harness (headless Chromium on SwiftShader): at rest the photo is bit-exact;
each effect matches the CPU model to under 2 % of the change; core's cascade
keeps to its budget; a mask over the right half blurs only there; and
Gaussian, Orton and Motion on a zoomed view's native window draw what an
export of that window draws. It needs the SafeLight repository beside this
one (or `SAFELIGHT_CORE=<path>`) with its dev dependencies installed.

## Install

Install from the SafeLight **Extensions** window, or load this folder via
Developer Tools ▸ Extensions during development. A **Blurs** panel appears in
Develop (right dock). Build from source with `npm install && npm run build`
(outputs `dist/index.js`). Needs Safelight 3.2.11 or later.

## Languages

From 1.1.0, on Safelight 3.2.11 or newer, the panel follows Safelight's
language: English, French, German, Simplified Chinese and Traditional Chinese.
The translations are in `locales/`, keyed by the English text. Undo's step
names stay in English, because they are saved with the edit.

## Licence & credits

**MIT.** An original implementation from textbook parts: the undecimated
B3-spline cascade (Starck, Murtagh & Bijaoui's *à trous* algorithm), box
streaks drawn as a comb, and the soft light and screen blends of the W3C
Compositing and Blending specification. The Orton effect is Michael Orton's
slide-sandwich technique. No code from other projects is used.
