import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithRouter } from '../test/render'
import { Button } from './Button'
import { Card } from './Card'
import { Chip } from './Chip'
import { Feature } from './Feature'
import { Postmark } from './Postmark'
import { SketchPlaceholder } from './SketchPlaceholder'
import { Skeleton } from './Skeleton'
import { TypewriterFact, TypewriterFacts } from './TypewriterFact'
import { VerificationBadge } from './VerificationBadge'

describe('Button', () => {
  it('renders a button with a 44px minimum height and handles clicks', async () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Save plan</Button>)
    const btn = screen.getByRole('button', { name: 'Save plan' })
    expect(btn).toHaveAttribute('type', 'button')
    expect(btn.className).toContain('min-h-11')
    await userEvent.click(btn)
    expect(onClick).toHaveBeenCalledOnce()
  })
  it('renders a router link when given `to`', async () => {
    renderWithRouter(<Button to="/plan">Plan my day</Button>)
    expect(await screen.findByRole('link', { name: 'Plan my day' })).toHaveAttribute('href', '/plan')
  })
  it('uses leaf for primary and an outline for secondary', () => {
    render(
      <>
        <Button>Go</Button>
        <Button variant="secondary">Later</Button>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Go' }).className).toContain('bg-leaf')
    expect(screen.getByRole('button', { name: 'Later' }).className).toContain('border-leaf')
  })
})

describe('Chip', () => {
  it('is static text without onToggle', () => {
    render(<Chip tone="spark">Local favourite</Chip>)
    const chip = screen.getByText('Local favourite')
    expect(chip.tagName).toBe('SPAN')
    expect(chip.className).toContain('bg-spark')
    expect(chip.className).toContain('text-ink')
  })
  it('is a toggle button with aria-pressed when given onToggle', async () => {
    const onToggle = vi.fn()
    render(
      <Chip selected={false} onToggle={onToggle}>
        Heritage
      </Chip>,
    )
    const chip = screen.getByRole('button', { name: 'Heritage' })
    expect(chip).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(chip)
    expect(onToggle).toHaveBeenCalledOnce()
  })
})

describe('Card', () => {
  it('renders as any element with the paper surface', () => {
    render(
      <Card as="section" aria-label="Trip ideas">
        Dimna Lake at sunrise
      </Card>,
    )
    const card = screen.getByRole('region', { name: 'Trip ideas' })
    expect(card.className).toContain('paper-card')
    expect(card).toHaveTextContent('Dimna Lake at sunrise')
  })
})

describe('Postmark', () => {
  it('is the brand mark by default', () => {
    render(<Postmark />)
    const mark = screen.getByRole('img', { name: /Jamshedpur, Jharkhand/ })
    expect(mark).toHaveTextContent('JAMSHEDPUR')
    expect(mark).toHaveTextContent('JHARKHAND')
    expect(mark.getAttribute('class')).toContain('text-signal')
  })
  it.each([
    ['spot-checked', 'SPOT-CHECKED'],
    ['visited', 'VISITED IN PERSON'],
  ] as const)('a %s place shows LAST CHECKED and its date', (status, ring) => {
    render(<Postmark lastVerified="2026-12-16" status={status} />)
    const mark = screen.getByRole('img', { name: `Last checked 16 Dec 2026, ${status}` })
    expect(mark).toHaveTextContent('LAST CHECKED')
    expect(mark).toHaveTextContent(ring)
    expect(mark).toHaveTextContent('16 DEC')
    expect(mark).toHaveTextContent('2026')
  })
  it('an unverified place shows NOT YET CHECKED and no date', () => {
    render(<Postmark lastVerified="2026-12-16" status="unverified" />)
    const mark = screen.getByRole('img', { name: 'Not yet checked, unverified' })
    expect(mark).toHaveTextContent('NOT YET CHECKED')
    expect(mark).not.toHaveTextContent('LAST CHECKED')
    expect(mark).not.toHaveTextContent('16 DEC')
    expect(mark).not.toHaveTextContent('2026')
  })
  it('treats a null status as unverified', () => {
    render(<Postmark lastVerified={null} status={null} />)
    expect(screen.getByRole('img', { name: 'Not yet checked, unverified' })).toBeInTheDocument()
  })
  it('says when a checked place has no date', () => {
    render(<Postmark lastVerified={null} status="visited" />)
    expect(screen.getByRole('img', { name: 'Last checked date not recorded, visited' })).toBeInTheDocument()
  })
})

describe('VerificationBadge', () => {
  it.each([
    ['spot-checked', 'Spot-checked'],
    ['visited', 'Visited'],
  ] as const)('shows %s with its check date', (status, label) => {
    render(<VerificationBadge status={status} lastVerified="2026-12-16" />)
    expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.getByText('Checked 16 Dec 2026')).toBeInTheDocument()
  })
  it('shows Unverified with no date, even when last_verified is set', () => {
    const { container } = render(<VerificationBadge status="unverified" lastVerified="2026-12-16" />)
    expect(screen.getByText('Unverified')).toBeInTheDocument()
    expect(container).not.toHaveTextContent('2026')
    expect(container).not.toHaveTextContent(/checked/i)
  })
  it('falls back to unverified for a null status', () => {
    const { container } = render(<VerificationBadge status={null} lastVerified={null} />)
    expect(container).toHaveTextContent(/^Unverified$/)
  })
  it('says when a checked place has no date', () => {
    render(<VerificationBadge status="spot-checked" lastVerified={null} />)
    expect(screen.getByText('date not recorded')).toBeInTheDocument()
  })
})

describe('TypewriterFact', () => {
  it('renders label and value as a description list item', () => {
    render(
      <TypewriterFacts>
        <TypewriterFact label="Entry" value="Free" />
      </TypewriterFacts>,
    )
    expect(screen.getByRole('term')).toHaveTextContent('Entry')
    expect(screen.getByRole('definition')).toHaveTextContent('Free')
  })
  it('flags unknown values instead of inventing them', () => {
    render(
      <TypewriterFacts>
        <TypewriterFact label="Entry" value={null} />
      </TypewriterFacts>,
    )
    const dd = screen.getByRole('definition')
    expect(dd).toHaveTextContent('Not known yet')
    expect(dd).toHaveAttribute('data-unknown', 'true')
  })
})

describe('SketchPlaceholder', () => {
  it.each(['steelworks', 'roundabout', 'dalma'] as const)('draws %s', (variant) => {
    const { container } = render(<SketchPlaceholder variant={variant} />)
    const svg = container.querySelector(`svg[data-sketch="${variant}"]`)!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg.querySelectorAll('path, ellipse, rect').length).toBeGreaterThan(5)
  })
  it('is announced when labelled', () => {
    render(<SketchPlaceholder variant="dalma" label="Dalma ridge" />)
    expect(screen.getByRole('img', { name: 'Dalma ridge' })).toBeInTheDocument()
  })
})

describe('Skeleton', () => {
  it('is hidden when decorative and a status when labelled, and never animates', () => {
    const { container } = render(
      <>
        <Skeleton />
        <Skeleton label="Loading places" />
      </>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Loading places')
    container.querySelectorAll('.hatch').forEach((el) => expect(el.className).not.toMatch(/animate-/))
  })
})

describe('Feature', () => {
  it('renders the slot only when the flag is on', () => {
    const flags = { whyThisStop: true, chat: false, report: false, share: false, map: false }
    render(
      <>
        <Feature name="whyThisStop" flags={flags}>
          <p>why</p>
        </Feature>
        <Feature name="chat" flags={flags}>
          <p>chat</p>
        </Feature>
        <Feature name="report">
          <p>report</p>
        </Feature>
      </>,
    )
    expect(screen.getByText('why')).toBeInTheDocument()
    expect(screen.queryByText('chat')).toBeNull()
    expect(screen.queryByText('report')).toBeNull()
  })
})
