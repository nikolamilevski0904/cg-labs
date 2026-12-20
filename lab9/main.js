import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/Addons.js'
import GUI from 'three/examples/jsm/libs/lil-gui.module.min.js'

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x0f1419)
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 100)
camera.position.set(0, 7, 14)

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
document.body.appendChild(renderer.domElement)

// TODO 2: shadows are OFF by default. Two switches are needed: the renderer must allocate
// shadow maps, and every light / mesh must opt in (castShadow / receiveShadow).
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap // percentage-closer filtering: softens the shadow edge

const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(0, 1.5, 0)
controls.update()

// ---------------------------------------------------------------------------
// TODO 1: floor + sphere + cube + torus (MeshStandardMaterial = physically based)
// ---------------------------------------------------------------------------
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(30, 20),
  new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 }),
)
floor.rotation.x = -Math.PI / 2 // PlaneGeometry faces +z, rotate so it faces up
floor.receiveShadow = true
scene.add(floor)

function makeObject(geometry, color, x, y) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.1 }))
  mesh.position.set(x, y, 0)
  mesh.castShadow = true
  mesh.receiveShadow = true // objects can shadow each other / themselves
  scene.add(mesh)
  return mesh
}
makeObject(new THREE.SphereGeometry(1, 48, 32), 0xe05555, -3.5, 1)
makeObject(new THREE.BoxGeometry(1.8, 1.8, 1.8), 0x55aa55, 0, 0.9)
makeObject(new THREE.TorusGeometry(0.9, 0.35, 24, 64), 0x5588dd, 3.5, 1.35)

// Three light types
const ambient = new THREE.AmbientLight(0xffffff, 0.15) // flat fill, no direction, no shadows
scene.add(ambient)

// DirectionalLight: parallel rays (like the sun), only the direction position -> target matters.
const sun = new THREE.DirectionalLight(0xffffff, 2)
sun.position.set(6, 10, 5)
sun.castShadow = true
// Shadow camera = an orthographic camera placed at the light. It must cover everything that
// casts/receives shadows, but not much more: a tight box = more shadow-map texels per world unit.
sun.shadow.camera.left = -10
sun.shadow.camera.right = 10
sun.shadow.camera.top = 10
sun.shadow.camera.bottom = -10
sun.shadow.camera.near = 1
sun.shadow.camera.far = 30
sun.shadow.mapSize.set(2048, 2048)
// SHADOW ACNE: the shadow map stores depth with limited resolution, so a lit surface compares its own
// depth with a map texel that is slightly *closer* than the surface (the texel covers a slanted area)
// and wrongly decides it is in shadow -> stripes/moire on lit surfaces. Fix = push the comparison away:
//   bias        shifts the stored depth (in depth units). Negative = surface needs to be further behind.
//   normalBias  moves the lookup position along the surface normal (in world units). Handles slanted
//               surfaces better and does not detach the shadow as much when bias gets large.
// Too much bias -> "peter-panning": the shadow floats away from the object's contact point.
sun.shadow.bias = -0.0005
sun.shadow.normalBias = 0.02
scene.add(sun)

const point = new THREE.PointLight(0xffaa66, 60, 0, 2) // omnidirectional bulb, decay 2 = physically based
point.position.set(-5, 3, 4)
scene.add(point)
const pointHelper = new THREE.PointLightHelper(point, 0.2)
scene.add(pointHelper)

// ---------------------------------------------------------------------------
// TODO 2b: shading algorithm comparison. Same geometry / colour, only the shading differs.
// ---------------------------------------------------------------------------
const shadingSpheres = []
const shadingDefs = [
  // Flat: one normal per triangle -> faceted look. (Phong shading model, so the highlight is also faceted.)
  ['Flat', new THREE.MeshPhongMaterial({ color: 0xdddddd, flatShading: true, shininess: 80 })],
  // Lambert: diffuse only: brightness = max(0, N.L). No specular term -> no highlight at all.
  ['Lambert', new THREE.MeshLambertMaterial({ color: 0xdddddd })],
  // Phong: diffuse + specular (shininess = highlight tightness), smooth interpolated normals.
  ['Phong', new THREE.MeshPhongMaterial({ color: 0xdddddd, shininess: 80, specular: 0xffffff })],
]
shadingDefs.forEach(([name, material], i) => {
  // few segments on purpose: makes the flat-shaded facets obvious
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), material)
  mesh.name = name
  mesh.position.set(-3.5 + i * 3.5, 1, -5)
  mesh.castShadow = mesh.receiveShadow = true
  scene.add(mesh)
  shadingSpheres.push(mesh)
})

// ---------------------------------------------------------------------------
// TODO 2c: SpotLight with shadows. Its shadow camera is a PERSPECTIVE camera (fov follows `angle`).
// ---------------------------------------------------------------------------
const spot = new THREE.SpotLight(0x88ccff, 150, 0, Math.PI / 7, 0.3, 2)
spot.position.set(-2, 7, 6)
spot.target.position.set(0, 0, 2)
spot.castShadow = true
spot.shadow.mapSize.set(1024, 1024)
spot.shadow.camera.near = 2
spot.shadow.camera.far = 20
spot.shadow.bias = -0.0005
spot.shadow.normalBias = 0.02
scene.add(spot, spot.target)
const spotHelper = new THREE.SpotLightHelper(spot) // the cone itself
const shadowHelper = new THREE.CameraHelper(spot.shadow.camera) // the frustum used to render its shadow map
scene.add(spotHelper, shadowHelper)

// ---------------------------------------------------------------------------
// GUI
// ---------------------------------------------------------------------------
const gui = new GUI({ title: 'Studio' })

function lightFolder(parent, name, light, intensityMax, helpers = []) {
  const f = parent.addFolder(name)
  f.add(light, 'visible')
  f.add(light, 'intensity', 0, intensityMax, 0.01)
  for (const axis of ['x', 'y', 'z']) f.add(light.position, axis, -15, 15, 0.1).name(`pos ${axis}`)
  f.onChange(() => helpers.forEach((h) => h.update()))
  return f
}

const ambientFolder = gui.addFolder('Ambient')
ambientFolder.add(ambient, 'intensity', 0, 2, 0.01)

const sunFolder = lightFolder(gui, 'Directional (sun)', sun, 6)
lightFolder(gui, 'Point', point, 200, [pointHelper])

const sunShadow = gui.addFolder('Sun shadow (acne)')
sunShadow.add(sun, 'castShadow')
sunShadow.add(sun.shadow, 'bias', -0.01, 0.01, 0.0001)
sunShadow.add(sun.shadow, 'normalBias', 0, 0.3, 0.001)
const mapSizeCtrl = sunShadow.add({ size: 2048 }, 'size', [256, 512, 1024, 2048, 4096]).name('map size').onChange((v) => {
  sun.shadow.mapSize.set(v, v)
  sun.shadow.map?.dispose() // force reallocation of the render target at the new size
  sun.shadow.map = null
})
// three.js renders BACK faces into the shadow map by default (material.shadowSide = null -> opposite of
// material.side). The depth stored is then far behind the lit front face, which already hides most acne.
// Rendering FRONT faces is the textbook setup where acne shows up, so the demo can switch to it.
const shadowState = { frontFaces: false }
function setShadowSide(front) {
  shadowState.frontFaces = front
  scene.traverse((o) => {
    if (o.isMesh && o.castShadow || o === floor) o.material.shadowSide = front ? THREE.FrontSide : null
  })
}
sunShadow.add(shadowState, 'frontFaces').name('front faces in shadow map').onChange(setShadowSide)
const refreshShadowGui = () => [sunShadow, sunFolder].forEach((f) => f.controllers.forEach((c) => c.updateDisplay()))
// Presets. A coarse map (512) makes each texel cover more floor, which makes acne obvious on the slanted surfaces.
sunShadow.add({
  acne: () => {
    sun.shadow.bias = 0
    sun.shadow.normalBias = 0
    mapSizeCtrl.setValue(512)
    setShadowSide(true)
    sun.position.y = 3 // acne is worst when light hits surfaces at a grazing angle
    refreshShadowGui()
  },
}, 'acne').name('Show acne')
sunShadow.add({
  fix: () => {
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.02
    mapSizeCtrl.setValue(2048)
    setShadowSide(false)
    sun.position.y = 10
    refreshShadowGui()
  },
}, 'fix').name('Fixed values')

const spotFolder = lightFolder(gui, 'SpotLight', spot, 500, [spotHelper, shadowHelper])
// angle = half-opening of the cone; penumbra = fraction of the cone that fades out softly (0 hard, 1 all soft)
// (SpotLightShadow rebuilds its camera fov from `angle` every frame, so the shadow frustum helper follows)
spotFolder.add(spot, 'angle', 0.05, Math.PI / 2, 0.01)
spotFolder.add(spot, 'penumbra', 0, 1, 0.01)
spotFolder.add(spot.target.position, 'x', -10, 10, 0.1).name('target x')
spotFolder.add(spot.target.position, 'z', -10, 10, 0.1).name('target z')
spotFolder.add(spotHelper, 'visible').name('cone helper')
spotFolder.add(shadowHelper, 'visible').name('shadow camera helper')

// Material overrides for the three comparison spheres
const shadingFolder = gui.addFolder('Shading spheres')
shadingFolder.add({ wire: false }, 'wire').name('wireframe').onChange((v) => shadingSpheres.forEach((s) => (s.material.wireframe = v)))

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

renderer.setAnimationLoop(() => {
  controls.update()
  spotHelper.update() // helpers do not follow the light automatically
  shadowHelper.update()
  renderer.render(scene, camera)
})
