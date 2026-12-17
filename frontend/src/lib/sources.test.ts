import { describe, expect, it } from 'vitest'
import { sourceLabel, storySources } from './sources'

describe('story sources', () => {
  it('names publishers and Wikipedia articles, else shows the bare domain', () => {
    expect(sourceLabel('https://en.wikipedia.org/wiki/Jubilee_Park,_Jamshedpur')).toBe('Wikipedia: Jubilee Park, Jamshedpur')
    expect(sourceLabel('https://www.tatasteel.com/media/6085/jamshedpur-brochure.pdf')).toBe('Tata Steel')
    expect(sourceLabel('https://prod.incredibleindia.gov.in/en/jharkhand')).toBe('Incredible India')
    expect(sourceLabel('https://ffo.gov.in/x')).toBe('ffo.gov.in')
  })

  it('lists the main URL then each URL in the note once, never the note text', () => {
    const note = "Wikipedia 'Jubilee Park'; Nehru via https://www.tatasteel.com/media/media-kit/tata-steel-2019-calendar; size via https://en.wikipedia.org/wiki/List_of_urban_parks_in_India_by_size; again https://en.wikipedia.org/wiki/Jubilee_Park,_Jamshedpur."
    expect(storySources('https://en.wikipedia.org/wiki/Jubilee_Park,_Jamshedpur', note)).toEqual([
      { url: 'https://en.wikipedia.org/wiki/Jubilee_Park,_Jamshedpur', label: 'Wikipedia: Jubilee Park, Jamshedpur' },
      { url: 'https://www.tatasteel.com/media/media-kit/tata-steel-2019-calendar', label: 'Tata Steel' },
      { url: 'https://en.wikipedia.org/wiki/List_of_urban_parks_in_India_by_size', label: 'Wikipedia: List of urban parks in India by size' },
    ])
  })

  it('numbers two links with the same label so each name is distinct', () => {
    const s = storySources('https://www.tatasteel.com/a', 'and https://www.tatasteel.com/b')
    expect(s.map((x) => x.label)).toEqual(['Tata Steel', 'Tata Steel (2)'])
  })
})
