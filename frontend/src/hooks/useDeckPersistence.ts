import { useEffect, useRef, useState } from 'react'
import type { Dispatch, MutableRefObject } from 'react'
import type { ToastFn } from '../components/Toast'
import {
  AUTOSAVE_DELAY,
  STORAGE_META,
  storageKey,
} from '../tools/slideStudio/constants'
import { deckSignature, normalizeDeck } from '../tools/slideStudio/deckUtils'
import type {
  DeckRecord,
  DeckState,
  HistoryAction,
  NextId,
} from '../tools/slideStudio/types'
import { buildDeckPayload } from './useDeckRender'

interface PersistenceParams {
  deck: DeckState
  dispatch: Dispatch<HistoryAction>
  nextId: NextId
  lastSavedRef: MutableRefObject<string>
  userEditedRef: MutableRefObject<boolean>
  toast: ToastFn
}

export function useDeckPersistence({
  deck,
  dispatch,
  nextId,
  lastSavedRef,
  userEditedRef,
  toast,
}: PersistenceParams) {
  const [deckId, setDeckId] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [serverUpdatedAt, setServerUpdatedAt] = useState<string | null>(null)
  const localWriteKeyRef = useRef('')
  const localDirtyAtRef = useRef<string | null>(null)

  // ── Restore: localStorage immediately, then reconcile with the API ──
  useEffect(() => {
    let cancelled = false
    let localId: string | null = null
    let localSavedAt: string | null = null
    let localDirtyAt: string | null = null
    let hasLocalDeck = false
    try {
      const meta = JSON.parse(localStorage.getItem(STORAGE_META) || 'null') as { id?: string } | null
      localId = typeof meta?.id === 'string' ? meta.id : null
      const raw = localStorage.getItem(storageKey(localId))
      if (raw) {
        const snap = JSON.parse(raw) as { deck?: DeckState; savedAt?: string; dirtyAt?: string }
        if (snap.deck) {
          hasLocalDeck = true
          localSavedAt = snap.savedAt ?? null
          localDirtyAt = snap.dirtyAt ?? null
          const restored = normalizeDeck(snap.deck, nextId)
          dispatch({ type: 'replace', next: restored })
          if (localId) setDeckId(localId)
          if (localSavedAt) setServerUpdatedAt(localSavedAt)
          // Unknown sync state: only a successful PUT/POST may clear this.
          lastSavedRef.current = ''
        }
      }
    } catch {
      // Corrupt or unavailable localStorage — fall through to API/default.
    }

    fetch('/api/decks')
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then((data: { decks?: DeckRecord[] }) => {
        if (cancelled || userEditedRef.current) return
        const remote = Array.isArray(data.decks) ? data.decks : []
        const chosen = localId
          ? remote.find(d => String(d.id) === localId)
          : remote.slice().sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))[0]
        if (!chosen) return
        // Never overwrite newer local edits with an older server record.
        if (hasLocalDeck && chosen.updated_at) {
          const remoteTime = Date.parse(chosen.updated_at)
          const localTimes = [localSavedAt, localDirtyAt]
            .filter(Boolean)
            .map(t => Date.parse(t as string))
          if (!Number.isNaN(remoteTime) && localTimes.some(t => !Number.isNaN(t) && t > remoteTime)) return
        }
        // The dirty-local branch returns above, leaving lastSavedRef empty,
        // so the autosave effect will push those edits to the server.
        const restored = normalizeDeck(chosen, nextId)
        dispatch({ type: 'replace', next: restored })
        setDeckId(String(chosen.id))
        setServerUpdatedAt(chosen.updated_at ?? null)
        lastSavedRef.current = deckSignature(restored) // already persisted server-side
      })
      .catch(() => { /* offline: localStorage snapshot remains authoritative */ })
      .finally(() => { if (!cancelled) setHydrated(true) })

    return () => { cancelled = true }
  }, [dispatch, nextId, lastSavedRef, userEditedRef])

  // Immediate localStorage fallback on every edit (API is debounced below).
  useEffect(() => {
    if (!hydrated) return
    const writeKey = `${deckId ?? 'draft'}|${deckSignature(deck)}`
    if (localWriteKeyRef.current === writeKey) return
    localWriteKeyRef.current = writeKey
    const dirtyAt = new Date().toISOString()
    localDirtyAtRef.current = dirtyAt
    try {
      localStorage.setItem(STORAGE_META, JSON.stringify({ id: deckId }))
      localStorage.setItem(storageKey(deckId), JSON.stringify({ deck, savedAt: serverUpdatedAt, dirtyAt }))
    } catch { /* storage disabled */ }
  }, [deck, deckId, serverUpdatedAt, hydrated])

  // ── Debounced autosave: PUT when an id exists, otherwise POST ──
  useEffect(() => {
    if (!hydrated) return
    const signature = deckSignature(deck)
    if (signature === lastSavedRef.current) return
    const timer = setTimeout(async () => {
      const payload = buildDeckPayload(deck)
      const dirtyAt = localDirtyAtRef.current ?? new Date().toISOString()
      let savedId = deckId
      let savedAt = serverUpdatedAt
      let saved = false
      try {
        if (deckId) {
          const r = await fetch(`/api/decks/${encodeURIComponent(deckId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
          if (r.status === 404 || r.status === 405) {
            // Endpoint not deployed yet — local snapshot is enough.
          } else {
            if (!r.ok) throw new Error(await r.text())
            const data = await r.json().catch(() => ({})) as { updated_at?: string }
            if (data.updated_at) savedAt = data.updated_at
            saved = true
          }
        } else {
          const r = await fetch('/api/decks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
          if (r.status === 404 || r.status === 405) {
            // Endpoint not deployed yet — retry POST on the next edit.
          } else {
            if (!r.ok) throw new Error(await r.text())
            const data = await r.json() as { id?: string | number; updated_at?: string }
            if (data.id != null) savedId = String(data.id)
            if (data.updated_at) savedAt = data.updated_at
            saved = true
          }
        }
        try {
          localStorage.setItem(STORAGE_META, JSON.stringify({ id: savedId }))
          localStorage.setItem(storageKey(savedId), JSON.stringify({ deck, savedAt, dirtyAt }))
        } catch { /* storage disabled */ }
        if (savedId && savedId !== deckId) setDeckId(savedId)
        if (savedAt !== serverUpdatedAt) setServerUpdatedAt(savedAt)
        if (saved) lastSavedRef.current = signature
      } catch (err) {
        toast(`Autosave error: ${(err as Error).message}`, 'error')
      }
    }, AUTOSAVE_DELAY)
    return () => clearTimeout(timer)
  }, [deck, deckId, serverUpdatedAt, hydrated, toast, lastSavedRef])

  return { deckId, hydrated }
}
