import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PlayerBoard } from './ui.ts'

const layout = { w: 640, h: 320, zones: { a: { r: [0, 0, 320, 320] }, b: { r: [320, 0, 320, 320] } } }

describe('PlayerBoard', () => {
  it('draws zones as anchors with slots, in rem; a hidden id never reaches the DOM', () => {
    const { container } = render(
      <PlayerBoard layout={layout} views={{ a: { count: 2, cards: ['x', null] } }} card={{ w: 100, h: 140 }} mat="m.png" rem={0.1}
        slot={({ id }) => (id ? <b data-face={id} /> : <i data-back="1" />)} />)
    expect(container.querySelector('[data-part="mat"]')!.getAttribute('src')).toBe('m.png')
    const a = container.querySelector('[data-zone="a"]') as HTMLElement
    expect(a.getAttribute('data-place')).toBe('a')
    expect(a.style.width).toBe('32rem')
    expect(a.querySelectorAll('[data-part="slot"]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-face]')).toHaveLength(1)
    expect(container.querySelector('[data-zone="b"]')!.getAttribute('data-count')).toBe('0')
  })

  it('K802: without matRect/matInset the mat is the plain img with no style', () => {
    const { container } = render(<PlayerBoard layout={layout} views={{}} card={{ w: 100, h: 140 }} mat="m.png" slot={() => null} />)
    const m = container.querySelector('[data-part="mat"]')!
    expect(m.tagName).toBe('IMG')
    expect(m.getAttribute('style')).toBeNull()
  })

  it('K802: matRect draws one band of a 2-band image, filling the mat', () => {
    const { container } = render(<PlayerBoard layout={layout} views={{}} card={{ w: 100, h: 140 }} mat="m.png" matRect={[0, 320, 640, 320]} slot={() => null} />)
    const img = container.querySelector('[data-part="mat-band"]') as HTMLImageElement
    Object.defineProperty(img, 'naturalWidth', { value: 640 }); Object.defineProperty(img, 'naturalHeight', { value: 640 })
    fireEvent.load(img)
    expect(img.style.width).toBe('100%')
    expect(img.style.height).toBe('200%')
    expect(img.style.left).toBe('0%')
    expect(img.style.top).toBe('-100%')
    expect(container.querySelector('[data-part="mat"]')!.tagName).toBe('DIV')
  })

  it('K802: matInset shifts the mat; zones stay relative to the box, not the mat', () => {
    const { container } = render(<PlayerBoard layout={layout} views={{}} card={{ w: 100, h: 140 }} mat="m.png" matInset={{ x: 60, y: 20 }} rem={0.1} slot={() => null} />)
    const m = container.querySelector('[data-part="mat"]') as HTMLElement
    expect([m.style.left, m.style.top, m.style.width]).toEqual(['6rem', '2rem', '64rem'])
    const b = container.querySelector('[data-zone="b"]') as HTMLElement
    expect([b.style.left, b.style.top]).toEqual(['32rem', '0rem'])
  })
})
