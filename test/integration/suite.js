const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const run = (name, ...args) => vscode.commands.executeCommand(`pasteDiff.${name}`, ...args);

async function open(content, language = 'markdown') {
  const document = await vscode.workspace.openTextDocument({ content, language });
  return vscode.window.showTextDocument(document);
}

function select(editor, text) {
  const start = editor.document.getText().indexOf(text);
  editor.selection = new vscode.Selection(
    editor.document.positionAt(start), editor.document.positionAt(start + text.length));
}

const tests = {
  async 'paste tracks only the selection, and each change resolves alone'() {
    const editor = await open('Before.\n\nWe utilize the very large set.\n\nAfter.\n');
    select(editor, 'We utilize the very large set.\n');
    await vscode.env.clipboard.writeText('We use the large set.');
    await run('paste');
    assert.equal(editor.document.getText(),
      'Before.\n\nWe {~~utilize~>use~~} the {--very --}large set.\n\nAfter.\n');
    await run('acceptChange');
    assert.equal(editor.document.getText(),
      'Before.\n\nWe use the {--very --}large set.\n\nAfter.\n');
    assert.deepEqual(editor.selection.active, new vscode.Position(2, 'We use'.length));
    await run('nextChange');
    await run('rejectChange');
    assert.equal(editor.document.getText(), 'Before.\n\nWe use the very large set.\n\nAfter.\n');
    await vscode.commands.executeCommand('undo');
    assert.match(editor.document.getText(), /\{--very --\}/);
  },

  async 'one undo restores the text from before the paste'() {
    const editor = await open('We utilize it.');
    select(editor, 'We utilize it.');
    await vscode.env.clipboard.writeText('We use it.');
    await run('paste');
    assert.notEqual(editor.document.getText(), 'We utilize it.');
    await vscode.commands.executeCommand('undo');
    assert.equal(editor.document.getText(), 'We utilize it.');
  },

  async 'a revised file is reviewed in the original, which is left unsaved'() {
    const folder = vscode.workspace.workspaceFolders[0].uri.fsPath;
    const original = path.join(folder, 'draft.md');
    const revised = path.join(folder, 'draft.revised.md');
    const before = fs.readFileSync(original, 'utf8');
    await vscode.window.showTextDocument(vscode.Uri.file(revised));
    await run('reviewRevisedFile');
    const { document } = vscode.window.activeTextEditor;
    assert.equal(document.uri.fsPath, vscode.Uri.file(original).fsPath);
    assert.equal(fs.readFileSync(original, 'utf8'), before);
    await run('acceptAll');
    assert.equal(document.getText(), fs.readFileSync(revised, 'utf8'));
    await vscode.commands.executeCommand('undo');
    await run('rejectAll');
    assert.equal(document.getText(), before);
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  },

  async 'a popup link resolves its own change, not the one at the cursor'() {
    const editor = await open('{++one++} two {++three++}');
    await run('rejectChange', editor.document.uri.toString(), 14);
    assert.equal(editor.document.getText(), '{++one++} two ');
  },

  async 'pointing at a change shows no popup'() {
    const editor = await open('{++one++} two');
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider',
      editor.document.uri, new vscode.Position(0, 4));
    assert.deepEqual(hovers, []);
  },

  async 'Windows line endings survive'() {
    const editor = await open('One a.\r\n\r\nTwo b.\r\n');
    editor.selection = new vscode.Selection(0, 0, 3, 0);
    await vscode.env.clipboard.writeText('One a.\n\nTwo c.');
    await run('paste');
    await run('acceptAll');
    assert.equal(editor.document.getText(), 'One a.\r\n\r\nTwo c.\r\n');
  },

  async 'files in other languages are left alone'() {
    const editor = await open('{-- a Haskell comment --}', 'python');
    run('acceptAll');
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(editor.document.getText(), '{-- a Haskell comment --}');
  },
};

async function runTests() {
  const clipboard = await vscode.env.clipboard.readText();
  const log = [];
  let failed = false;
  await vscode.extensions.getExtension('local.paste-diff').activate();
  for (const [name, body] of Object.entries(tests)) {
    try {
      await body();
      log.push(`ok    ${name}`);
    } catch (error) {
      failed = true;
      log.push(`FAIL  ${name}\n${error.stack}`);
    }
  }
  await vscode.env.clipboard.writeText(clipboard);
  fs.writeFileSync(process.env.PASTE_DIFF_RESULT, `${log.join('\n')}\n${failed ? 'FAILED' : 'PASSED'}`);
}

module.exports = { run: runTests };
