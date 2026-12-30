declare module 'virtual:packs' {
  const packs: Record<string, (store?: unknown) => Promise<string | object>>
  export default packs
}
declare module 'virtual:pack-sizes' {
  const sizes: Record<string, number>
  export default sizes
}
