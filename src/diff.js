const { diffArrays } = require('diff');

const TOKEN = /[\p{L}\p{N}_]+(?:(?:['’]|[.,](?=\p{N}))[\p{L}\p{N}_]+)*|\s+|\S/gu;
const WORD = /[\p{L}\p{N}_]+/gu;
const SENTENCE_END = /(?<=[.!?]["'”’)\]]*\s+)|(?<=\n)/u;
const STRUCTURAL_LINE = /^\s*(?:[-*+]\s|\d+[.)]\s|#{1,6}\s|>|\||$)/;
const DIFF_TIMEOUT_MS = 3000;

const countWords = text => (text.match(WORD) || []).length;

function appendSegment(segments, segment) {
  const last = segments[segments.length - 1];
  if (segment.type === 'equal') {
    if (last?.type === 'equal') last.text += segment.text;
    else segments.push({ ...segment });
  } else if (last?.type === 'change') {
    last.old += segment.old;
    last.new += segment.new;
  } else {
    segments.push({ ...segment });
  }
}

/** Combines a run of segments into one change. */
function collapse(segments) {
  const change = { type: 'change', old: '', new: '' };
  for (const s of segments) {
    change.old += s.type === 'equal' ? s.text : s.old;
    change.new += s.type === 'equal' ? s.text : s.new;
  }
  return change;
}

/** Joins changes separated only by spaces or a hyphen, so a replaced phrase is one change. */
function joinPhrases(segments) {
  const result = [];
  segments.forEach((s, i) => {
    const between = s.type === 'equal' && /^(?:[^\S\n]+|-)$/.test(s.text)
      && i > 0 && i < segments.length - 1;
    appendSegment(result, between ? collapse([s]) : s);
  });
  return result;
}

/** Shows a heavily rewritten sentence as one replacement, for readability. */
function collapseRewrittenSentences(segments) {
  const result = [];
  let sentence = [];
  const flush = () => {
    const isChange = s => s.type === 'change';
    const first = sentence.findIndex(isChange);
    const last = sentence.findLastIndex(isChange);
    const span = first < 0 ? [] : sentence.slice(first, last + 1);
    let kept = 0;
    let changed = 0;
    for (const s of span) {
      if (isChange(s)) changed += Math.max(countWords(s.old), countWords(s.new));
      else kept += countWords(s.text);
    }
    const rewritten = span.filter(isChange).length >= 3 && kept * 2 < changed;
    const output = rewritten
      ? [...sentence.slice(0, first), collapse(span), ...sentence.slice(last + 1)]
      : sentence;
    output.forEach(s => appendSegment(result, s));
    sentence = [];
  };
  for (const s of segments) {
    if (s.type === 'change') {
      sentence.push(s);
      continue;
    }
    s.text.split(SENTENCE_END).forEach((text, i) => {
      if (i > 0) flush();
      sentence.push({ type: 'equal', text });
    });
  }
  flush();
  return result;
}

/**
 * Compares two texts by word.
 * @returns {Array<{type: 'equal', text: string} | {type: 'change', old: string, new: string}>}
 */
function diffWords(oldText, newText) {
  if (oldText === newText) return oldText ? [{ type: 'equal', text: oldText }] : [];
  const parts = diffArrays(oldText.match(TOKEN) || [], newText.match(TOKEN) || [], {
    timeout: DIFF_TIMEOUT_MS,
  });
  if (!parts) return [{ type: 'change', old: oldText, new: newText }];
  const segments = [];
  for (const part of parts) {
    const text = part.value.join('');
    if (part.added) appendSegment(segments, { type: 'change', old: '', new: text });
    else if (part.removed) appendSegment(segments, { type: 'change', old: text, new: '' });
    else appendSegment(segments, { type: 'equal', text });
  }
  return collapseRewrittenSentences(joinPhrases(segments));
}

/** Tells whether the newline between two lines is only a wrap inside a paragraph. */
function isSoftWrap(line, next) {
  return line.trim() !== '' && !/(?: {2}|\\)$/.test(line)
    && !/^\s*(?:#{1,6}\s|\|)/.test(line) && !STRUCTURAL_LINE.test(next);
}

function hasSoftWrap(text) {
  const lines = text.split('\n');
  return lines.some((line, i) => i > 0 && isSoftWrap(lines[i - 1], line));
}

/**
 * Adapts pasted text to the layout of the text it replaces. The surrounding
 * whitespace of the old text is kept, and lines that a terminal wrapped are
 * joined when the old text has one line per paragraph.
 */
function matchLayout(oldText, pasted) {
  let text = pasted.replace(/\r\n?/g, '\n').trim();
  if (!hasSoftWrap(oldText) && !/^\s*(?:```|~~~)/m.test(text)) {
    text = text.split('\n').reduce((joined, next) => {
      const line = joined.slice(joined.lastIndexOf('\n') + 1);
      return isSoftWrap(line, next)
        ? `${joined.trimEnd()} ${next.trimStart()}`
        : `${joined}\n${next}`;
    });
  }
  return oldText.match(/^\s*/)[0] + text + (oldText.trim() ? oldText.match(/\s*$/)[0] : '');
}

module.exports = { diffWords, matchLayout };
