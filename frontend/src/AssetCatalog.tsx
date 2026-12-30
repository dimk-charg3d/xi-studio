import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, Heart, ImageOff, LayoutGrid, LibraryBig, Plus, Search, X } from 'lucide-react'
import { CATEGORIES, FEATURED_PATHS, catalogAsset, searchTerms } from './assetCatalog'
import type { AssetItem, CatalogAsset, Category, ImageSize } from './assetCatalog'
import './assetCatalog.css'

const FAVORITES_KEY = 'xi-studio-asset-favorites-v1'
const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[]

function loadFavorites(): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]')
    return Array.isArray(data) ? data.filter(item => typeof item === 'string') : []
  } catch {
    return []
  }
}

function FavoriteButton({ asset, pressed, onToggle }: {
  asset: CatalogAsset
  pressed: boolean
  onToggle: () => void
}) {
  return (
    <button type="button" className="asset-favorite icon-btn" aria-label={`Избранное: ${asset.title}`}
      aria-pressed={pressed} title={pressed ? 'Убрать из избранного' : 'В избранное'} onClick={onToggle}>
      <Heart />
    </button>
  )
}

function CatalogTile({ asset, featured, favorite, onOpen, onFavorite }: {
  asset: CatalogAsset
  featured?: boolean
  favorite: boolean
  onOpen: () => void
  onFavorite: () => void
}) {
  const [unavailable, setUnavailable] = useState(false)
  return (
    <article className={featured ? 'catalog-tile catalog-feature' : 'catalog-tile'}>
      <button type="button" className="asset-open" data-asset-path={asset.path} onClick={onOpen} aria-label={`Посмотреть: ${asset.title}`}>
        <span className="asset-art" data-tone={asset.tone}>
          {unavailable ? <ImageOff aria-hidden="true" /> : <img src={asset.url} alt="" loading={featured ? 'eager' : 'lazy'}
            decoding="async" onError={() => setUnavailable(true)} />}
        </span>
        <span className="asset-caption">
          <span className="asset-title">{asset.title}</span>
          <span className="asset-medium">{asset.medium}</span>
          <ChevronRight className="asset-chevron" aria-hidden="true" />
        </span>
      </button>
      <FavoriteButton asset={asset} pressed={favorite} onToggle={onFavorite} />
    </article>
  )
}

function AssetDetail({ asset, mode, darkSlide, favorite, onFavorite, onChoose }: {
  asset: CatalogAsset
  mode: 'insert' | 'replace'
  darkSlide: boolean
  favorite: boolean
  onFavorite: () => void
  onChoose: (asset: CatalogAsset, size: ImageSize, invert: boolean) => void
}) {
  const [size, setSize] = useState<ImageSize | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [invert, setInvert] = useState(darkSlide && asset.tone === 'paper')
  return (
    <div className="catalog-detail">
      <div className="asset-detail-art asset-art" data-tone={invert ? undefined : asset.tone}>
        {unavailable ? <ImageOff aria-hidden="true" /> : (
          <img src={asset.url} alt={asset.title} className={invert ? 'asset-inverted' : undefined} onLoad={event => {
            const { naturalWidth, naturalHeight } = event.currentTarget
            if (naturalWidth && naturalHeight) setSize({ width: naturalWidth, height: naturalHeight })
            else setUnavailable(true)
          }} onError={() => setUnavailable(true)} />
        )}
      </div>
      <div className="asset-detail-info">
        <p className="asset-category">{CATEGORIES[asset.category]}</p>
        <h3>{asset.title}</h3>
        <dl className="asset-specs">
          <div><dt>Стиль</dt><dd>{asset.medium}</dd></div>
          <div><dt>Файл</dt><dd>{asset.name.split('.').pop()?.toUpperCase()}</dd></div>
          {size && <div><dt>Размер</dt><dd>{size.width} × {size.height} px</dd></div>}
        </dl>
        {asset.tone === 'paper' && (
          <label className="asset-contrast">
            <input type="checkbox" checked={invert} onChange={event => setInvert(event.target.checked)} />
            Светлый оттиск для тёмного фона
          </label>
        )}
        {unavailable && <p role="status" className="note">Изображение не загрузилось.</p>}
        <div className="asset-detail-actions">
          <button type="button" className="btn primary" disabled={!size}
            onClick={() => { if (size) onChoose(asset, size, invert) }}>
            <Plus /> {mode === 'replace' ? 'Заменить изображение' : 'Добавить на слайд'}
          </button>
          <FavoriteButton asset={asset} pressed={favorite} onToggle={onFavorite} />
        </div>
      </div>
    </div>
  )
}

export default function AssetCatalog({ mode, darkSlide, onClose, onChoose }: {
  mode: 'insert' | 'replace'
  darkSlide: boolean
  onClose: () => void
  onChoose: (asset: AssetItem, size: ImageSize, invert: boolean) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const gallery = useRef<HTMLElement>(null)
  const lastTile = useRef<string | null>(null)
  const previousScroll = useRef(0)
  const [favorites, setFavorites] = useState(loadFavorites)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Category>('all')
  const [detail, setDetail] = useState<CatalogAsset | null>(null)
  const [items, setItems] = useState<CatalogAsset[]>([])
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading')
  const [attempt, setAttempt] = useState(0)

  useLayoutEffect(() => {
    const node = dialog.current
    if (!node) return
    const focused = document.activeElement
    if (!node.open) node.showModal()
    heading.current?.focus()
    return () => {
      node.close()
      if (focused instanceof HTMLElement && focused.isConnected) focused.focus()
    }
  }, [])

  useEffect(() => {
    const request = new AbortController()
    fetch('/api/assets', { signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Asset library unavailable')
        const data = await response.json() as { items: AssetItem[] }
        if (request.signal.aborted) return
        setItems(data.items.map(catalogAsset))
        setStatus('ready')
      })
      .catch(() => { if (!request.signal.aborted) setStatus('error') })
    return () => request.abort()
  }, [attempt])

  useEffect(() => {
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)) } catch { /* local storage unavailable */ }
  }, [favorites])

  useLayoutEffect(() => {
    if (!gallery.current) return
    gallery.current.scrollTop = detail ? 0 : previousScroll.current
    if (!detail && lastTile.current) {
      const tiles = Array.from(gallery.current.querySelectorAll<HTMLButtonElement>('[data-asset-path]'))
      const target = tiles.find(button => button.dataset.assetPath === lastTile.current)
        ?? gallery.current.querySelector<HTMLInputElement>('input[type=search]')
      target?.focus({ preventScroll: true })
    }
  }, [detail])

  const terms = searchTerms(query)
  const showcase = category === 'all' && !terms.length
  const featured = useMemo(() => FEATURED_PATHS.flatMap(path => {
    const item = items.find(asset => asset.path === path)
    return item ? [item] : []
  }), [items])
  const shown = items.filter(asset => {
    const categoryMatch = category === 'all' || asset.collection === category ||
      (category === 'favorites' ? favorites.includes(asset.path) : asset.category === category)
    return categoryMatch && terms.every(term => asset.search.includes(term))
  })
  const results = showcase ? shown.filter(asset => !FEATURED_PATHS.includes(asset.path)) : shown

  const toggleFavorite = (asset: CatalogAsset) => {
    setFavorites(paths => paths.includes(asset.path) ? paths.filter(path => path !== asset.path) : [...paths, asset.path])
  }
  const browse = (next: Category) => {
    setCategory(next)
    if (gallery.current) gallery.current.scrollTop = 0
  }
  const tile = (asset: CatalogAsset, primary = false) => (
    <CatalogTile key={asset.path} asset={asset} featured={primary} favorite={favorites.includes(asset.path)}
      onFavorite={() => toggleFavorite(asset)} onOpen={() => {
        lastTile.current = asset.path
        previousScroll.current = gallery.current?.scrollTop ?? 0
        setDetail(asset)
      }} />
  )

  return (
    <dialog ref={dialog} className="asset-catalog" aria-labelledby="asset-catalog-title"
      onCancel={event => { event.preventDefault(); onClose() }}>
      <header className="catalog-header">
        <div className="catalog-heading">
          <span className="catalog-mark"><LibraryBig aria-hidden="true" /></span>
          <h2 id="asset-catalog-title" ref={heading} tabIndex={-1}>Библиотека ассетов</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть библиотеку" title="Закрыть"><X /></button>
      </header>
      {detail ? (
        <main className="catalog-content catalog-detail-scroll" ref={gallery}>
          <button type="button" className="btn catalog-back" onClick={() => setDetail(null)} autoFocus>
            <ArrowLeft /> К каталогу
          </button>
          <AssetDetail key={detail.path} asset={detail} mode={mode} darkSlide={darkSlide} favorite={favorites.includes(detail.path)}
            onFavorite={() => toggleFavorite(detail)} onChoose={onChoose} />
        </main>
      ) : (
        <div className="catalog-layout">
          <nav className="catalog-nav" aria-label="Категории ассетов">
            {CATEGORY_KEYS.map(key => (
              <button type="button" key={key} aria-pressed={key === category} onClick={() => browse(key)}>
                {key === 'all' && <LayoutGrid aria-hidden="true" />}
                {key === 'favorites' && <Heart aria-hidden="true" />}
                {CATEGORIES[key]}
              </button>
            ))}
          </nav>
          <main className="catalog-content" ref={gallery}>
            <label className="catalog-search">
              <Search aria-hidden="true" />
              <input type="search" aria-label="Поиск ассетов" placeholder="Например, Bitcoin, Эйнштейн или ASCII"
                value={query} onChange={event => {
                  setQuery(event.target.value)
                  if (gallery.current) gallery.current.scrollTop = 0
                }} />
            </label>
            {status === 'loading' && <p className="catalog-state" role="status">Загружаем библиотеку…</p>}
            {status === 'error' && <div className="catalog-state" role="status">
              <p>Не удалось загрузить библиотеку.</p>
              <button type="button" className="btn" onClick={() => { setStatus('loading'); setAttempt(count => count + 1) }}>Повторить</button>
            </div>}
            {status === 'ready' && (
              <>
                {showcase && featured.length > 0 && (
                  <section className="catalog-section" aria-labelledby="catalog-featured">
                    <h3 id="catalog-featured">Подборка XI</h3>
                    <div className="catalog-grid featured-grid">
                      {featured.map((asset, index) => tile(asset, index < 2))}
                    </div>
                  </section>
                )}
                <section className="catalog-section" aria-labelledby="catalog-results">
                  <div className="catalog-results-header">
                    <h3 id="catalog-results">{terms.length ? 'Результаты поиска' : showcase ? 'Остальная библиотека' : CATEGORIES[category]}</h3>
                    <span className="note" role="status">{results.length}</span>
                  </div>
                  {results.length ? <div className="catalog-grid">{results.map(asset => tile(asset))}</div> : (
                    <div className="catalog-state">
                      <ImageOff aria-hidden="true" />
                      <p>{terms.length ? 'По этому запросу ничего не нашлось.' : category === 'favorites'
                        ? 'Добавляй картинки в избранное кнопкой с сердцем.' : category === 'generated'
                          ? 'Здесь появятся изображения, обработанные в редакторе.' : 'В этой категории пока пусто.'}</p>
                      {terms.length > 0 && <button type="button" className="btn" onClick={() => setQuery('')}>Очистить поиск</button>}
                    </div>
                  )}
                </section>
              </>
            )}
          </main>
        </div>
      )}
    </dialog>
  )
}
