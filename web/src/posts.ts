import {
  Timestamp,
  addDoc,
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
  type QueryDocumentSnapshot,
} from 'firebase/firestore/lite'
import { Trouble, type FirebaseSettings, type Person } from './auth'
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

const millis = (time: unknown) => (time instanceof Timestamp ? time.toMillis() : 0)
function postFrom(snapshot: QueryDocumentSnapshot): Post {
  const { createdAt, updatedAt, ...fields } = snapshot.data()
  return { ...fields, id: snapshot.id, createdAt: millis(createdAt), updatedAt: millis(updatedAt) } as Post
}

/** The shared notes of everybody, in Firestore. firestore.rules checks every write again. */
export function startPosts(settings: FirebaseSettings) {
  const db = getFirestore(appFor(settings)),
    posts = collection(db, 'posts')
  async function get(id: string): Promise<Post | undefined> {
    const found = await getDoc(doc(posts, id))
    return found.exists() ? postFrom(found) : undefined
  }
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
      return { posts: docs.map(postFrom), next: docs.length === size ? docs.at(-1) : undefined }
    },
    async create({ uid, handle }: Person, draft: Draft): Promise<Post> {
      const now = serverTimestamp()
      const { id } = await addDoc(posts, { ...draft, authorId: uid, handle, createdAt: now, updatedAt: now })
      return (await get(id))!
    },
    edit: ({ handle }: Person, id: string, { body, category, skiDate }: Written) =>
      updateDoc(doc(posts, id), { body, category, skiDate, handle, updatedAt: serverTimestamp() }),
    remove: (id: string) => deleteDoc(doc(posts, id)),
    async report({ uid }: Person, postId: string, reason: string) {
      try {
        const report = { postId, reporterId: uid, reason, createdAt: serverTimestamp() }
        await setDoc(doc(db, 'reports', postId + '_' + uid), report)
      } catch (error) {
        if ((error as { code?: string }).code !== 'permission-denied') throw error
        throw new Trouble('You already reported this post, or it is gone.')
      }
    },
    /** The account behind a handle. */
    async author(handle: string): Promise<string | undefined> {
      return (await getDoc(doc(db, 'usernames', handle))).data()?.uid
    },
  }
}
export type PostStore = ReturnType<typeof startPosts>
