import { inWords } from './community'
import { CATEGORIES, LONGEST, REASONS, addressOf, dayInWords, dayOf, type Category, type Post, type Written } from './post'
import { button, field, node, sheet, status, submit } from './sheet'

/** The form for the text, the category and the day of a note. */
export function noteForm(old: Partial<Written> & { skiDate: string }, { act, save, cancel }: { act: string; save(written: Written): Promise<unknown>; cancel(): void }) {
  const form = node('form', '', 'note-form'),
    kinds = node('fieldset', '', 'kinds'),
    body = node('textarea'),
    count = node('small', '', 'count'),
    day = node('input'),
    trouble = status(true),
    row = node('div', '', 'row'),
    send = node('button', act, 'main')
  kinds.append(node('legend', 'What is it about?'))
  for (const [value, name] of Object.entries(CATEGORIES)) {
    const label = node('label'),
      input = node('input')
    Object.assign(input, { type: 'radio', name: 'category', value, checked: value === (old.category ?? 'conditions') })
    label.append(input, node('span', name))
    kinds.append(label)
  }
  Object.assign(body, { name: 'body', required: true, maxLength: LONGEST, rows: 4, value: old.body ?? '', placeholder: 'How was the snow? What should others know?' })
  const counted = () => (count.textContent = `${body.value.length} / ${LONGEST}`)
  body.oninput = counted
  counted()
  // It can already be tomorrow at the mountain.
  const today = dayOf(Date.now())
  Object.assign(day, { type: 'date', name: 'day', required: true, max: old.skiDate > today ? old.skiDate : today, value: old.skiDate })
  const text = field('Your note', body)
  text.append(count)
  send.type = 'submit'
  row.append(button('Cancel', cancel), send)
  form.append(kinds, text, field('Day on the mountain', day), trouble, row)
  form.onsubmit = (e) => {
    e.preventDefault()
    const category = new FormData(form).get('category') as Category,
      written = body.value.trim()
    if (!written) {
      trouble.textContent = 'Write something first.'
      return body.focus()
    }
    void submit(form, trouble, inWords, () => save({ body: written, category, skiDate: day.value }))
  }
  return { form, body }
}

/** Asks for a new note, or for changes to an `old` one. */
export async function write({ about, day, old }: { about: string; day: string; old?: Written }, save: (written: Written) => Promise<unknown>) {
  const { body, close, closed } = sheet(old ? 'Edit shared note' : 'Post shared note')
  const { form, body: text } = noteForm(
    { skiDate: day, ...old },
    { act: old ? 'Save note' : 'Post note', cancel: close, save: async (written) => (await save(written), close()) },
  )
  body.append(node('p', about, 'about'), node('p', 'Everyone can read it, with your username.'), form)
  text.focus()
  await closed
}

/** Asks why somebody reports a post. */
export async function report(save: (reason: string) => Promise<unknown>) {
  const { body, close, closed } = sheet('Report this note'),
    form = node('form', '', 'note-form'),
    trouble = status(true),
    row = node('div', '', 'row'),
    send = node('button', 'Send report', 'main')
  for (const [value, name] of Object.entries(REASONS)) {
    const label = node('label', '', 'reason'),
      input = node('input')
    Object.assign(input, { type: 'radio', name: 'reason', value, required: true })
    label.append(input, node('span', name))
    form.append(label)
  }
  send.type = 'submit'
  row.append(button('Cancel', close), send)
  form.append(trouble, row)
  form.onsubmit = (e) => {
    e.preventDefault()
    const reason = String(new FormData(form).get('reason'))
    void submit(form, trouble, inWords, async () => (await save(reason), close()))
  }
  body.append(node('p', 'The author does not see who sent it.'), form)
  await closed
}

const when = (time: number) => new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export interface CardActions {
  /** Whether the visitor wrote it. */
  mine: boolean
  edit(written: Written): Promise<unknown>
  remove(): Promise<unknown>
  report(): void
  /** The way from an address of the router to a link. */
  href(path: string): string
}
/** One post in a feed. The links carry `data-route`, which the router follows. */
export function postCard(post: Post, actions: CardActions) {
  const card = node('article', '', 'post')
  const linked = (text: string, path: string, className = '') => {
    const a = node('a', text, className)
    a.href = actions.href(path)
    a.dataset.route = path
    return a
  }
  const place = post.targetName ?? (post.targetType === 'pin' ? 'Pin on the map' : '')
  function rest(focus?: 'edit' | 'remove') {
    const head = node('header'),
      row = node('div', '', 'row'),
      trouble = status(true),
      where = linked([post.mountainName, place].filter(Boolean).join(' · '), addressOf(post), 'where'),
      time = node('time', when(post.createdAt))
    time.dateTime = new Date(post.createdAt).toISOString()
    head.append(
      linked('@' + post.handle, '/u/' + post.handle, 'by'),
      node('span', CATEGORIES[post.category] ?? CATEGORIES.note, 'kind ' + (post.category in CATEGORIES ? post.category : 'note')),
      time,
    )
    row.append(linked('Open on the map', addressOf(post)))
    if (actions.mine) {
      const edit = button('Edit', change),
        remove = button('Delete', () => {
          const cancel = button('Cancel', () => rest('remove'))
          const sure = button('Confirm delete', () => void actions.remove().catch((error) => (trouble.textContent = inWords(error))), 'sure')
          row.replaceChildren(cancel, sure)
          cancel.focus()
        })
      row.append(edit, remove)
      if (focus) queueMicrotask(() => (focus === 'edit' ? edit : remove).focus())
    } else row.append(button('Report', actions.report))
    card.replaceChildren(
      head,
      where,
      node('p', post.body, 'text'),
      node('small', 'Skied ' + dayInWords(post.skiDate) + (post.updatedAt > post.createdAt ? ' · Edited' : '')),
      trouble,
      row,
    )
  }
  function change() {
    const { form, body } = noteForm(post, {
      act: 'Save note',
      cancel: () => rest('edit'),
      async save(written) {
        await actions.edit(written)
        Object.assign(post, written, { updatedAt: Math.max(Date.now(), post.createdAt + 1) })
        rest('edit')
      },
    })
    card.replaceChildren(node('p', [post.mountainName, place].filter(Boolean).join(' · '), 'about'), form)
    body.focus()
  }
  rest()
  return card
}
