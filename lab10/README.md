# Lab 10 - Color management, HDR, HSV

Run: `npm run dev`, open `http://localhost:5173/lab10/`. The **Part** dropdown in the GUI switches between TODO 1, 2 and 3 (one renderer, three scenes).

## TODO 1 - ColorManagement and sRGB vs linear output

Two identical white `PointLight`s (x = -2.5 and 2.5) light a mid-grey floor (`0x808080`) and a sphere; their light pools overlap in the middle. The screen is split with `setViewport` + `setScissor`: left half rendered with `renderer.outputColorSpace = SRGBColorSpace`, right half with `LinearSRGBColorSpace`.

Observations:

- **ColorManagement on, left half (sRGB output):** the proper pipeline. Colours given as hex (sRGB) are converted to linear when set, lighting is computed in linear space (adding light and multiplying by `N.L` is only physically correct there), and the result is encoded to sRGB for the monitor. The floor looks mid-grey, the overlap of the two lights is a smooth, plausible sum.
- **ColorManagement on, right half (linear output):** the linear values are sent to a monitor that interprets them as sRGB, so everything is much darker and more contrasty (0x808080 = 21.6% in linear, displayed as 21.6% grey instead of 50%).
- **ColorManagement off (`THREE.ColorManagement.enabled = false`):** hex colours are used as raw numbers in the lighting maths, as if they were linear. With sRGB output (left) the image becomes **washed out and too bright** (the encode step brightens values that were never decoded). With linear output (right) the two errors cancel and it looks "normal", which is why old tutorials without colour management looked fine, but the lighting maths is then done on non-linear numbers (light falloff and overlaps are wrong, mid-tones too bright).
- `ColorManagement.enabled` is read when a colour is *set*, so the toggle re-applies every hex colour (materials, lights, bulbs).

## TODO 2 - HDR and tone mapping

One bright `PointLight` (default intensity 30, slider up to 400) sits ~1-2 units above a grey floor and four spheres (grey, red, green, blue). Lighting results are HDR (values > 1), a monitor only shows 0..1. The screen is split into three views, the same scene rendered with a different `renderer.toneMapping`; the `toneMappingExposure` slider multiplies the light before the curve (it has no effect for `NoToneMapping`).

| | NoToneMapping | ReinhardToneMapping | ACESFilmicToneMapping |
|---|---|---|---|
| Curve | none: `clamp(c, 0, 1)` | `c / (1 + c)` | filmic S-curve (fit of the ACES pipeline) |
| Bright areas | clip to flat white, the floor is a white blob, highlights lose all detail | never reaches pure white, detail kept | highlights roll off smoothly, reaches white faster than Reinhard |
| Contrast | high, hard clipping | low, **flat and a bit grey/dull** | highest "cinematic" contrast, darker darks |
| Colours | saturated, but channels clip independently (bright colours shift towards white/cyan/yellow) | desaturated, muted | rich colour, but very bright colours burn out towards white with a slight hue shift (green turns pale yellow-green) |
| Typical use | LDR / non-physical scenes | simple, cheap | realistic / games, closest to "filmic" |

Raising the light intensity (try 120) makes the differences larger: NoToneMapping turns the floor and the highlights pure white, Reinhard keeps detail but stays grey, ACES keeps the colours more saturated but pushes the floor close to white.

## TODO 3 - HSV by hand

`hsvToRgb(h, s, v)` in `main.js` (no `Color.setHSL`, no library): `c = v*s`, sector = `h/60`, `x = c*(1 - |sector mod 2 - 1|)`, the `(r,g,b)` pattern comes from the sector (`(c,x,0)`, `(x,c,0)`, `(0,c,x)`, `(0,x,c)`, `(x,0,c)`, `(c,0,x)`), then `m = v - c` is added to all three. Self-checks (`console.assert`) cover red/green/blue, dark yellow and zero saturation. Example: H 200, S 0.7, V 0.9 -> RGB (0.27, 0.69, 0.90) = `#45b0e6`.

The result is applied with `material.color.setRGB(r, g, b, THREE.SRGBColorSpace)`: HSV values are sRGB-encoded numbers (what a colour picker shows), so three must be told to convert them to linear. Left: `MeshBasicMaterial` (exact colour, no lighting); right: lit `MeshStandardMaterial` with the same colour. The box in the corner shows the CSS colour and the numbers.
