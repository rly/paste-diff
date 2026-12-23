const { diffWords } = require('./diff');

const DELIMITER_LENGTH = 3;
const SEPARATOR_LENGTH = 2;
const CHANGE = /\{\+\+([\s\S]*?)\+\+\}|\{--([\s\S]*?)--\}|\{~~([\s\S]*?)~>([\s\S]*?)~~\}/g;

const insertion = text => (text ? `{++${text}++}` : '');
const deletion = text => (text ? `{--${text}--}` : '');

/**
 * Finds the CriticMarkup changes in a text. Offsets are absolute, and oldStart
 * and newStart locate the removed and added text inside the markup.
 */
function parseChanges(text) {
  return Array.from(text.matchAll(CHANGE), match => {
    const [markup, added, removed, before, after] = match;
    const start = match.index;
    const oldText = removed ?? before ?? '';
    const oldStart = start + DELIMITER_LENGTH;
    return {
      start,
      end: start + markup.length,
      old: oldText,
      new: added ?? after ?? '',
      oldStart,
      newStart: before === undefined ? oldStart : oldStart + oldText.length + SEPARATOR_LENGTH,
    };
  });
}

/** Replaces every change with its new text (accept) or its old text (reject). */
function resolveAll(text, accept) {
  let result = '';
  let position = 0;
  for (const change of parseChanges(text)) {
    result += text.slice(position, change.start) + (accept ? change.new : change.old);
    position = change.end;
  }
  return result + text.slice(position);
}

function isFaithful(markup, oldText, newText) {
  return resolveAll(markup, false) === oldText && resolveAll(markup, true) === newText;
}

function serialize(segment) {
  if (segment.type === 'equal') return segment.text;
  const { old: oldText, new: newText } = segment;
  if (oldText && newText) {
    const substitution = `{~~${oldText}~>${newText}~~}`;
    if (isFaithful(substitution, oldText, newText)) return substitution;
  }
  return deletion(oldText) + insertion(newText);
}

/**
 * Builds the markup that replaces text[start, end) with tracked changes.
 * Throws when the markup could not be resolved back to both exact texts.
 */
function trackReplacement(text, start, end, newText) {
  const oldText = text.slice(start, end);
  const existing = parseChanges(text);
  if (existing.some(c => c.start < end && c.end > start)) {
    throw new Error('Accept or reject the pending changes in this text first.');
  }
  const markup = diffWords(oldText, newText).map(serialize).join('');
  const growth = markup.length - oldText.length;
  const expectedStarts = [
    ...existing.filter(c => c.end <= start).map(c => c.start),
    ...parseChanges(markup).map(c => c.start + start),
    ...existing.filter(c => c.start >= end).map(c => c.start + growth),
  ];
  const starts = parseChanges(text.slice(0, start) + markup + text.slice(end)).map(c => c.start);
  if (!isFaithful(markup, oldText, newText) || starts.join() !== expectedStarts.join()) {
    throw new Error('The text contains CriticMarkup symbols, so its changes cannot be tracked.');
  }
  return markup;
}

module.exports = { parseChanges, resolveAll, trackReplacement };
