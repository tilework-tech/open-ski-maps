/** What a shared note is about, with the words for it. firestore.rules has the same lists. */
export const CATEGORIES = {
  conditions: 'Conditions',
  powder: 'Powder',
  hazard: 'Hazard',
  park: 'Park',
  vibe: 'Vibe',
  note: 'Note',
} as const
export const REASONS = {
  dangerous: 'Wrong or dangerous information',
  abuse: 'Harassment or hate',
  spam: 'Spam or advertising',
  other: 'Something else',
} as const
export const LONGEST = 500

export type Category = keyof typeof CATEGORIES
export interface Target {
  targetType: 'mountain' | 'trail' | 'lift' | 'lodge' | 'pin'
  targetId?: string
  targetName?: string
  /** Latitude and longitude. */
  coordinates?: [number, number]
}
/** What an author can change later. */
export interface Written {
  body: string
  category: Category
  /** The day on the mountain, like 2027-01-02. */
  skiDate: string
}
export interface Draft extends Target, Written {
  mountainSlug: string
  mountainName: string
}
/** The handle, the texts and the place come from other people, so they are untrusted. */
export interface Post extends Draft {
  id: string
  authorId: string
  handle: string
  /** In ms. */
  createdAt: number
  updatedAt: number
}

/** The day now in a place, or for the visitor, like 2027-01-02. */
export const dayOf = (time: number | Date, timeZone?: string) => new Date(time).toLocaleDateString('en-CA', { timeZone })
/** A day in words, such as "Sat, Jan 2, 2027". */
export const dayInWords = (day: string) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
/** The address that opens the map of a post and the post on it. */
export const addressOf = ({ mountainSlug, id }: Pick<Post, 'mountainSlug' | 'id'>) =>
  `/m/${mountainSlug}?note=${encodeURIComponent(id)}`
