export function slidePreviewDocument(html: string, index: number, token: string) {
  const style = `<style>section.s{display:none}section.s:nth-of-type(${index + 1}){display:block}</style>`
  // The frame stays sandboxed. Only geometry and transient translations cross the boundary.
  const script = `<script>
    (() => {
      const token = ${JSON.stringify(token)};
      const slide = document.querySelector('section.s:nth-of-type(${index + 1})');
      if (!slide) return;
      const layers = new Map(Array.from(slide.children)
        .filter(node => node.hasAttribute('data-dsl-line'))
        .map(node => [Number(node.dataset.dslLine), node.firstElementChild]));
      let translated = [];
      let delta = {x: 0, y: 0};
      function reportBounds() {
        const base = slide.getBoundingClientRect();
        const bounds = Array.from(layers, ([i, el]) => {
          if (!el || el.textContent.startsWith('DSL ERR:')) return null;
          const rect = el.getBoundingClientRect();
          const moved = translated.includes(i);
          return {i, x: rect.x - base.x - (moved ? delta.x : 0), y: rect.y - base.y - (moved ? delta.y : 0),
            w: rect.width, h: rect.height};
        });
        parent.postMessage({kind: 'xi-slide-bounds', token, bounds}, '*');
      }
      window.addEventListener('message', event => {
        if (event.source !== parent || event.data?.kind !== 'xi-slide-translate' || event.data.token !== token) return;
        for (const i of translated) layers.get(i)?.style.removeProperty('translate');
        translated = event.data.indices;
        delta = event.data.offset;
        for (const i of translated) layers.get(i)?.style.setProperty('translate', delta.x + 'px ' + delta.y + 'px');
      });
      reportBounds();
      document.fonts.ready.then(reportBounds);
    })();
  </script>`
  const bodyEnd = html.lastIndexOf('</body>')
  const document = bodyEnd < 0 ? html : html.slice(0, bodyEnd) + script + html.slice(bodyEnd)
  return document.replace('</head>', `${style}</head>`)
}
