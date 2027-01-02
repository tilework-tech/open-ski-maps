import type { OfflineCopy } from '../../engine/index.js'
import type { AccountService } from './account-service'

/** The public settings of the Firebase project. Each build gets them from its environment. */
export interface FirebaseSettings {
  projectId: string
  apiKey: string
  authDomain: string
  appId: string
}
/** Undefined when one is missing. The site then has no accounts, asks for none and loads no SDK. */
export function settingsFrom(env: Record<string, unknown>): FirebaseSettings | undefined {
  const [projectId, apiKey, authDomain, appId] = ['PROJECT_ID', 'API_KEY', 'AUTH_DOMAIN', 'APP_ID'].map(
    (name) => String(env['VITE_FIREBASE_' + name] ?? ''),
  )
  return projectId && apiKey && authDomain && appId ? { projectId, apiKey, authDomain, appId } : undefined
}

/** Something that went wrong, in words for the visitor. */
export class Trouble extends Error {}

/** Lowercase, because @Ada and @ada must not be two people. */
export const isHandle = (text: string) => /^[a-z0-9_]{3,20}$/.test(text)
export const HANDLE_RULE = 'A username has 3 to 20 lowercase letters, digits or _.'

export interface Person {
  uid: string
  handle: string
}
/** Why the visitor is asked to sign in. */
export type Reason = 'offline' | 'group' | 'post' | 'report' | 'account'

const STORED = 'openskimaps.account'
const isPerson = (value: unknown): value is Person => {
  const { uid, handle } = (value ?? {}) as Person
  return typeof uid === 'string' && !!uid && typeof handle === 'string' && isHandle(handle)
}

interface Parts {
  /** Brings the SDK. Nothing loads it before someone needs an account. */
  load(): Promise<AccountService>
  /** Asks the visitor to sign in. Resolves without a person when they close the dialog. */
  ask(reason: Reason, accounts: Accounts): Promise<Person | undefined>
}
/**
 * Who is signed in. The browser remembers the name, so a page can show it without asking Firebase.
 * Whatever needs the account asks `require`, which checks it.
 */
export function createAccounts({ load, ask }: Parts) {
  const listeners = new Set<() => void>()
  let person = recall(),
    loading: Promise<AccountService> | undefined,
    asking: Promise<Person | undefined> | undefined

  function recall(): Person | undefined {
    try {
      const saved = JSON.parse(localStorage.getItem(STORED) ?? 'null')
      return isPerson(saved) ? { uid: saved.uid, handle: saved.handle } : undefined
    } catch {
      return undefined
    }
  }
  function tell(next: Person | undefined) {
    if (next?.uid === person?.uid && next?.handle === person?.handle) return
    person = next
    for (const listener of [...listeners]) listener()
  }
  /** Remembers who is signed in now, after every change. */
  function remember(account: { uid: string; handle: string | null } | null) {
    const next = account?.handle ? { uid: account.uid, handle: account.handle } : undefined
    try {
      if (next) localStorage.setItem(STORED, JSON.stringify(next))
      else localStorage.removeItem(STORED)
    } catch {
      // Blocked storage. The name then lasts for one visit.
    }
    tell(next)
    return next
  }
  // Another tab signed in or out.
  window.addEventListener('storage', ({ key }) => {
    if (key === STORED || key === null) tell(recall())
  })
  const service = () =>
    (loading ??= load().catch((error) => {
      // A later try can have a better signal.
      loading = undefined
      throw error
    }))

  const accounts = {
    person: () => person,
    remember,
    service,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** The person who is signed in, after asking for it if nobody is. Undefined when they decline. */
    async require(reason: Reason): Promise<Person | undefined> {
      if (person) {
        // Without an answer, the dialog says what is wrong and tries again.
        const account = await service()
          .then((s) => s.current())
          .catch(() => undefined)
        const signedIn = account !== undefined && remember(account)
        if (signedIn) return signedIn
      }
      asking ??= ask(reason, accounts).finally(() => (asking = undefined))
      return asking
    },
    /** Proves to our own services who this is. Undefined when nobody is signed in. */
    async token(): Promise<string | undefined> {
      return person && ((await (await service()).token()) ?? undefined)
    },
  }
  return accounts
}
export type Accounts = ReturnType<typeof createAccounts>

const UNREACHABLE = 'Sign-in is out of reach right now. Try again with a better signal.'
/** The same copy of a map, but saving it needs an account. Saved maps open and go without one. */
export function gatedCopy(copy: OfflineCopy, accounts: Pick<Accounts, 'require'>): OfflineCopy {
  const listeners = new Set<() => void>()
  let trouble = ''
  const say = (text: string) => {
    trouble = text
    for (const listener of [...listeners]) listener()
  }
  return {
    ...copy,
    state() {
      const state = copy.state()
      return { ...state, message: state.message || trouble }
    },
    subscribe(listener) {
      listeners.add(listener)
      const stop = copy.subscribe(listener)
      return () => {
        listeners.delete(listener)
        stop()
      }
    },
    async save() {
      if (trouble) say('')
      try {
        if (!(await accounts.require('offline'))) return
      } catch {
        return say(UNREACHABLE)
      }
      await copy.save()
    },
  }
}
