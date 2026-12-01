import { expect, test } from '@playwright/test'

test('demo navigation exposes working documentation, related links and clipboard controls', async ({ page, request }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window.copiedText = text } },
    })
  })
  await page.goto('/')
  await page.getByRole('link', { name: 'デモを試す' }).click()
  await expect(page).toHaveURL(/#demo$/)

  const navigation = page.getByRole('navigation', { name: 'ページ内ナビゲーション' })
  await navigation.getByRole('link', { name: 'API', exact: true }).click()
  await expect(page).toHaveURL(/#api$/)
  const apiLink = page.getByRole('link', { name: 'APIリファレンス（Markdown）' })
  const api = await request.get(await apiLink.evaluate((link) => link.href))
  expect(api.ok()).toBe(true)
  expect(await api.text()).toContain('## DOM adapter')

  await navigation.getByRole('link', { name: 'CDN', exact: true }).click()
  await page.getByRole('button', { name: 'jsDelivrのURLをコピー' }).click()
  await expect(page.locator('#cdn').getByRole('status')).toHaveText('コピーしました。')
  expect(await page.evaluate(() => window.copiedText)).toBe('https://cdn.jsdelivr.net/npm/ja-input-mask@0.1.8/dist/dom.js')

  const related = page.getByRole('region', { name: '関連ライブラリ' })
  await expect(related.getByRole('listitem')).toHaveCount(7)
  for (const name of ['normalize-ja-input', 'ja-form-validators', 'tiny-ja-date', 'ja-ime-utils', 'ja-char-check',
    'tiny-ja-money', 'ja-zengin-utils']) {
    await expect(related.getByRole('link', { name: `${name}のGitHub` }))
      .toHaveAttribute('href', `https://github.com/fusaihanabi/${name}`)
    await expect(related.getByRole('link', { name: `${name}のライブデモ` }))
      .toHaveAttribute('href', `https://fusaihanabi.github.io/${name}/`)
  }
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'dl.fusai-hanabi.com' }))
    .toHaveAttribute('href', 'https://dl.fusai-hanabi.com/')
  expect((await request.get('/LICENSE.txt')).ok()).toBe(true)
})

test('demo clears its IME status after an unchanged commit without a change notification', async ({ page }) => {
  await page.goto('/')
  await page.locator('#sample').click()
  const field = page.locator('#entry')
  await expect(field).toHaveValue('123-4567')
  const status = page.locator('#ime')
  await expect(status).toHaveText('待機中')

  const waiting = await field.evaluate((input) => {
    // Paint the composition events before the queued formatting task runs.
    const requestFrame = window.requestAnimationFrame
    const frames = []
    window.requestAnimationFrame = (callback) => frames.push(callback)
    try {
      input.dispatchEvent(new CompositionEvent('compositionstart'))
      input.dispatchEvent(new CompositionEvent('compositionend'))
      for (const callback of frames) callback(performance.now())
      return document.getElementById('ime').textContent
    } finally {
      window.requestAnimationFrame = requestFrame
    }
  })
  expect(waiting).toBe('変換中')
  await expect(status).toHaveText('待機中')
  await expect(field).toHaveValue('123-4567')
})
