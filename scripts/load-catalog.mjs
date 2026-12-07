// Load BrickLink catalog download files into the CatalogItem table, which powers search by name.
//
// 1. Sign in at https://www.bricklink.com/catalogDownload.asp and download "Minifigures" and "Sets"
//    (Items, tab-delimited or XML; include item number, name, category and year).
// 2. Run against the database you want to fill (re-running updates names; nothing is deleted):
//      node --env-file=.env.local scripts/load-catalog.mjs ~/Downloads/Minifigures.txt ~/Downloads/Sets.txt
//    Use --env-file=.env for production, or no env file for the local PGlite database.
//    Add --dry-run to only show what would be loaded.
//
// Each file's item type comes from --type=MINIFIG|SET|PART|GEAR|BOOK, else the XML's ITEMTYPE,
// else its file name ("Minifigures.txt" -> MINIFIG).

import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const forcedType = args.find((a) => a.startsWith('--type='))?.slice(7).toUpperCase()
const files = args.filter((a) => !a.startsWith('--'))
if (!files.length) {
  console.error('Usage: node scripts/load-catalog.mjs [--type=MINIFIG] [--dry-run] <file> [file...]')
  process.exit(1)
}

const TYPES = ['MINIFIG', 'SET', 'PART', 'GEAR', 'BOOK']
const TYPE_LETTERS = { M: 'MINIFIG', S: 'SET', P: 'PART', G: 'GEAR', B: 'BOOK' }

function typeFromName(file) {
  const n = basename(file).toLowerCase()
  if (n.includes('minifig')) return 'MINIFIG'
  if (n.includes('set')) return 'SET'
  if (n.includes('part')) return 'PART'
  if (n.includes('gear')) return 'GEAR'
  if (n.includes('book')) return 'BOOK'
  return null
}

function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .trim()
}

function readText(file) {
  const buf = readFileSync(file)
  const utf8 = buf.toString('utf8')
  // Older BrickLink exports are Windows-1252; fall back when UTF-8 decoding hits invalid bytes
  return utf8.includes('�') ? buf.toString('latin1') : utf8
}

const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const year = (s) => (/^\d{4}$/.test(s?.trim() ?? '') ? +s.trim() : null)

function parseXml(text, fileType) {
  const items = []
  for (const [, block] of text.matchAll(/<ITEM>([\s\S]*?)<\/ITEM>/gi)) {
    const tag = (...names) => {
      for (const n of names) {
        const m = block.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`, 'i'))
        if (m) return decode(m[1])
      }
      return ''
    }
    const type = forcedType ?? TYPE_LETTERS[tag('ITEMTYPE').toUpperCase()] ?? fileType
    items.push({ type, itemNo: tag('ITEMID', 'ITEMNO', 'NUMBER'), name: tag('ITEMNAME', 'NAME'), categoryName: tag('CATEGORYNAME') || null, year: year(tag('ITEMYEAR', 'YEAR', 'YEARRELEASED')) })
  }
  return items
}

function parseTab(text, fileType, file) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const header = lines[0].split('\t').map(key)
  const col = (...names) => header.findIndex((h) => names.includes(h))
  const iNo = col('number', 'itemno', 'itemnumber', 'itemid', 'no')
  const iName = col('name', 'itemname', 'description')
  const iCat = col('categoryname', 'category')
  const iYear = col('yearreleased', 'year', 'itemyear')
  if (iNo === -1 || iName === -1) {
    throw new Error(`${file}: first line should be column names including the item number and name; got: ${lines[0].slice(0, 120)}`)
  }
  return lines.slice(1).filter((l) => l.trim()).map((l) => {
    const c = l.split('\t')
    return { type: fileType, itemNo: c[iNo] ?? '', name: decode(c[iName] ?? ''), categoryName: iCat === -1 ? null : decode(c[iCat] ?? '') || null, year: iYear === -1 ? null : year(c[iYear]) }
  })
}

const all = new Map()
for (const file of files) {
  const text = readText(file)
  const fileType = forcedType ?? typeFromName(file)
  const isXml = /^\s*(<\?xml|<CATALOG|<INVENTORY|<ITEM)/i.test(text)
  if (!isXml && !fileType) throw new Error(`${file}: can't tell the item type; pass --type=MINIFIG (or SET, PART, GEAR, BOOK)`)
  const items = isXml ? parseXml(text, fileType) : parseTab(text, fileType, file)
  let kept = 0
  for (const it of items) {
    it.itemNo = it.itemNo.trim().toUpperCase()
    if (!it.itemNo || !it.name || !TYPES.includes(it.type)) continue
    all.set(`${it.type}|${it.itemNo}`, it)
    kept++
  }
  console.log(`${basename(file)}: ${kept} items (${items.length - kept} skipped)`)
}

const rows = [...all.values()]
if (dryRun) {
  console.log(rows.slice(0, 5))
  console.log(`${rows.length} items would be loaded`)
  process.exit(0)
}

let db
if (process.env.DATABASE_URL) {
  const pg = await import('pg')
  db = new pg.default.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  console.log(`Loading into ${new URL(process.env.DATABASE_URL).host}`)
} else {
  const { PGlite } = await import('@electric-sql/pglite')
  const { pg_trgm } = await import('@electric-sql/pglite/contrib/pg_trgm')
  db = new PGlite('./local.db', { extensions: { pg_trgm } })
  console.log('Loading into the local PGlite database')
}

const BATCH = 1000
for (let i = 0; i < rows.length; i += BATCH) {
  const batch = rows.slice(i, i + BATCH)
  const values = batch.map((_, j) => `($${j * 5 + 1}, $${j * 5 + 2}, $${j * 5 + 3}, $${j * 5 + 4}, $${j * 5 + 5}, now())`).join(', ')
  await db.query(
    `INSERT INTO "CatalogItem" ("bricklinkType", "itemNo", "name", "categoryName", "year", "updatedAt") VALUES ${values}
     ON CONFLICT ("bricklinkType", "itemNo") DO UPDATE SET "name" = EXCLUDED."name", "categoryName" = EXCLUDED."categoryName", "year" = EXCLUDED."year", "updatedAt" = now()`,
    batch.flatMap((r) => [r.type, r.itemNo, r.name, r.categoryName, r.year])
  )
  process.stdout.write(`\r${Math.min(i + BATCH, rows.length)} / ${rows.length}`)
}
console.log('\nDone.')
await (db.end?.() ?? db.close())
