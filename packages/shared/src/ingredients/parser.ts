export interface ParsedIngredientItem {
  position: number;
  rawText: string;
  name: string;
  percentage: number | null;
  subIngredients: ParsedIngredientItem[];
  eNumbers: string[];
  insNumbers: string[];
}

export interface ParsedIngredientList {
  items: ParsedIngredientItem[];
  contains: string[];
  mayContain: string[];
  rawInput: string;
}

const E_NUMBER_REGEX = /\bE\s*[-–]?\s*(\d{3,4}[a-z]?)\b/gi;
const INS_NUMBER_REGEX = /\bINS\s*[-–]?\s*(\d{3,4}[a-z]?)\b/gi;
const ADDITIVE_PAREN_CODES_REGEX =
  /\b(?:acidity\s+regulators?|emulsifi?ers?|colours?|colors?|preservatives?|stabilis?ers?|flavo?ur\s+enhancers?|antioxidants?|thickeners?|humectants?|sweeteners?|raising\s+agents?|anti[\s-]?caking\s+agents?|firming\s+agents?|glazing\s+agents?|sequestrants?|foaming\s+agents?|gelling\s+agents?)\s*\(\s*([0-9a-z,\s/&and]+)\s*\)/gi;
const PERCENT_REGEX = /\(?\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s*\)?/;

/**
 * Unwraps unmatched "(" characters (common in crowdsourced Open Food Facts typos like
 * "Cereal Products(61%)(Rice Meal(42%),Corn Meal(19%),Edible oil(...)") so the whole
 * ingredient statement doesn't collapse into a single unreadable item.
 */
function repairUnbalancedParens(input: string): string {
  const stack: number[] = [];
  const chars = input.split('');
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === '(') {
      stack.push(i);
    } else if (chars[i] === ')') {
      if (stack.length > 0) {
        stack.pop();
      } else {
        chars[i] = ' ';
      }
    }
  }
  // Replace remaining unclosed "(" with ", " so nested items become cleanly readable
  for (const idx of stack) {
    chars[idx] = ',';
  }
  return chars.join('').replace(/\s*,\s*,+/g, ', ').replace(/\s+/g, ' ').trim();
}

/**
 * Splits a string on top-level commas/semicolons while respecting nested parentheses/brackets.
 */
function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(' || ch === '[') {
      depth++;
      current += ch;
    } else if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if ((ch === ',' || ch === ';') && depth === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }

  const last = current.trim();
  if (last) parts.push(last);
  return parts;
}

function extractCodes(text: string): { eNumbers: string[]; insNumbers: string[] } {
  const eSet = new Set<string>();
  const insSet = new Set<string>();

  for (const match of text.matchAll(E_NUMBER_REGEX)) {
    if (match[1]) eSet.add(`E${match[1].toLowerCase()}`);
  }
  for (const match of text.matchAll(INS_NUMBER_REGEX)) {
    if (match[1]) insSet.add(`INS ${match[1].toLowerCase()}`);
  }
  // Indian labels frequently write "Acidity Regulators (330, 296, 334)" or "Flavour Enhancers (627&631)"
  for (const match of text.matchAll(ADDITIVE_PAREN_CODES_REGEX)) {
    const inner = match[1];
    if (!inner) continue;
    for (const codeMatch of inner.matchAll(/\b([1-9]\d{2,3}[a-z]?)\b/gi)) {
      if (codeMatch[1]) insSet.add(`INS ${codeMatch[1].toLowerCase()}`);
    }
  }

  return {
    eNumbers: Array.from(eSet),
    insNumbers: Array.from(insSet),
  };
}

function extractPercentage(text: string): { cleaned: string; percentage: number | null } {
  const match = text.match(PERCENT_REGEX);
  if (!match || !match[1]) return { cleaned: text, percentage: null };
  const numeric = Number.parseFloat(match[1].replace(',', '.'));
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
    return { cleaned: text, percentage: null };
  }
  const cleaned = text.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
  return { cleaned, percentage: numeric };
}

function extractParenthetical(text: string): { head: string; inner: string | null } {
  const openIdx = text.indexOf('(');
  if (openIdx === -1) return { head: text, inner: null };

  let depth = 0;
  let closeIdx = -1;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') {
      depth--;
      if (depth === 0) {
        closeIdx = i;
        break;
      }
    }
  }
  if (closeIdx === -1) {
    return { head: text, inner: null };
  }

  const head = (text.slice(0, openIdx) + ' ' + text.slice(closeIdx + 1))
    .replace(/\s+/g, ' ')
    .trim();
  const inner = text.slice(openIdx + 1, closeIdx).trim();
  return { head, inner };
}

function parseListRecursive(rawList: string): ParsedIngredientItem[] {
  const tokens = splitTopLevel(rawList);
  const items: ParsedIngredientItem[] = [];

  for (const token of tokens) {
    const cleanedToken = token.replace(/\.+$/, '').trim();
    if (!cleanedToken) continue;

    const { eNumbers, insNumbers } = extractCodes(cleanedToken);
    const { head, inner } = extractParenthetical(cleanedToken);

    // Check if parenthetical is purely a percentage or additive code (including bare Indian INS codes like "(330)")
    const innerIsPercentOnly = inner !== null && /^\d{1,3}(?:[.,]\d{1,2})?\s*%$/.test(inner.trim());
    const innerIsBareInsCode = inner !== null && /^[1-9]\d{2,3}[a-z]?$/i.test(inner.trim());
    const innerIsCodeOnly =
      inner !== null &&
      (/^(?:E|INS)\s*[-–]?\s*\d{3,4}[a-z]?$/i.test(inner.trim()) || innerIsBareInsCode);

    if (innerIsBareInsCode && inner) {
      const code = `INS ${inner.trim().toLowerCase()}`;
      if (!insNumbers.includes(code)) insNumbers.push(code);
    }

    let nameSource = head;
    let percentage: number | null = null;
    let subIngredients: ParsedIngredientItem[] = [];

    if (innerIsPercentOnly && inner) {
      const pct = extractPercentage(`(${inner})`);
      percentage = pct.percentage;
    } else if (inner && !innerIsCodeOnly) {
      const pctInHead = extractPercentage(head);
      if (pctInHead.percentage !== null) {
        percentage = pctInHead.percentage;
        nameSource = pctInHead.cleaned;
      }
      subIngredients = parseListRecursive(inner);
    } else {
      const pctInHead = extractPercentage(cleanedToken);
      if (pctInHead.percentage !== null) {
        percentage = pctInHead.percentage;
        nameSource = pctInHead.cleaned;
      }
      if (innerIsCodeOnly && inner) {
        nameSource = `${head} (${inner})`.replace(/\s+/g, ' ').trim();
      }
    }

    const name = nameSource.replace(/^[-•*\d.)\s]+/, '').trim();
    if (!name && subIngredients.length === 0) continue;

    items.push({
      position: items.length + 1,
      rawText: cleanedToken,
      name: name || cleanedToken,
      percentage,
      subIngredients,
      eNumbers,
      insNumbers,
    });
  }

  return items;
}

/**
 * Parses an ingredient statement into an ordered tree respecting commas, nested parentheses,
 * percentages, and "Contains:" / "May contain:" allergen clauses.
 */
export function parseIngredientList(rawInput: string): ParsedIngredientList {
  let working = rawInput
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^(?:ingredients?|composition|सामग्री|উপাদান)\s*[:\-–]?\s*/i, '')
    .trim();

  const contains: string[] = [];
  const mayContain: string[] = [];

  // Extract "May contain ..." clause
  const mayContainMatch = working.match(
    /(?:may\s+contain(?:\s+traces\s+of)?|processed\s+in\s+a\s+facility\s+that\s+(?:also\s+)?(?:handles|processes))\s*[:\-–]?\s*([^.;]+)/i
  );
  if (mayContainMatch && mayContainMatch[1]) {
    for (const part of mayContainMatch[1].split(/,|;|\band\b/i)) {
      const v = part.replace(/\.+$/, '').trim();
      if (v) mayContain.push(v);
    }
    working = working.replace(mayContainMatch[0], ' ').trim();
  }

  // Extract "Contains ..." allergen declaration
  const containsMatch = working.match(
    /(?:allergen\s+(?:advice|information|info)\s*[:\-–]?\s*)?(?:contains)\s*[:\-–]\s*([^.;]+)/i
  );
  if (containsMatch && containsMatch[1]) {
    for (const part of containsMatch[1].split(/,|;|\band\b/i)) {
      const v = part.replace(/\.+$/, '').trim();
      if (v) contains.push(v);
    }
    working = working.replace(containsMatch[0], ' ').trim();
  }

  // Strip common Indian pack footnote explanations glued to the end of ingredient lists
  working = working
    .replace(/\*\s*as\s+flavo?uring\s+agent\.?/gi, ' ')
    .replace(/~+\s*contains\s+[^.;]+\.?/gi, ' ')
    .replace(/allergen\s+(?:advice|information|info)\s*[:\-–]?\s*[^.;]*\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Repair unbalanced parentheses (common in crowdsourced OFF records)
  working = repairUnbalancedParens(working);

  const items = parseListRecursive(working);

  return {
    items,
    contains,
    mayContain,
    rawInput,
  };
}

/**
 * Flattens a parsed ingredient tree in reading order while keeping parent position info.
 */
export function flattenParsedIngredients(
  items: ParsedIngredientItem[]
): Array<ParsedIngredientItem & { depth: number }> {
  const flat: Array<ParsedIngredientItem & { depth: number }> = [];
  const walk = (list: ParsedIngredientItem[], depth: number) => {
    for (const item of list) {
      flat.push({ ...item, depth });
      if (item.subIngredients.length > 0) {
        walk(item.subIngredients, depth + 1);
      }
    }
  };
  walk(items, 0);
  return flat;
}
