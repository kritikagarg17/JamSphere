import { ExternalLink } from 'lucide-react'
import { Link } from 'react-router'
import { isExternal, VERIFICATION_LABELS, type Block, type ContentPage, type Inline } from '../content/site'
import { Card } from './Card'
import { ICON } from './icons'
import { VerificationBadge } from './VerificationBadge'

const linkCls = 'font-medium text-leaf-deep underline decoration-leaf/40 underline-offset-4 hover:decoration-leaf-deep'

/** One run of text; internal links use the router, external ones open in a new tab. */
export function Inlines({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          p
        ) : isExternal(p.href) ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className={`${linkCls} inline-flex items-center gap-1`}>
            {p.text}
            <ExternalLink {...ICON} size={14} aria-hidden="true" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <Link key={i} to={p.href} className={linkCls}>
            {p.text}
          </Link>
        ),
      )}
    </>
  )
}

function BlockView({ block }: { block: Block }) {
  if (block.kind === 'p')
    return (
      <p className="text-ink">
        <Inlines parts={block.parts} />
      </p>
    )
  if (block.kind === 'ul')
    return (
      <ul className="flex flex-wrap gap-x-6 gap-y-1">
        {block.items.map((item, i) => (
          <li key={i} className="flex min-h-11 items-center">
            <Inlines parts={item} />
          </li>
        ))}
      </ul>
    )
  return (
    <dl className="flex flex-col divide-y divide-dashed divide-sepia/25">
      {block.items.map(({ term, text }) => {
        const status = VERIFICATION_LABELS.find((l) => l.label === term)?.status
        return (
          <div key={term} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-5">
            <dt className="shrink-0 sm:w-40">
              {status ? <VerificationBadge status={status} lastVerified={null} withDate={false} /> : <span className="font-semibold">{term}</span>}
            </dt>
            <dd className="text-ink">{text}</dd>
          </div>
        )
      })}
    </dl>
  )
}

const h2Cls = 'font-display text-2xl font-bold tracking-[-0.02em] text-leaf-deep md:text-3xl'

/**
 * The sections and FAQ of a shared content page (About, Privacy). The words come from content/site.ts, which
 * the prerendered snapshot also uses, so both read the same.
 */
export function ContentSections({ page }: { page: ContentPage }) {
  return (
    <div className="-mx-3 flex max-w-3xl flex-col gap-10 rounded-[1.75rem] bg-paper/95 px-3 py-5 md:py-8">
      {page.sections.map((s) => (
        <section key={s.id} aria-labelledby={s.id} className="flex flex-col gap-3">
          <h2 id={s.id} className={h2Cls}>
            {s.heading}
          </h2>
          {s.blocks.map((b, i) => (
            <BlockView key={i} block={b} />
          ))}
        </section>
      ))}
      {page.faq && (
        <section aria-labelledby={page.faq.id} className="flex flex-col gap-4">
          <h2 id={page.faq.id} className={h2Cls}>
            {page.faq.heading}
          </h2>
          <Card as="div" compact className="flex flex-col divide-y divide-dashed divide-sepia/25 md:p-6">
            {page.faq.items.map((f) => (
              <div key={f.question} className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0">
                <h3 className="font-display text-lg font-bold leading-tight tracking-[-0.01em] text-ink">{f.question}</h3>
                <p className="text-ink">
                  <Inlines parts={f.answer} />
                </p>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  )
}
