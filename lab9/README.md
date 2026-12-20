# Lab 9 - Lights, shadows, shading algorithms

Run: `npm run dev`, open `http://localhost:5173/lab9/`.

Scene: floor, sphere, cube and torus (`MeshStandardMaterial`), OrbitControls, `AmbientLight` (0.15), `DirectionalLight` (sun), `PointLight`, a back row of three spheres for the shading comparison, and a shadow-casting `SpotLight`. The "Studio" lil-gui panel has position and intensity for each light.

## Shadows

Shadows need three opt-ins: `renderer.shadowMap.enabled = true`, `light.castShadow = true` and `mesh.castShadow` / `mesh.receiveShadow`. The light renders the scene from its own point of view into a depth texture (shadow map); a surface point is in shadow if something nearer to the light is stored at its texel. The directional light's shadow camera is orthographic, the box (-10..10) is kept tight so the 2048 map has more texels per world unit.

### Shadow acne and the bias values

Final values: **`shadow.bias = -0.0005`, `shadow.normalBias = 0.02`** (sun and spot).

- Acne = a lit surface shadowing itself. The map has limited resolution, a texel covers a slanted patch of surface, so some points on that patch are *behind* the stored depth and wrongly count as shadowed (moire / speckle). It is worst when light hits the surface at a grazing angle and with small maps.
- `bias` shifts the depth comparison; `normalBias` moves the lookup point along the surface normal (world units), which copes better with slopes.
- Too much bias gives "peter-panning": the shadow detaches from the object's base.
- Observation: three.js renders the *back* faces into the shadow map by default (`material.shadowSide = null`), which already hides most acne on closed objects and makes a single-sided floor not appear in the map at all. To see classic acne the GUI has "front faces in shadow map"; the **Show acne** button sets bias 0, normalBias 0, a 512 map, front faces and a low sun (speckle on the box, sphere and torus). **Fixed values** restores the values above and the speckle is gone.

## Shading algorithms (back row: Flat, Lambert, Phong)

| Sphere | Material | What you see |
|--------|----------|--------------|
| Flat | `MeshPhongMaterial({ flatShading: true })` | one normal per triangle: visible facets, faceted highlight |
| Lambert | `MeshLambertMaterial` | diffuse only (`N.L`): smooth, matte, **no specular highlight** |
| Phong | `MeshPhongMaterial` (shininess 80) | diffuse + **specular highlight** (bright spot, tightness = shininess), smooth normals |

The three spheres share geometry (20x14 segments) and colour, so the only differences are the normals (flat vs smooth) and the specular term (Lambert vs Phong). Note: three.js evaluates Lambert per fragment in current versions, so it differs from textbook Gouraud shading only by being diffuse-only.

## SpotLight

`angle` is the half opening of the cone (radians), `penumbra` (0..1) the fraction of the cone that fades softly at the edge; both are in the "SpotLight" folder. `SpotLightHelper` draws the cone and `CameraHelper(spot.shadow.camera)` draws the perspective frustum used for its shadow map (its fov follows `angle`). Increase `angle` and the frustum widens; the same 1024 map is then stretched over more floor, so the shadow gets blockier.
