declare module 'virtual:packs' {
  const packs: Record<string, (store?: unknown) => Promise<string | object>>
  export default packs
}
