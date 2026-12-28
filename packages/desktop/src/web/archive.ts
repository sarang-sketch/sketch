import { strToU8, zipSync } from 'fflate'
import { validName } from './project'

// Export the current editor buffers, including files without an open tab.
// A ZIP can represent names that collide or disappear when extracted on Windows.
export function sourceArchive(files: Record<string, string>) {
  const names = new Map<string, string>()
  const entries: Record<string, Uint8Array> = Object.create(null)
  for (const [name, text] of Object.entries(files)) {
    const key = name.toLowerCase()
    if (!validName(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9]) *\./.test(key)) {
      throw new Error('Rename “' + name + '” before exporting. It is not a portable filename.')
    }
    const other = names.get(key)
    if (other) throw new Error('Rename “' + name + '” or “' + other + '” so they differ by more than case.')
    names.set(key, name)
    entries[name] = strToU8(text)
  }
  return zipSync(entries, { level: 1 })
}
