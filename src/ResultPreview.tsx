import { createElement, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ChildNode } from 'domhandler'
import { IconButton } from './common'

const allowed = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'em',
  'strong',
  'i',
  'b',
  'u',
  'strike',
  's',
  'del',
  'pre',
  'code',
  'br',
  'hr',
  'ol',
  'ul',
  'li',
  'blockquote',
  'span',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'mark',
  'small',
  'kbd',
  'dl',
  'dt',
  'dd',
  'sup',
  'sub',
  'details',
  'summary',
  'div',
])
const skip = new Set([
  'style',
  'script',
  'iframe',
  'template',
  'head',
  'svg',
  'math',
  'object',
  'embed',
  'noscript',
])

// Never give guest output to the browser's HTML loader. Only create a small set
// of formatting elements. No active links, URLs, scripts, CSS or event attributes.
function renderDocument(nodes: ChildNode[]): ReactNode {
  let total = 0
  function visit(node: ChildNode, index: number, depth: number): ReactNode {
    if (++total > 5000 || depth > 50)
      throw Error('This document is too complex for a preview. Use the source view.')
    if (node.type === 'text') return node.data
    if (node.type !== 'tag' || skip.has(node.name)) return null
    if (node.name === 'img')
      return (
        <span key={index} className="image-label">
          [{node.attribs.alt || 'Image'}]
        </span>
      )
    if (node.name === 'input' && node.attribs.type === 'checkbox')
      return 'checked' in node.attribs ? '☑ ' : '☐ '
    const children = node.children.map((child, i) => visit(child, i, depth + 1))
    if (node.name === 'a')
      return (
        <span key={index} className="link-label">
          {children}
        </span>
      )
    if (!allowed.has(node.name)) return children
    return createElement(
      node.name,
      { key: index },
      ...(node.name === 'br' || node.name === 'hr' ? [] : children),
    )
  }
  return nodes.map((n, i) => visit(n, i, 0))
}

export function HtmlPreview({ value }: { value: string }) {
  const [view, set] = useState<ReactNode>('Preparing preview…')
  useEffect(() => {
    let active = true
    import('htmlparser2')
      .then(({ parseDocument }) => {
        if (active) set(renderDocument(parseDocument(value).children))
      })
      .catch((error) => {
        if (active) set(error instanceof Error ? error.message : 'Preview unavailable.')
      })
    return () => {
      active = false
    }
  }, [value])
  return (
    <div className="rendered" role="region" aria-label="Formatted preview" tabIndex={0}>
      <div className="preview-note">Read-only preview. External content and links are disabled.</div>
      <article>{view}</article>
    </div>
  )
}

type Row = Record<string, unknown>
const label = (value: unknown) =>
  value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value)
function formatRows(value: string) {
  try {
    const parsed = JSON.parse(value, (_key, v) => {
      if (typeof v === 'number' && (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v))))
        throw Error()
      return v
    })
    const list: unknown[] = Array.isArray(parsed) ? parsed : [parsed]
    const columns = new Set<string>()
    const rows = list.map((v): Row => {
      const row = (v && typeof v === 'object' && !Array.isArray(v) ? v : { Value: v }) as Row
      for (const c of Object.keys(row)) {
        columns.add(c)
        if (columns.size > 32) throw Error()
      }
      return row
    })
    if (!rows.length || !columns.size) return null
    return { rows, columns: Array.from(columns) }
  } catch {
    return null
  }
}

export function TablePreview({ value }: { value: string }) {
  const data = useMemo(() => formatRows(value), [value])
  const [page, setPage] = useState(0)
  if (!data)
    return (
      <p className="preview-note">
        Switch to source to see the full result. Table view needs a single non-empty JSON result with up to 32
        columns and safe numeric values.
      </p>
    )
  const { rows, columns } = data
  const size = 50
  const start = page * size
  return (
    <>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Table preview">
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(start, start + size).map((row, i) => (
              <tr key={i}>
                {columns.map((c) => {
                  const item = Object.hasOwn(row, c) ? row[c] : undefined
                  return (
                    <td key={c} className={typeof item === 'number' ? 'numeric' : undefined}>
                      {label(item)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pagination">
        <span>
          {rows.length <= size ? (
            rows.length + (rows.length === 1 ? ' row' : ' rows')
          ) : (
            <>
              {start + 1}–{Math.min(start + size, rows.length)} of {rows.length} rows
            </>
          )}
        </span>
        {rows.length > size && (
          <>
            <IconButton label="Previous page" disabled={!page} onClick={() => setPage(page - 1)}>
              <ChevronLeft />
            </IconButton>
            <IconButton
              label="Next page"
              disabled={start + size >= rows.length}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </IconButton>
          </>
        )}
      </div>
    </>
  )
}
