import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/Addons.js'
import GUI from 'three/examples/jsm/libs/lil-gui.module.min.js'
import boxUrl from './textures/boxTexture.jpg?url' // Vite resolves the path in dev and build
import diceUrl from './textures/dice_unwrap.png?url'
import earthUrl from './textures/earth_4k.jpg?url' // 4096x2048 copy of earth.jpg (original is 16200x8100, ~700 MB of GPU memory)
import normalUrl from './textures/EarthNormal.png?url'

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
document.body.prepend(renderer.domElement)
const maxAnisotropy = renderer.capabilities.getMaxAnisotropy()
const hintEl = document.getElementById('hint')

const loader = new THREE.TextureLoader()

function makePart(background, cameraPos, hint) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(background)
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200)
  camera.position.set(...cameraPos)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enabled = false
  return { scene, camera, controls, hint, update() {} }
}

// ===========================================================================
// Scene 1: box + ground with a tiled texture. Wrap, repeat, filters, anisotropy.
// ===========================================================================
const part1 = makePart(0x1a1f26, [3.5, 2.5, 5], 'Zoom in close to see magFilter (Nearest = blocky), look at the ground from a low angle to see minFilter / anisotropy.')

// COLOUR textures hold sRGB-encoded pixels, so tell three.js: it decodes them to linear in the shader
// (lighting maths is linear) and encodes again on output. Forgetting this makes the texture look washed out.
const boxTex = loader.load(boxUrl)
boxTex.colorSpace = THREE.SRGBColorSpace
const groundTex = loader.load(boxUrl) // same image (cached by the browser), separate sampler settings: the ground tiles more
groundTex.colorSpace = THREE.SRGBColorSpace
const GROUND_TILES = 6 // extra tiling of the ground relative to the GUI "repeat"
const tex1 = [boxTex, groundTex]

const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial({ map: boxTex }))
box.position.y = 1
const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ map: groundTex }))
ground.rotation.x = -Math.PI / 2
part1.scene.add(box, ground, new THREE.AmbientLight(0xffffff, 0.8))
const sun1 = new THREE.DirectionalLight(0xffffff, 2)
sun1.position.set(4, 8, 5)
part1.scene.add(sun1)
part1.camera.position.set(3.5, 2.5, 5)
part1.controls.target.set(0, 1, 0)
part1.update = (dt) => { box.rotation.y += dt * 0.2 }

const s1 = {
  wrapS: THREE.RepeatWrapping,
  wrapT: THREE.RepeatWrapping,
  repeatX: 1,
  repeatY: 1,
  magFilter: THREE.LinearFilter,
  minFilter: THREE.LinearMipmapLinearFilter,
  anisotropy: 1,
}
function applySampler() {
  tex1.forEach((t, i) => {
    t.wrapS = s1.wrapS // U direction
    t.wrapT = s1.wrapT // V direction
    // repeat scales the UVs: uv' = uv * repeat. Values > 1 sample outside [0,1] and wrapS/T decides what happens.
    const k = i === 1 ? GROUND_TILES : 1
    t.repeat.set(s1.repeatX * k, s1.repeatY * k)
    // Magnification (texel bigger than a pixel): Nearest = blocky, Linear = bilinear blur.
    t.magFilter = s1.magFilter
    // Minification (texel smaller than a pixel): without mipmaps (Nearest/Linear) the texture shimmers/aliases;
    // *Mipmap* variants pick a pre-shrunk level (and Linear between levels = trilinear).
    t.minFilter = s1.minFilter
    // Anisotropic filtering: takes several samples along the stretched footprint on surfaces seen at a grazing angle,
    // keeping them sharp instead of blurry. 1 = off.
    t.anisotropy = s1.anisotropy
    if (t.image) t.needsUpdate = true // filter / wrap parameters are uploaded to the GPU on update (before load, the loader does it)
  })
}
const wrapModes = { RepeatWrapping: THREE.RepeatWrapping, ClampToEdgeWrapping: THREE.ClampToEdgeWrapping, MirroredRepeatWrapping: THREE.MirroredRepeatWrapping }
const magModes = { NearestFilter: THREE.NearestFilter, LinearFilter: THREE.LinearFilter }
const minModes = {
  NearestFilter: THREE.NearestFilter,
  LinearFilter: THREE.LinearFilter,
  NearestMipmapNearestFilter: THREE.NearestMipmapNearestFilter,
  LinearMipmapNearestFilter: THREE.LinearMipmapNearestFilter,
  NearestMipmapLinearFilter: THREE.NearestMipmapLinearFilter,
  LinearMipmapLinearFilter: THREE.LinearMipmapLinearFilter,
}

// ===========================================================================
// Scene 2: a die. The UVs of every face are written by hand.
// ===========================================================================
const part2 = makePart(0x1a1f26, [3, 2.5, 4], 'Opposite faces sum to 7. Use "look at face" to check each side.')

// The atlas dice_unwrap.png is a cross: 4 columns x 3 rows, each cell 1/4 wide and 1/3 tall of the image.
// UV space: (0,0) = bottom-left of the image, (1,1) = top-right (v points UP, image rows count DOWN).
//
//   col:     0      1      2      3        cell (col,row) -> u: col/4 .. (col+1)/4
//   row 0           [6]                              v: 1-(row+1)/3 .. 1-row/3   (row 0 = top)
//   row 1   [4]     [3]    [2]    [1]
//   row 2           [5]
//
// Check against the annotation on the image: the corner between cell 6 and cell 3 is at (col 2 edge, row 1 edge)
// = u 2/4 = 0.5, v 1 - 1/3 = 0.667  ->  the [0.5, 0.66] marker.
//
// The atlas, folded as a cross, would put 6 opposite 5, 4 opposite 2 and 3 opposite 1 - not a real die.
// A cell is just a rectangle of pixels, so we simply choose which cell goes to which face so that
// opposite faces sum to 7:
//
//   face   normal  number   cell(col,row)   u range        v range
//   px     +x      1        (3,1)           0.75 .. 1.00   0.333 .. 0.667
//   nx     -x      6        (1,0)           0.25 .. 0.50   0.667 .. 1.000
//   py     +y      2        (2,1)           0.50 .. 0.75   0.333 .. 0.667
//   ny     -y      5        (1,2)           0.25 .. 0.50   0.000 .. 0.333
//   pz     +z      3        (1,1)           0.25 .. 0.50   0.333 .. 0.667
//   nz     -z      4        (0,1)           0.00 .. 0.25   0.333 .. 0.667
//   (1,2,3 meet counter-clockwise at the +x+y+z corner, like a western die)
const CELL = { 1: [3, 1], 2: [2, 1], 3: [1, 1], 4: [0, 1], 5: [1, 2], 6: [1, 0] }
// BoxGeometry face order is: +x, -x, +y, -y, +z, -z
const FACE_NUMBERS = [1, 6, 2, 5, 3, 4]
const FACE_NAMES = ['+x (1)', '-x (6)', '+y (2)', '-y (5)', '+z (3)', '-z (4)']

function cellRect(number, inset = 0.002) {
  const [col, row] = CELL[number]
  // small inset so bilinear filtering does not bleed in the neighbour cell's pixels
  return {
    u0: col / 4 + inset,
    u1: (col + 1) / 4 - inset,
    v0: 1 - (row + 1) / 3 + inset,
    v1: 1 - row / 3 - inset,
  }
}

const diceGeometry = new THREE.BoxGeometry(2, 2, 2)
{
  const uv = diceGeometry.attributes.uv // 24 vertices = 6 faces x 4; BoxGeometry fills each face as
  // (u0,v1) top-left, (u1,v1) top-right, (u0,v0) bottom-left, (u1,v0) bottom-right
  FACE_NUMBERS.forEach((number, face) => {
    const { u0, u1, v0, v1 } = cellRect(number)
    const i = face * 4
    uv.setXY(i + 0, u0, v1)
    uv.setXY(i + 1, u1, v1)
    uv.setXY(i + 2, u0, v0)
    uv.setXY(i + 3, u1, v0)
  })
  uv.needsUpdate = true
}
const diceTex = loader.load(diceUrl)
diceTex.colorSpace = THREE.SRGBColorSpace
diceTex.anisotropy = maxAnisotropy
const die = new THREE.Mesh(diceGeometry, new THREE.MeshStandardMaterial({ map: diceTex, roughness: 0.5 }))
part2.scene.add(die, new THREE.AmbientLight(0xffffff, 1.2))
const sun2 = new THREE.DirectionalLight(0xffffff, 1.5)
sun2.position.set(3, 5, 4)
part2.scene.add(sun2)

const s2 = { spin: true, lookAt: 'free' }
part2.update = (dt) => { if (s2.spin) die.rotation.y += dt * 0.5 }
function lookAtFace(name) {
  if (name === 'free') return
  const dirs = { '+x (1)': [1, 0, 0], '-x (6)': [-1, 0, 0], '+y (2)': [0, 1, 0.001], '-y (5)': [0, -1, 0.001], '+z (3)': [0, 0, 1], '-z (4)': [0, 0, -1] }
  s2.spin = false
  die.rotation.set(0, 0, 0)
  part2.camera.position.set(...dirs[name]).multiplyScalar(6)
  part2.controls.update()
}

// ===========================================================================
// Scene 3: Earth with colour map + normal map
// ===========================================================================
const part3 = makePart(0x05070a, [0, 0, 7], 'Move the light and toggle the normal map: the relief (mountains, ocean floor) only shows up with it.')
const earthTex = loader.load(earthUrl)
earthTex.colorSpace = THREE.SRGBColorSpace // colour data: sRGB
earthTex.anisotropy = maxAnisotropy
const normalTex = loader.load(normalUrl)
// NO colorSpace here (stays NoColorSpace = linear). A normal map is not a colour: R,G,B store the XYZ of a
// direction (x*0.5+0.5 ...). Decoding it as sRGB would apply a gamma curve to those numbers and bend every
// normal, so the lighting would be wrong.
normalTex.anisotropy = maxAnisotropy

const earthMat = new THREE.MeshStandardMaterial({ map: earthTex, normalMap: normalTex, roughness: 0.8, metalness: 0 })
const earth = new THREE.Mesh(new THREE.SphereGeometry(2, 128, 64), earthMat)
part3.scene.add(earth, new THREE.AmbientLight(0xffffff, 0.08))
const sun3 = new THREE.DirectionalLight(0xffffff, 3)
sun3.position.set(5, 2, 5)
part3.scene.add(sun3)
const sunMarker = new THREE.Mesh(new THREE.SphereGeometry(0.15), new THREE.MeshBasicMaterial({ color: 0xffdd55 }))
part3.scene.add(sunMarker)

const s3 = { normalMap: true, normalScale: 1, rotate: true, intensity: 3 }
part3.update = (dt) => {
  if (s3.rotate) earth.rotation.y += dt * 0.08
  sunMarker.position.copy(sun3.position).setLength(6) // marker = where the light comes from
}

// ===========================================================================
// GUI + scene switching
// ===========================================================================
const parts = { 'Scene 1 - Box texture': 1, 'Scene 2 - Die': 2, 'Scene 3 - Earth': 3 }
const ui = { part: 1 }
const gui = new GUI()
gui.add(ui, 'part', parts).name('Scene').onChange((n) => switchPart(Number(n)))
const f1 = gui.addFolder('Box texture')
const f2 = gui.addFolder('Die')
const f3 = gui.addFolder('Earth')
const folders = { 1: f1, 2: f2, 3: f3 }
const partObjects = { 1: part1, 2: part2, 3: part3 }

f1.add(s1, 'wrapS', wrapModes).onChange(applySampler)
f1.add(s1, 'wrapT', wrapModes).onChange(applySampler)
f1.add(s1, 'repeatX', 0.25, 6, 0.25).name('repeat x').onChange(applySampler)
f1.add(s1, 'repeatY', 0.25, 6, 0.25).name('repeat y').onChange(applySampler)
f1.add(s1, 'magFilter', magModes).onChange(applySampler)
f1.add(s1, 'minFilter', minModes).onChange(applySampler)
f1.add(s1, 'anisotropy', 1, maxAnisotropy, 1).onChange(applySampler)

f2.add(s2, 'spin')
f2.add(s2, 'lookAt', ['free', ...FACE_NAMES]).name('look at face').onChange(lookAtFace)

f3.add(s3, 'normalMap').name('normal map on').onChange((on) => {
  earthMat.normalMap = on ? normalTex : null
  earthMat.needsUpdate = true // adding/removing a map changes the shader (USE_NORMALMAP define)
})
f3.add(s3, 'normalScale', 0, 5, 0.05).onChange((v) => earthMat.normalScale.set(v, v))
f3.add(s3, 'rotate').name('auto-rotate')
f3.add(s3, 'intensity', 0, 8, 0.1).name('light intensity').onChange((v) => (sun3.intensity = v))
for (const axis of ['x', 'y', 'z']) f3.add(sun3.position, axis, -10, 10, 0.1).name(`light ${axis}`)

function switchPart(n) {
  ui.part = n
  for (const k of [1, 2, 3]) {
    partObjects[k].controls.enabled = k === n
    folders[k].show(k === n)
  }
  hintEl.textContent = partObjects[n].hint
}

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight)
  for (const p of Object.values(partObjects)) {
    p.camera.aspect = innerWidth / innerHeight
    p.camera.updateProjectionMatrix()
  }
})

part1.controls.target.set(0, 1, 0)
applySampler()
switchPart(1)

let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.1)
  last = now
  const part = partObjects[ui.part]
  part.update(dt)
  part.controls.update()
  renderer.render(part.scene, part.camera)
})
