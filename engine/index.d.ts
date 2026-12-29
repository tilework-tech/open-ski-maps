export interface SkiMap {
  /** Resolves to the decoded pack, or rejects after showing the reason. */
  ready: Promise<{ mountain: { slug: string; name: string } }>;
  destroy(): void;
  select(id: string): boolean;
  camera(view: number | string): boolean;
  set(change: {
    time?: string;
    weather?: string;
    previous?: boolean;
    minutes?: number;
    layers?: Record<string, boolean>;
  }): void;
  /** Shows live lift and trail status. Null or old status leaves the map without any, and undefined says that it is out of reach. */
  operations(live?: object | null): boolean;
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
export interface SkiMapOptions {
  /** Adds a button that shares the visitor's position with friends. */
  group?: Group;
  mountains?: { slug: string; name: string; state: string }[];
  onMountain?(slug: string): void;
  home?: string;
  onHome?(): void;
  liveWeather?: boolean;
  weatherFeed?: string;
  /** Shows the regional avalanche forecast in Backcountry, where a US center issues one. */
  avalanche?: boolean;
  openLink?(url: string): void;
  onInterest?(mountain: { slug: string; name: string }): void;
  layers?: Record<string, boolean>;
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
