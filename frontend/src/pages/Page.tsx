import type { ReactNode } from 'react'
import { FadeUp, RevealHeadline } from '../components/motion'

/** Standard page: headline entrance, a sepia lead line, then the body fading up. */
export function Page({ lines, lead, children }: { lines: string[]; lead?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pt-8 md:px-6 md:pt-14">
      <header className="flex flex-col gap-3">
        <RevealHeadline
          lines={lines}
          className="font-display text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.04em] text-leaf-deep md:text-7xl"
        />
        {lead && (
          <FadeUp step={lines.length}>
            <p className="max-w-xl text-lg text-sepia">{lead}</p>
          </FadeUp>
        )}
      </header>
      <FadeUp step={lines.length + 1}>{children}</FadeUp>
    </div>
  )
}
