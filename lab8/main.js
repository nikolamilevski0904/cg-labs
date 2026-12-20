import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/Addons.js'
import GUI from 'three/examples/jsm/libs/lil-gui.module.min.js'

// ---------------------------------------------------------------------------
// Scene: 4 boxes at increasing distance from the camera + two coplanar-ish planes
// ---------------------------------------------------------------------------
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x0f1419)

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 100)
camera.position.set(0, 10, 28)

// Four boxes, each further from the camera (camera is at z = 30)
const boxDepths = [15, 0, -15, -30]
boxDepths.forEach((z, i) => {
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(3, 3, 3),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(i / 4, 0.7, 0.55) }),
  )
  box.position.set(-9 + i * 6, 1.5, z)
  scene.add(box)
})

// Two big horizontal planes only 0.001 apart in y (the "z" of the plane's own normal).
// Their depth values are almost identical, so the depth buffer cannot always tell which is in front.
const PLANE_GAP = 0.001
const planeA = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0xff4444, side: THREE.DoubleSide }))
const planeB = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0x4488ff, side: THREE.DoubleSide }))
planeA.rotation.x = planeB.rotation.x = -Math.PI / 2
planeB.position.y = PLANE_GAP // B is (barely) above A: without z-fighting the whole floor is blue
scene.add(planeA, planeB)

// ---------------------------------------------------------------------------
// Depth visualisation: ONE material for every mesh in the scene.
// MeshDepthMaterial outputs gl_FragCoord.z as a grey value (0 = near plane, 1 = far plane).
// That value is the *non-linear* depth-buffer value, not the distance:
//   depth(d) = far / (far - near) * (1 - near / d)      (d = distance along the view axis)
// ---------------------------------------------------------------------------
const depthMaterial = new THREE.MeshDepthMaterial()

// DISPLAY AID (not part of the plain MeshDepthMaterial): three outputs grey = 1 - depth (white = near plane,
// black = far plane). Because depth is non-linear, nearly everything beyond a few units has 1 - depth ~ 0 and
// shows up pure black. Raising the grey to a power < 1 brightens the dark end so the falloff is visible.
// Set the exponent to 1 in the GUI to see the raw, unmodified depth values.
const boostUniform = { value: 0.2 }
depthMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uBoost = boostUniform
  shader.fragmentShader = shader.fragmentShader
    .replace('uniform float opacity;', 'uniform float opacity;\nuniform float uBoost;')
    .replace('vec3( 1.0 - fragCoordZ )', 'vec3( pow( 1.0 - fragCoordZ, uBoost ) )')
}

// ---------------------------------------------------------------------------
// Renderer. logarithmicDepthBuffer can only be chosen when the WebGL context is created,
// so the toggle destroys the renderer + canvas and builds a new one (and a new OrbitControls,
// which is bound to the old canvas).
// ---------------------------------------------------------------------------
const settings = {
  near: 0.1,
  far: 100,
  depthView: true,
  logDepth: false,
  boost: boostUniform.value,
}
let renderer, controls

function createRenderer() {
  if (renderer) {
    controls.dispose()
    renderer.setAnimationLoop(null)
    renderer.dispose()
    renderer.domElement.remove()
    renderer.forceContextLoss() // free the old WebGL context, browsers only allow ~16
  }
  renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: settings.logDepth })
  renderer.setSize(innerWidth, innerHeight)
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  document.body.prepend(renderer.domElement)
  controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, 0, 0)
  controls.maxPolarAngle = Math.PI / 2 - 0.01 // stay above the floor (from below the front/back roles of the planes swap)
  controls.update()
  renderer.setAnimationLoop(animate)
}

function applyDepthView() {
  // overrideMaterial replaces every material at render time; null restores the originals
  scene.overrideMaterial = settings.depthView ? depthMaterial : null
}

function applyCamera() {
  camera.near = settings.near
  camera.far = settings.far
  camera.updateProjectionMatrix() // projection matrix is cached: must be rebuilt after near/far change
}

// ---------------------------------------------------------------------------
// GUI
// ---------------------------------------------------------------------------
const gui = new GUI()
const nearCtrl = gui.add(settings, 'near', 0.001, 10, 0.001).name('near').onChange(applyCamera)
const farCtrl = gui.add(settings, 'far', 10, 10000, 1).name('far').onChange(applyCamera)
const depthViewCtrl = gui.add(settings, 'depthView').name('Depth material (overrideMaterial)').onChange(applyDepthView)
gui.add(settings, 'boost', 0.1, 1, 0.01).name('depth display exponent (1 = raw)').onChange((v) => (boostUniform.value = v))
gui.add(settings, 'logDepth').name('logarithmicDepthBuffer').onChange(createRenderer)

function setRange(near, far, depthView) {
  // Z-fighting is only visible with the normal colours (red vs blue plane): in the grey depth view
  // the two planes are almost the same grey, so the presets switch the view accordingly.
  settings.depthView = depthView
  depthViewCtrl.updateDisplay()
  applyDepthView()
  settings.near = near
  settings.far = far
  nearCtrl.updateDisplay()
  farCtrl.updateDisplay()
  applyCamera()
}
const presets = {
  'Z-fighting: near 0.01 / far 10000 (colour view)': () => setRange(0.01, 10000, false),
  'Fixed: near 0.5 / far 100 (colour view)': () => setRange(0.5, 100, false),
  'Default: near 0.1 / far 100 (depth view)': () => setRange(0.1, 100, true),
}
for (const [name, fn] of Object.entries(presets)) gui.add({ fn }, 'fn').name(name)

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------
const info = document.getElementById('info')

function animate() {
  controls.update()
  info.textContent =
    `near ${settings.near}  far ${settings.far}\n` +
    `logarithmicDepthBuffer: ${renderer.capabilities.logarithmicDepthBuffer}\n` +
    `camera distance: ${camera.position.length().toFixed(1)}`
  renderer.render(scene, camera)
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

applyCamera()
applyDepthView()
createRenderer()
