const path = require('path');
const vscode = require('vscode');
const { parseChanges, resolveAll, trackReplacement } = require('./critic');
const { matchLayout } = require('./diff');

const REVISED = '.revised';

/** @type {Record<'removed' | 'added' | 'symbols', vscode.TextEditorDecorationType>} */
let decorations;

/** The clicked position whose Accept and Reject links are about to be shown. */
let clicked;

function isSupported(document) {
  const languages = vscode.workspace.getConfiguration('pasteDiff', document).get('languages', []);
  return languages.includes(document.languageId);
}

const changesIn = document => (isSupported(document) ? parseChanges(document.getText()) : []);

const rangeOf = (document, start, end) =>
  new vscode.Range(document.positionAt(start), document.positionAt(end));

function refresh(editor) {
  const { document } = editor;
  const removed = [];
  const added = [];
  const symbols = [];
  const changes = changesIn(document);
  for (const c of changes) {
    const oldEnd = c.oldStart + c.old.length;
    const newEnd = c.newStart + c.new.length;
    if (c.old) removed.push(rangeOf(document, c.oldStart, oldEnd));
    if (c.new) added.push(rangeOf(document, c.newStart, newEnd));
    symbols.push(rangeOf(document, c.start, c.oldStart));
    if (c.newStart > c.oldStart) symbols.push(rangeOf(document, oldEnd, c.newStart));
    symbols.push(rangeOf(document, c.end - 3, c.end));
  }
  editor.setDecorations(decorations.removed, removed);
  editor.setDecorations(decorations.added, added);
  editor.setDecorations(decorations.symbols, symbols);
  if (editor === vscode.window.activeTextEditor) {
    vscode.commands.executeCommand('setContext', 'pasteDiff.hasChanges', changes.length > 0);
  }
}

function refreshAll() {
  vscode.window.visibleTextEditors.forEach(refresh);
  if (!vscode.window.activeTextEditor) {
    vscode.commands.executeCommand('setContext', 'pasteDiff.hasChanges', false);
  }
}

function activeEditor() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) throw new Error('Open a file first.');
  if (!isSupported(editor.document)) {
    throw new Error(`Add "${editor.document.languageId}" to the pasteDiff.languages setting to track changes in this file.`);
  }
  return editor;
}

async function replace(editor, start, end, text) {
  const range = rangeOf(editor.document, start, end);
  if (!await editor.edit(edit => edit.replace(range, text))) {
    throw new Error('VS Code could not edit this file.');
  }
}

function goTo(editor, change) {
  const position = editor.document.positionAt(change.oldStart);
  editor.selection = new vscode.Selection(position, position);
  editor.revealRange(rangeOf(editor.document, change.start, change.end),
    vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

const matchEol = (document, text) =>
  text.replace(/\r\n?|\n/g, document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');

async function trackInEditor(editor, start, end, newText) {
  const { document } = editor;
  const text = document.getText();
  if (text.slice(start, end) === newText) {
    vscode.window.showInformationMessage('The two texts are identical.');
    return;
  }
  await replace(editor, start, end, trackReplacement(text, start, end, newText));
  const first = changesIn(document).find(c => c.start >= start);
  if (first) goTo(editor, first);
}

async function paste() {
  const editor = activeEditor();
  const { document, selections, selection } = editor;
  if (selections.length > 1 || selection.isEmpty) {
    throw new Error('Select the one passage that the copied text should replace.');
  }
  const clipboard = await vscode.env.clipboard.readText();
  if (!clipboard.trim()) throw new Error('The clipboard has no text.');
  const oldText = document.getText(selection).replace(/\r\n/g, '\n');
  await trackInEditor(editor, document.offsetAt(selection.start), document.offsetAt(selection.end),
    matchEol(document, matchLayout(oldText, clipboard)));
}

/** Finds the original and revised files, given the path of either one. */
function filePair(uri) {
  const { dir, name, ext } = path.posix.parse(uri.path);
  const originalName = name.endsWith(REVISED) ? name.slice(0, -REVISED.length) : name;
  const sibling = fileName => uri.with({ path: path.posix.join(dir, fileName + ext) });
  return { original: sibling(originalName), revised: sibling(originalName + REVISED) };
}

async function reviewRevisedFile() {
  const { original, revised } = filePair(activeEditor().document.uri);
  const [document, revision] = await Promise.all([original, revised].map(uri =>
    vscode.workspace.openTextDocument(uri).then(undefined, () => {
      throw new Error(`Could not open ${path.posix.basename(uri.path)}.`);
    })));
  const editor = await vscode.window.showTextDocument(document, { preview: false });
  await trackInEditor(editor, 0, document.getText().length, matchEol(document, revision.getText()));
}

/** Resolves the change at the given offset, or at the cursor when none is given. */
async function resolveChange(accept, uri, start) {
  const editor = uri
    ? vscode.window.visibleTextEditors.find(e => e.document.uri.toString() === uri)
    : activeEditor();
  if (!editor) throw new Error('That file is no longer visible.');
  const { document } = editor;
  const cursor = document.offsetAt(editor.selection.active);
  const changes = changesIn(document);
  const change = uri
    ? changes.find(c => c.start === start)
    : changes.findLast(c => c.start <= cursor && cursor <= c.end);
  if (!change) throw new Error('Place the cursor in a change first.');
  await vscode.commands.executeCommand('editor.action.hideHover');
  const text = accept ? change.new : change.old;
  await replace(editor, change.start, change.end, text);
  const end = document.positionAt(change.start + text.length);
  editor.selection = new vscode.Selection(end, end);
}

async function resolveEverything(accept) {
  const editor = activeEditor();
  const text = editor.document.getText();
  await replace(editor, 0, text.length, resolveAll(text, accept));
}

function step(direction) {
  const editor = activeEditor();
  const cursor = editor.document.offsetAt(editor.selection.active);
  const changes = changesIn(editor.document);
  const target = direction > 0
    ? changes.find(c => c.start >= cursor) ?? changes[0]
    : changes.findLast(c => c.end < cursor) ?? changes.at(-1);
  if (target) goTo(editor, target);
}

/** Provides the links once per click, so that pointing at a change shows nothing. */
function provideHover(document, position) {
  if (clicked?.document !== document || !clicked.position.isEqual(position)) return undefined;
  clicked = undefined;
  const offset = document.offsetAt(position);
  const change = changesIn(document).findLast(c => c.start <= offset && offset <= c.end);
  if (!change) return undefined;
  const args = encodeURIComponent(JSON.stringify([document.uri.toString(), change.start]));
  const actions = new vscode.MarkdownString(
    `[Accept](command:pasteDiff.acceptChange?${args}) | [Reject](command:pasteDiff.rejectChange?${args})`);
  actions.isTrusted = { enabledCommands: ['pasteDiff.acceptChange', 'pasteDiff.rejectChange'] };
  return new vscode.Hover(actions, rangeOf(document, change.start, change.end));
}

/** Shows the Accept and Reject links as soon as a change is clicked. */
function showActionsOnClick({ textEditor, selections, kind }) {
  clicked = undefined;
  if (kind !== vscode.TextEditorSelectionChangeKind.Mouse) return;
  if (selections.length > 1 || !selections[0].isEmpty) return;
  const { document } = textEditor;
  const offset = document.offsetAt(selections[0].active);
  if (changesIn(document).some(c => c.start <= offset && offset <= c.end)) {
    clicked = { document, position: selections[0].active };
    vscode.commands.executeCommand('editor.action.showHover', { focus: 'noAutoFocus' });
  }
}

function activate(context) {
  const { createTextEditorDecorationType: create } = vscode.window;
  const { ClosedClosed: rangeBehavior } = vscode.DecorationRangeBehavior;
  // VS Code inserts textDecoration into a CSS rule unescaped, which allows other
  // properties to be set on the text itself. That hides the symbols and keeps the
  // colors aligned with the visible text. The Markdown grammar reads ~~ as
  // strikethrough, so added text sets its own decoration with priority.
  // letterSpacing makes VS Code measure the text when it places the cursor.
  const style = css => create({ rangeBehavior, letterSpacing: 'normal', textDecoration: css });
  decorations = {
    removed: style('line-through !important; opacity: 0.65; '
      + 'background-color: var(--vscode-diffEditor-removedTextBackground)'),
    added: style('none !important; '
      + 'background-color: var(--vscode-diffEditor-insertedTextBackground)'),
    symbols: style('none; display: none'),
  };

  const command = (name, handler) => vscode.commands.registerCommand(`pasteDiff.${name}`,
    async (...args) => {
      try {
        await handler(...args);
      } catch (error) {
        vscode.window.showWarningMessage(`Paste Diff: ${error.message}`);
      }
    });

  // Menus and keybindings may pass their own arguments, so only the popup links,
  // which pass a string and a number, select a change by position.
  const resolver = accept => (uri, start) => (typeof uri === 'string' && typeof start === 'number'
    ? resolveChange(accept, uri, start)
    : resolveChange(accept));

  context.subscriptions.push(
    ...Object.values(decorations),
    command('paste', paste),
    command('reviewRevisedFile', reviewRevisedFile),
    command('acceptChange', resolver(true)),
    command('rejectChange', resolver(false)),
    command('acceptAll', () => resolveEverything(true)),
    command('rejectAll', () => resolveEverything(false)),
    command('nextChange', () => step(1)),
    command('previousChange', () => step(-1)),
    vscode.languages.registerHoverProvider({ pattern: '**' }, { provideHover }),
    vscode.window.onDidChangeTextEditorSelection(showActionsOnClick),
    vscode.window.onDidChangeVisibleTextEditors(refreshAll),
    vscode.window.onDidChangeActiveTextEditor(refreshAll),
    vscode.workspace.onDidChangeTextDocument(({ document }) =>
      vscode.window.visibleTextEditors.filter(e => e.document === document).forEach(refresh)),
    vscode.workspace.onDidOpenTextDocument(refreshAll),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('pasteDiff')) refreshAll();
    }),
  );
  refreshAll();
}

module.exports = { activate };
