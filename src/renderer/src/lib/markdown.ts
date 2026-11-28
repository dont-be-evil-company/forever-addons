import { Renderer, marked } from 'marked'

const renderer = new Renderer()

renderer.html = () => ''

renderer.link = function ({ href, tokens }) {
  const text = this.parser.parseInline(tokens)
  const safe = httpUrl(href)
  if (!safe) return text
  return `<a href="${escapeAttr(safe)}" target="_blank" rel="noopener noreferrer">${text}</a>`
}

renderer.image = function ({ href, text }) {
  const alt = escapeText(text)
  const safe = httpUrl(href)
  if (!safe) return alt
  return `<img src="${escapeAttr(safe)}" alt="${escapeAttr(alt)}" />`
}

marked.setOptions({ gfm: true, breaks: false })

export function renderMarkdown(source: string): string {
  const html = marked.parse(source, { renderer, async: false })
  return typeof html === 'string' ? html : ''
}

function httpUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.href
  } catch {
    return null
  }
}

function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;')
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
