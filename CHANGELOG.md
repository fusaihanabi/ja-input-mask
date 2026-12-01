# Changelog

## 0.1.8

- Support Windows `Ctrl+Y` for Redo when the browser sends no history event.

## 0.1.7

- Restore Undo and Redo from standard keyboard shortcuts when the browser sends no history events for a masked edit.

## 0.1.6

- Restore the recorded value and selection when a browser Undo or Redo event leaves a masked edit unchanged.

## 0.1.5

- Format values restored by a form reset and report changes through `onChange` after the reset completes.

## 0.1.4

- Keep the DOM controller's `isComposing` true while IME commit formatting is queued so it agrees with `sync()`.

## 0.1.3

- Restore the previous phone number and caret when inserting or pasting digits would trigger a shorter automatic limit and discard existing digits.

## 0.1.2

- Restore the previous phone value and selection when truncating a replacement would discard the prefix that selected a shorter layout.
- Report newly inserted duplicate date separators as invalid while keeping the existing separator.

## 0.1.1

- Linked all seven related projects and their live demos from both READMEs and the demo site.
- Added links to the public ja-input-mask demo and repository and updated the installation and CDN examples to 0.1.1.

## 0.1.0

- Added pure TypeScript masks for postal codes, domestic phone numbers, dates, birth dates, corporate numbers, invoice registration numbers, bank accounts and integer yen amounts.
- Added custom groups, separators, accepted code points, width handling, and policies for rejected input and overflow.
- Added UTF-16 selection mapping, separator-aware deletion and an IME-aware DOM adapter.
- Added Japanese and English documentation, framework examples, browser tests, and a GitHub Pages demo.
