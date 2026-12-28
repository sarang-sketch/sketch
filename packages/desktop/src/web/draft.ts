import { useEffect, useRef, useState } from 'react'
import { LIMIT, readProject, STORE } from './project'

export const PREVIOUS = 'sketch.studio.previous.v1'
const unavailable = 'Browser storage unavailable. Export a copy to keep your work.'
const invalid = 'The saved draft could not be read. It has not been overwritten.'
const changed = 'Another tab changed the draft. Export your edits here, then reload to open the saved version.'

export function readDraft(key = STORE) {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(key)
    return { raw, project: raw === null ? undefined : readProject(raw), error: '' }
  } catch {
    return { raw, project: undefined, error: raw === null ? unavailable : invalid }
  }
}

type Draft = ReturnType<typeof readDraft>

// An old tab must not write its stale snapshot over a newer save, including
// during pagehide (when the storage event may not have been delivered yet).
export function writeDraft(expected: string | null, raw: string, key = STORE) {
  try {
    const current = localStorage.getItem(STORE)
    if (current !== expected && (key !== STORE || current !== raw)) return changed
    if (key !== STORE || current !== raw) localStorage.setItem(key, raw)
    return ''
  } catch {
    return unavailable
  }
}

export function useDraft(initial: Draft, raw: string, size: number) {
  const last = useRef(initial.raw)
  const blocked = useRef(initial.error)
  const [previous, setPrevious] = useState(() => readDraft(PREVIOUS).project)
  const [error, setError] = useState(initial.error)
  const [saved, setSaved] = useState(initial.raw === raw)
  const oversized = size > LIMIT ? 'Draft exceeds 1.5 million characters. Export your files to keep your changes.' : ''

  function save() {
    const reason = blocked.current || oversized || writeDraft(last.current, raw)
    if (!reason) last.current = raw
    setSaved(!reason)
    setError(reason)
    return !reason
  }

  function checkpoint() {
    const reason = blocked.current || oversized || writeDraft(last.current, raw, PREVIOUS)
    if (!reason) setPrevious(readProject(raw))
    return reason
  }

  useEffect(() => {
    setSaved(last.current === raw)
    const timer = setTimeout(save, 320)
    const flush = () => { if (last.current !== raw) save() }
    const leave = (e: BeforeUnloadEvent) => {
      if (last.current !== raw && !save()) { e.preventDefault(); e.returnValue = '' }
    }
    const storage = (e: StorageEvent) => {
      if (e.key === PREVIOUS || e.key === null) setPrevious(readDraft(PREVIOUS).project)
      if (e.key !== STORE && e.key !== null) return
      const current = readDraft()
      if (current.raw !== last.current) {
        setSaved(false)
        setError(changed)
      }
    }
    window.addEventListener('storage', storage)
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', leave)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('storage', storage)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', leave)
    }
  }, [raw])

  return {
    saved, save, error, previous, checkpoint,
    allowReplacement() { blocked.current = '' },
    conflict: changed,
  }
}
