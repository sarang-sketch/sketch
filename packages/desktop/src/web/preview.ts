export type Level = 'info' | 'log' | 'warn' | 'error'
export type Message = {
  level: Level; text: string; time: string
  location?: { name: string; line: number; column: number }
}

const policy = "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'"

// Only this fixed script runs before the user's document, inside the opaque iframe.
// Limit both rate and length so a runaway console can't fill the workbench.
const reporter = `(() => {
  let count = 0
  setInterval(() => { count = 0 }, 1000)
  const show = value => {
    if (value instanceof Error) return value.message
    if (value && typeof value === 'object') {
      try { return JSON.stringify(value) } catch {}
    }
    return String(value)
  }
  const send = (level, values, location) => {
    if (++count > 60) return
    const text = values.map(show).join(' ').slice(0, 3000)
    parent.postMessage({ kind: 'sketch-output', level, text, location }, '*')
  }
  for (const level of ['log','warn','info','error']) {
    console[level] = (...values) => send(level, values)
  }
  addEventListener('error', event => {
    const script = Array.from(document.scripts).find(s => s.src && s.src === event.filename)
    const name = script?.getAttribute('data-sketch-source')
    const location = name && { name, line: event.lineno, column: event.colno || 1 }
    send('error', [event.message || 'Failed to load ' + (event.target?.tagName || 'resource')], location)
  }, true)
  addEventListener('unhandledrejection', event => console.error(event.reason))
})()`

export function readMessage(event: MessageEvent, frame: Window | null): Message | null {
  const data = event.data
  if (!frame || event.source !== frame || event.origin !== 'null' || data?.kind !== 'sketch-output' ||
      !['log', 'error', 'warn', 'info'].includes(data.level) || typeof data.text !== 'string') return null
  const row: Message = { level: data.level, text: data.text.slice(0, 3000), time: new Date().toLocaleTimeString('en-GB') }
  const at = data.location
  if (data.level === 'error' && typeof at?.name === 'string' && at.name.length <= 104 &&
      Number.isSafeInteger(at.line) && at.line > 0 && Number.isSafeInteger(at.column) && at.column > 0) {
    row.location = { name: at.name, line: at.line, column: at.column }
  }
  return row
}

// Parse in a detached document, never by attaching user nodes to the IDE. Keep
// script boundaries (including defer) and literal closing tags inside strings.
export function buildPage(files: Record<string, string>, preview = true) {
  const markup = document.implementation.createHTMLDocument('')
  markup.documentElement.innerHTML = files['index.html']
  for (const node of markup.querySelectorAll('script[src], link[rel~="stylesheet"][href]')) {
    const js = node.tagName === 'SCRIPT'
    const attr = js ? 'src' : 'href'
    const path = node.getAttribute(attr)!.replace(/^\.\//, '').split(/[?#]/)[0]
    if (!Object.hasOwn(files, path)) continue
    const type = js ? 'text/javascript' : 'text/css'
    if (preview && js) node.setAttribute('data-sketch-source', path)
    const source = new TextDecoder().decode(new TextEncoder().encode(files[path]))
    node.setAttribute(attr, 'data:' + type + ';charset=utf-8,' + encodeURIComponent(source))
  }
  const bridge = preview
    ? '<meta http-equiv="Content-Security-Policy" content="' + policy + '"><script>' + reporter + '</script>'
    : ''
  markup.head.insertAdjacentHTML('afterbegin', '<meta charset="utf-8">' + bridge)
  return '<!doctype html>' + markup.documentElement.outerHTML
}
