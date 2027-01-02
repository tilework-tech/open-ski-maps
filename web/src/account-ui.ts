import type { Account, AccountService } from './account-service'
import { HANDLE_RULE, Trouble, isHandle, needsEmail, type Accounts, type Person, type Reason } from './auth'
import { inWords } from './community'
import { postList, type Site } from './feed'
import { button, field, node, sheet, status, submit } from './sheet'

const WHY: Record<Reason, [title: string, why: string]> = {
  offline: ['Save maps offline', 'You need a free account to save maps on this device. The download starts right after you sign in.'],
  group: ['Share your location', 'You need a free account to start a group. Friends who open your link need none.'],
  post: ['Share a note', 'You need a free account to post notes that everyone can read.'],
  delete: ['Delete a note', 'Sign in to delete your note.'],
  report: ['Report a note', 'You need a free account to report a note.'],
  account: ['Your account', 'Share notes, save maps offline and ski with friends.'],
}
const PASSWORD_RULE = 'At least 6 characters.'

function input(name: string, type: string, autocomplete: string, more: Partial<HTMLInputElement> = {}) {
  const el = node('input')
  Object.assign(el, { name, type, required: true, ...more })
  el.setAttribute('autocomplete', autocomplete)
  if (type !== 'password') {
    el.setAttribute('autocapitalize', 'none')
    el.spellcheck = false
  }
  return el
}
/** Types what a username can hold, so that nobody has to fight the rule. */
function handleField(value = '') {
  const el = input('handle', 'text', 'nickname', { value, minLength: 3, maxLength: 20 })
  el.oninput = () => {
    const at = el.selectionStart,
      clean = el.value.toLowerCase().replace(/[^a-z0-9_]/g, '')
    if (clean === el.value) return
    const shorter = el.value.length - clean.length
    el.value = clean
    if (at !== null) el.setSelectionRange(at - shorter, at - shorter)
  }
  return el
}
const google = () => {
  const b = button('Continue with Google', undefined, 'google')
  b.insertAdjacentHTML(
    'afterbegin',
    '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285f4" d="M46 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h12.4a10.6 10.6 0 0 1-4.6 7v5.7h7.4C43.5 37.2 46 31.4 46 24.5z"/><path fill="#34a853" d="M24 47c6.2 0 11.4-2 15.2-5.5l-7.4-5.7c-2 1.4-4.7 2.2-7.8 2.2-6 0-11-4-12.8-9.5H3.5v5.9A23 23 0 0 0 24 47z"/><path fill="#fbbc05" d="M11.2 28.5a13.8 13.8 0 0 1 0-8.9v-6H3.5a23 23 0 0 0 0 20.8z"/><path fill="#ea4335" d="M24 10c3.4 0 6.4 1.2 8.8 3.4l6.6-6.6A23 23 0 0 0 3.5 13.6l7.7 6C13 14 18 10 24 10z"/></svg>',
  )
  return b
}
function formOf(act: string, ...fields: HTMLElement[]) {
  const form = node('form'),
    trouble = status(true),
    send = node('button', act, 'main')
  send.type = 'submit'
  form.append(...fields, trouble, send)
  return { form, trouble, send }
}

/** Helps to confirm the email address of an account. `next` gets the account, or null when the visitor must sign in again. */
function confirmation(service: AccountService, { email }: Account, next: (account: Account | null) => void) {
  const box = node('div', '', 'confirm'),
    form = node('form'),
    check = node('button', 'I verified — refresh', 'main'),
    trouble = status(true),
    news = status(),
    again = button('Resend verification email', () => {
      trouble.textContent = ''
      news.textContent = 'Sending…'
      again.disabled = true
      service
        .sendConfirmation()
        .then(
          () => (news.textContent = `A new link is on its way to ${email}.`),
          (error) => {
            news.textContent = ''
            trouble.textContent = inWords(error)
          },
        )
        .finally(() => (again.disabled = false))
    }),
    row = node('div', '', 'row')
  check.type = 'submit'
  row.append(again, check)
  form.append(trouble, news, row)
  form.onsubmit = (e) => {
    e.preventDefault()
    news.textContent = ''
    void submit(form, trouble, inWords, async () => {
      const account = await service.refresh()
      if (account && !account.verified) throw new Trouble('Your email address is not confirmed yet. Open the link in the email first.')
      next(account)
    })
  }
  box.append(
    node('p', `Before you share, edit or report notes or start a group, open the link in our email to ${email}.`),
    node('p', 'No email? Look in your spam folder, or send it again. You can change a wrong address in your account.', 'small'),
    form,
  )
  return box
}

/**
 * Asks the visitor to sign in or to create an account, and says why. If `reason` needs one, it also asks
 * for a confirmed email address. Resolves with the person, or with nobody when the dialog is closed.
 */
export async function askToSignIn(reason: Reason, accounts: Accounts): Promise<Person | undefined> {
  const [title, why] = WHY[reason]
  const { heading, body, close, closed } = sheet(title)
  let person: Person | undefined,
    service: AccountService | undefined,
    open = true
  void closed.then(() => (open = false))

  /** Goes on with an account: to what it still lacks, or back to what the visitor wanted. */
  function enter(account: Account) {
    const known = accounts.remember(account)
    if (known && (account.verified || !needsEmail(reason))) {
      person = known
      close()
    } else if (!open) return
    else if (known) confirmEmail(account)
    else chooseName()
  }
  function confirmEmail(account: Account) {
    heading.textContent = 'Confirm your email'
    body.replaceChildren(
      confirmation(service!, account, (now) => {
        if (now) return enter(now)
        accounts.remember(null)
        choose('in')
      }),
    )
    heading.focus()
  }
  function chooseName() {
    const handle = handleField(),
      { form, trouble } = formOf('Save username', field('Username', handle, HANDLE_RULE + ' Everyone sees it on your notes.'))
    heading.textContent = 'Choose a username'
    form.onsubmit = (e) => {
      e.preventDefault()
      void submit(form, trouble, inWords, async () => enter(await service!.claim(handle.value)))
    }
    body.replaceChildren(form)
    handle.focus()
  }
  function reset(email: string) {
    const address = input('email', 'email', 'username', { value: email }),
      { form, trouble, send } = formOf('Email me a link', field('Email', address)),
      news = status()
    heading.textContent = 'Reset your password'
    form.onsubmit = (e) => {
      e.preventDefault()
      void submit(form, trouble, inWords, async () => {
        await service!.resetPassword(address.value.trim())
        news.textContent = `If ${address.value.trim()} has an account, a link is on its way. Look in your spam folder too.`
        send.textContent = 'Send it again'
      })
    }
    body.replaceChildren(form, news, button('Back to sign in', () => choose('in', address.value), 'quiet'))
    address.focus()
  }
  function choose(mode: 'in' | 'up', known = '') {
    const creating = mode === 'up',
      tabs = node('div', '', 'tabs'),
      email = input('email', 'email', 'username', { value: known }),
      password = input('password', 'password', creating ? 'new-password' : 'current-password', creating ? { minLength: 6 } : {}),
      handle = handleField(),
      trouble = status(true),
      withGoogle = google()
    for (const [value, name] of [
      ['in', 'Sign in'],
      ['up', 'Create account'],
    ] as const) {
      const tab = button(name, () => choose(value, email.value))
      tab.setAttribute('aria-pressed', String(value === mode))
      tabs.append(tab)
    }
    const { form, trouble: wrong } = formOf(
      creating ? 'Create my account' : 'Sign in with email',
      ...(creating ? [field('Username', handle, HANDLE_RULE)] : []),
      field('Email', email),
      field('Password', password, creating ? PASSWORD_RULE : ''),
    )
    form.onsubmit = (e) => {
      e.preventDefault()
      void submit(form, wrong, inWords, async () => {
        const address = email.value.trim()
        try {
          enter(await (creating ? service!.signUp(address, password.value, handle.value) : service!.signIn(address, password.value)))
        } catch (error) {
          // Somebody else took the name in the meantime. The account is there, and still needs one.
          const made = creating && (await service!.current().catch(() => null))
          if (!made) throw error
          enter(made)
        }
      })
    }
    // No other work may come before the window, or the browser blocks it.
    withGoogle.onclick = () => {
      trouble.textContent = ''
      withGoogle.disabled = true
      service!
        .google()
        .then(enter, (error) => (trouble.textContent = inWords(error)))
        .finally(() => (withGoogle.disabled = false))
    }
    heading.textContent = title
    body.replaceChildren(
      node('p', why, 'why'),
      tabs,
      withGoogle,
      trouble,
      node('p', 'or', 'or'),
      form,
      creating
        ? node('p', 'Only your username is public. Your email is used to sign in and to reset your password. We send you a link to confirm it.', 'small')
        : button('Forgot password?', () => reset(email.value), 'quiet'),
    )
    ;(creating ? handle : email).focus()
  }
  /** Brings the SDK. Someone who is signed in already goes straight on. */
  async function start() {
    const news = status()
    news.textContent = 'One moment…'
    body.replaceChildren(node('p', why, 'why'), news)
    try {
      service = await accounts.service()
      let account = await service.current()
      // The link can have been opened on another device.
      if (account && !account.verified && needsEmail(reason)) account = await service.refresh()
      if (!open) return
      if (account) enter(account)
      else choose(reason === 'account' ? 'in' : 'up')
    } catch (error) {
      if (!open) return
      console.error(error)
      news.textContent = 'Sign-in is out of reach right now. Check your connection.'
      body.append(button('Try again', () => void start(), 'main'))
    }
  }
  void start()
  await closed
  return person
}

/** The visitor's account: the username, the sign-in and everything they shared. */
export async function accountPage(host: HTMLElement, site: Site) {
  const { accounts, signal } = site,
    title = node('h1', 'Your account'),
    news = status(),
    notice = node('section', '', 'settings-box notice')
  host.replaceChildren(title, news)
  /** What a visitor without an account sees. */
  function welcome() {
    news.textContent = ''
    host.replaceChildren(
      title,
      node('p', 'Sign in to share notes about the snow, save maps offline and start a group with friends. Maps need no account.', 'lead'),
      button('Sign in or create account', () => void accounts.require('account').catch((error) => (news.textContent = inWords(error))), 'main'),
      news,
    )
  }
  async function draw() {
    news.textContent = 'Loading your account…'
    try {
      const service = await accounts.service(),
        account = await service.current()
      if (signal.aborted) return
      const person = accounts.remember(account)
      if (!account || !person) return welcome()
      settings(service, account, person)
    } catch (error) {
      news.textContent = inWords(error)
    }
  }
  /** A form that changes one thing, folded until somebody wants to. */
  function change(name: string, act: string, fields: HTMLElement[], save: () => Promise<string>, more: HTMLElement[] = []) {
    const box = node('details'),
      { form, trouble } = formOf(act, ...fields),
      done = status()
    box.append(node('summary', name), form, done, ...more)
    form.onsubmit = (e) => {
      e.preventDefault()
      done.textContent = ''
      void submit(form, trouble, inWords, async () => {
        done.textContent = await save()
        for (const el of form.querySelectorAll<HTMLInputElement>('[type=password]')) el.value = ''
      })
    }
    return box
  }
  function settings(service: AccountService, account: Account, person: Person) {
    const handle = handleField(person.handle),
      now = input('current', 'password', 'current-password'),
      next = input('next', 'password', 'new-password', { minLength: 6 }),
      proof = input('proof', 'password', 'current-password'),
      email = input('email', 'email', 'email'),
      posts = postList(site),
      link = status(),
      mail = button('Email me a reset link', () => {
        link.textContent = 'Sending…'
        service.resetPassword(account.email).then(
          () => (link.textContent = `A link is on its way to ${account.email}.`),
          (error) => (link.textContent = inWords(error)),
        )
      }),
      out = button(
        'Sign out',
        () =>
          void service.signOut().then(
            () => accounts.remember(null),
            (error) => (news.textContent = inWords(error)),
          ),
        'out',
      ),
      box = node('section', '', 'settings-box')
    box.append(
      node('p', `Signed in as ${account.email}`),
      change('Username', 'Save username', [field('Username', handle, HANDLE_RULE + ' Your notes get the new name, and the old one is free for others.')], async () => {
        if (handle.value === person.handle) return 'That is your username already.'
        if (!isHandle(handle.value)) return HANDLE_RULE
        // This draws the page again, with the new name.
        accounts.remember(await service.claim(handle.value))
        return ''
      }),
      account.password
        ? change(
            'Password',
            'Change password',
            [field('Current password', now), field('New password', next, PASSWORD_RULE)],
            async () => (await service.changePassword(now.value, next.value), 'Your password is changed.'),
            [mail, link],
          )
        : (() => {
            const none = node('details')
            none.append(node('summary', 'Password'), node('p', 'You sign in with Google. To use a password too, set one with a link.'), mail, link)
            return none
          })(),
      change(
        'Email',
        'Send confirmation link',
        [field('New email', email), ...(account.password ? [field('Current password', proof)] : [])],
        async () => {
          const address = email.value.trim()
          await service.changeEmail(account.password ? proof.value : undefined, address)
          return `Open the link that we sent to ${address}. Your email changes then, and you sign in again.`
        },
      ),
      out,
    )
    const profile = node('a', '@' + person.handle, 'handle')
    profile.href = site.href('/u/' + person.handle)
    profile.dataset.route = '/u/' + person.handle
    news.textContent = ''
    host.replaceChildren(title, profile, news, box, node('h2', 'My posts'), posts.el)
    if (!account.verified) {
      notice.replaceChildren(node('h2', 'Confirm your email'), confirmation(service, account, accounts.remember))
      box.before(notice)
    }
    void posts.show({ search: { author: person.uid }, empty: 'You have not shared a note yet. Open a mountain and post one.' })
  }
  // A confirmed address only takes the notice away, because somebody can be writing below it.
  for (const stop of [accounts.onOther(() => void draw()), accounts.subscribe(() => accounts.person()?.unverified || notice.remove())])
    signal.addEventListener('abort', stop, { once: true })
  if (accounts.person()) await draw()
  else {
    welcome()
    await accounts.require('account').catch((error) => (news.textContent = inWords(error)))
  }
}
