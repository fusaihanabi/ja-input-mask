# 調査と設計

## 姉妹ライブラリ

ローカルの各 v1.7.0 について公開型、実装、テスト、`package.json`、配布物チェックを確認した。

| ライブラリ | 確認した内容 | `ja-input-mask` への反映 |
| --- | --- | --- |
| `normalize-ja-input` | `normalizeJaInput` と `normalizeJaInputWithChanges`。`phone`、`furigana`、`email`、`multilineAddress` のプリセットと幅・空白・かな・ハイフンのオプション。Vitestでオプションと日本語の境界ケースを網羅し、ESMとCLIを配布。 | 数字の幅とマスクの構造文字だけを局所的に扱う。かなや空白を含む汎用の正規化は、必要なら呼び出し側で適用する。 |
| `ja-form-validators` | 郵便番号の詳細結果、簡易電話判定、電話の厳密判定と `kind`、`format`、`kindMatching`。ふりがな・全角チェック。厳密電話は国内／国際の形式や局番の形を確認し、Vitestで境界を検証。ESMとlibphonenumberのメタデータを配布。 | DOMの値を確定した時点で検証を組み合わせられる。マスクは国内の表示区切りに使う総務省資料を同梱し、厳密判定を呼び出さない。 |
| `tiny-ja-date` | `DateInput`、`DateOptions`、`BusinessDayOptions`、`BusinessCalendar`。タイムゾーン、暦日、営業日、祝日・振替営業日を扱う。Vitestと型付きパッケージ確認を用意。 | 編集中の日付は文字列として `YYYY/MM/DD` に整形する。タイムゾーンや暦計算はアプリ側で確定後に適用する。 |

公開リポジトリ。 [normalize-ja-input](https://github.com/fusaihanabi/normalize-ja-input) · [ja-form-validators](https://github.com/fusaihanabi/ja-form-validators) · [tiny-ja-date](https://github.com/fusaihanabi/tiny-ja-date)

## 競合ライブラリ

- IMask は中間値を受け付けるパターン、モデルとビュー、文字のスキップや上書きが豊富。入力途中を独立した状態として扱う点を参考にした。 [IMask Guide](https://imask.js.org/guide)
- Inputmask は可変パターンや多くの入力形式に対応し、DOM分離型の利用方法も備える。本ライブラリの公開設定は日本向けプリセットと簡単なグループ定義に絞った。 [Inputmask](https://github.com/RobinHerbots/Inputmask) · [Inputmask changelog](https://github.com/RobinHerbots/Inputmask/blob/5.x/Changelog.md)
- Cleave.js の後継 cleave-zen は、整形関数をNode.jsや各種フレームワークから呼べる構成。純粋コアと任意のDOMアダプターを組み合わせられる構成にした。 [cleave-zen](https://github.com/nosir/cleave-zen)

## 文字とカーソルの対応

コアは編集直後の文字列をデータ、構造文字、拒否対象に分け、各要素のUTF-16上の範囲を保持する。選択の両端を表示位置へ独立して写し、選択方向も引き継ぐ。既に表示されていた区切りの前後は可能な限り維持する。新しい区切りの位置にちょうど来たカーソルは区切りの手前に置く。複数コードユニットの区切りの内部は区切り直後に寄せる。

ブラウザがBackspaceまたはDeleteで区切りだけを消したことが編集前後の値から確認できる場合、生成した区切りの編集方向にあるデータ1文字を削除対象にする。選択範囲の削除・置換にはブラウザが適用した範囲を使う。上限設定で切り詰める場合は、編集前後で一致する既存データを優先する。入力欄へのプログラムによる値の再設定に伴い、ブラウザのネイティブUndo履歴はブラウザごとに変わり得る。

Undo・Redoでブラウザが値を復元した場合はその結果を使う。マスクによる値の書き換えを含む編集履歴があり、履歴イベントの前後で値が変わらず、現在の値から次の履歴位置を確認できる場合は、保存した値と選択範囲を復元する。 [API](API.md#dom-adapter)

`Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z`、Windowsの `Ctrl+Y` で履歴イベントが届かない場合に備え、次のタスクまで復元を待つ。編集イベントを受け取った場合は予約を解除する。予約した処理では、ショートカットが取り消されておらず、フォーカス、値・選択範囲、履歴の復元先が維持されていることを確認する。

電話は国内の種別を先頭から判定する。`080` の後は `0800` と携帯番号を区別できるまで区切りを挿入しない。固定電話は市外局番一覧と、重複する市外局番に対する先頭6桁の市内局番区画を参照する。例えば `042`、`0422`、`04` の区切りは後続桁で変わる。番号が不明、あるいは区切り位置を特定できないときは入力された区切りを維持する。割当の有効性には使わない。出典と更新手順は [NOTICE](../NOTICE) および下記を参照。

### 局番データの更新

総務省の [市外局番の一覧（PDF）](https://www.soumu.go.jp/main_content/000141817.pdf) と、[電気通信番号指定状況](https://www.soumu.go.jp/main_sosiki/joho_tsusin/top/tel_number/number_shitei.html) にある固定電話番号のXLSを1〜9まで取得する。`pypdf` と `xlrd` を導入したPythonで `python scripts/update-landline.py <PDF> <XLSフォルダ>` を実行し、`npm test` で桁区切りを確認する。配布物に同梱するのは加工後の数値情報。各XLSの基準日は個別の表に記載されている。

## IMEとブラウザ

Chromeについては確定時の`input`が`compositionend`の前に来るケース、Firefoxについてはその前後の両方に`input`を追加する実装と従来の確定後の`input`が報告されている。Safari/WebKitでは`insertFromComposition`を含む順序と、確定キーと`compositionend`の順序差が報告されている。WebKitでは修正を有効化したあとに再び無効化された経緯もあり、ブラウザ名による分岐は置いていない。 [Mozillaの確定時イベントの調査](https://bugzilla.mozilla.org/show_bug.cgi?id=1305387) · [Firefoxの実装](https://bugzilla.mozilla.org/show_bug.cgi?id=2011114) · [WebKitの順序変更](https://bugs.webkit.org/show_bug.cgi?id=317127) · [W3C Input Events](https://www.w3.org/TR/input-events-2/)

アダプターは `compositionstart` と `compositionupdate`、`InputEvent.isComposing` で書き換えを抑止し、`compositionend` で次のタスクに整形を予約する。確定時の追加`input`が同じタスク内に届く場合も、予約処理が最新のDOMを読む。コントローラーの `isComposing` は整形待ちの間も `true` で、`sync()` も入力欄を書き換えない。確定後に届いた重複通知は、フィールドと選択が同じであれば処理を繰り返さない。`beforeinput` は編集前のキャプチャに使う。IME状態の追跡やEnter送信の制御には `ja-ime-utils` を使える。 [関連ライブラリ](../README.md#関連ライブラリ)

### 自動テストと実IMEの確認手順

PlaywrightではChromium、Firefox、WebKitを対象に、ブラウザが実行するキー入力、削除、カット、選択置換を確認する。貼り付けとIMEでは、ブラウザの編集で値が変わるタイミングを合成イベントで再現する。PlaywrightのWebKitはエンジンレベルの自動テストに使い、SafariでのOSの日本語入力は実機で確認する。 [PlaywrightのWebKitについて](https://playwright.dev/docs/browsers#webkit)

#### 実IMEの確認結果

2026年11月28日、Windows（ビルド26300）、Chrome 158.0.8127.89、Microsoft IMEのひらがな入力で検証した。デモの郵便番号欄で「不正文字を除去」を有効にした。

| 操作 | 確認結果 |
| --- | --- |
| Enterで確定 | 未確定の `あ` と `１` は入力欄に残った。確定後に `あ` が拒否され、`１` が `1` になった。 |
| Escでキャンセル | 確定済みの `1` の後ろで `２` の変換候補一覧を開いた。Escで候補一覧を閉じ、変換を解除する間は `1２` と変換中表示が維持された。今回の手順では3回目のEscで未確定の `２` だけが消え、`compositionend` の後に `1`、選択範囲 `1–1`、IME待機中に戻った。 |
| フォーカス移動 | `1３` を変換中に「入力の状態」パネルの見出しをクリックした。入力欄のフォーカスが外れて `compositionend` が発生し、`13` に整形された。確定時の追加 `input` は履歴に現れなかった。入力欄に戻ると、続けて `４` の変換を開始できた。 |
| 候補クリックで確定 | OSの候補一覧に全角数字が表示され、候補を表示している間は入力欄が変換中のままであることを確認した。候補行は別プロセスの入力ウィンドウにあり、自動操作でのクリックが届かなかったため、クリックによる確定結果は未確認。 |

同じビルドでPlaywrightのWebKit自動テストを再実行し、10件すべてが通過した。macOS Safari・iOS Safariは、利用できるApple端末や実機セッションがなかったため未検証。

#### 実機での再現手順

1. `npm run demo` でページを開き、OSの日本語IMEを有効にする。入力欄で全角数字やかなを入力し、未確定の間に画面の値と選択が勝手に書き換わらないことを確認する。
2. Enterと候補一覧のクリックまたはタップでそれぞれ確定し、全角数字が確定後に整形されることと、イベント履歴を確認する。「不正文字を除去」を有効にすると、かなが確定後に除去されることも確認できる。
3. Escで候補一覧を閉じた時点と、変換が終了した時点を区別する。確定済み文字と選択位置を記録し、未確定の文字だけが取り消されることを確認する。iOSでEscキーを使う場合は外付けキーボードで確認する。
4. 変換中に入力欄の外をクリックまたはタップし、フォーカスが外れたか、文字が確定または取り消されたか、再フォーカス後に編集できるかを確認する。OS、IME、ブラウザのバージョンとイベント順序を記録する。
