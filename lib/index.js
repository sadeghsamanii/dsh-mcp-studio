/** Entry stub for dsh-mcp-studio: loads the real host module fresh on every activation. */
export const name = 'mcp-studio'
export const inject = ['settings']
export async function apply(ctx) {
  const url = new URL('./impl.js?rev=' + Date.now(), import.meta.url).href
  const impl = await import(url)
  return impl.apply(ctx)
}
