/** Feature flags. A slot whose flag is false is not rendered at all (see components/Feature.tsx). */
export const FEATURES = {
  whyThisStop: false,
  chat: false,
  report: false,
  share: false,
  /** List/map toggle on Discover; the map arrives in S3-3. */
  map: false,
} as const

export type FeatureName = keyof typeof FEATURES
