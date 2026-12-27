import backcountry from '../../mountains/killington/backcountry.geojson?raw'
import glades from '../../mountains/killington/glades.geojson?raw'
import pois from '../../mountains/killington/pois.geojson?raw'
import trails from '../../mountains/killington/trails.geojson?raw'
import { startAnalytics } from './analytics'

const analytics = startAnalytics({
  key: import.meta.env.VITE_POSTHOG_KEY,
  host: import.meta.env.VITE_POSTHOG_HOST,
})

document.addEventListener('click', event => {
  const link = (event.target as Element).closest<HTMLElement>('[data-cta]')
  if (link) analytics.track('cta_clicked', { cta: link.dataset.cta! })
})

for (const [layer, source] of Object.entries({ trails, glades, backcountry, pois })) {
  const count = JSON.parse(source).features.length
  document.querySelector(`[data-count="${layer}"]`)!.textContent = count ? `${count} mapped` : 'None yet'
}

const stage = document.querySelector<HTMLElement>('#stage')!
const liftButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-lift]')]
const pauseButton = document.querySelector<HTMLButtonElement>('.pause')!

async function startLiftScene() {
  const { mountLiftScene } = await import('./lift-scene')
  const scene = mountLiftScene(stage)
  if (!scene) return showProblem('The 3D models need a browser with WebGL 2.')

  const show = (button: HTMLButtonElement) => {
    scene.show(Number(button.dataset.lift))
    stage.setAttribute('aria-label', `3D model of the ${button.textContent} running`)
    for (const other of liftButtons) other.setAttribute('aria-pressed', String(other === button))
  }
  for (const button of liftButtons) {
    button.disabled = false
    button.addEventListener('click', () => show(button))
  }
  const label = () => { pauseButton.textContent = scene.playing() ? 'Pause' : 'Play' }
  pauseButton.disabled = false
  pauseButton.addEventListener('click', () => {
    scene.play(!scene.playing())
    label()
  })
  label()
  show(liftButtons[0])
}

function showProblem(text: string) {
  const message = document.createElement('p')
  message.textContent = text
  // Screen readers skip the contents of an image.
  stage.removeAttribute('role')
  stage.removeAttribute('aria-label')
  stage.append(message)
}

// Three.js is large, so it loads only when the visitor gets close to the models.
const nearby = new IntersectionObserver(
  ([entry]) => {
    if (!entry.isIntersecting) return
    nearby.disconnect()
    startLiftScene().catch(error => {
      showProblem('The 3D models did not load. Reload the page to try again.')
      throw error
    })
  },
  { rootMargin: '600px' },
)
nearby.observe(stage)
