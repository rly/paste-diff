# Paste Diff

Paste revised prose over a selection in VS Code as tracked changes, then accept or reject each one in place. Removed text is crossed out in red, and added text next to it is green.

![A paragraph is replaced with Paste as Diff. Two of the tracked changes are accepted and one is rejected.](docs/demo.gif)

## Install

1. Download the `.vsix` file from the [latest release](https://github.com/rly/paste-diff/releases/latest).
2. In VS Code, run **Extensions: Install from VSIX...** from the Command Palette and choose the file.

## Use

There are two ways to start a review in a Markdown or plain text file:

- **Paste as Diff:** copy the new text, select the text it should replace, and press `Cmd+Alt+V`.
- **Review Revised File:** with `draft.md` or `draft.revised.md` open, run this command from the Command Palette. The changes are shown in `draft.md`, which is not saved until you save it.

| Action | Mac | Windows and Linux |
|---|---|---|
| Paste as Diff | `Cmd+Alt+V` | `Ctrl+Alt+V` |
| Accept change at cursor | `Cmd+Alt+Y` | `Ctrl+Alt+Y` |
| Reject change at cursor | `Cmd+Alt+N` | `Ctrl+Alt+N` |
| Next or previous change | `Cmd+Alt+.` or `Cmd+Alt+,` | `Ctrl+Alt+.` or `Ctrl+Alt+,` |

You can also click a change to show links that accept or reject it. The buttons at the top right of the editor accept or reject all changes in the file.

## Good to know

- Pending changes are stored in the file as [CriticMarkup](https://github.com/CriticMarkup/CriticMarkup-toolkit), for example `{~~utilize~>use~~}`. Other programs show these symbols, so resolve every change before you share the file.
- The symbols are hidden with a styling technique that VS Code does not officially support. If it fails, the symbols become visible and the text is unaffected.
- Text that already contains CriticMarkup symbols may be refused, because its changes could not be tracked reliably.
- When the selected text has one line per paragraph, line breaks added by a terminal are removed from the pasted text.
- Use the `pasteDiff.languages` setting to enable other file types.

## Development

Run `npm install`, then `npm test` for the text logic, `npm run test:integration` to test in a separate VS Code window, and `npm run package` to build the extension. Set `VSCODE_PATH` if VS Code is not in the macOS Applications folder. The integration tests use the clipboard and restore its text afterward.

## License

[MIT](LICENSE)
