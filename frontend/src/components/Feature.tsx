import type { ReactNode } from 'react'
import { FEATURES, type FeatureName } from '../lib/features'

/** Renders its children only when the feature flag is on. */
export function Feature({ name, children, flags = FEATURES }: { name: FeatureName; children: ReactNode; flags?: Record<FeatureName, boolean> }) {
  return flags[name] ? <>{children}</> : null
}
