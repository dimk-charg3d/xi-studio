import { createRequire } from 'node:module'
const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { chromium } = require('playwright')
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const directory = path.resolve(process.argv[2])
const output = path.resolve(process.argv[3])
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  await page.goto(pathToFileURL(path.join(directory, 'index.html')).href)
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({ content: '@page { size: 1920px 1080px; margin: 0 } html, body { margin: 0; padding: 0; display: block !important } section.s { break-after: page; page-break-after: always } section.s:last-of-type { break-after: auto; page-break-after: auto }' })
  await page.pdf({ path: output, width: '1920px', height: '1080px', printBackground: true, preferCSSPageSize: false })
} finally {
  await browser.close()
}
