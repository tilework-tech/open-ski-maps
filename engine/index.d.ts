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
export interface SkiMapOptions {
  mountains?: { slug: string; name: string; state: string }[];
  onMountain?(slug: string): void;
  home?: string;
  onHome?(): void;
  liveWeather?: boolean;
  weatherFeed?: string;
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
