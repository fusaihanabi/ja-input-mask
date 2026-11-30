# ja-input-mask

[日本語](README.md) · [API](docs/API.md) · [Live demo](https://fusaihanabi.github.io/ja-input-mask/) · [Related libraries](#related-libraries) · [Design and research (Japanese)](docs/design.md) · [Examples](examples/README.md)

Input masks for Japanese web forms. The library handles partial edits, full-width digits, caret and selection offsets, paste, and IME composition. It ships as ESM with TypeScript declarations and zero runtime dependencies. `ja-input-mask/core` also runs in Node.js and supports TypeScript projects that omit the DOM library.

## Install

Install by package name once the package is published on npm.

```sh
npm install ja-input-mask
```

To try this checkout, run `npm ci` and `npm pack`, then install the resulting `ja-input-mask-0.1.5.tgz` in your project.

```ts
import { applyInputMask, maskPostalCode } from 'ja-input-mask/core'

maskPostalCode('１２３４５') // '123-45'
const result = applyInputMask({ value: '２０２４０２２９', selectionStart: 8 }, 'date')
// result.value === '2024/02/29'
// result.rawValue === '20240229'
// result.selectionStart === 10
```

Use a text-like field with a suitable `inputmode` in the browser. Call `sync()` for an initial or programmatic value and `detach()` when disposing of the field.

```ts
import { attachInputMask } from 'ja-input-mask/dom'

const input = document.querySelector<HTMLInputElement>('#postal')!
const controller = attachInputMask(input, {
  mask: { preset: 'postalCode' },
  onChange(result) {
    console.log(result.value, result.rawValue, result.selectionStart)
  },
})
controller.sync()
```

Presets cover postal codes, domestic phone numbers (automatic, mobile, landline, IP and toll-free), dates, birth dates, corporate numbers, invoice registration numbers, bank account numbers, and integer yen amounts. Landline formatting uses Japanese area codes and exchange ranges. Ambiguous phone drafts retain their supplied separators. Full-width digits are converted by default. Invalid and excess input remains visible by default and is reported in `rejected`. Set `invalid: 'drop'` and `overflow: 'truncate'` to remove the respective characters.

`complete` means the draft has the expected shape. Validate existence, number assignments, dates, and business rules separately. You can normalize at the form boundary with `normalize-ja-input` and validate the resulting display value with `ja-form-validators`. The DOM adapter pauses formatting during composition. Use `ja-ime-utils` to track IME state and control Enter submission. [Integration examples](examples/README.md)

### Browser ESM via CDN

Once published on npm, import a specific release from a `<script type="module">`. Before release, run `npm run build`, serve the generated `dist/` directory with your site, and import `./dist/dom.js`.

```js
import { attachInputMask } from 'https://cdn.jsdelivr.net/npm/ja-input-mask@0.1.5/dist/dom.js'
```

The UNPKG URL is `https://unpkg.com/ja-input-mask@0.1.5/dist/dom.js`.

## Related libraries

Fusai Hanabi OSS includes projects for normalizing and validating input and working with committed values. [Fusai Hanabi website](https://dl.fusai-hanabi.com/)

| Project | Purpose | Demo |
| --- | --- | --- |
| [normalize-ja-input](https://github.com/fusaihanabi/normalize-ja-input) | Normalize character width, spaces, and hyphen variants | [Live demo](https://fusaihanabi.github.io/normalize-ja-input/) |
| [ja-form-validators](https://github.com/fusaihanabi/ja-form-validators) | Validate postal codes, phone numbers, and furigana | [Live demo](https://fusaihanabi.github.io/ja-form-validators/) |
| [tiny-ja-date](https://github.com/fusaihanabi/tiny-ja-date) | Format Japanese dates and calculate business days | [Live demo](https://fusaihanabi.github.io/tiny-ja-date/) |
| [ja-ime-utils](https://github.com/fusaihanabi/ja-ime-utils) | Track IME state and control Enter submission | [Live demo](https://fusaihanabi.github.io/ja-ime-utils/) |
| [ja-char-check](https://github.com/fusaihanabi/ja-char-check) | Check character sets, encoding compatibility, and byte counts | [Live demo](https://fusaihanabi.github.io/ja-char-check/) |
| [tiny-ja-money](https://github.com/fusaihanabi/tiny-ja-money) | Parse and format yen, calculate tax, and allocate amounts | [Live demo](https://fusaihanabi.github.io/tiny-ja-money/) |
| [ja-zengin-utils](https://github.com/fusaihanabi/ja-zengin-utils) | Handle Zengin kana and fixed-width Japanese bank transfer files | [Live demo](https://fusaihanabi.github.io/ja-zengin-utils/) |

## Development and demo

```sh
npm ci
npm run typecheck
npm test
npx playwright install chromium firefox webkit
npm run test:browser
npm run check:package
npm run demo
```

The demo shows incoming and formatted values, the unmasked value, UTF-16 selection offsets, IME state, and an event log. `npm run build:demo` writes the GitHub Pages site to `.pages/`. To publish it, choose GitHub Actions as the Pages source and run the manual `Deploy demo to GitHub Pages` workflow.

MIT licensed. See [NOTICE](NOTICE) for fixed-line numbering data attribution.
