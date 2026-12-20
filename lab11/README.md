# Lab 11 - Textures

Run: `npm run dev`, open `http://localhost:5173/lab11/`. The **Scene** dropdown switches between the three scenes.

Assets (from `textures.zip`, no written spec was inside it) are in `lab11/textures/`: `boxTexture.jpg` (647x647), `dice_unwrap.png` (400x299), `earth.jpg` (16200x8100, 48 MB), `EarthNormal.png` (4096x2048), plus `earth_4k.jpg`, a 4096x2048 downscale of `earth.jpg` that the page actually loads (a 16200x8100 texture needs ~700 MB of GPU memory with mipmaps).

## Scene 1 - Box + ground with a tiled texture

`TextureLoader`, `colorSpace = SRGBColorSpace` (it is colour data). GUI: `wrapS`/`wrapT` (Repeat, ClampToEdge, MirroredRepeat), `repeat x/y`, `magFilter` (Nearest / Linear), `minFilter` (Nearest, Linear and the four mipmap variants), `anisotropy` (1..GPU max).

- `repeat` multiplies the UVs; with values > 1 the wrap mode decides what is outside 0..1: Repeat tiles, MirroredRepeat tiles with flips, ClampToEdge stretches the last row/column of pixels (streaks).
- magFilter (texel bigger than a pixel, zoom in): Nearest = blocky pixels, Linear = smooth blur.
- minFilter (texel smaller than a pixel, ground in the distance): Nearest / Linear shimmer and alias; the mipmap variants pick a pre-shrunk level and are stable; `LinearMipmapLinear` (trilinear) blends between levels. Mipmaps alone blur surfaces seen at a grazing angle; anisotropy > 1 brings the sharpness back on the ground plane.
- Changing filters/wrap needs `texture.needsUpdate = true`.

## Scene 2 - The die (manual UVs)

`BoxGeometry` has 24 vertices (6 faces x 4), face order `+x, -x, +y, -y, +z, -z`, and per face the vertex order top-left, top-right, bottom-left, bottom-right. The code overwrites `geometry.attributes.uv` with the rectangle of one atlas cell per face.

The atlas is a cross of **4 columns x 3 rows**, so one cell is **1/4 wide and 1/3 tall** (the brief said 1/3 x 1/4; the picture is 4 columns wide). UV origin is bottom-left, v up, so `u = col/4 .. (col+1)/4`, `v = 1-(row+1)/3 .. 1-row/3` (row 0 = top). Check: the arrow on the atlas points at the corner between the "6" cell and the "3" cell: u = 2/4 = 0.5, v = 1 - 1/3 = 0.667 = the printed `[0.5, 0.66]`.

| Face | Number | Cell (col,row) | u range | v range |
|------|--------|----------------|---------|---------|
| +x | 1 | (3,1) | 0.75 - 1.00 | 0.333 - 0.667 |
| -x | 6 | (1,0) | 0.25 - 0.50 | 0.667 - 1.000 |
| +y | 2 | (2,1) | 0.50 - 0.75 | 0.333 - 0.667 |
| -y | 5 | (1,2) | 0.25 - 0.50 | 0.000 - 0.333 |
| +z | 3 | (1,1) | 0.25 - 0.50 | 0.333 - 0.667 |
| -z | 4 | (0,1) | 0.00 - 0.25 | 0.333 - 0.667 |

Opposite faces: 1/6, 2/5, 3/4, each pair sums to 7. **Important:** the atlas as folded (cells in cross positions) would give opposite pairs 6/5, 4/2 and 3/1, which is not a real die. Because every cell is just a pixel rectangle, the code chooses which cell goes on which face so the sums are 7, instead of using the cross layout. Verified visually: "look at face" in the GUI turns the camera to each side; all six faces were checked upright with the right pip count. A tiny inset (0.002) on each cell keeps bilinear filtering from pulling pixels from the neighbouring cell.

## Scene 3 - Earth

`SphereGeometry(2, 128, 64)`, `map = earth_4k.jpg` (sRGB), `normalMap = EarthNormal.png` (**not** sRGB), directional light with GUI position/intensity (yellow marker shows where it is), `normalScale` slider, normal-map on/off toggle, slow auto-rotation.

- A colour map holds colours, so three decodes it from sRGB to linear for the lighting maths. A normal map holds **directions** (`rgb = xyz * 0.5 + 0.5`), not colours. If it were tagged sRGB, the gamma decode would bend every vector and the lighting would be wrong. So it keeps the default `NoColorSpace` (linear).
- Normal map on: relief appears in the lighting (Rockies, Andes, Himalaya catch light on one side and shade on the other, most visible with the light at a low angle to the surface and `normalScale` 2-3). Off: the same sphere is smooth and the continents look flat; the silhouette and geometry are identical (a normal map changes shading only, not the mesh).
- Toggling the map sets `material.needsUpdate = true`, because it adds/removes a shader define.

## Notes

- The dev console was clean for all three scenes in my test run (Chrome, software WebGL).
- `earth.jpg` (48 MB) is kept in `lab11/textures/` but not imported, so it is not part of the build; `earth_4k.jpg` is.
