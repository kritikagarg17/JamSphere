import { ExternalLink, Flag } from 'lucide-react'
import { reportUrl, type ReportType } from '../config/reportForm'
import { ICON } from './icons'
import { REPORT_OFFLINE, useOnline } from '../lib/online'

export const ASK_REPORT_HINT =
  'Opens Google Forms in a new tab. Your question is filled in, but nothing is sent until you press Submit there.'

/** A plain link to the feedback Google Form, with the type selected and `context` (a page path or the visitor's
 * question) filled in. No state, no request, no logging: the text exists only inside the link's address. */
export function ReportLink({
  type,
  context,
  label,
  hint,
  variant = 'inline',
  className = '',
}: {
  type: ReportType
  context: string
  label: string
  hint?: string
  /** footer: the footer's own small mono link style, with no icons. */
  variant?: 'inline' | 'footer'
  className?: string
}) {
  const href = reportUrl(type, context)
  const online = useOnline()
  // Offline the form cannot open: say so instead of a link that leads nowhere.
  if (!online)
    return variant === 'footer' ? (
      <span className={className.replace(/\bunderline\S*/g, '')}>{REPORT_OFFLINE}</span>
    ) : (
      <p className={`inline-flex min-h-11 w-fit items-center gap-1.5 text-sm text-sepia ${className}`}>
        <Flag {...ICON} size={16} />
        {REPORT_OFFLINE}
      </p>
    )
  if (variant === 'footer')
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {label}
        <span className="sr-only"> (Google Forms, opens in a new tab)</span>
      </a>
    )
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm text-leaf-deep underline decoration-leaf/40 underline-offset-4 hover:decoration-leaf"
      >
        <Flag {...ICON} size={16} />
        {label}
        <ExternalLink {...ICON} size={14} />
        <span className="sr-only"> (Google Forms, opens in a new tab)</span>
      </a>
      {hint && <p className="font-mono text-xs text-sepia">{hint}</p>}
    </div>
  )
}
