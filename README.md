# ja-input-mask

[English](README.en.md) · [API](docs/API.md) · [ライブデモ](https://fusaihanabi.github.io/ja-input-mask/) · [関連ライブラリ](#関連ライブラリ) · [設計・調査](docs/design.md) · [利用例](examples/README.md)

日本のWebフォーム向けの入力マスクです。全角数字、入力途中の値、選択範囲、貼り付け、日本語IMEを扱います。TypeScript型定義付きのESMで、ランタイム依存はありません。`ja-input-mask/core` はDOMの型やグローバルを使わず、Node.jsでも動作します。

## インストール

npm公開後はパッケージ名でインストールできます。

```sh
npm install ja-input-mask
```

このリポジトリのコードを試す場合は `npm ci` と `npm pack` を実行し、生成された `ja-input-mask-0.1.8.tgz` を利用側のプロジェクトでインストールできます。

```ts
import { applyInputMask, maskPostalCode } from 'ja-input-mask/core'

maskPostalCode('１２３４５') // '123-45'
const result = applyInputMask({ value: '２０２４０２２９', selectionStart: 8 }, 'date')
// result.value === '2024/02/29'
// result.rawValue === '20240229'
// result.selectionStart === 10
```

## ブラウザで使う

```html
<label for="postal">郵便番号</label>
<input id="postal" type="text" inputmode="numeric" autocomplete="postal-code">
```

```ts
import { attachInputMask } from 'ja-input-mask/dom'

const input = document.querySelector<HTMLInputElement>('#postal')!
const controller = attachInputMask(input, {
  mask: { preset: 'postalCode' },
  onChange(result) {
    console.log(result.value, result.rawValue, result.selectionStart)
  },
})
controller.sync() // 初期値やスクリプトで設定した値にも適用
// コンポーネントを破棄するときに controller.detach()
```

数値入力にも、選択範囲を操作できる `type="text"` と `inputmode` を組み合わせます。`maxlength` は区切り文字と変換途中の文字にも適用されるため、マスク上の上限には `maxDigits` を使用してください。React、Vue、Vanilla JSの接続例を収録しています。 [利用例](examples/README.md)

### CDNから読み込む

npm公開後は、公開版のバージョンを指定して `<script type="module">` から読み込めます。公開前にブラウザで使う場合は、`npm run build` で生成した `dist/` を静的サーバーに配置し、`./dist/dom.js` を読み込んでください。

```js
import { attachInputMask } from 'https://cdn.jsdelivr.net/npm/ja-input-mask@0.1.8/dist/dom.js'
```

UNPKGのURLは `https://unpkg.com/ja-input-mask@0.1.8/dist/dom.js` です。

## プリセット

| 用途 | プリセット | 表示例 |
| --- | --- | --- |
| 郵便番号 | `postalCode` | `123-4567` |
| 電話番号 | `phoneNumber`、`mobilePhone`、`landlinePhone`、`ipPhone`、`tollFree` | `03-1234-5678`、`0422-24-3456`、`0800-123-4567` |
| 日付・生年月日 | `date`、`birthDate` | `2024/02/29` |
| 法人番号 | `corporateNumber` | `0001234567890` |
| インボイス登録番号 | `invoiceNumber` | `T0001234567890` |
| 銀行口座番号 | `bankAccount` | `0001234` |
| 円の金額（整数） | `yen` | `-1,234,567` |

電話番号は国内表記を対象に、番号種別と市外局番に応じて区切ります。区切り位置が確定しない間は入力された区切りをそのまま表示します。全角数字は既定で半角に変換し、解釈できない文字や上限を超えた文字は既定で入力欄に保持して `rejected` に記録します。`invalid: 'drop'` と `overflow: 'truncate'` を選ぶと、それぞれ該当の文字を取り除きます。`complete` は形式上の完成を示します。番号の実在、割当、チェックディジット、日付の実在、年齢などの妥当性は別途検証してください。

## 姉妹ライブラリと組み合わせる

```ts
import { jaInputPresets, normalizeJaInput } from 'normalize-ja-input'
import { validateStrictPhoneNumberJP } from 'ja-form-validators'
import { applyInputMask } from 'ja-input-mask/core'

function validatePhoneOnSubmit(draft: string) {
  const normalized = normalizeJaInput(draft, jaInputPresets.phone)
  const masked = applyInputMask({ value: normalized }, 'phoneNumber')
  return validateStrictPhoneNumberJP(masked.value, { format: 'domestic' })
}
```

`normalize-ja-input` で表記ゆれを正規化し、`ja-form-validators` で確定値を検証します。検証にはフィールドの `value` を使い、`rawValue` を使う場合は `complete` と拒否内容を先に確認してください。IME変換の確定とEnter送信を制御する用途には `ja-ime-utils` を組み合わせられます。

## 関連ライブラリ

Fusai Hanabi OSSでは、入力の整形に続く正規化・検証や、確定した値の処理に使えるライブラリを開発しています。 [Fusai Hanabi公式サイト](https://dl.fusai-hanabi.com/)

| プロジェクト | 用途 | デモ |
| --- | --- | --- |
| [normalize-ja-input](https://github.com/fusaihanabi/normalize-ja-input) | 全角・半角、空白、ハイフンなどの表記ゆれを正規化 | [ライブデモ](https://fusaihanabi.github.io/normalize-ja-input/) |
| [ja-form-validators](https://github.com/fusaihanabi/ja-form-validators) | 郵便番号、電話番号、フリガナなどの入力を検証 | [ライブデモ](https://fusaihanabi.github.io/ja-form-validators/) |
| [tiny-ja-date](https://github.com/fusaihanabi/tiny-ja-date) | 日本語の日付表示と営業日計算 | [ライブデモ](https://fusaihanabi.github.io/tiny-ja-date/) |
| [ja-ime-utils](https://github.com/fusaihanabi/ja-ime-utils) | IMEの変換状態を追跡し、Enter送信を制御 | [ライブデモ](https://fusaihanabi.github.io/ja-ime-utils/) |
| [ja-char-check](https://github.com/fusaihanabi/ja-char-check) | 文字集合や文字コードの互換性、バイト数を検査 | [ライブデモ](https://fusaihanabi.github.io/ja-char-check/) |
| [tiny-ja-money](https://github.com/fusaihanabi/tiny-ja-money) | 確定した円金額の読み取り、整形、税や按分の計算 | [ライブデモ](https://fusaihanabi.github.io/tiny-ja-money/) |
| [ja-zengin-utils](https://github.com/fusaihanabi/ja-zengin-utils) | 全銀カナと総合振込の固定長ファイルを処理 | [ライブデモ](https://fusaihanabi.github.io/ja-zengin-utils/) |

## 開発とデモ

```sh
npm ci
npm run typecheck
npm test
npx playwright install chromium firefox webkit
npm run test:browser
npm run check:package
npm run demo
```

`npm run demo` の表示URLで、整形前の入力、画面の値、マスクを除いた値、選択範囲、IME状態、イベント履歴を確認できます。`npm run build:demo` はGitHub Pages用の `.pages/` を生成します。公開を行う場合は、リポジトリの Pages 設定で GitHub Actions を選び、`Deploy demo to GitHub Pages` を手動実行します。ブラウザテストの内容と実IMEの確認手順は設計資料に記載しています。 [設計・調査](docs/design.md)

MITライセンス。固定電話の区切りデータの出典は [NOTICE](NOTICE) を参照してください。
