import { useEffect, useState } from 'react'
import type { ApiClient, Interest } from './api'

/**
 * Loads GET /api/interests once. null while loading, when it fails or times out, and when the client cannot ask:
 * the planner then shows its built-in chips. Never shows a banner (the call is quiet).
 */
export function useInterests(client: Partial<Pick<ApiClient, 'interests'>>): Interest[] | null {
  const [answer, setAnswer] = useState<Interest[] | null>(null)
  useEffect(() => {
    if (!client.interests) return
    const ctl = new AbortController()
    client
      .interests(ctl.signal)
      .then((r) => {
        if (!ctl.signal.aborted && Array.isArray(r?.interests)) setAnswer(r.interests)
      })
      .catch(() => {})
    return () => ctl.abort()
  }, [client])
  return answer
}
