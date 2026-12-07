// Reads a collection CSV into rows ready to save. Client-safe: the import page runs it for the
// preview and the server runs it again on the same text, so what's previewed is what's imported.
//
// Column names are matched loosely ("Item ID", "item_no", "Set Number" all work), so files from
// this app's own export, spreadsheets and most other trackers can be imported without editing.

import { normalizeItemNo, ITEM_TYPES, type AppItemType } from './itemTypes'
import { CONDITION_TAGS, normalizeTags } from './conditionTags'

export const MAX_IMPORT_ROWS = 500
export const MAX_IMPORT_BYTES = 1_000_000

export type Field = 'itemNo' | 'itemType' | 'condition' | 'quantity' | 'purchasePrice' | 'purchaseDate' | 'conditionTags' | 'notes'

export const FIELD_LABELS: Record<Field, string> = {
  itemNo: 'Item ID',
  itemType: 'Type',
  condition: 'Condition',
  quantity: 'Quantity',
  purchasePrice: 'Price paid (each)',
  purchaseDate: 'Purchase date',
  conditionTags: 'Condition tags',
  notes: 'Notes',
}

// Header names for each field, compared after lower-casing and dropping everything but letters and digits
const ALIASES: Record<Field, string[]> = {
  itemNo: ['itemid', 'itemno', 'itemnumber', 'id', 'no', 'number', 'setnumber', 'setno', 'setid', 'minifigid', 'minifignumber', 'minifigno', 'figid', 'bricklinkid', 'blid', 'blitemno', 'partno', 'partnumber', 'catalogid'],
  itemType: ['type', 'itemtype', 'kind', 'category'],
  condition: ['condition', 'conditionwanted', 'cond', 'neworused', 'newused', 'state'],
  quantity: ['quantity', 'qty', 'count', 'owned', 'amount', 'numberowned'],
  purchasePrice: ['pricepaideach', 'pricepaid', 'purchaseprice', 'paid', 'price', 'cost', 'unitprice', 'unitcost', 'costeach'],
  purchaseDate: ['purchasedate', 'datepurchased', 'dateacquired', 'acquired', 'bought', 'datebought', 'purchased'],
  conditionTags: ['conditiontags', 'tags', 'conditiondetails'],
  notes: ['notes', 'note', 'comments', 'comment', 'remarks'],
}

export interface ImportDefaults {
  /** Type for rows whose file has no type column (or an unrecognised value); 'AUTO' guesses from the ID */
  itemType: AppItemType | 'AUTO'
  condition: 'N' | 'U'
}

export interface ImportRow {
  line: number // line in the file, for messages
  itemNo: string
  itemType: AppItemType
  condition: 'N' | 'U'
  quantity: number
  purchasePrice: number | null
  purchaseDate: string | null // YYYY-MM-DD
  conditionTags: string[]
  notes: string | null
}

export interface ImportProblem {
  line: number
  message: string
}

export interface ParsedImport {
  rows: ImportRow[]
  problems: ImportProblem[]
  /** Which file column feeds each field */
  columns: Partial<Record<Field, string>>
  /** File columns that aren't imported */
  ignored: string[]
  /** Set when the file can't be imported at all */
  fatal?: string
}

/** RFC 4180-style CSV: quoted fields, doubled quotes, commas/newlines inside quotes. Also reads tab- or semicolon-separated files. */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '')
  const firstLine = text.slice(0, text.search(/\r?\n|$/))
  const counts = [',', '\t', ';'].map((d) => [d, firstLine.split(d).length] as const)
  const delim = counts.reduce((best, c) => (c[1] > best[1] ? c : best))[0]

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') quoted = false
      else field += ch
    } else if (ch === '"' && field === '') quoted = true
    else if (ch === delim) { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += ch
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

const TYPE_WORDS: Record<string, AppItemType> = {
  minifig: 'MINIFIG', minifigs: 'MINIFIG', minifigure: 'MINIFIG', minifigures: 'MINIFIG', fig: 'MINIFIG', figure: 'MINIFIG', m: 'MINIFIG',
  set: 'SET', sets: 'SET', s: 'SET',
  bigfig: 'BIGFIG', bigfigs: 'BIGFIG', bigfigure: 'BIGFIG',
  item: 'ITEM', items: 'ITEM', part: 'ITEM', parts: 'ITEM', p: 'ITEM', gear: 'ITEM', g: 'ITEM', book: 'ITEM', b: 'ITEM', other: 'ITEM',
}
for (const t of ITEM_TYPES) TYPE_WORDS[key(t.value)] = t.value

/** Best guess when the file doesn't say: "75192-1" is a set, "sw0038" a minifig, anything else a BrickLink item */
export function guessType(itemNo: string): AppItemType {
  const no = itemNo.trim()
  if (/^\d+-\d+$/.test(no)) return 'SET'
  if (/^[a-z]{2,}\d/i.test(no)) return 'MINIFIG'
  return 'ITEM'
}

const CONDITION_WORDS: Record<string, 'N' | 'U'> = {
  n: 'N', new: 'N', sealed: 'N', misb: 'N', nisb: 'N', nib: 'N', mib: 'N', newsealed: 'N',
  u: 'U', used: 'U', opened: 'U', open: 'U', built: 'U', complete: 'U', incomplete: 'U', usedopened: 'U',
}

const TAG_BY_NAME = new Map(CONDITION_TAGS.flatMap((t) => [[key(t.key), t.key], [key(t.label), t.key]]))

function parsePrice(s: string): number | null | 'bad' {
  const cleaned = s.replace(/[$€£\s]/g, '').replace(/,(?=\d{3}\b)/g, '')
  if (!cleaned) return null
  const n = Number(cleaned)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 'bad'
}

function parseDate(s: string): string | null | 'bad' {
  const t = s.trim()
  if (!t) return null
  let y: number, m: number, d: number
  let match
  if ((match = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [y, m, d] = [+match[1], +match[2], +match[3]]
  else if ((match = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) {
    // US order (M/D/Y), matching how the app shows dates
    ;[m, d, y] = [+match[1], +match[2], +match[3]]
    if (y < 100) y += 2000
  } else return 'bad'
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || y < 1949 || date.getTime() > Date.now() + 86400000) return 'bad'
  return date.toISOString().slice(0, 10)
}

export function parseImport(text: string, defaults: ImportDefaults): ParsedImport {
  const empty = { rows: [], problems: [], columns: {}, ignored: [] }
  if (text.length > MAX_IMPORT_BYTES) return { ...empty, fatal: 'That file is too large (1 MB max). Split it into smaller files.' }

  const table = parseCsv(text)
  const headerIndex = table.findIndex((r) => r.some((c) => c.trim()))
  if (headerIndex === -1) return { ...empty, fatal: 'The file is empty.' }
  const header = table[headerIndex].map((h) => h.trim())

  // First matching column wins for each field, trying aliases in priority order
  const columns: Partial<Record<Field, string>> = {}
  const index: Partial<Record<Field, number>> = {}
  const headerKeys = header.map(key)
  for (const field of Object.keys(ALIASES) as Field[]) {
    for (const alias of ALIASES[field]) {
      const i = headerKeys.findIndex((h, j) => h === alias && !Object.values(index).includes(j))
      if (i !== -1) { index[field] = i; columns[field] = header[i]; break }
    }
  }
  const ignored = header.filter((h, i) => h && !Object.values(index).includes(i))
  if (index.itemNo === undefined) {
    return { ...empty, columns, ignored, fatal: 'No item ID column found. Name the column with the BrickLink IDs "Item ID".' }
  }

  // An ID column named for sets or minifigs ("Set number", "Minifig ID") says what its rows are
  const idHeader = headerKeys[index.itemNo]
  const columnType: AppItemType | null = idHeader.startsWith('set') ? 'SET' : /^(minifig|fig)/.test(idHeader) ? 'MINIFIG' : null

  const rows: ImportRow[] = []
  const problems: ImportProblem[] = []
  for (let r = headerIndex + 1; r < table.length; r++) {
    const cells = table[r]
    if (!cells.some((c) => c.trim())) continue
    const line = r + 1
    const get = (f: Field) => (index[f] === undefined ? '' : (cells[index[f]!] ?? '').trim())
    const bad = (message: string) => problems.push({ line, message })

    const rawNo = get('itemNo')
    if (!rawNo) { bad('No item ID'); continue }
    if (!/^[\w.-]{1,40}$/.test(rawNo)) { bad(`"${rawNo}" doesn't look like a BrickLink ID`); continue }

    const rawType = get('itemType')
    let itemType: AppItemType
    if (rawType && TYPE_WORDS[key(rawType)]) itemType = TYPE_WORDS[key(rawType)]
    else if (defaults.itemType !== 'AUTO') itemType = defaults.itemType
    else itemType = columnType ?? guessType(rawNo)

    const rawCondition = get('condition')
    const condition = rawCondition ? CONDITION_WORDS[key(rawCondition)] : defaults.condition
    if (!condition) { bad(`Condition "${rawCondition}" isn't New or Used`); continue }

    const rawQty = get('quantity')
    const quantity = rawQty ? Number(rawQty.replace(/,/g, '')) : 1
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) { bad(`Quantity "${rawQty}" isn't a whole number from 1 to 10,000`); continue }

    const price = parsePrice(get('purchasePrice'))
    if (price === 'bad') { bad(`Price "${get('purchasePrice')}" isn't a number`); continue }

    const date = parseDate(get('purchaseDate'))
    if (date === 'bad') { bad(`Date "${get('purchaseDate')}" isn't a date (use YYYY-MM-DD or M/D/YYYY)`); continue }

    const tagNames = get('conditionTags').split(/[;,|]/).map((t) => t.trim()).filter(Boolean)
    const conditionTags = normalizeTags(tagNames.map((t) => TAG_BY_NAME.get(key(t))))

    rows.push({
      line,
      itemNo: normalizeItemNo(itemType, rawNo),
      itemType,
      condition,
      quantity,
      purchasePrice: price,
      purchaseDate: date,
      conditionTags,
      notes: get('notes').slice(0, 2000) || null,
    })
  }

  if (rows.length > MAX_IMPORT_ROWS) {
    return { rows: [], problems, columns, ignored, fatal: `That file has ${rows.length} items; the limit is ${MAX_IMPORT_ROWS} per import. Split it into smaller files.` }
  }
  if (rows.length === 0 && problems.length === 0) return { ...empty, columns, ignored, fatal: 'The file has a header row but no items.' }
  return { rows, problems, columns, ignored }
}
