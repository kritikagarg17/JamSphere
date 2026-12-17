import type { ReactNode } from 'react'
import { Card } from './Card'
import { SketchPlaceholder, type SketchVariant } from './SketchPlaceholder'

export function EmptyState({ sketch, title, children }: { sketch: SketchVariant; title: string; children?: ReactNode }) {
  return (
    <Card className="grid items-center gap-6 md:grid-cols-[1.1fr_1fr]">
      <SketchPlaceholder variant={sketch} className="w-full" />
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-leaf-deep">{title}</h2>
        {children}
      </div>
    </Card>
  )
}
