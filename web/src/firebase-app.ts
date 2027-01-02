import { getApps, initializeApp } from 'firebase/app'
import type { FirebaseSettings } from './auth'

/**
 * Accounts and posts share one app, so that a post carries the sign-in of its author. With a key, App
 * Check starts before either service asks for anything, because a request from before has no proof.
 */
export async function appFor({ appCheckSiteKey, ...options }: FirebaseSettings) {
  const app = getApps()[0] ?? initializeApp(options)
  if (appCheckSiteKey) {
    const { ReCaptchaV3Provider, initializeAppCheck } = await import('firebase/app-check')
    // The second service gets what the first one started.
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(appCheckSiteKey), isTokenAutoRefreshEnabled: true })
  }
  return app
}
