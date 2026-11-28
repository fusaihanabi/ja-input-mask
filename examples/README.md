# 利用例 / Examples

| 環境 | ソース |
| --- | --- |
| Vanilla JS | [vanilla.html](vanilla.html) と [vanilla.js](vanilla.js) |
| React | [PostalField.tsx](PostalField.tsx) |
| Vue 3 | [PostalField.vue](PostalField.vue) |

各例は、`ja-input-mask` をインストールしたプロジェクトに配置して使えます。Vanilla JSのHTMLはViteなど、npmのモジュール名を解決する開発サーバーで開いてください。バンドラーなしで動作する構成は、リポジトリで `npm run demo` を実行すると確認できます。ReactとVueではDOMアダプターが入力欄を更新し、フレームワーク側は `onChange` の結果を他の表示に利用します。

Copy the relevant files into a project that has `ja-input-mask` installed. Open the Vanilla example with a server such as Vite that resolves npm imports. The repository's `npm run demo` serves a browser-native module example. In the React and Vue examples, the adapter owns edits to the field and framework state reflects the callback result.
