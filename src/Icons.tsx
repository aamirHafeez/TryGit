import { Braces, FileCode2, Database, Zap } from 'lucide-react'
import type { Tool } from './model'
export function ToolIcon({ tool }: { tool: Tool }) {
  const id = tool.local ? 'local' : tool.id
  if (id === 'gojq') return <Braces color="#3261f6" size={23} strokeWidth={2.65} />
  if (id === 'prettier') {
    const rows = [
      'aaabbcccc',
      'bbbdddddd',
      'ccccaaaee',
      'aaabbbbcc',
      'eeeddaaaa',
      'bbbaacccc',
      'ccccdddee',
      'eeebbbaaa',
      'aaacccccc',
    ]
    return (
      <svg width="20" height="20" viewBox="0 0 27 27" aria-hidden>
        {rows.map((row, y) =>
          [...row].map((c, x) => (
            <rect
              key={x}
              x={3 * x}
              y={3 * y}
              width={c === row[x + 1] ? 3.1 : 2.1}
              height="2"
              rx=".5"
              fill={['#54baca', '#ee7475', '#8fa5ac', '#e7b342', '#b382cd']['abcde'.indexOf(c)]}
            />
          )),
        )}
      </svg>
    )
  }
  if (id === 'sqljs') return <Database size={21} strokeWidth={2.15} color="#1588bf" />
  if (id === 'gofmt')
    return (
      <svg width="26" height="20" viewBox="0 0 34 20" fill="#06acca" aria-hidden>
        <path d="M17.8 6.6c-2.4-1.6-6.7-.5-7.5 3.4-.8 4.4 4.4 5.4 6.8 1.8H14l.8-3.2h7.1C21.5 14 18 18 12.8 18 7.4 18 4.2 13.6 6.6 8.3 9.1 2.8 15 1 19.5 3.3ZM2 5.8h6l-.9 1.3h-6ZM0 8.3h6l-.6 1.3H0ZM2 11h3v1.3H2Z" />
        <ellipse
          cx="26.1"
          cy="10.2"
          rx="6.1"
          ry="5.5"
          transform="rotate(-45 26.1 10.2)"
          fill="none"
          stroke="#06acca"
          strokeWidth="4"
        />
      </svg>
    )
  if (id === 'marked')
    return (
      <svg width="22" height="20" viewBox="0 0 24 18" fill="currentColor" aria-hidden>
        <rect
          x=".9"
          y=".9"
          width="22.2"
          height="16.2"
          rx="2"
          stroke="currentColor"
          strokeWidth="1.6"
          fill="none"
        />
        <path d="M3.5 13V5H6l2.2 3 2.2-3H13v8h-2.5V9l-2.3 3L6 9v4Zm11-4H16V5h2.7v4h1.8l-3 4Z" />
      </svg>
    )
  if (id === 'yaml')
    return (
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
        <rect width="20" height="20" rx="4" fill="#df4156" />
        <path d="M5 4.5l5 6 5-6M10 10.5v5" stroke="white" strokeWidth="2.5" fill="none" />
      </svg>
    )
  if (id === 'terser') return <Zap color="#cc8a09" fill="#ffbe32" size={21} strokeWidth={1.8} />
  return <FileCode2 size={21} />
}

export function WasmIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
      <path fill="#6656de" d="M1 0h5a2 2 0 0 0 4 0h5q1 0 1 1v14q0 1-1 1H1q-1 0-1-1V1q0-1 1-1" />
      <path
        stroke="white"
        strokeWidth="1.05"
        fill="none"
        d="m3.3 7.6 1.2 5.8 1.4-5.6 1.45 5.6 1.24-5.8m.95 5.8L11.4 8l1.95 5.4m-3.2-1.72h2.55"
      />
    </svg>
  )
}
