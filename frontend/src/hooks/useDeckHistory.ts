import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { ToastFn } from '../components/Toast'
import {
  DEFAULT_BG,
  DEFAULT_SETTINGS,
  isValidHex,
  MAX_HISTORY,
} from '../tools/slideStudio/constants'
import {
  deckSignature,
  newDeck,
  newSlide,
} from '../tools/slideStudio/deckUtils'
import type {
  DeckState,
  HistoryAction,
  HistoryState,
  NextId,
  SettingsActions,
  SettingKey,
  Slide,
  SlideBg,
} from '../tools/slideStudio/types'

function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'commit': {
      const next = action.updater(state.present)
      if (next === state.present) return state
      const now = Date.now()
      // Bursts of typing in one field are one undo step.
      const merge = !!action.key && state.lastKey === action.key && now - state.lastAt < 700
      return {
        past: merge ? state.past : [...state.past, state.present].slice(-MAX_HISTORY),
        present: next,
        future: [],
        lastKey: action.key ?? null,
        lastAt: now,
      }
    }
    case 'undo':
      if (!state.past.length) return state
      return {
        past: state.past.slice(0, -1),
        present: state.past[state.past.length - 1],
        future: [state.present, ...state.future],
        lastKey: null,
        lastAt: 0,
      }
    case 'redo':
      if (!state.future.length) return state
      return {
        past: [...state.past, state.present].slice(-MAX_HISTORY),
        present: state.future[0],
        future: state.future.slice(1),
        lastKey: null,
        lastAt: 0,
      }
    case 'replace':
      return { past: [], present: action.next, future: [], lastKey: null, lastAt: 0 }
  }
}

export function useDeckHistory(toast: ToastFn) {
  const idRef = useRef(1)
  const nextId = useCallback<NextId>(() => idRef.current++, [])
  const lastSavedRef = useRef('')
  const userEditedRef = useRef(false)
  const [history, dispatch] = useReducer(historyReducer, null, (): HistoryState => {
    const initial = newDeck(nextId())
    // A fresh, untouched deck is already "saved" — no POST on first mount.
    lastSavedRef.current = deckSignature(initial)
    return { past: [], present: initial, future: [], lastKey: null, lastAt: 0 }
  })
  const deck = history.present

  const [activeId, setActiveId] = useState<number>(() => deck.slides[0].id)
  const active = deck.slides.find(s => s.id === activeId) ?? deck.slides[0]
  const bodyLines = (active?.body || '').split('\n').filter(l => l.trim().length > 0)

  useEffect(() => {
    if (active && active.id !== activeId) setActiveId(active.id)
  }, [active, activeId])

  // Unsigned/invalid text typed into a hex field stays local until validated.
  const [hexDrafts, setHexDrafts] = useState<Partial<Record<SettingKey, string>>>({})

  const commit = useCallback((updater: (d: DeckState) => DeckState, key?: string) => {
    userEditedRef.current = true
    dispatch({ type: 'commit', updater, key })
  }, [])

  const updateSlide = useCallback((patch: Partial<Slide>, key?: string) => {
    commit(d => ({
      ...d,
      slides: d.slides.map(s => s.id === activeId ? { ...s, ...patch } : s),
    }), key)
  }, [commit, activeId])

  const activeBg = active?.bg ?? null

  const patchBg = useCallback((patch: Partial<SlideBg>) => {
    updateSlide({ bg: { ...DEFAULT_BG, ...(active?.bg ?? DEFAULT_BG), ...patch } })
  }, [updateSlide, active])

  const resetBg = useCallback(() => updateSlide({ bg: null }), [updateSlide])

  const clearHexDraft = useCallback((key: SettingKey) => {
    setHexDrafts(prev => {
      if (prev[key] == null) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  const updateSetting = useCallback((key: SettingKey, value: string) => {
    if (!isValidHex(value)) {
      toast(`Неверный hex для ${key}: «${value}» — нужен формат #RRGGBB`, 'error')
      return
    }
    const hex = value.trim().toUpperCase()
    commit(d => d.settings[key] === hex
      ? d
      : { ...d, settings: { ...d.settings, [key]: hex } }, `setting-${key}`)
  }, [commit, toast])

  const onHexDraftChange = (key: SettingKey, value: string) => {
    setHexDrafts(prev => ({ ...prev, [key]: value }))
    if (isValidHex(value)) updateSetting(key, value)
  }

  const onHexDraftBlur = (key: SettingKey) => {
    const draft = hexDrafts[key]
    if (draft != null && !isValidHex(draft)) {
      toast(`Неверный hex для ${key}: «${draft}» — нужен формат #RRGGBB`, 'error')
    }
    clearHexDraft(key)
  }

  const resetSetting = (key: SettingKey) => {
    clearHexDraft(key)
    commit(d => ({ ...d, settings: { ...d.settings, [key]: DEFAULT_SETTINGS[key] } }), `setting-${key}`)
  }

  const resetAllSettings = () => {
    setHexDrafts({})
    commit(d => ({ ...d, settings: { ...DEFAULT_SETTINGS } }))
  }

  const settingsActions: SettingsActions = {
    clearHexDraft,
    updateSetting,
    onHexDraftChange,
    onHexDraftBlur,
    resetSetting,
    resetAllSettings,
  }

  const addSlide = () => {
    const s = newSlide(nextId())
    commit(d => ({ ...d, slides: [...d.slides, s] }))
    setActiveId(s.id)
  }

  const duplicateSlide = (s: Slide) => {
    const copy: Slide = { ...s, id: nextId(), topic: s.topic ? `${s.topic} (копия)` : '' }
    commit(d => ({ ...d, slides: [...d.slides, copy] }))
    setActiveId(copy.id)
  }

  const removeSlide = (id: number) => {
    if (deck.slides.length <= 1) return
    const remaining = deck.slides.filter(s => s.id !== id)
    commit(d => ({ ...d, slides: d.slides.filter(s => s.id !== id) }))
    if (activeId === id) setActiveId(remaining[0].id)
  }

  const appendLines = useCallback((text: string) => {
    commit(d => ({
      ...d,
      slides: d.slides.map(s => s.id === activeId
        ? { ...s, body: s.body.trim() ? `${s.body.trim()}\n${text}` : text }
        : s),
    }))
  }, [commit, activeId])

  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])

  return {
    deck,
    active,
    activeId,
    setActiveId,
    bodyLines,
    nextId,
    dispatch,
    lastSavedRef,
    userEditedRef,
    commit,
    updateSlide,
    activeBg,
    patchBg,
    resetBg,
    appendLines,
    addSlide,
    duplicateSlide,
    removeSlide,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    hexDrafts,
    settingsActions,
  }
}

export type DeckHistory = ReturnType<typeof useDeckHistory>
