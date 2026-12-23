const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { parseChanges, resolveAll, trackReplacement } = require('../src/critic');
const { matchLayout } = require('../src/diff');

const track = (oldText, newText) => trackReplacement(oldText, 0, oldText.length, newText);

test('tracks each edited word separately within one paragraph', () => {
  assert.equal(track('We utilize the very large dataset.', 'We use the large dataset.'),
    'We {~~utilize~>use~~} the {--very --}large dataset.');
});

test('tracks only the changed part of a hyphenated name', () => {
  assert.equal(track('install /a/paste-diff-0.1.1.vsix', 'install /a/paste-diff-0.1.2.vsix'),
    'install /a/paste-diff-{~~0.1.1~>0.1.2~~}.vsix');
  assert.equal(track('due 2026-12-22 at noon', 'due 2027-01-22 at noon'),
    'due {~~2026-12~>2027-01~~}-22 at noon');
});

test('joins a replaced phrase into one change', () => {
  assert.equal(parseChanges(track('It was able to fix them.', 'It quickly repaired all them.')).length, 1);
});

test('shows a heavily rewritten sentence as one change and leaves its neighbor alone', () => {
  const markup = track(
    'Keep this one. The old plan was slow and we did not like it much.',
    'Keep this one. Our new plan runs fast and everybody seems to love it now.');
  assert.equal(parseChanges(markup).length, 1);
  assert.ok(markup.startsWith('Keep this one. '));
});

test('resolves to both exact texts when they contain Markdown and symbols', () => {
  const samples = ['', 'a', 'a ~> b', '~~gone~~ text', 'x -- y', 'ends with -', '+ plus +',
    '- one\n- two\n', 'First.\n\nSecond 🎉 café.', 'cost 3.14, not 3.15'];
  for (const a of samples) {
    for (const b of samples) {
      const markup = track(a, b);
      assert.equal(resolveAll(markup, false), a);
      assert.equal(resolveAll(markup, true), b);
    }
  }
});

test('refuses text whose own symbols would be read as changes', () => {
  assert.throws(() => track('keep {--this--} text', 'keep that text'), /pending changes/);
  assert.throws(() => track('plain text', 'plain {++odd++} text'), /symbols/);
  assert.throws(() => trackReplacement('{-- word', 4, 8, ' x --}'), /symbols/);
});

test('joins terminal-wrapped lines but keeps paragraphs and lists', () => {
  assert.equal(matchLayout('One line.\n', '  A wrapped\n  line.\n\nNext:\n- a\n- b'),
    'A wrapped line.\n\nNext:\n- a\n- b\n');
});

test('keeps line breaks when the original is wrapped or the paste has code', () => {
  assert.equal(matchLayout('one\ntwo', 'three\nfour'), 'three\nfour');
  assert.equal(matchLayout('one', '```\na\nb\n```'), '```\na\nb\n```');
});

test('tracks the sample files as several changes', () => {
  const read = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
  const [a, b] = [read('draft.md'), read('draft.revised.md')];
  const markup = track(a, b);
  assert.equal(resolveAll(markup, false), a);
  assert.equal(resolveAll(markup, true), b);
  assert.ok(markup.includes('{~~utilize~>use~~}'));
});
