/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * Special search syntax shared by the Market and Product selector modals.
 * A query uses exactly one operator form (operators are not composable);
 * double quotes are the only escape mechanism — inside "..." every
 * character is literal. Matching is case-insensitive.
 *
 *   "phrase"       literal substring, operators inside are plain characters
 *   -term          items NOT containing term
 *   !term / $term  items starting with term
 *   a | b          items containing a OR b (or both)
 *   a * b          items containing a, then anything, then b
 *   term           plain substring (default)
 */
export type ParsedSearch =
  | { kind: 'empty' }
  | { kind: 'plain' | 'phrase' | 'not' | 'startsWith'; term: string }
  | { kind: 'or'; terms: string[] }
  | { kind: 'wildcard'; segments: string[] };

export type MatchRange = [number, number];

export function parseSearchQuery(raw: string): ParsedSearch {
  const query = (raw ?? '').trim();
  if (!query) {
    return { kind: 'empty' };
  }
  if (query.length > 1 && query.startsWith('"') && query.endsWith('"')) {
    const term = query.slice(1, -1);
    return term ? { kind: 'phrase', term } : { kind: 'empty' };
  }
  if (query.startsWith('-')) {
    const term = query.slice(1).trim();
    return term ? { kind: 'not', term } : { kind: 'empty' };
  }
  if (query.startsWith('!') || query.startsWith('$')) {
    const term = query.slice(1).trim();
    return term ? { kind: 'startsWith', term } : { kind: 'empty' };
  }
  if (query.includes('|')) {
    const terms = query
      .split('|')
      .map(term => term.trim())
      .filter(Boolean);
    if (terms.length === 0) {
      return { kind: 'empty' };
    }
    return terms.length === 1
      ? { kind: 'plain', term: terms[0] }
      : { kind: 'or', terms };
  }
  if (query.includes('*')) {
    const segments = query
      .split('*')
      .map(segment => segment.trim())
      .filter(Boolean);
    if (segments.length === 0) {
      return { kind: 'empty' };
    }
    return segments.length === 1
      ? { kind: 'plain', term: segments[0] }
      : { kind: 'wildcard', segments };
  }
  return { kind: 'plain', term: query };
}

const findOccurrences = (
  titleLower: string,
  termLower: string,
): MatchRange[] => {
  const ranges: MatchRange[] = [];
  if (!termLower) {
    return ranges;
  }
  let index = titleLower.indexOf(termLower);
  while (index !== -1) {
    ranges.push([index, index + termLower.length]);
    index = titleLower.indexOf(termLower, index + termLower.length);
  }
  return ranges;
};

// Leftmost sequential match of wildcard segments; null when any segment
// cannot be found after the previous one.
const findWildcardRanges = (
  titleLower: string,
  segments: string[],
): MatchRange[] | null => {
  const ranges: MatchRange[] = [];
  let position = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const segmentLower = segments[i].toLowerCase();
    const index = titleLower.indexOf(segmentLower, position);
    if (index === -1) {
      return null;
    }
    ranges.push([index, index + segmentLower.length]);
    position = index + segmentLower.length;
  }
  return ranges;
};

const mergeRanges = (ranges: MatchRange[]): MatchRange[] => {
  if (ranges.length <= 1) {
    return ranges;
  }
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: MatchRange[] = [sorted[0]];
  sorted.slice(1).forEach(([start, end]) => {
    const last = merged[merged.length - 1];
    if (start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  });
  return merged;
};

export function matchesSearch(title: string, parsed: ParsedSearch): boolean {
  if (parsed.kind === 'empty') {
    return true;
  }
  const titleLower = (title ?? '').toLowerCase();
  switch (parsed.kind) {
    case 'plain':
    case 'phrase':
      return titleLower.includes(parsed.term.toLowerCase());
    case 'not':
      return !titleLower.includes(parsed.term.toLowerCase());
    case 'startsWith':
      return titleLower.startsWith(parsed.term.toLowerCase());
    case 'or':
      return parsed.terms.some(term => titleLower.includes(term.toLowerCase()));
    case 'wildcard':
      return findWildcardRanges(titleLower, parsed.segments) !== null;
    default:
      return true;
  }
}

// Ranges to highlight; negation and non-matching titles produce none.
export function getMatchRanges(
  title: string,
  parsed: ParsedSearch,
): MatchRange[] {
  const titleLower = (title ?? '').toLowerCase();
  switch (parsed.kind) {
    case 'plain':
    case 'phrase':
      return findOccurrences(titleLower, parsed.term.toLowerCase());
    case 'startsWith': {
      const termLower = parsed.term.toLowerCase();
      return titleLower.startsWith(termLower) ? [[0, termLower.length]] : [];
    }
    case 'or':
      return mergeRanges(
        parsed.terms.flatMap(term =>
          findOccurrences(titleLower, term.toLowerCase()),
        ),
      );
    case 'wildcard':
      return findWildcardRanges(titleLower, parsed.segments) ?? [];
    default:
      return [];
  }
}

export interface TextMatchPart {
  text: string;
  matched: boolean;
}

export function splitTextByMatches(
  title: string,
  parsed: ParsedSearch,
): TextMatchPart[] {
  const text = title ?? '';
  const ranges = getMatchRanges(text, parsed);
  if (ranges.length === 0) {
    return [{ text, matched: false }];
  }
  const parts: TextMatchPart[] = [];
  let position = 0;
  ranges.forEach(([start, end]) => {
    if (start > position) {
      parts.push({ text: text.slice(position, start), matched: false });
    }
    parts.push({ text: text.slice(start, end), matched: true });
    position = end;
  });
  if (position < text.length) {
    parts.push({ text: text.slice(position), matched: false });
  }
  return parts;
}
