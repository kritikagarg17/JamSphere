import { motion } from 'motion/react'
import type { ElementType, ReactNode } from 'react'
import { EASE_EXPO, LINE_STAGGER, useFontsReady, useReducedMotion } from '../lib/motion'

type HeadlineProps = {
  lines: string[]
  as?: ElementType
  className?: string
}

/** Page entrance: each line rises inside a clip mask, about 90 ms apart. Reduced motion shows it finished. */
export function RevealHeadline({ lines, as: Tag = 'h1', className = '' }: HeadlineProps) {
  const reduce = useReducedMotion()
  const ready = useFontsReady()
  return (
    <Tag className={className}>
      {lines.map((line, i) => (
        <span key={line} className="block overflow-hidden pb-[0.08em]">
          {reduce ? (
            <span className="block">{line}</span>
          ) : (
            <motion.span
              className="block will-change-transform"
              initial={{ y: '110%' }}
              animate={ready ? { y: '0%' } : { y: '110%' }}
              transition={{ duration: 0.9, ease: EASE_EXPO, delay: i * LINE_STAGGER }}
            >
              {line}
            </motion.span>
          )}
        </span>
      ))}
    </Tag>
  )
}

/** Secondary content fades up after the headline lines. `step` counts in line slots. */
export function FadeUp({ children, step = 3, className = '' }: { children: ReactNode; step?: number; className?: string }) {
  const reduce = useReducedMotion()
  const ready = useFontsReady()
  if (reduce) return <div className={className}>{children}</div>
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 12 }}
      animate={ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
      transition={{ duration: 0.6, ease: EASE_EXPO, delay: 0.25 + step * LINE_STAGGER }}
    >
      {children}
    </motion.div>
  )
}
