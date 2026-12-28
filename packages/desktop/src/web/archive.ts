import { strToU8, unzipSync, zipSync, type Unzipped } from 'fflate'
import { LIMIT, MAX_FILES, validateFiles, validName } from './project'

class ProjectError extends Error {}

function checkName(name: string, names: Map<string, string>) {
  const key = name.toLowerCase()
  if (!validName(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9]) *\./.test(key)) {
    throw new ProjectError('Use portable filenames without subfolders. Rename “' + name.slice(0, 110) + '”.')
  }
  const other = names.get(key)
  if (other) throw new ProjectError('Rename “' + name + '” or “' + other + '” so they differ by more than case.')
  names.set(key, name)
}

// Export the current editor buffers, including files without an open tab.
// A ZIP can represent names that collide or disappear when extracted on Windows.
export function sourceArchive(files: Record<string, string>) {
  const names = new Map<string, string>()
  const entries: Record<string, Uint8Array> = Object.create(null)
  for (const [name, text] of Object.entries(files)) {
    checkName(name, names)
    entries[name] = strToU8(text)
  }
  return zipSync(entries, { level: 1 })
}

export function readSourceArchive(bytes: Uint8Array) {
  const names = new Map<string, string>()
  let remaining = LIMIT * 3 // At most three UTF-8 bytes per UTF-16 code unit.
  let entries: Unzipped
  try {
    entries = unzipSync(bytes, {
      // Check each entry before fflate allocates its output buffer. A stored
      // entry copies its compressed byte count rather than inflating it.
      filter({ name, size, originalSize, compression }) {
        checkName(name, names)
        if (names.size > MAX_FILES || originalSize > remaining || (compression === 0 && size !== originalSize)) {
          throw new ProjectError('Choose a ZIP with up to 100 text files and 1.5 million characters.')
        }
        remaining -= originalSize
        return true
      },
    })
  } catch (error) {
    if (error instanceof ProjectError) throw error
    throw new Error('Could not open this ZIP. Choose an unencrypted source ZIP.')
  }
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  const files: Record<string, string> = {}
  for (const [name, data] of Object.entries(entries)) {
    try {
      files[name] = decoder.decode(data)
    } catch {
      throw new Error('“' + name + '” is not UTF-8 text. Choose a ZIP containing only text files.')
    }
  }
  validateFiles(files)
  return { files, active: files['main.js'] !== undefined ? 'main.js' : 'index.html' }
}
