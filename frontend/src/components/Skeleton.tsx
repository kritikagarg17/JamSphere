/** Static pen-hatched placeholder. It does not pulse: nothing loops in this app. */
export function Skeleton({ className = 'h-5 w-full', label }: { className?: string; label?: string }) {
  return (
    <div className={`hatch rounded-xl ${className}`} role={label ? 'status' : undefined} aria-hidden={label ? undefined : true}>
      {label && <span className="sr-only">{label}</span>}
    </div>
  )
}
