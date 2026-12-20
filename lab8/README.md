# Lab 8 - Depth visualizer

Run: `npm run dev`, open `http://localhost:5173/lab8/`.

Scene: four boxes at increasing distance (z = 15, 0, -15, -30; camera at z = 28), plus two 40x40 `PlaneGeometry` floors only **0.001** apart (red at y = 0, blue at y = 0.001). `scene.overrideMaterial = new THREE.MeshDepthMaterial()` replaces every material with a grey depth value. GUI: `near` / `far` sliders (`camera.updateProjectionMatrix()` is called on every change), a depth-view toggle, a `logarithmicDepthBuffer` toggle (re-creates the renderer, canvas and OrbitControls) and three presets.

## Depth is non-linear (more precision near the camera)

The depth buffer value for a point at distance `d` along the view axis is

    depth(d) = far / (far - near) * (1 - near / d)

For `near = 0.1`, `far = 100`:

| d | 0.2 | 0.5 | 1 | 5 | 10 | 30 | 100 |
|---|-----|-----|---|---|----|----|-----|
| depth | 0.50 | 0.80 | 0.90 | 0.98 | 0.991 | 0.998 | 1.0 |

Half of the whole 0..1 range is used up between d = 0.1 and 0.2, and 90% before d = 1. Everything from d = 10 to 100 shares the last 1%. `MeshDepthMaterial` shows `1 - depth` (white = near plane, black = far plane), so the colour **falls off very fast close to the camera and then stays almost black**: the greys of the boxes at z = 0, -15, -30 are hard to tell apart. That is the visual form of "more precision near the camera, very little far away". The depth buffer has a fixed number of bits (24), so the same number of steps is spent on the first metre as on the last 50 metres.

Display aid (not in plain `MeshDepthMaterial`): a "depth display exponent" slider raises the grey to a power < 1 (default 0.2) so the dark part is visible. Set it to 1 for the raw values.

## Z-fighting

Two surfaces closer together than one depth-buffer step get the same stored depth, so which one wins varies pixel by pixel. Approximate size of one step at distance z: `dz ~ z^2 / (near * 2^24)` (24-bit buffer).

| near / far | step at z = 30 | vs. plane gap 0.001 | result (seen in the test render) |
|------------|---------------|--------------------|----------------|
| 0.01 / 10000 | ~0.0054 | step > gap | red/blue stripes (z-fighting) on the floor |
| 0.1 / 100 | ~0.00054 | marginal | (not tested) |
| **0.5 / 100** | ~0.00011 | step < gap | clean blue floor, no flicker |

**Values that fixed it: `near = 0.5`, `far = 100`.** The important one is `near`: the step grows with 1/near, `far` matters much less. Moving `near` from 0.01 to 0.5 makes the buffer ~50x finer at that distance.

Note: z-fighting is almost invisible in the grey depth view (both planes have nearly the same grey), so the z-fight / fixed presets switch to the normal colour view (red vs blue). Orbit the camera to see the stripes move.

## logarithmicDepthBuffer

With `logarithmicDepthBuffer: true` the fragment shader writes `gl_FragDepth` proportional to `log(z)` instead of the hyperbolic `1/z` curve. The 24 bits are then spread evenly over *orders of magnitude* of distance, so the precision at z = 30 is much better than with the standard buffer when `near` is tiny and `far` huge. In the test render, `near = 0.01 / far = 10000` showed stripes with the normal buffer and a clean floor with the log buffer, without touching near/far. Costs: it disables early-z (fragment depth is written in the shader), so it is slower, and it must be chosen when the WebGL context is created, hence the renderer is re-created by the toggle. The grey depth view looks the same either way, because `MeshDepthMaterial` computes its colour from clip-space z/w and not from `gl_FragDepth`; the difference shows in which surface wins the depth test.

(The screenshots were taken with Chrome using software WebGL rendering. A real GPU may show the stripes at slightly different positions.)
