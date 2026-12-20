import type { ReactNode } from 'react'
import { Breadcrumbs } from '../components/Breadcrumbs'
import { FadeUp, RevealHeadline } from '../components/motion'
import type { Crumb } from '../content/site'

/** Standard page: optional breadcrumbs, headline entrance, a sepia lead line, then the body fading up. */
export function Page({ lines, lead, crumbs, children }: { lines: string[]; lead?: ReactNode; crumbs?: Crumb[]; children?: ReactNode }) {
  return (
    <div className={`mx-auto flex max-w-7xl flex-col gap-6 px-4 md:px-6 ${crumbs ? 'pt-4 md:pt-8' : 'pt-8 md:pt-14'}`}>
      <header className="flex flex-col gap-3">
        {crumbs && <Breadcrumbs crumbs={crumbs} />}
        <RevealHeadline
          lines={lines}
          className="font-display text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.04em] text-leaf-deep md:text-7xl"
        />
        {lead && (
          <FadeUp step={lines.length}>
            <p className="on-picture -ml-2 max-w-xl text-lg text-sepia">{lead}</p>
          </FadeUp>
        )}
      </header>
      <FadeUp step={lines.length + 1}>{children}</FadeUp>
    </div>
  )
}
