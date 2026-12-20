import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PHOTO_FIT, PHOTO_FRAME } from '../lib/media'
import { PhotoGallery } from './PhotoGallery'

const FRAME = ['aspect-[4/3]', 'max-h-[40vh]', 'md:aspect-[16/10]', 'md:max-h-[60vh]']
const photo = { file: 'jubilee.jpg', caption: null, credit: 'A. Photographer', license: 'CC BY-SA 4.0', source_url: 'https://example.org/p' }

describe('PhotoGallery size limits', () => {
  it('frame is 4:3 capped at 40vh on phones and 16:10 capped at 60vh on desktop, cropped to the centre', () => {
    for (const c of FRAME) expect(PHOTO_FRAME.split(' ')).toContain(c)
    expect(PHOTO_FIT.split(' ')).toEqual(['object-cover', 'object-center'])
  })

  it('limits every photo and keeps credit, licence and source link under it', () => {
    render(<PhotoGallery place={{ name: 'Jubilee Park', category: ['nature'], photos: [photo, { ...photo, file: 'b.jpg' }] }} />)
    const imgs = screen.getAllByRole('img')
    expect(imgs).toHaveLength(2)
    for (const img of imgs) {
      for (const c of [...FRAME, 'object-cover', 'object-center']) expect(img).toHaveClass(c)
      const caption = img.closest('figure')!.querySelector('figcaption')!
      expect(caption).toHaveTextContent('Photo: A. Photographer · CC BY-SA 4.0')
      expect(caption.querySelector('a')).toHaveAttribute('href', photo.source_url)
      expect(img.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('limits the sketch placeholder the same way and crops it to fill', () => {
    const { container } = render(<PhotoGallery place={{ name: 'Dimna Lake', category: ['nature'], photos: [] }} />)
    const frame = container.querySelector('[data-photo-frame]')!
    for (const c of FRAME) expect(frame).toHaveClass(c)
    const svg = screen.getByRole('img', { name: /pen sketch/i })
    expect(svg).toHaveAttribute('preserveAspectRatio', 'xMidYMid slice')
    expect(svg).toHaveClass('h-full', 'w-full')
  })

  it('hides the steel city photo\'s printed title with a display crop and keeps its credit and licence', () => {
    const hero = { ...photo, file: 'jamshedpur-hero.jpg', caption: 'Jamshedpur Steel City' }
    const { container } = render(<PhotoGallery place={{ name: 'Steel city', category: null, photos: [hero] }} />)
    const frame = container.querySelector('[data-photo-frame]')!
    for (const c of [...FRAME, 'overflow-hidden']) expect(frame).toHaveClass(c)
    const img = screen.getByRole('img', { name: 'Jamshedpur Steel City' })
    expect(img).toHaveStyle({ height: '128.21%' })
    expect(img.getAttribute('style')).toContain('object-position: center top')
    expect(img).toHaveAttribute('src', '/media/jamshedpur-hero.jpg')
    expect(container.querySelector('figcaption')).toHaveTextContent('Photo: A. Photographer · CC BY-SA 4.0')
  })
})

describe('PhotoGallery grid', () => {
  it('shows every photo whole side by side from md up and keeps the strip on phones', () => {
    const photos = [1, 2, 3].map((n) => ({ ...photo, file: `p${n}.jpg`, caption: `Photo ${n}` }))
    render(<PhotoGallery grid place={{ name: 'Chapter', category: null, photos }} />)
    const list = screen.getByRole('list', { name: 'Photos of Chapter' })
    expect(list).toHaveClass('flex', 'overflow-x-auto', 'md:grid', 'md:grid-cols-3', 'md:overflow-visible')
    for (const li of screen.getAllByRole('listitem')) expect(li).toHaveClass('w-[85%]', 'md:w-full')
  })
})

describe('PhotoGallery photo that does not load', () => {
  it('shows the pen sketch in its place, with no credit for it, and keeps the others', () => {
    const { container } = render(<PhotoGallery place={{ name: 'Jubilee Park', category: ['nature'], photos: [photo, { ...photo, file: 'b.jpg', credit: 'B. Other' }] }} />)
    fireEvent.error(screen.getAllByRole('img')[0])
    expect(container.querySelectorAll('[data-photo-missing]')).toHaveLength(1)
    expect(screen.getByRole('img', { name: 'Pen sketch standing in for a photo of Jubilee Park' })).toBeInTheDocument()
    expect(screen.queryByText(/A\. Photographer/)).toBeNull()
    expect(screen.getByText(/B\. Other/)).toBeInTheDocument()
    expect(screen.getByText(/This photo did not load/)).toBeInTheDocument()
    expect(container.querySelectorAll('img[src]')).toHaveLength(1)
  })
})
