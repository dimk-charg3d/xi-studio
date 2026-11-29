import type { Variants } from '../hooks/useVariants'

interface VariantsPanelProps {
  variants: Variants
}

export default function VariantsPanel({ variants }: VariantsPanelProps) {
  return (
    <div className="variants-panel">
      <div className="variants-controls">
        <input
          className="xi-input"
          value={variants.variantSearch}
          onChange={e => variants.setVariantSearch(e.target.value)}
          placeholder="Поиск: тема / архетип / заголовок"
          aria-label="Поиск вариантов"
        />
        <select
          className="xi-input opt-select"
          value={variants.variantLimit}
          onChange={e => variants.setVariantLimit(+e.target.value)}
          aria-label="Лимит вариантов"
        >
          {[24, 48, 96].map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <button className="xi-btn" onClick={variants.loadVariants} disabled={variants.variantsLoading} title="Обновить из /api/variants" aria-label="Обновить варианты">⟳</button>
        <button className="xi-btn" onClick={variants.generateVariants} disabled={variants.variantsLoading} title="Сгенерировать 60 локальных вариантов">+60</button>
      </div>
      <div className="xi-label variants-count">
        {variants.variantTotal + variants.localVariants.length} вариантов {variants.variantsLoading ? '· загрузка…' : ''}
      </div>
      {variants.localVariants.length > 0 && (
        <div className="xi-label variants-note">
          {variants.localVariants.length} локальных: не записаны в index.json на сервере.
        </div>
      )}
      {variants.variantsError ? (
        <div className="inspector-error xi-label" role="alert">
          variants: {variants.variantsError}
          <button className="xi-btn" onClick={variants.loadVariants}>ПОВТОРИТЬ</button>
        </div>
      ) : variants.filteredVariants.length === 0 ? (
        variants.query ? (
          <div className="xi-label variants-empty">Ничего не найдено по запросу «{variants.variantSearch}».</div>
        ) : (
          <div className="variants-empty" role="status">
            <span className="xi-label">Галерея вариантов пуста.</span>
            {variants.variantsWarning && (
              <span className="xi-label variants-empty-reason">{variants.variantsWarning}</span>
            )}
            <span className="xi-label variants-empty-reason">
              Индекс /static/variants/index.json появится после агрегации — нажмите «Обновить».
            </span>
            <div className="variants-empty-actions">
              <button className="xi-btn" onClick={variants.loadVariants} disabled={variants.variantsLoading}>
                {variants.variantsLoading ? '…' : '⟳ ОБНОВИТЬ'}
              </button>
              <button className="xi-btn primary" onClick={variants.generateVariants} disabled={variants.variantsLoading}>
                {variants.variantsLoading ? '…' : '+ СГЕНЕРИРОВАТЬ 60'}
              </button>
            </div>
          </div>
        )
      ) : (
        <div className="variants-grid">
          {variants.filteredVariants.map(v => (
            <div key={v.id} className="variant-card">
              <div className="variant-thumb">
                {v.thumb ? <img src={v.thumb} alt={v.title || v.archetype} loading="lazy" /> : <span className="xi-label">—</span>}
              </div>
              <div className="variant-meta xi-label" title={`${v.theme} · ${v.archetype} · ${v.title}`}>
                {v.local ? 'LOCAL · ' : ''}{v.theme} · {v.archetype}
              </div>
              <button
                className="xi-btn variant-apply"
                onClick={() => variants.applyVariant(v)}
                disabled={variants.applyingVariant !== null}
              >
                {variants.applyingVariant === v.id ? '…' : '+ В СЛАЙД'}
              </button>
              {v.thumb && (
                <a
                  className="xi-btn variant-png"
                  href={v.thumb}
                  download
                  title="Скачать готовый PNG варианта"
                  aria-label={`Скачать PNG: ${v.title || v.archetype}`}
                >
                  ⤓ PNG
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
