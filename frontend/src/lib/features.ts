/** Feature flags. A slot whose flag is false is not rendered at all (see components/Feature.tsx). */
export const FEATURES = {
  /** Why this stop under each planned place (template reasons, optional AI wording). */
  whyThisStop: true,
  chat: false,
  report: false,
  share: false,
  /** List/map toggle on Discover (S3-4). */
  map: true,
} as const

export type FeatureName = keyof typeof FEATURES
