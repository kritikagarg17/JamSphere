import { useCallback, useEffect, useState } from 'react'
import { ApiError, type ApiClient, type Chapter } from '../lib/api'

export type ChaptersState = { status: 'loading' } | { status: 'ok'; chapters: Chapter[] } | { status: 'error'; error: ApiError }

/** Loads /api/story. retry() reloads after an error. */
export function useChapters(client: Pick<ApiClient, 'story'>) {
  const [state, setState] = useState<ChaptersState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const ctrl = new AbortController()
    client
      .story(ctrl.signal)
      .then((body) => setState({ status: 'ok', chapters: Array.isArray(body?.chapters) ? body.chapters : [] }))
      .catch((error) => {
        if (!ctrl.signal.aborted)
          setState({ status: 'error', error: error instanceof ApiError ? error : new ApiError('unknown', String(error), 0) })
      })
    return () => ctrl.abort()
  }, [client, attempt])
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  return { state, retry }
}
