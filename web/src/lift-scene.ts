import {
  ACESFilmicToneMapping, Color, DataTexture, DirectionalLight, EquirectangularReflectionMapping, FloatType,
  HemisphereLight, PCFSoftShadowMap, PerspectiveCamera, RGBAFormat, Scene, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { span } from '../../assets/lifts/src/span.js'

type Span = ReturnType<typeof span>

/** A small panorama with a bright sunset horizon, so metal and glass have something to reflect. */
function sunsetReflections() {
  const width = 128
  const height = 64
  const data = new Float32Array(width * height * 4)
  const horizonColor = new Color(0xffb76c)
  for (let y = 0; y < height; y++) {
    const altitude = y / height - 0.5
    const horizon = Math.exp(-Math.abs(altitude) * 16)
    const color = new Color(altitude < 0 ? 0x404058 : 0x889bd6).lerp(horizonColor, horizon).multiplyScalar(1 + 1.9 * horizon)
    for (let x = 0; x < width; x++) data.set([color.r, color.g, color.b, 1], 4 * (y * width + x))
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType)
  texture.mapping = EquirectangularReflectionMapping
  texture.needsUpdate = true
  return texture
}

/** Draws a moving lift line inside `container`. Returns null when WebGL 2 is unavailable. */
export function mountLiftScene(container: HTMLElement) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) return null

  const renderer = new WebGLRenderer({ canvas, context, alpha: true })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap

  const scene = new Scene()
  scene.environment = sunsetReflections()
  const key = new DirectionalLight(0xffba75, 3.9)
  key.position.set(74, 56, 32)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.normalBias = 0.06
  Object.assign(key.shadow.camera, { left: -54, right: 54, top: 54, bottom: -54, near: 1, far: 220 })
  const rim = new DirectionalLight(0xff985c, 3.2)
  rim.position.set(-2, 1, -2)
  scene.add(key, rim, new HemisphereLight(0xe5dcff, 0xc78187, 1.05))

  const camera = new PerspectiveCamera(30, 1, 0.5, 600)
  const controls = new OrbitControls(camera, canvas)
  controls.enableZoom = false
  controls.enablePan = false
  controls.minPolarAngle = Math.PI * 0.28
  controls.maxPolarAngle = Math.PI * 0.52
  controls.target.set(0, -4.5, 0)

  const spans = new Map<number, Span>()
  // Visitors who prefer reduced motion start paused and can still press Play.
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches
  let current: Span | undefined
  let elapsed = 0
  let previous = 0

  function draw() {
    renderer.render(scene, camera)
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container
    if (!width || !height) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    // The whole line fits on wide screens. Narrow screens get the nearer half.
    const visibleWidth = camera.aspect > 1.4 ? 96 : 50
    const distance = visibleWidth / camera.aspect / (2 * Math.tan((camera.fov * Math.PI) / 360))
    const direction = camera.position.clone().sub(controls.target)
    if (!direction.lengthSq() || !previous) direction.copy(new Vector3(-0.32, 0.3, 1))
    camera.position.copy(direction.setLength(Math.max(distance, 48)).add(controls.target))
    controls.update()
    draw()
  }

  function frame(now: number) {
    if (previous && playing) elapsed += Math.min(0.1, (now - previous) / 1000)
    previous = now
    current?.update(elapsed)
    draw()
  }

  container.append(canvas)
  new ResizeObserver(resize).observe(container)
  new IntersectionObserver(([entry]) => {
    renderer.setAnimationLoop(entry.isIntersecting ? frame : null)
  }).observe(container)

  return {
    playing: () => playing,
    play(value: boolean) {
      playing = value
    },
    /** 0 is K-1, 1 is Snowdon Six, 2 is Skye Peak. */
    show(lift: number) {
      if (current) scene.remove(current.group)
      if (!spans.has(lift)) spans.set(lift, span(lift))
      current = spans.get(lift)!
      current.update(elapsed)
      scene.add(current.group)
      resize()
      container.classList.add('ready')
    },
  }
}
