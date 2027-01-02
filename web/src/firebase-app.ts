import { getApps, initializeApp } from 'firebase/app'
import type { FirebaseSettings } from './auth'

/** Accounts and posts share one app, so that a post carries the sign-in of its author. */
export const appFor = (settings: FirebaseSettings) => getApps()[0] ?? initializeApp({ ...settings })
