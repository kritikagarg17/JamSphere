/**
 * Shown only if a page's code is still loading on first render (main.tsx normally waits for it first): a fixed-height
 * paper block, so nothing jumps when the page arrives. No spinner, no text.
 */
export function RouteFallback() {
  return <div aria-busy="true" aria-label="Loading the page" data-testid="route-fallback" className="min-h-[70vh] bg-paper" />
}
