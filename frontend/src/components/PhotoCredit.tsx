import { ExternalLink } from 'lucide-react'
import type { Photo } from '../lib/api'
import { ICON } from './icons'

/** "Photo: credit · licence · source" line, as shown under every photo. */
export function PhotoCredit({ photo }: { photo: Pick<Photo, 'credit' | 'license' | 'source_url'> }) {
  return (
    <span>
      Photo: {photo.credit} · {photo.license}
      {photo.source_url && (
        <>
          {' · '}
          <a href={photo.source_url} target="_blank" rel="noopener noreferrer" className="relative inline-flex items-center gap-1 underline before:absolute before:-inset-x-1 before:-inset-y-4 before:content-[''] decoration-sepia/40 underline-offset-2 hover:text-leaf-deep">
            source
            <ExternalLink {...ICON} size={12} />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </>
      )}
    </span>
  )
}
