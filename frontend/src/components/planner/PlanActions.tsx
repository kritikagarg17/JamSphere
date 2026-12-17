import { Bookmark, BookmarkCheck, Download, Link2, Printer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { ItineraryRequest, ItineraryResponse } from '../../lib/api'
import { SAVED_LIMIT, savePlan, type SavedPlan } from '../../lib/savedPlans'
import { encodePlan, fileName, planFile, shareUrl } from '../../lib/share'
import { ICON } from '../icons'

const action =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-leaf/50 bg-card px-4 font-semibold text-leaf-deep hover:border-leaf-deep hover:bg-leaf-soft'

const SAVE_FAILED: Record<'full' | 'too_large' | 'storage', string> = {
  full: `You have ${SAVED_LIMIT} saved plans, the most this device keeps. Delete one in My plans to save this one.`,
  too_large: 'This plan is too large to keep on this device. Use Download to keep a copy instead.',
  storage: 'This browser is not letting JamSphere store anything (private mode or blocked storage). Use Share or Download to keep this plan.',
}

/** The /plan note: the latest plan is kept automatically; Save plan adds a named copy to My plans. */
export const LATEST_NOTE = 'Your latest plan is kept on this device. Press Save plan to keep a named copy.'

/**
 * Save, Share, Download and Print for one plan. savedId: this copy is already in My plans.
 * note: the line under the buttons. Hidden when printing; the plan itself prints.
 */
export function PlanActions({
  request,
  response,
  name,
  savedId,
  onSaved,
  note,
}: {
  request: ItineraryRequest
  response: ItineraryResponse
  name: string
  savedId: string | null
  onSaved?: (plan: SavedPlan) => void
  note: string
}) {
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [link, setLink] = useState<string | null>(null)
  const linkField = useRef<HTMLInputElement>(null)
  const empty = response.itinerary.stops.length === 0

  useEffect(() => {
    if (link) linkField.current?.select()
  }, [link])

  function save() {
    const r = savePlan(request, response, name)
    if (r.ok) {
      setError('')
      setStatus(`Saved a copy to My plans as "${r.plan.name}".`)
      onSaved?.(r.plan)
    } else {
      setError(SAVE_FAILED[r.reason])
    }
  }

  async function share() {
    const url = shareUrl(encodePlan(request, response))
    try {
      await navigator.clipboard.writeText(url)
      setLink(null)
      setStatus('Link copied. Anyone with it can open this plan.')
    } catch {
      // No clipboard (older browser, or permission refused): show the link to copy by hand.
      setLink(url)
      setStatus('Copy this link to share the plan.')
    }
  }

  function download() {
    const blob = new Blob([planFile(name, request, response)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName(name)
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setStatus('Plan file downloaded. Open it later with Import in My plans.')
  }

  if (empty) return null
  return (
    <div className="flex flex-col gap-2 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        {savedId ? (
          <Link to={`/saved/${savedId}`} className={action}>
            <BookmarkCheck {...ICON} size={18} /> Saved
          </Link>
        ) : (
          <button type="button" onClick={save} className={`${action} border-leaf bg-leaf text-white hover:bg-leaf-deep hover:text-white`}>
            <Bookmark {...ICON} size={18} /> Save plan
          </button>
        )}
        <button type="button" onClick={share} className={action}>
          <Link2 {...ICON} size={18} /> Share
        </button>
        <button type="button" onClick={download} className={action}>
          <Download {...ICON} size={18} /> Download
        </button>
        <button type="button" onClick={() => window.print()} className={action}>
          <Printer {...ICON} size={18} /> Print
        </button>
      </div>
      <p className="font-mono text-xs text-sepia">{note}</p>
      {link && (
        <label className="flex flex-col gap-1 text-sm text-ink">
          Share link
          <input ref={linkField} readOnly value={link} className="min-h-11 rounded-xl border border-sepia/30 bg-white px-3 font-mono text-xs" />
        </label>
      )}
      <p role="status" className="text-sm text-leaf-deep">
        {status}
      </p>
      {error && (
        <p role="alert" className="rounded-2xl border border-signal/30 bg-card p-3 text-sm text-ink">
          {error}
        </p>
      )}
    </div>
  )
}
