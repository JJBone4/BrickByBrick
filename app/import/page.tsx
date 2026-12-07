'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Upload, FileText, AlertTriangle, CheckCircle2, ArrowLeft } from 'lucide-react'
import { parseImport, FIELD_LABELS, MAX_IMPORT_ROWS, type Field, type ImportDefaults } from '@/lib/csvImport'
import { ITEM_TYPES, typeLabel } from '@/lib/itemTypes'

const PREVIEW_ROWS = 50
const LOOKUP_BATCH = 10

const TEMPLATE =
  'Item ID,Type,Condition,Quantity,Price paid (each),Purchase date,Condition tags,Notes\r\n' +
  'sw0038,Minifig,Used,1,12.50,2024-05-01,Print wear,\r\n' +
  '75192,Set,New,1,849.99,2023-11-24,Sealed,Gift\r\n'

function usd(n: number | null) {
  return n == null ? '—' : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-gray-900 border border-gray-800 rounded-xl p-6">
      <h2 className="text-lg font-semibold text-white mb-4">{title}</h2>
      {children}
    </section>
  )
}

interface ImportResult {
  created: number
  merged: number
  pieces: number
  skipped: number
  createdRows: { id: string; itemNo: string; itemType: string }[]
  items: { itemNo: string; itemType: string }[]
}

type Phase = 'choose' | 'importing' | 'lookup' | 'done'

export default function ImportPage() {
  const [fileName, setFileName] = useState('')
  const [text, setText] = useState('')
  const [defaults, setDefaults] = useState<ImportDefaults>({ itemType: 'AUTO', condition: 'U' })
  const [phase, setPhase] = useState<Phase>('choose')
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [progress, setProgress] = useState(0)
  const [notFound, setNotFound] = useState<string[]>([])
  const [paused, setPaused] = useState('')
  const [removed, setRemoved] = useState<number | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const parsed = useMemo(() => (text ? parseImport(text, defaults) : null), [text, defaults])
  const fileHasType = !!parsed?.columns.itemType
  const fileHasCondition = !!parsed?.columns.condition

  async function chooseFile(file: File | undefined) {
    setError('')
    if (!file) return
    setFileName(file.name)
    setText(await file.text())
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'collection-import-template.csv' })
    a.click()
    URL.revokeObjectURL(url)
  }

  async function runImport() {
    setPhase('importing')
    setError('')
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, defaults }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `Import failed (server error ${res.status})`)
      setResult(data)
      await lookUp(data.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed')
      setPhase('choose')
    }
  }

  // Names, pictures and prices, a few items at a time so progress shows
  async function lookUp(items: ImportResult['items']) {
    setPhase('lookup')
    setProgress(0)
    const missing: string[] = []
    for (let i = 0; i < items.length; i += LOOKUP_BATCH) {
      const res = await fetch('/api/import/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: items.slice(i, i + LOOKUP_BATCH) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setPaused(data.error || 'Looking up items stopped early. Prices will be filled in by the next refresh.')
        break
      }
      missing.push(...data.notFound)
      setNotFound([...missing])
      if (data.paused) {
        setPaused(data.paused)
        break
      }
      setProgress(Math.min(i + LOOKUP_BATCH, items.length))
    }
    setPhase('done')
  }

  async function removeNotFound() {
    if (!result) return
    const ids = result.createdRows.filter((r) => notFound.includes(`${r.itemNo}|${r.itemType}`)).map((r) => r.id)
    const res = await fetch('/api/import', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    })
    const data = await res.json().catch(() => ({}))
    setRemoved(res.ok ? data.deleted : 0)
  }

  function startOver() {
    setText('')
    setFileName('')
    setResult(null)
    setNotFound([])
    setPaused('')
    setRemoved(null)
    setError('')
    setPhase('choose')
    if (fileInput.current) fileInput.current.value = ''
  }

  const select = 'bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yellow-400 disabled:opacity-50'

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <Link href="/collection" className="inline-flex items-center gap-1 text-sm text-gray-400 hover:text-white">
          <ArrowLeft size={14} /> Collection
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-white">Import from CSV</h1>
        <p className="mt-1 text-sm text-gray-400">
          Add many items at once from a spreadsheet or another tracker. The only required column is the BrickLink item ID.
          Files exported from Settings can be imported as they are.
        </p>
      </div>

      {phase === 'choose' && (
        <>
          <Section title="1. Choose a file">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => fileInput.current?.click()}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-yellow-400 text-gray-900 text-sm font-semibold hover:bg-yellow-300 transition-colors"
              >
                <Upload size={16} /> Choose CSV file
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.tsv,.txt,text/csv"
                className="hidden"
                aria-label="CSV file"
                onChange={(e) => chooseFile(e.target.files?.[0])}
              />
              {fileName && (
                <span className="flex items-center gap-1.5 text-sm text-gray-300">
                  <FileText size={14} /> {fileName}
                </span>
              )}
              <button onClick={downloadTemplate} className="text-sm text-yellow-400 hover:text-yellow-300 underline-offset-2 hover:underline">
                Download a template
              </button>
            </div>
            <p className="mt-4 text-xs text-gray-500">
              Recognized columns: {Object.values(FIELD_LABELS).join(', ')}. Column names don&apos;t have to match exactly
              (&quot;Qty&quot;, &quot;Set number&quot; and &quot;Cost&quot; work too). Up to {MAX_IMPORT_ROWS} items per file.
              Bare set numbers like 75192 are read as 75192-1.
            </p>
          </Section>

          {parsed && (
            <Section title="2. Check the preview">
              {parsed.fatal ? (
                <p className="flex items-start gap-2 text-sm text-red-400">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {parsed.fatal}
                </p>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap gap-4">
                    <label className="text-xs font-medium text-gray-400">
                      <span className="block mb-1">Type {fileHasType ? 'for rows without one' : '(the file has no type column)'}</span>
                      <select
                        value={defaults.itemType}
                        onChange={(e) => setDefaults((d) => ({ ...d, itemType: e.target.value as ImportDefaults['itemType'] }))}
                        className={select}
                      >
                        <option value="AUTO">Detect from the ID</option>
                        {ITEM_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-gray-400">
                      <span className="block mb-1">Condition {fileHasCondition ? 'for rows without one' : '(the file has no condition column)'}</span>
                      <select
                        value={defaults.condition}
                        onChange={(e) => setDefaults((d) => ({ ...d, condition: e.target.value as 'N' | 'U' }))}
                        className={select}
                      >
                        <option value="U">Used</option>
                        <option value="N">New</option>
                      </select>
                    </label>
                  </div>

                  <div className="text-xs text-gray-400 space-y-1">
                    <p>
                      Reading:{' '}
                      {(Object.entries(parsed.columns) as [Field, string][]).map(([f, col], i) => (
                        <span key={f}>
                          {i > 0 && ', '}
                          <span className="text-gray-200">{FIELD_LABELS[f]}</span>
                          {col.toLowerCase() !== FIELD_LABELS[f].toLowerCase() && <> from &quot;{col}&quot;</>}
                        </span>
                      ))}
                    </p>
                    {parsed.ignored.length > 0 && <p>Not imported: {parsed.ignored.map((c) => `"${c}"`).join(', ')}</p>}
                  </div>

                  {parsed.problems.length > 0 && (
                    <div className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-sm text-amber-200">
                      <p className="flex items-center gap-2 font-medium">
                        <AlertTriangle size={14} /> {parsed.problems.length} {parsed.problems.length === 1 ? 'row' : 'rows'} will be skipped
                      </p>
                      <ul className="mt-2 space-y-0.5 text-xs text-amber-200/80 max-h-32 overflow-auto">
                        {parsed.problems.map((p) => (
                          <li key={p.line}>Line {p.line}: {p.message}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {parsed.rows.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-gray-800">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-800/60 text-xs text-gray-400">
                          <tr>
                            {['Line', 'Item ID', 'Type', 'Condition', 'Qty', 'Paid (each)', 'Purchased', 'Tags'].map((h) => (
                              <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-800 text-gray-200">
                          {parsed.rows.slice(0, PREVIEW_ROWS).map((r) => (
                            <tr key={r.line}>
                              <td className="px-3 py-1.5 text-gray-500">{r.line}</td>
                              <td className="px-3 py-1.5 font-mono">{r.itemNo}</td>
                              <td className="px-3 py-1.5">{typeLabel(r.itemType)}</td>
                              <td className="px-3 py-1.5">{r.condition === 'N' ? 'New' : 'Used'}</td>
                              <td className="px-3 py-1.5">{r.quantity}</td>
                              <td className="px-3 py-1.5">{usd(r.purchasePrice)}</td>
                              <td className="px-3 py-1.5">{r.purchaseDate ?? '—'}</td>
                              <td className="px-3 py-1.5 text-gray-400">{r.conditionTags.length || ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {parsed.rows.length > PREVIEW_ROWS && (
                        <p className="px-3 py-2 text-xs text-gray-500 border-t border-gray-800">
                          …and {parsed.rows.length - PREVIEW_ROWS} more
                        </p>
                      )}
                    </div>
                  )}

                  {error && <p className="text-sm text-red-400">{error}</p>}

                  <button
                    onClick={runImport}
                    disabled={parsed.rows.length === 0}
                    className="px-4 py-2 rounded-lg bg-yellow-400 text-gray-900 text-sm font-semibold hover:bg-yellow-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Import {parsed.rows.length} {parsed.rows.length === 1 ? 'row' : 'rows'}
                  </button>
                  <p className="text-xs text-gray-500">
                    Rows that match an item you already have (same ID, condition, price paid, date and tags) add to its quantity.
                  </p>
                </div>
              )}
            </Section>
          )}
        </>
      )}

      {phase === 'importing' && (
        <Section title="Importing…">
          <p className="text-sm text-gray-400">Saving your items.</p>
        </Section>
      )}

      {(phase === 'lookup' || phase === 'done') && result && (
        <Section title={phase === 'lookup' ? 'Looking up items on BrickLink…' : 'Import finished'}>
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm text-gray-200">
              <CheckCircle2 size={16} className="text-green-400" />
              Imported {result.pieces} {result.pieces === 1 ? 'piece' : 'pieces'}: {result.created} new{' '}
              {result.created === 1 ? 'row' : 'rows'}
              {result.merged > 0 && <>, {result.merged} added to existing rows</>}
              {result.skipped > 0 && <> ({result.skipped} skipped)</>}.
            </p>

            <div>
              <div className="flex justify-between text-xs text-gray-400 mb-1">
                <span>Names, pictures and prices</span>
                <span>{progress} / {result.items.length}</span>
              </div>
              <div className="h-2 rounded-full bg-gray-800 overflow-hidden">
                <div
                  className="h-full bg-yellow-400 transition-all"
                  style={{ width: `${result.items.length ? (progress / result.items.length) * 100 : 100}%` }}
                />
              </div>
            </div>

            {paused && (
              <p className="flex items-start gap-2 text-sm text-amber-300">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {paused}
              </p>
            )}

            {notFound.length > 0 && (
              <div className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-sm text-amber-200">
                <p className="font-medium">BrickLink doesn&apos;t recognize {notFound.length} {notFound.length === 1 ? 'ID' : 'IDs'}:</p>
                <p className="mt-1 text-xs font-mono text-amber-200/80">
                  {notFound.map((k) => { const [no, type] = k.split('|'); return `${no} (${typeLabel(type)})` }).join(', ')}
                </p>
                <p className="mt-2 text-xs text-amber-200/80">Check the type and ID. You can remove them and import them again once fixed.</p>
                {phase === 'done' && removed === null && (
                  <button onClick={removeNotFound} className="mt-2 px-3 py-1.5 rounded-md border border-amber-700 text-xs text-amber-100 hover:bg-amber-900/40">
                    Remove these from my collection
                  </button>
                )}
                {removed !== null && <p className="mt-2 text-xs text-amber-100">Removed {removed} {removed === 1 ? 'row' : 'rows'}.</p>}
              </div>
            )}

            {phase === 'done' && (
              <div className="flex gap-3">
                <Link href="/collection" className="px-4 py-2 rounded-lg bg-yellow-400 text-gray-900 text-sm font-semibold hover:bg-yellow-300">
                  View collection
                </Link>
                <button onClick={startOver} className="px-4 py-2 rounded-lg border border-gray-700 text-sm text-gray-300 hover:text-white">
                  Import another file
                </button>
              </div>
            )}
          </div>
        </Section>
      )}
    </div>
  )
}
