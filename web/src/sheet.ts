import './account.css'

/** An element with text. Names and notes come from other people, so nothing here takes HTML. */
export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const el = document.createElement(tag)
  el.textContent = text
  el.className = className
  return el
}
export function button(text: string, act?: () => void, className = '') {
  const b = node('button', text, className)
  b.type = 'button'
  if (act) b.onclick = act
  return b
}
let hints = 0
/** A field with its name above it and a hint below. */
export function field<T extends HTMLElement>(name: string, input: T, hint = '') {
  const label = node('label')
  label.append(node('span', name), input)
  // The label also holds the hint and the choices of a list, which do not belong in the name.
  input.setAttribute('aria-label', name)
  if (hint) {
    const small = node('small', hint)
    small.id = 'hint-' + ++hints
    input.setAttribute('aria-describedby', small.id)
    label.append(small)
  }
  return label
}
/** A line that screen readers say when it changes. */
export function status(alert = false) {
  const p = node('p', '', alert ? 'trouble' : 'news')
  p.role = alert ? 'alert' : 'status'
  return p
}

let sheets = 0
/**
 * A dialog over the site or a map. `closed` resolves when it goes, also when the visitor goes back in the
 * history.
 */
export function sheet(title: string) {
  const dialog = node('dialog', '', 'sheet'),
    heading = node('h2', title),
    body = node('div'),
    dismiss = button('×', () => dialog.close(), 'dismiss')
  heading.id = 'sheet-' + ++sheets
  heading.tabIndex = -1
  dialog.setAttribute('aria-labelledby', heading.id)
  dismiss.setAttribute('aria-label', 'Close')
  dialog.append(dismiss, heading, body)
  const close = () => dialog.close()
  const closed = new Promise<void>((resolve) =>
    dialog.addEventListener(
      'close',
      () => {
        window.removeEventListener('popstate', close)
        dialog.remove()
        resolve()
      },
      { once: true },
    ),
  )
  window.addEventListener('popstate', close)
  document.body.append(dialog)
  dialog.showModal()
  return { dialog, heading, body, close, closed }
}
/** Runs what a form asks for once at a time, and says under it what went wrong. */
export async function submit(form: HTMLFormElement, trouble: HTMLElement, words: (error: unknown) => string, work: () => Promise<unknown>) {
  if (form.getAttribute('aria-busy') === 'true') return
  form.setAttribute('aria-busy', 'true')
  trouble.textContent = ''
  try {
    await work()
  } catch (error) {
    trouble.textContent = words(error)
  } finally {
    form.removeAttribute('aria-busy')
  }
}
