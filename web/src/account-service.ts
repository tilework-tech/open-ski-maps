import {
  EmailAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  inMemoryPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore/lite'
import { HANDLE_RULE, Trouble, isHandle, type FirebaseSettings } from './auth'
import { appFor } from './firebase-app'

export interface Account {
  uid: string
  email: string
  /** Null between a first sign-in with Google and the choice of a username. */
  handle: string | null
  /** Whether it has a password. An account that came from Google has none at first. */
  password: boolean
  /** Whether its email address is confirmed. It always is for an account that came from Google. */
  verified: boolean
}

/** What Firebase says, in words for the visitor. */
const WORDS: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/wrong-password': 'That email and password do not match.',
  'auth/user-not-found': 'That email and password do not match.',
  'auth/email-already-in-use': 'This email address already has an account. Sign in instead.',
  'auth/invalid-email': 'That is not an email address.',
  'auth/missing-email': 'Enter your email address.',
  'auth/missing-password': 'Enter your password.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
  'auth/password-does-not-meet-requirements': 'That password is too simple. Use a longer one.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, or reset your password.',
  'auth/user-disabled': 'This account is closed.',
  'auth/popup-blocked': 'The browser blocked the Google window. Press the button again.',
  'auth/popup-closed-by-user': 'The Google window was closed before you signed in.',
  'auth/cancelled-popup-request': 'The Google window was closed before you signed in.',
  'auth/account-exists-with-different-credential': 'This email address already has an account with a password. Sign in with that.',
  'auth/user-mismatch': 'That is another Google account. Choose the one that you signed in with.',
  'auth/user-token-expired': 'Please sign in again.',
  'auth/requires-recent-login': 'Please sign in again.',
  'auth/network-request-failed': 'No connection. Try again with a better signal.',
  unavailable: 'No connection. Try again with a better signal.',
}
async function plainly<T>(work: () => Promise<T>, words: Record<string, string> = {}): Promise<T> {
  try {
    return await work()
  } catch (error) {
    const { code = '' } = error as { code?: string },
      text = words[code] ?? WORDS[code]
    throw text ? new Trouble(text, { cause: error }) : error
  }
}
const NOT_RIGHT = 'Your current password is not right.'

/** Posts per write, which keeps each within the limits of the rules. */
const BATCH = 20,
  PAGE = 50

/** Accounts in Firebase Auth, and their names in Firestore. */
export async function startAccounts(settings: FirebaseSettings) {
  const app = await appFor(settings),
    db = getFirestore(app)
  // On phones, the resolver gets the Google window ready now, or the browser would block it later.
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  })
  const nameOf = (handle: string) => doc(db, 'usernames', handle),
    profileOf = (uid: string) => doc(db, 'users', uid)

  /**
   * Whether the address is confirmed, also for the rules. They read the token, which can be older than the
   * confirmation by up to an hour, so a token that does not know of it is replaced.
   */
  async function isVerified(user: User) {
    if (!user.emailVerified) return false
    const { claims } = await user.getIdTokenResult()
    if (claims.email_verified !== true) await user.getIdToken(true)
    return true
  }
  async function describe(user: User): Promise<Account> {
    const verified = await isVerified(user),
      handle = (await getDoc(profileOf(user.uid))).data()?.handle ?? null
    return {
      uid: user.uid,
      email: user.email ?? '',
      handle,
      password: user.providerData.some(({ providerId }) => providerId === EmailAuthProvider.PROVIDER_ID),
      verified,
    }
  }
  function me(): User {
    if (!auth.currentUser) throw new Trouble('Please sign in again.')
    return auth.currentUser
  }
  const taken = (handle: string) => new Trouble(`@${handle} is taken. Try another one.`)
  function checked(handle: string) {
    if (!isHandle(handle)) throw new Trouble(HANDLE_RULE)
    return handle
  }

  /** Puts the handle of now on posts that still have an older one. */
  async function adopt() {
    const { uid } = me(),
      { handle } = (await getDoc(profileOf(uid))).data()!
    const old: QueryDocumentSnapshot[] = []
    let after: QueryDocumentSnapshot | undefined
    do {
      const { docs } = await getDocs(
        query(
          collection(db, 'posts'),
          where('authorId', '==', uid),
          orderBy('createdAt', 'desc'),
          ...(after ? [startAfter(after)] : []),
          limit(PAGE),
        ),
      )
      old.push(...docs.filter((d) => d.data().handle !== handle))
      after = docs.length === PAGE ? docs.at(-1) : undefined
    } while (after)
    for (let i = 0; i < old.length; i += BATCH) {
      const batch = writeBatch(db)
      for (const { ref } of old.slice(i, i + BATCH)) batch.update(ref, { handle })
      await batch.commit()
    }
  }

  /** Takes a first handle, or a new one in place of the old. Both the name and the profile change, or neither. */
  async function claim(handle: string): Promise<Account> {
    checked(handle)
    const { uid } = me()
    const renamed = await plainly(() =>
      runTransaction(db, async (transaction) => {
        const [owner, profile] = [await transaction.get(nameOf(handle)), await transaction.get(profileOf(uid))]
        const before = profile.data()?.handle
        if (before === handle) return false
        if (owner.exists()) throw taken(handle)
        const now = serverTimestamp()
        transaction.set(nameOf(handle), { uid, createdAt: now })
        if (!before) {
          transaction.set(profileOf(uid), { handle, createdAt: now, updatedAt: now })
          return false
        }
        transaction.update(profileOf(uid), { handle, updatedAt: now })
        transaction.delete(nameOf(before))
        return true
      }),
    )
    // The name is taken, and posts.ts shows it on every post, whatever the posts themselves still hold.
    if (renamed) await adopt().catch(() => {})
    return describe(me())
  }

  /** Changes to the sign-in itself need a fresh proof. */
  async function prove(password: string | undefined) {
    const user = me()
    if (password === undefined) return void (await reauthenticateWithPopup(user, new GoogleAuthProvider()))
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? '', password))
  }
  const sendConfirmation = () =>
    plainly(() => sendEmailVerification(me()), { 'auth/too-many-requests': 'Too many emails. Wait a few minutes, and look in your spam folder.' })
  const proving = { 'auth/invalid-credential': NOT_RIGHT, 'auth/wrong-password': NOT_RIGHT, 'auth/missing-password': NOT_RIGHT }

  return {
    /** Who is signed in, or null. */
    async current(): Promise<Account | null> {
      await auth.authStateReady()
      return auth.currentUser && describe(auth.currentUser)
    },
    signIn: (email: string, password: string) =>
      plainly(async () => describe((await signInWithEmailAndPassword(auth, email, password)).user)),
    async signUp(email: string, password: string, handle: string): Promise<Account> {
      // Without this look, a taken handle would leave an account without a name.
      if ((await plainly(() => getDoc(nameOf(checked(handle))))).exists()) throw taken(handle)
      await plainly(() => createUserWithEmailAndPassword(auth, email, password))
      // The account is there either way, and the link can be sent again.
      await sendConfirmation().catch(() => {})
      return claim(handle)
    },
    /** Sends the link that confirms the email address. */
    sendConfirmation,
    /** The account as it is now, after the visitor opened the link somewhere. Null when that ended the sign-in. */
    refresh: (): Promise<Account | null> =>
      plainly(async () => {
        try {
          await me().reload()
        } catch (error) {
          // A new address ends every sign-in from before.
          if (!auth.currentUser) return null
          throw error
        }
        return describe(me())
      }),
    /** Opens the window of Google. Call it right in a click, or the browser blocks it. */
    google: () => plainly(async () => describe((await signInWithPopup(auth, new GoogleAuthProvider())).user)),
    claim,
    resetPassword: (email: string) =>
      plainly(() => sendPasswordResetEmail(auth, email)).catch((error) => {
        // Strangers do not learn here who has an account.
        if ((error as Trouble).cause && (error.cause as { code?: string }).code === 'auth/user-not-found') return
        throw error
      }),
    changePassword: (now: string, next: string) =>
      plainly(async () => {
        await plainly(() => prove(now), proving)
        await updatePassword(me(), next)
      }),
    /** Sends a link to the new address. Without a password, Google asks who it is. */
    changeEmail: (password: string | undefined, email: string) =>
      plainly(async () => {
        await plainly(() => prove(password), proving)
        await verifyBeforeUpdateEmail(me(), email)
      }),
    signOut: () => signOut(auth),
    async token(): Promise<string | null> {
      await auth.authStateReady()
      return (await auth.currentUser?.getIdToken()) ?? null
    },
  }
}
export type AccountService = Awaited<ReturnType<typeof startAccounts>>
