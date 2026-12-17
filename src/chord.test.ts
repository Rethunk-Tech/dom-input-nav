import { expect, test } from 'bun:test'
import * as fc from 'fast-check'
import { formatChord, matchChord, parseKeys } from './chord.ts'

const table = {
  palette: 'Ctrl+K',
  play: 'Ctrl+P',
  newItem: 'Ctrl+N',
  notifications: 'Ctrl+Shift+N',
  back: 'Alt+Left',
  refresh: 'F5',
  dismiss: 'Esc',
  up: '↑',
  down: '↓',
  toggle: 'Space',
}

// Each modifier and each key whose table name differs from the browser's event key.
test('matchChord reads modifiers and named keys as the browser sends them', () => {
  expect(matchChord({ key: 'k', ctrlKey: true }, table)).toBe('palette')
  expect(matchChord({ key: 'p', metaKey: true }, table)).toBe('play')
  expect(matchChord({ key: 'n', ctrlKey: true }, table)).toBe('newItem')
  expect(matchChord({ key: 'n', ctrlKey: true, shiftKey: true }, table)).toBe('notifications')
  expect(matchChord({ key: 'ArrowLeft', altKey: true }, table)).toBe('back')
  expect(matchChord({ key: 'ArrowLeft' }, table)).toBeNull()
  expect(matchChord({ key: 'F5' }, table)).toBe('refresh')
  expect(matchChord({ key: 'Escape' }, table)).toBe('dismiss')
  expect(matchChord({ key: 'ArrowUp' }, table)).toBe('up')
  expect(matchChord({ key: 'ArrowDown' }, table)).toBe('down')
  expect(matchChord({ key: ' ' }, table)).toBe('toggle')
})

test('parseKeys and formatChord round-trip the table', () => {
  for (const keys of Object.values(table)) {
    const parsed = parseKeys(keys)
    expect(parsed).not.toBeNull()
    expect(formatChord(parsed as NonNullable<typeof parsed>)).toBe(keys)
  }
})

test('the plus key round-trips and fires', () => {
  for (const chord of [
    { key: '+', ctrlKey: true },
    { key: '+' },
    { key: '+', ctrlKey: true, shiftKey: true },
  ]) {
    const keys = formatChord(chord) as string
    expect(parseKeys(keys)).toMatchObject({ key: '+', ctrlKey: Boolean(chord.ctrlKey) })
    expect(matchChord(chord, { play: keys })).toBe('play')
  }
})

test('formatChord ignores modifier-only presses', () => {
  expect(formatChord({ key: 'Control', ctrlKey: true })).toBeNull()
  expect(formatChord({ key: 'Shift', shiftKey: true })).toBeNull()
  expect(parseKeys('Ctrl')).toBeNull()
  expect(parseKeys('Ctrl+Shift+Alt')).toBeNull()
})

test('a chord stored empty matches no key, and the first id holding a chord wins', () => {
  expect(matchChord({ key: 'k', ctrlKey: true }, { a: '', b: 'Ctrl+K', c: 'Ctrl+K' })).toBe('b')
})

test('Meta folds into Ctrl', () => {
  expect(parseKeys('Cmd+K')).toEqual(parseKeys('Ctrl+K'))
  expect(formatChord({ key: 'k', metaKey: true })).toBe('Ctrl+K')
})

test('parseKeys matches modifier tokens case-insensitively and Control/Command aliases', () => {
  const ctrlK = { key: 'k', ctrlKey: true, shiftKey: false, altKey: false }
  expect(parseKeys('ctrl+k')).toEqual(ctrlK)
  expect(parseKeys('CTRL+K')).toEqual(ctrlK)
  expect(parseKeys('cmd+k')).toEqual(ctrlK)
  expect(parseKeys('Command+K')).toEqual(ctrlK)
  expect(parseKeys('Control+K')).toEqual(ctrlK)
  expect(matchChord({ key: 'k' }, { palette: 'ctrl+k' })).toBeNull()
  expect(matchChord({ key: 'k', ctrlKey: true }, { palette: 'ctrl+k' })).toBe('palette')
  expect(matchChord({ key: 'k' }, { palette: 'cmd+k' })).toBeNull()
  expect(matchChord({ key: 'k', ctrlKey: true }, { palette: 'cmd+k' })).toBe('palette')
  expect(matchChord({ key: 'k' }, { palette: 'CTRL+K' })).toBeNull()
  expect(matchChord({ key: 'k', ctrlKey: true }, { palette: 'CTRL+K' })).toBe('palette')
  expect(matchChord({ key: 'k' }, { palette: 'Command+K' })).toBeNull()
  expect(matchChord({ key: 'k', ctrlKey: true }, { palette: 'Command+K' })).toBe('palette')
})

test('Shift+digit and Shift+symbol chords match the physical key', () => {
  expect(matchChord({ key: '!', code: 'Digit1', shiftKey: true }, { one: 'Shift+1' })).toBe('one')
  expect(formatChord({ key: '!', code: 'Digit1', shiftKey: true })).toBe('Shift+1')
  expect(matchChord({ key: '_', code: 'Minus', shiftKey: true }, { dash: 'Shift+-' })).toBe('dash')
  expect(formatChord({ key: '_', code: 'Minus', shiftKey: true })).toBe('Shift+-')
  expect(formatChord({ key: 'Enter', code: 'Enter', shiftKey: true })).toBe('Shift+Enter')
  expect(matchChord({ key: 'Enter', code: 'Enter', shiftKey: true }, { go: 'Shift+Enter' })).toBe(
    'go',
  )
})

test('a binding named like an Object.prototype member never matches or throws', () => {
  const e = { key: 'a', ctrlKey: true }
  for (const keys of [
    'constructor',
    'hasOwnProperty',
    'Ctrl+constructor',
    'toString',
    '__proto__',
  ]) {
    expect(matchChord(e, { x: keys })).toBeNull()
  }
})

const eventKeyArb = fc.constantFrom(
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  ' ',
  'F5',
  'Enter',
  'Tab',
  'Home',
  'End',
  '+',
  ...'abcdefghijklmnopqrstuvwxyz0123456789'.split(''),
)

const chordArb = fc.record({
  key: eventKeyArb,
  ctrlKey: fc.boolean(),
  shiftKey: fc.boolean(),
  altKey: fc.boolean(),
})

test('parseKeys does not throw and a hit always has a key', async () => {
  await fc.assert(
    fc.property(fc.string(), (keys) => {
      const parsed = parseKeys(keys)
      expect(parsed === null || parsed.key.length > 0).toBe(true)
    }),
  )
})

test('formatChord then parseKeys recovers the chord', async () => {
  await fc.assert(
    fc.property(chordArb, (c) => {
      const keys = formatChord(c)
      expect(keys).not.toBeNull()
      expect(parseKeys(keys as string)).toEqual({
        key: c.key,
        ctrlKey: c.ctrlKey,
        shiftKey: c.shiftKey,
        altKey: c.altKey,
      })
    }),
  )
})

test('formatChord of a parsed format is idempotent', async () => {
  await fc.assert(
    fc.property(chordArb, (c) => {
      const keys = formatChord(c)
      expect(keys).not.toBeNull()
      const parsed = parseKeys(keys as string)
      expect(parsed).not.toBeNull()
      expect(formatChord(parsed as NonNullable<typeof parsed>)).toBe(keys)
    }),
  )
})

test('matchChord agrees with parseKeys on a formatted self-binding', async () => {
  await fc.assert(
    fc.property(chordArb, (c) => {
      const keys = formatChord(c)
      expect(keys).not.toBeNull()
      expect(matchChord(c, { go: keys as string })).toBe('go')
    }),
  )
})

test('matchChord hits only an own binding id whose stored chord parses', async () => {
  const idArb = fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,7}$/)
  await fc.assert(
    fc.property(fc.dictionary(idArb, fc.string(), { maxKeys: 8 }), chordArb, (bindings, e) => {
      const id = matchChord(e, bindings)
      const hitIsValid =
        id === null || (Object.hasOwn(bindings, id) && parseKeys(bindings[id] as string) !== null)
      expect(hitIsValid).toBe(true)
    }),
  )
})
