import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/Addons.js'
import GUI from 'three/examples/jsm/libs/lil-gui.module.min.js'

// One renderer / canvas shared by the three TODO parts; the GUI switches between them.
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
document.body.prepend(renderer.domElement)
renderer.setScissorTest(true) // every render below draws into a sub-rectangle only

const labelsEl = document.getElementById('labels')
const swatchEl = document.getElementById('swatch')

function makeScenePart(background, cameraPos) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(background)
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100)
  camera.position.set(...cameraPos)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enabled = false
  return { scene, camera, controls }
}

// Draw `scene` into several side-by-side views. Each view = { label, before() } where before() sets
// the renderer state (output colour space / tone mapping) used for that part of the screen.
function renderViews(part, views) {
  const w = innerWidth
  const h = innerHeight
  const vw = Math.floor(w / views.length)
  views.forEach((view, i) => {
    renderer.setViewport(i * vw, 0, vw, h) // where to draw
    renderer.setScissor(i * vw, 0, vw, h) // clip + clear only this rectangle
    part.camera.aspect = vw / h // aspect of ONE view, otherwise the picture is squashed
    part.camera.updateProjectionMatrix()
    view.before()
    renderer.render(part.scene, part.camera)
  })
}

function setLabels(texts) {
  labelsEl.innerHTML = texts.map((t) => `<div><span>${t}</span></div>`).join('')
}

// ===========================================================================
// TODO 1: colour management + sRGB vs linear output
// ===========================================================================
const part1 = makeScenePart(0x202020, [0, 6, 8.5])
const part1Colors = [] // [object, key, hex]: re-applied when ColorManagement is toggled

function track(object, key, hex) {
  object[key].set(hex)
  part1Colors.push([object, key, hex])
}

{
  // Mid-grey surface. 0x808080 = 50% in sRGB *numbers*, but only ~21.6% in linear light.
  const floorMat = new THREE.MeshStandardMaterial({ roughness: 1 })
  track(floorMat, 'color', 0x808080)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), floorMat)
  floor.rotation.x = -Math.PI / 2
  part1.scene.add(floor)

  const ballMat = new THREE.MeshStandardMaterial({ roughness: 0.6 })
  track(ballMat, 'color', 0xc0603a)
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.8, 48, 32), ballMat)
  ball.position.y = 0.8
  part1.scene.add(ball)

  // Two IDENTICAL point lights at different positions; their light cones overlap in the middle.
  // Where they overlap, radiance adds up. Adding is only physically right in LINEAR space.
  for (const x of [-2.5, 2.5]) {
    const light = new THREE.PointLight(0xffffff, 14, 0, 2)
    light.position.set(x, 1.6, 1)
    part1.scene.add(light)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshBasicMaterial())
    bulb.position.copy(light.position)
    part1.scene.add(bulb)
    track(light, 'color', 0xffffff)
    track(bulb.material, 'color', 0xffffff)
  }
}

function colorSpaceView(label, space) {
  return {
    label,
    before: () => {
      renderer.toneMapping = THREE.NoToneMapping // keep tone mapping out of this comparison
      renderer.outputColorSpace = space
    },
  }
}
const part1Views = [
  // Correct pipeline: lighting is computed in linear space, then encoded to sRGB for the monitor.
  colorSpaceView('outputColorSpace = SRGBColorSpace (correct)', THREE.SRGBColorSpace),
  // No encoding: the linear values are sent to a monitor that expects sRGB-encoded values -> looks too dark.
  colorSpaceView('outputColorSpace = LinearSRGBColorSpace (no gamma)', THREE.LinearSRGBColorSpace),
]

const state1 = { colorManagement: true }
function applyColorManagement() {
  // ColorManagement.enabled is read at the moment a Color is *set* from a hex / sRGB value
  // (hex -> linear conversion). Already-converted colours do not change, so we set them again.
  THREE.ColorManagement.enabled = state1.colorManagement
  for (const [object, key, hex] of part1Colors) object[key].set(hex)
  part1.scene.background.set(0x202020)
}

// ===========================================================================
// TODO 2: HDR + tone mapping
// ===========================================================================
const part2 = makeScenePart(0x101010, [0, 3.5, 7.5])
const state2 = { intensity: 30, exposure: 1 }
const hdrLight = new THREE.PointLight(0xffffff, state2.intensity, 0, 2)
hdrLight.position.set(0, 2, 1.2)
{
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.9 }))
  floor.rotation.x = -Math.PI / 2
  part2.scene.add(floor)
  // grey + saturated colours: tone mapping treats bright and saturated colours differently
  const colors = [0x808080, 0xff3030, 0x30ff30, 0x3060ff]
  colors.forEach((c, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.45, 32, 24), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }))
    m.position.set(-1.5 + i * 1, 0.45, 0)
    part2.scene.add(m)
  })
  part2.scene.add(hdrLight)
}
// Tone mapping is done in the material shader, once per draw: set it before each render().
function toneView(label, mapping) {
  return {
    label,
    before: () => {
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = mapping
    },
  }
}
const part2Views = [
  toneView('NoToneMapping (values > 1 clip to white)', THREE.NoToneMapping),
  toneView('ReinhardToneMapping', THREE.ReinhardToneMapping),
  toneView('ACESFilmicToneMapping', THREE.ACESFilmicToneMapping),
]

// ===========================================================================
// TODO 3: HSV -> RGB (own implementation, no THREE.Color.setHSL)
// ===========================================================================
const part3 = makeScenePart(0x20242a, [0, 0, 5])

// h in degrees [0, 360), s and v in [0, 1]. Returns [r, g, b] in [0, 1] (sRGB-encoded values).
// Idea: the hue circle is split into six 60-degree sectors. In each sector one channel is at max (v),
// one at min (v * (1 - s)) and the third one ramps linearly between them.
function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360
  const c = v * s // chroma = max - min
  const hp = h / 60 // sector index 0..5.99
  const x = c * (1 - Math.abs((hp % 2) - 1)) // the ramping channel (rises, then falls)
  let r = 0
  let g = 0
  let b = 0
  if (hp < 1) [r, g, b] = [c, x, 0]
  else if (hp < 2) [r, g, b] = [x, c, 0]
  else if (hp < 3) [r, g, b] = [0, c, x]
  else if (hp < 4) [r, g, b] = [0, x, c]
  else if (hp < 5) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const m = v - c // lift all channels so the largest one equals v
  return [r + m, g + m, b + m]
}
// quick self-test, results appear in the console
const close = (a, b) => a.every((n, i) => Math.abs(n - b[i]) < 1e-9)
console.assert(close(hsvToRgb(0, 1, 1), [1, 0, 0]), 'red')
console.assert(close(hsvToRgb(120, 1, 1), [0, 1, 0]), 'green')
console.assert(close(hsvToRgb(240, 1, 1), [0, 0, 1]), 'blue')
console.assert(close(hsvToRgb(60, 1, 0.5), [0.5, 0.5, 0]), 'dark yellow')
console.assert(close(hsvToRgb(200, 0, 0.7), [0.7, 0.7, 0.7]), 'no saturation = grey')

const state3 = { h: 200, s: 0.7, v: 0.9 }
const flatMat = new THREE.MeshBasicMaterial() // shows the exact colour, no lighting
const litMat = new THREE.MeshStandardMaterial({ roughness: 0.4 }) // same colour, lit
const flatBall = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), flatMat)
const litTorus = new THREE.Mesh(new THREE.TorusKnotGeometry(0.7, 0.25, 128, 24), litMat)
flatBall.position.x = -1.6
litTorus.position.x = 1.6
part3.scene.add(flatBall, litTorus, new THREE.AmbientLight(0xffffff, 0.4))
const key = new THREE.DirectionalLight(0xffffff, 2.5)
key.position.set(2, 3, 4)
part3.scene.add(key)

function applyHsv() {
  const [r, g, b] = hsvToRgb(state3.h, state3.s, state3.v)
  // HSV values are *sRGB-encoded* numbers (what you see in a colour picker). Tell three.js that,
  // so it converts them to linear for lighting. Without the SRGBColorSpace argument they would be
  // taken as already-linear and the colour would look washed out.
  flatMat.color.setRGB(r, g, b, THREE.SRGBColorSpace)
  litMat.color.setRGB(r, g, b, THREE.SRGBColorSpace)
  const to255 = (n) => Math.round(n * 255)
  const css = `rgb(${to255(r)}, ${to255(g)}, ${to255(b)})`
  swatchEl.querySelector('i').style.background = css
  swatchEl.querySelector('b').textContent =
    `H ${state3.h.toFixed(0)}  S ${state3.s.toFixed(2)}  V ${state3.v.toFixed(2)}\n` +
    `RGB ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}\n${css}\n#${flatMat.color.getHexString(THREE.SRGBColorSpace)}`
}

// ===========================================================================
// GUI + part switching
// ===========================================================================
const parts = { 'TODO 1 - sRGB vs linear': 1, 'TODO 2 - Tone mapping': 2, 'TODO 3 - HSV': 3 }
const ui = { part: 1 }
const gui = new GUI()
gui.add(ui, 'part', parts).name('Part').onChange((n) => switchPart(Number(n)))
const f1 = gui.addFolder('TODO 1: colour management')
const f2 = gui.addFolder('TODO 2: tone mapping')
const f3 = gui.addFolder('TODO 3: HSV')

const cmCtrl = f1.add(state1, 'colorManagement').name('ColorManagement.enabled').onChange(applyColorManagement)

f2.add(state2, 'intensity', 2, 400, 1).name('light intensity').onChange((v) => (hdrLight.intensity = v))
f2.add(state2, 'exposure', 0.05, 4, 0.01).name('toneMappingExposure').onChange((v) => (renderer.toneMappingExposure = v))

for (const [name, min, max, step] of [['h', 0, 360, 1], ['s', 0, 1, 0.01], ['v', 0, 1, 0.01]]) {
  f3.add(state3, name, min, max, step).name(name.toUpperCase()).onChange(applyHsv)
}

const partObjects = { 1: part1, 2: part2, 3: part3 }
const partFolders = { 1: f1, 2: f2, 3: f3 }

function switchPart(n) {
  ui.part = n
  for (const k of [1, 2, 3]) {
    partObjects[k].controls.enabled = k === n
    partFolders[k].show(k === n)
  }
  // ColorManagement only belongs to TODO 1: make sure the other parts use the proper pipeline
  if (n !== 1 && !state1.colorManagement) {
    state1.colorManagement = true
    cmCtrl.updateDisplay()
    applyColorManagement()
  }
  swatchEl.style.display = n === 3 ? 'block' : 'none'
  setLabels(n === 1 ? part1Views.map((v) => v.label) : n === 2 ? part2Views.map((v) => v.label) : [])
}

addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight))

applyColorManagement()
applyHsv()
switchPart(1)

renderer.setAnimationLoop(() => {
  const part = partObjects[ui.part]
  part.controls.update()
  if (ui.part === 1) renderViews(part, part1Views)
  else if (ui.part === 2) renderViews(part, part2Views)
  else {
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.NoToneMapping
    renderViews(part, [{ before() {} }])
  }
})
