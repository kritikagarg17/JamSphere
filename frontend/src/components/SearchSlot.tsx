import { Search } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ICON } from './icons'

/** Search field slot in the shell. It hands the query to Discover; search itself arrives in S3-7. */
export function SearchSlot({ className = '' }: { className?: string }) {
  const id = useId()
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  function submit(e: FormEvent) {
    e.preventDefault()
    const term = q.trim()
    navigate(term ? `/discover?q=${encodeURIComponent(term)}` : '/discover')
  }
  return (
    <form role="search" onSubmit={submit} className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">
        Search places
      </label>
      <Search {...ICON} size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sepia" />
      <input
        id={id}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Dimna Lake, litti chokha…"
        className="min-h-11 w-full rounded-full border border-sepia/25 bg-white pl-10 pr-4 text-sm text-ink placeholder:text-sepia"
      />
    </form>
  )
}
