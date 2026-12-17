import type { ElementType, ReactNode } from 'react'

type Props = {
  children: ReactNode
  as?: ElementType
  className?: string
  /** Softer padding for dense lists. */
  compact?: boolean
} & Record<string, unknown>

export function Card({ children, as: Tag = 'div', className = '', compact = false, ...rest }: Props) {
  return (
    <Tag {...rest} className={`paper-card rounded-[1.75rem] border border-sepia/10 shadow-soft ${compact ? 'p-4' : 'p-6 md:p-8'} ${className}`}>
      {children}
    </Tag>
  )
}
