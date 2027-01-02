import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore/lite'
import { Trouble, UNVERIFIED, type FirebaseSettings, type Person } from './auth'
import { appFor } from './firebase-app'
import type { Draft, Post, Written } from './post'

export type { Draft, Post, Written } from './post'

export interface Search {
  mountain?: string
  /** Like 2027-01-02. */
  day?: string
  /** The ID of an account. */
  author?: string
  category?: string
}
/** Where the next page starts. */
export type Cursor = QueryDocumentSnapshot

const FIELDS = { mountain: 'mountainSlug', day: 'skiDate', author: 'authorId', category: 'category' } as const

/** The rules want this pause between two posts, in ms, and take this many on one day in UTC. */
const PAUSE = 30000,
  MOST = 30
const TOO_SOON = 'Wait half a minute between two notes, then post this one.',
  ENOUGH = `You shared ${MOST} notes today, which is the most for one day. Post this one tomorrow.`,
  NOT_TAKEN = 'This note was not accepted. Check the date and the time of this device, and try again.'

const isRefusal = (error: unknown) => (error as { code?: string }).code === 'permission-denied'
const millis = (time: unknown) => (time instanceof Timestamp ? time.toMillis() : 0)

/** The shared notes of everybody, in Firestore. firestore.rules checks every write again. */
export async function startPosts(settings: FirebaseSettings) {
  const db = getFirestore(await appFor(settings)),
    posts = collection(db, 'posts')
  /**
   * The posts with the names that their authors have now. A post can keep the name from before a rename,
   * and by now that name can belong to somebody else.
   */
  async function read(snapshots: QueryDocumentSnapshot[]): Promise<Post[]> {
    const authors = [...new Set(snapshots.map((s) => s.data().authorId as string))]
    const names = new Map(await Promise.all(authors.map(async (uid) => [uid, (await getDoc(doc(db, 'users', uid))).data()?.handle] as const)))
    return snapshots.map((snapshot) => {
      const { createdAt, updatedAt, ...fields } = snapshot.data()
      const handle = names.get(fields.authorId) ?? fields.handle
      return { ...fields, handle, id: snapshot.id, createdAt: millis(createdAt), updatedAt: millis(updatedAt) } as Post
    })
  }
  async function get(id: string): Promise<Post | undefined> {
    const found = await getDoc(doc(posts, id))
    return found.exists() ? (await read([found]))[0] : undefined
  }
  /** What the rules refused, in words for the visitor. Anything else stays as it is. */
  const inWords = (error: unknown, { unverified }: Person, words: string) =>
    isRefusal(error) ? new Trouble(unverified ? UNVERIFIED : words, { cause: error }) : error
  return {
    get,
    /**
     * A page of posts, the newest first. Firestore has an index for a mountain with or without a day, and
     * for each of the others alone.
     */
    async page(search: Search, after?: Cursor, size = 20): Promise<{ posts: Post[]; next?: Cursor }> {
      const wanted = Object.entries(FIELDS).flatMap(([key, field]) => {
        const value = search[key as keyof Search]
        return value ? [where(field, '==', value)] : []
      })
      const { docs } = await getDocs(
        query(posts, ...wanted, orderBy('createdAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(size)),
      )
      return { posts: await read(docs), next: docs.length === size ? docs.at(-1) : undefined }
    },
    async create(person: Person, draft: Draft): Promise<Post> {
      const { uid, handle } = person,
        limits = doc(db, 'postLimits', uid),
        counted = async () => (await getDoc(limits)).data()
      const before = await counted(),
        day = new Date().toISOString().slice(0, 10),
        dayCount = before?.day === day ? before.dayCount + 1 : 1
      if (dayCount > MOST) throw new Trouble(ENOUGH)
      const id = `${uid}_${day}_${dayCount}`,
        now = serverTimestamp(),
        batch = writeBatch(db)
      batch.set(doc(posts, id), { ...draft, authorId: uid, handle, createdAt: now, updatedAt: now })
      batch.set(limits, { lastPostAt: now, day, dayCount })
      try {
        await batch.commit()
      } catch (error) {
        if (!isRefusal(error)) throw error
        // Another tab can have posted since. The clock of this device may be off a little.
        const since = Math.abs(Date.now() - millis((await counted())?.lastPostAt))
        throw inWords(error, person, since < 2 * PAUSE ? TOO_SOON : NOT_TAKEN)
      }
      // It is stored. Reading it back could fail, and the author would post it again.
      const at = Date.now()
      return { ...draft, id, authorId: uid, handle, createdAt: at, updatedAt: at }
    },
    async edit(person: Person, id: string, { body, category, skiDate }: Written) {
      try {
        await updateDoc(doc(posts, id), { body, category, skiDate, handle: person.handle, updatedAt: serverTimestamp() })
      } catch (error) {
        throw inWords(error, person, 'This note could not be changed. It may be gone.')
      }
    },
    remove: (id: string) => deleteDoc(doc(posts, id)),
    async report(person: Person, postId: string, reason: string) {
      const { uid } = person
      try {
        const report = { postId, reporterId: uid, reason, createdAt: serverTimestamp() }
        await setDoc(doc(db, 'reports', postId + '_' + uid), report)
      } catch (error) {
        throw inWords(error, person, 'You already reported this post, or it is gone.')
      }
    },
    /** The account behind a handle. */
    async author(handle: string): Promise<string | undefined> {
      return (await getDoc(doc(db, 'usernames', handle))).data()?.uid
    },
  }
}
export type PostStore = Awaited<ReturnType<typeof startPosts>>
