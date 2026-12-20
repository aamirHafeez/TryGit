import { useLayoutEffect, useRef, memo } from 'react'
import { EditorView, lineNumbers, keymap, placeholder, drawSelection } from '@codemirror/view'
import { EditorState, Compartment, type Extension } from '@codemirror/state'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  syntaxHighlighting,
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  StreamLanguage,
} from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { json } from '@codemirror/lang-json'
import { searchKeymap } from '@codemirror/search'
import type { Lang } from './model'

const languages: Partial<Record<Lang, () => Promise<Extension>>> = {
  js: async () => (await import('@codemirror/lang-javascript')).javascript(),
  ts: async () => (await import('@codemirror/lang-javascript')).javascript({ typescript: true }),
  sql: async () => {
    const { sql, SQLite } = await import('@codemirror/lang-sql')
    return sql({ dialect: SQLite })
  },
  markdown: async () => (await import('@codemirror/lang-markdown')).markdown(),
  html: async () => (await import('@codemirror/lang-html')).html(),
  css: async () => (await import('@codemirror/lang-css')).css(),
  yaml: async () => (await import('@codemirror/lang-yaml')).yaml(),
  go: async () => StreamLanguage.define((await import('@codemirror/legacy-modes/mode/go')).go),
  rust: async () => StreamLanguage.define((await import('@codemirror/legacy-modes/mode/rust')).rust),
}
const jsonMode = json()
const hintText = new Compartment()
const wrap = new Compartment()
const colors = HighlightStyle.define([
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--key)' },
  { tag: [tags.string, tags.regexp, tags.attributeValue], color: 'var(--str)' },
  { tag: [tags.number, tags.bool, tags.null, tags.constant(tags.variableName)], color: 'var(--num)' },
  {
    tag: [tags.keyword, tags.tagName, tags.heading, tags.typeName],
    color: 'var(--keyword)',
    fontWeight: '550',
  },
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: tags.function(tags.variableName), color: 'var(--key)' },
  { tag: tags.link, color: 'var(--blue)', textDecoration: 'underline' },
])
const syntax = new Compartment()
type Props = { value: string; lang: Lang; onChange?: (value: string) => void; name: string; hint: string }
// Avoid parsing or wrapping megabyte-long, single-line data. CodeMirror can
// virtualize unwrapped documents without laying out the entire input.
export const Editor = memo(function Editor({ value, lang, onChange, name, hint }: Props) {
  const parent = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(value)
  const mutable = useRef(onChange)
  const large = value.length > 256 * 1024
  mutable.current = onChange
  useLayoutEffect(() => {
    const readonly = !mutable.current
    const editor = new EditorView({
      parent: parent.current!,
      doc: latest.current,
      extensions: [
        EditorView.contentAttributes.of({
          'aria-label': name,
          'aria-readonly': String(readonly),
          spellcheck: 'false',
          autocorrect: 'off',
          autocapitalize: 'off',
          'aria-multiline': 'true',
          role: 'textbox',
          ...(readonly ? { tabindex: '0' } : { 'aria-describedby': 'editor-keys' }),
        }),
        EditorState.readOnly.of(readonly),
        EditorView.editable.of(!readonly),
        keymap.of(searchKeymap),
        readonly
          ? []
          : [
              history(),
              indentOnInput(),
              bracketMatching(),
              keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
            ],
        lineNumbers(),
        hintText.of(placeholder(hint)),
        drawSelection(),
        wrap.of([]),
        syntax.of([]),
        syntaxHighlighting(colors),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && mutable.current) {
            latest.current = update.state.doc.toString()
            mutable.current(latest.current)
          }
        }),
      ],
    })
    view.current = editor
    return () => {
      view.current = null
      editor.destroy()
    }
  }, [name])
  useLayoutEffect(() => {
    const editor = view.current!
    editor.dispatch({ effects: hintText.reconfigure(placeholder(hint)) })
  }, [hint])
  useLayoutEffect(() => {
    const editor = view.current!
    editor.dispatch({ effects: wrap.reconfigure(large ? [] : EditorView.lineWrapping) })
  }, [large])
  useLayoutEffect(() => {
    let active = true
    const editor = view.current!
    const setLanguage = (mode: Extension) => {
      if (active) editor.dispatch({ effects: syntax.reconfigure(mode) })
    }
    setLanguage(!large && lang === 'json' ? jsonMode : [])
    // A failed grammar download should never interrupt execution or editing.
    if (!large) languages[lang]?.().then(setLanguage, () => {})
    return () => {
      active = false
    }
  }, [lang, large])
  useLayoutEffect(() => {
    const editor = view.current
    if (editor && latest.current !== value) {
      latest.current = value
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: value },
        selection: { anchor: 0 },
      })
      editor.scrollDOM.scrollTop = 0
      editor.scrollDOM.scrollLeft = 0
    }
  }, [value])
  return <div className="editor" ref={parent} />
})
