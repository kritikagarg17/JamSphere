import type { ImgHTMLAttributes } from 'react'
import type { Photo } from '../lib/api'
import { photoSrc, webpSrcSet } from '../lib/media'

/**
 * <img> for a photo. When the photo has WebP copies (see WEBP_COPIES) it is wrapped in <picture> with the WebP source
 * first and the original as the fallback; the wrapper is display: contents, so the img lays out exactly as before.
 */
export function MediaImg({ photo, ...img }: { photo: Pick<Photo, 'file'> } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const srcSet = webpSrcSet(photo)
  const tag = <img src={photoSrc(photo)} {...img} />
  if (!srcSet) return tag
  return (
    <picture className="contents">
      <source type="image/webp" srcSet={srcSet} />
      {tag}
    </picture>
  )
}
