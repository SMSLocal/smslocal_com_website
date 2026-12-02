import { useState } from 'react'
import styles from './FontGenerator.module.css'

// Converts plain Latin letters and digits into Unicode "mathematical"
// alphabets, which most apps show as styled text. Letters these alphabets
// reuse from older Unicode blocks are listed as exceptions.
const OFFSETS = {
  bold: [0x1d400, 0x1d41a, 0x1d7ce],
  italic: [0x1d434, 0x1d44e, null],
  boldItalic: [0x1d468, 0x1d482, null],
  script: [0x1d49c, 0x1d4b6, null],
  boldScript: [0x1d4d0, 0x1d4ea, null],
  fraktur: [0x1d504, 0x1d51e, null],
  doubleStruck: [0x1d538, 0x1d552, 0x1d7d8],
  boldFraktur: [0x1d56c, 0x1d586, null],
  sansBold: [0x1d5d4, 0x1d5ee, 0x1d7ec],
  sansBoldItalic: [0x1d63c, 0x1d656, null],
  mono: [0x1d670, 0x1d68a, 0x1d7f6],
}
const EXCEPTIONS = {
  italic: { h: 0x210e },
  script: { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 },
  fraktur: { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 },
  doubleStruck: { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 },
}

function mapLetters(text, style) {
  const [upper, lower, digit] = OFFSETS[style]
  const extra = EXCEPTIONS[style] || {}
  return Array.from(text, (ch) => {
    if (extra[ch]) return String.fromCodePoint(extra[ch])
    const c = ch.codePointAt(0)
    if (c >= 65 && c <= 90) return String.fromCodePoint(upper + c - 65)
    if (c >= 97 && c <= 122) return String.fromCodePoint(lower + c - 97)
    if (digit && c >= 48 && c <= 57) return String.fromCodePoint(digit + c - 48)
    return ch
  }).join('')
}

// Combining marks drawn through each character. Spaces are left alone.
const overlay = (text, marks) => {
  let n = 0
  return Array.from(text, (ch) => (/\s/.test(ch) ? ch : ch + marks[n++ % marks.length])).join('')
}

const STYLES = [
  ['Glitch', (t) => overlay(t, ['̶', '̵'])],
  ['Bold', (t) => mapLetters(t, 'bold')],
  ['Italic', (t) => mapLetters(t, 'italic')],
  ['Bold italic', (t) => mapLetters(t, 'boldItalic')],
  ['Script', (t) => mapLetters(t, 'script')],
  ['Script bold', (t) => mapLetters(t, 'boldScript')],
  ['Fraktur', (t) => mapLetters(t, 'fraktur')],
  ['Fraktur bold', (t) => mapLetters(t, 'boldFraktur')],
  ['Double-struck', (t) => mapLetters(t, 'doubleStruck')],
  ['Sans-serif bold', (t) => mapLetters(t, 'sansBold')],
  ['Sans-serif bold italic', (t) => mapLetters(t, 'sansBoldItalic')],
  ['Monospace', (t) => mapLetters(t, 'mono')],
  ['Strikethrough', (t) => overlay(t, ['̶'])],
  ['Underline', (t) => overlay(t, ['̲'])],
]

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

export default function FontGenerator() {
  const [text, setText] = useState('SMSLocal')
  const [copied, setCopied] = useState(-1)

  const copy = async (i, value) => {
    if (await copyText(value)) {
      setCopied(i)
      setTimeout(() => setCopied((c) => (c === i ? -1 : c)), 1500)
    }
  }

  return (
    <section className={styles.tool} aria-labelledby="font-tool-title">
      <h2 id="font-tool-title" className={styles.title}>Try the font generator</h2>
      <label className={styles.label} htmlFor="font-tool-input">Type your text</label>
      <textarea
        id="font-tool-input"
        className={styles.input}
        rows={2}
        maxLength={300}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <p className={styles.note}>
        Only the letters A to Z (and some digits) change style. Some apps and older phones may not show every style.
      </p>
      <ul className={styles.list}>
        {STYLES.map(([name, make], i) => {
          const value = make(text)
          return (
            <li key={name} className={styles.row}>
              <span className={styles.name}>{name}</span>
              <output className={styles.output} data-no-translate translate="no">{value || ' '}</output>
              <button type="button" className={styles.copy} onClick={() => copy(i, value)} disabled={!text}>
                <span hidden={copied === i}>Copy</span>
                <span hidden={copied !== i}>Copied</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
