// The Firebase emulators in place of Google's servers. The app has no setting for them, so the
// requests go elsewhere on their way out.
export const PROJECT = "demo-open-ski-maps";
export const AUTH = "http://127.0.0.1:9099",
  FIRESTORE = "http://127.0.0.1:8790";
export const SETTINGS = {
  projectId: PROJECT,
  apiKey: "no-key",
  authDomain: PROJECT + ".firebaseapp.com",
  appId: "1:1:web:1",
};

/** Where the emulators answer a request to Google, or nothing for any other address. */
export function emulated(address: string) {
  const { hostname, pathname, search } = new URL(address);
  if (
    ["identitytoolkit.googleapis.com", "securetoken.googleapis.com"].includes(
      hostname,
    )
  )
    return `${AUTH}/${hostname}${pathname}${search}`;
  if (hostname === "firestore.googleapis.com")
    return FIRESTORE + pathname + search;
}
/** Starts with no accounts and no posts. */
export async function empty() {
  for (const address of [
    `${AUTH}/emulator/v1/projects/${PROJECT}/accounts`,
    `${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
  ]) {
    const { ok, status } = await fetch(address, { method: "DELETE" });
    if (!ok) throw new Error(address + " answered " + status);
  }
}
/** The links that the emulator would have sent by email, the latest last. */
export async function mails(): Promise<
  { email: string; requestType: string; oobLink: string; newEmail?: string }[]
> {
  const response = await fetch(
    `${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`,
  );
  return (await response.json()).oobCodes ?? [];
}

/** Opens the newest link that confirms an email address, as its owner does. */
export async function confirm(email: string) {
  const mail = (await mails())
    .filter((m) => m.email === email && m.requestType === "VERIFY_EMAIL")
    .at(-1);
  if (!mail) throw new Error("No link was sent to " + email);
  const { ok, status } = await fetch(mail.oobLink);
  if (!ok) throw new Error("The link answered " + status);
}

const value = (v: unknown): object =>
  typeof v === "number"
    ? { doubleValue: v }
    : v instanceof Date
      ? { timestampValue: v.toISOString() }
      : Array.isArray(v)
        ? { arrayValue: { values: v.map(value) } }
        : { stringValue: String(v) };
/** Writes a document past the rules, as an administrator does. `only` keeps its other fields. */
export async function put(path: string, fields: object, { only = false } = {}) {
  const mask = only
    ? "?" +
      Object.keys(fields)
        .map((name) => "updateMask.fieldPaths=" + name)
        .join("&")
    : "";
  const response = await fetch(
    `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${path}${mask}`,
    {
      method: "PATCH",
      headers: {
        authorization: "Bearer owner",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fields: Object.fromEntries(
          Object.entries(fields).map(([k, v]) => [k, value(v)]),
        ),
      }),
    },
  );
  if (!response.ok)
    throw new Error(
      path + " answered " + response.status + " " + (await response.text()),
    );
}
/** Lets half a minute go by since the last post of a person. */
export const pause = (uid: string) =>
  put(
    "postLimits/" + uid,
    { lastPostAt: new Date(Date.now() - 31000) },
    { only: true },
  );
/** All documents of a collection, as an administrator sees them. */
export async function all(name: string): Promise<Record<string, string>[]> {
  const response = await fetch(
    `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${name}?pageSize=300`,
    {
      headers: { authorization: "Bearer owner" },
    },
  );
  const { documents = [] } = (await response.json()) as {
    documents?: { fields: Record<string, Record<string, string>> }[];
  };
  return documents.map(({ fields }) =>
    Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [k, Object.values(v)[0]]),
    ),
  );
}

/** An account in Firebase Auth alone, without a username. */
export async function register(email: string, password: string) {
  const response = await fetch(
    `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=no-key`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    },
  );
  if (!response.ok) throw new Error("signUp answered " + response.status);
}
