// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { CharacterSelect } from '../components/character-select/ui.ts'
import { CONTENT, COUNTER } from '../components/engine-core/fake/counter.ts'
import { makeSaves } from '../components/saves/index.ts'
import { SavesScreen } from '../components/saves/ui.ts'
import { MainMenu, SetupForm } from '../components/screens/ui.ts'
import { createSettingsStore, type SettingsSchema } from '../components/settings/index.ts'
import { SettingsScreen } from '../components/settings/ui.ts'

const noop = () => undefined

// jsdom exposes the CSS rules, but does not resolve var() or compute cascade layers.
// Resolve the opted-in values before asking it to match selectors and compute styles.
function layout(file: string, markup: string) {
  const style = document.createElement('style')
  document.head.replaceChildren(style)
  document.body.innerHTML = markup
  const css = existsSync(file) ? readFileSync(file, 'utf8') : ''
  const root = document.body.firstElementChild as HTMLElement
  const apply = () => {
    style.textContent = css.replace(/@layer [\w-]+ \{([\s\S]*?)\n\}/g, '$1').replace(
      /([\w-]+): var\((--[\w-]+), ([^;]+)\);/g,
      (_declaration, property: string, variable: string, fallback: string) => {
        const value = root.style.getPropertyValue(variable)
        if (value !== '') return `${property}: ${value};`
        return fallback === 'revert-layer' ? '' : `${property}: ${fallback};`
      },
    )
  }
  apply()
  return {
    set(variables: Record<string, string>) {
      for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value)
      apply()
    },
    get(selector: string, property: string) {
      const element = document.querySelector(selector)
      expect(element, selector).not.toBeNull()
      return getComputedStyle(element!).getPropertyValue(property)
    },
  }
}

it('screens use the setup form width and menu button padding only when supplied', () => {
  const menu = createElement(MainMenu, { entries: [{ id: 'play', label: 'Play' }], onSelect: noop })
  const setup = createElement(SetupForm, { spec: {}, onStart: noop })
  const controls = layout('components/screens/looks/menu-setup.css', renderToStaticMarkup(createElement('main', null, menu, setup)))
  expect(controls.get('[data-part="setup"]', 'width')).toBe('auto')
  expect(controls.get('[data-entry="play"]', 'padding')).toBe('0')
  controls.set({ '--scr-setup-column-width': '18rem', '--scr-menu-button-padding': '0.5em 2em' })
  expect(controls.get('[data-part="setup"]', 'width')).toBe('18rem')
  expect(controls.get('[data-entry="play"]', 'padding')).toBe('0.5em 2em')
  expect(controls.get('[data-part="setup"] button', 'padding')).toBe('0')
})

it('settings use the section tracks and size native checkboxes and radios', () => {
  const schema = { storageKey: 'layout-test', sections: [
    { id: 'play', title: 'Play', settings: [{ kind: 'toggle', key: 'hints', label: 'Hints', default: true }] },
    { id: 'display', title: 'Display', settings: [{ kind: 'choice', key: 'size', label: 'Size', default: 'wide',
      options: [{ value: 'wide', label: 'Wide' }, { value: 'compact', label: 'Compact' }] }] },
  ] } as const satisfies SettingsSchema
  const controls = layout('components/settings/settings.css',
    renderToStaticMarkup(createElement(SettingsScreen, { schema, store: createSettingsStore(schema) })))
  expect(controls.get('.kit-set', 'grid-template-columns')).toBe('none')
  expect(controls.get('.kit-set', 'grid-template-rows')).toBe('none')
  expect(controls.get('[type="checkbox"]', 'width')).toBe('auto')
  expect(controls.get('[type="radio"]', 'height')).toBe('auto')
  controls.set({ '--set-section-columns': '1fr 2fr', '--set-section-rows': 'auto 1fr', '--set-control-size': '1.5em' })
  expect(controls.get('[data-part="settings"]', 'grid-template-columns')).toBe('1fr 2fr')
  expect(controls.get('[data-part="settings"]', 'grid-template-rows')).toBe('auto 1fr')
  for (const type of ['checkbox', 'radio']) {
    expect(controls.get(`[type="${type}"]`, 'width')).toBe('1.5em')
    expect(controls.get(`[type="${type}"]`, 'height')).toBe('1.5em')
  }
})

it('character select uses a roster grid, full portrait ratio and card width cap', () => {
  const roster = [{ id: 'a', name: 'A', set: 'base', deck: [{ id: 'card', name: 'Card', kind: 'Tool' }] }]
  const markup = renderToStaticMarkup(createElement(CharacterSelect, {
    roster, sets: [{ id: 'base', label: 'Base' }], onBegin: noop,
  }))
  const controls = layout('components/character-select/looks/layout.css', markup)
  expect(controls.get('[data-part="set"]', 'display')).toBe('block')
  expect(controls.get('[data-part="entry"] [data-part="portrait"]', 'aspect-ratio')).toBe('auto')
  expect(controls.get('[data-part="card"]', 'max-width')).toBe('none')
  controls.set({
    '--cs-roster-set-display': 'grid', '--cs-roster-set-columns': '1fr 1fr', '--cs-roster-label-column': '1 / -1',
    '--cs-entry-columns': '1fr', '--cs-entry-height': 'auto', '--cs-entry-portrait-height': 'auto',
    '--cs-entry-portrait-ratio': '4 / 3', '--cs-card-max-width': '6rem',
  })
  expect(controls.get('[data-part="set"]', 'display')).toBe('grid')
  expect(controls.get('[data-part="set"]', 'grid-template-columns')).toBe('1fr 1fr')
  expect(controls.get('[data-part="set-label"]', 'grid-column')).toBe('1 / -1')
  expect(controls.get('[data-part="entry"]', 'grid-template-columns')).toBe('1fr')
  expect(controls.get('[data-part="entry"]', 'height')).toBe('auto')
  expect(controls.get('[data-part="entry"] [data-part="portrait"]', 'height')).toBe('auto')
  expect(controls.get('[data-part="entry"] [data-part="portrait"]', 'aspect-ratio')).toBe('4 / 3')
  expect(controls.get('[data-part="card"]', 'max-width')).toBe('6rem')
})

it('saves expose section tracks, margins, minimum row height and control padding', () => {
  const saves = makeSaves({ game: COUNTER, content: CONTENT, database: 'layout-test', filePrefix: 'layout' })
  const markup = renderToStaticMarkup(createElement(SavesScreen, {
    saves, history: null, summary: () => '', onLoad: noop,
  }))
  const controls = layout('components/saves/saves.css', markup)
  expect(controls.get('.kit-sav', 'grid-template-columns')).toBe('none')
  for (const tag of ['h2', 'p']) {
    const native = document.createElement(tag)
    document.body.append(native)
    expect(controls.get(`.kit-sav ${tag}`, 'margin')).toBe(getComputedStyle(native).margin)
  }
  expect(controls.get('.kit-sav-btn', 'padding')).toBe('0.25rem 0.75rem')
  const row = document.createElement('li')
  row.className = 'kit-sav-row'
  document.querySelector('.kit-sav-list')!.append(row)
  expect(controls.get('.kit-sav-row', 'min-height')).toBe('auto')
  controls.set({
    '--sav-section-columns': '1fr 2fr', '--sav-heading-margin': '0.5em 0', '--sav-paragraph-margin': '0',
    '--sav-row-min-height': '3em', '--sav-control-padding': '0.65em 1em',
  })
  expect(controls.get('[data-part="saves"]', 'grid-template-columns')).toBe('1fr 2fr')
  expect(controls.get('.kit-sav h2', 'margin')).toBe('0.5em 0px')
  expect(controls.get('.kit-sav p', 'margin')).toBe('0px')
  expect(controls.get('.kit-sav-row', 'min-height')).toBe('3em')
  expect(controls.get('.kit-sav-btn', 'padding')).toBe('0.65em 1em')
  expect(controls.get('.kit-sav-form input', 'padding')).toBe('0.65em 1em')
  controls.set({ '--sav-section-columns': 'minmax(0, 1fr)' })
  expect(controls.get('[data-part="saves"]', 'grid-template-columns')).toBe('minmax(0, 1fr)')
})
