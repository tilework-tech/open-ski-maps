export interface SkiMap {
  /** Resolves to the decoded pack, or rejects after showing the reason. */
  ready: Promise<{ mountain: { slug: string; name: string } }>;
  destroy(): void;
  /** Opens a feature by its pack ID, or a shared note that is loaded by its own. */
  select(id: string): boolean;
  camera(view: number | string): boolean;
  set(change: {
    time?: string;
    weather?: string;
    previous?: boolean;
    minutes?: number;
    layers?: Record<string, boolean>;
  }): void;
  /**
   * Shows live lift and trail status. Null or old status leaves the map without any, and undefined says
   * that it is out of reach. `saved` says that the status was kept from an earlier request.
   */
  operations(live?: object | null, how?: { saved?: boolean }): boolean;
}
/** Someone in a group. The ID, name, color and position come from other people, so they are untrusted. */
export interface GroupMember {
  memberId: string;
  name: string;
  /** Like #12ab9f. */
  color: string;
  /** The mountain that this person has open. */
  slug: string;
  lat: number;
  lon: number;
  accuracy_m: number;
  heading: number | null;
  /** When this person was there, by the clock of this browser, in ms. */
  seen: number;
}
export interface GroupState {
  phase: "idle" | "invited" | "joining" | "sharing";
  /** The name that the visitor used last. */
  name: string;
  link: string | null;
  /** What the visitor should know, in plain words. */
  message: string;
  /** Without a connection nobody can start or join a group. */
  offline?: boolean;
  /** The others, without the visitor. */
  members: GroupMember[];
}
/** Friends who see each other on the map. The host does the talking, and the map draws. */
export interface Group {
  state(): GroupState;
  /** Calls back after every change, until the function that it returns is called. */
  subscribe(listener: () => void): () => void;
  start(name: string): Promise<void>;
  join(name: string): Promise<void>;
  decline(): void;
  leave(): Promise<void>;
  /** Hands out the link. "shown" means that the visitor has to copy it. */
  share(): Promise<"shared" | "copied" | "shown">;
}
/** A note that somebody shared about this mountain. Names and texts come from other people, so they are untrusted. */
export interface SharedNote {
  id: string;
  /** The username, without the @. */
  author: string;
  body: string;
  /** In words, such as "Powder". */
  category: string;
  /** The day on the mountain, like 2027-01-02. */
  day: string;
  /** In ms. */
  createdAt: number;
  edited: boolean;
  /** Whether the visitor wrote it, and can change it. */
  mine: boolean;
  targetType: "mountain" | "trail" | "lift" | "lodge" | "pin";
  /** The pack ID of the feature, if it is about one. */
  targetId?: string;
  targetName?: string;
  /** Latitude and longitude of a pin. */
  coordinates?: [number, number];
}
export type NoteTarget = Pick<
  SharedNote,
  "targetType" | "targetId" | "targetName" | "coordinates"
>;
export interface CommunityState {
  /** The day whose notes show, or null for all days. */
  day: string | null;
  /** The newest first. */
  notes: SharedNote[];
  busy: boolean;
  /** Whether there are older notes to ask for. */
  more: boolean;
  /** What the visitor should know, in plain words. */
  message: string;
  /** The username of the visitor, if they are signed in. */
  person: string | null;
  /** Whether the visitor must confirm an email address before they can share, edit or report notes. */
  unverified?: boolean;
}
/** Notes that everybody can read. The host stores them and opens the forms, and the map shows them. */
export interface Community {
  state(): CommunityState;
  /** Calls back after every change, until the function that it returns is called. */
  subscribe(listener: () => void): () => void;
  /** Shows the notes of a day at the mountain, or with null of all days. */
  show(day: string | null): void;
  more(): void;
  /** Opens the form for a new note about `target` on `day`. This and the next three end when the form closes. */
  compose(target: NoteTarget, day: string): void | Promise<void>;
  edit(id: string): void | Promise<void>;
  remove(id: string): void | Promise<void>;
  report(id: string): void | Promise<void>;
  /** Opens the visitor's account, or asks them to sign in. */
  account(): void;
  /** Helps the visitor to confirm their email address. */
  verify(): void | Promise<void>;
  /** Opens the page of an author. */
  author(name: string): void;
}
export interface OfflineState {
  phase: "none" | "saving" | "saved";
  /** How far the download is, from 0 to 1. */
  progress: number;
  /** The size of the copy. Before a save, about how large it will be. */
  bytes: number;
  /** In ms. */
  savedAt: number | null;
  /** Whether the device has a connection to download with. */
  online: boolean;
  /** What went wrong, in plain words. */
  message: string;
}
/** The copy of this map on the visitor's device. The host does the work, and the map draws the controls. */
export interface OfflineCopy {
  state(): OfflineState;
  /** Calls back after every change, until the function that it returns is called. */
  subscribe(listener: () => void): () => void;
  save(): Promise<void>;
  remove(): Promise<void>;
}
/** A weather report and when it was read, in ms. */
export interface SavedWeather {
  value: object;
  at: number;
}
export interface SkiMapOptions {
  /** Adds the controls that keep this map on the device. */
  offline?: OfflineCopy;
  /** The last weather that the host kept. It shows, with its time, until there is a newer one. */
  savedWeather?: SavedWeather | null;
  /** Gets each new weather report, for a host that keeps it. */
  onWeather?(report: object): void;
  /** Adds a button that shares the visitor's position with friends. */
  group?: Group;
  /**
   * Adds a layer with places in town, off at first. The map calls this once somebody wants to see them. It
   * resolves to { places }, as docs/village-places.md describes them, or to null when the host has none to
   * offer, and rejects when they are out of reach.
   */
  village?(signal: AbortSignal): Promise<object | null>;
  /** Adds the notes that people share about this mountain. */
  community?: Community;
  mountains?: { slug: string; name: string; state: string }[];
  onMountain?(slug: string): void;
  home?: string;
  onHome?(): void;
  liveWeather?: boolean;
  weatherFeed?: string;
  /** Shows the regional avalanche forecast in Backcountry, where a US center issues one. */
  avalanche?: boolean;
  openLink?(url: string): void;
  /** The visitor voted for live lift and trail status, which this mountain does not have yet. */
  onInterest?(mountain: { slug: string; name: string }): void;
  /** Layers that the host fixes. They come before the saved ones. */
  layers?: Record<string, boolean>;
  /** What the visitor chose in Layers on earlier maps, for a host that keeps it. */
  savedLayers?: Record<string, boolean>;
  /** Gets only the layers that the visitor has just switched, not those that a view or `set` changed. */
  onLayers?(change: Record<string, boolean>): void;
  renderer?: "2d";
  signal?: AbortSignal;
  fetch?: typeof fetch;
}
export function mountSkiMap(
  container: HTMLElement,
  source: string | URL | object,
  options?: SkiMapOptions,
): SkiMap;
export function loadPack(
  source: string | URL | object,
  options?: { signal?: AbortSignal; fetch?: typeof fetch },
): Promise<unknown>;
/** The files of a pack that a map reads, by name. `mountain` is its mountain.json. */
export function packFiles(mountain: object): string[];
