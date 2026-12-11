'use client'

// Search box for picking a catalog item by name or ID. Names are searched in our own copy of the
// BrickLink catalog (/api/catalog/search), so typing never calls BrickLink.
//
//   const search = useItemSearch(itemType, text, pickedNo)
//   <ItemSearchInput search={search} value={text} onChange={setText} onPick={(m) => ...} />

import { useEffect, useRef, useState } from 'react'
import { formatItemName, decodeEntities, largeImageUrl } from '@/lib/formatName'
import { normalizeItemNo } from '@/lib/itemTypes'

export interface CatalogMatch {
  itemNo: string
  bricklinkType: string
  name: string
  year: number | null
}

export const SEARCH_PLACEHOLDER: Record<string, string> = {
  MINIFIG: 'e.g. Luke pilot or SW0038',
  BIGFIG: 'e.g. Rancor or SW0071',
  SET: 'e.g. Millennium Falcon or 75192',
  ITEM: 'Any BrickLink name or number',
}

/** IDs contain a digit and no spaces ("sw0038", "75192-1"); anything else is searched as a name */
export const looksLikeId = (text: string) => /\d/.test(text) && !/\s/.test(text.trim())

export interface ItemSearch {
  matches: CatalogMatch[]
  /** A search is waiting or running for the current text */
  searching: boolean
  /** Text the current matches are for */
  searchedFor: string
}

/** Matches for `text` (debounced). Skips searching when `text` is the ID the user already picked. */
export function useItemSearch(itemType: string, text: string, pickedNo: string): ItemSearch {
  const [matches, setMatches] = useState<CatalogMatch[]>([])
  const [searching, setSearching] = useState(false)
  const [searchedFor, setSearchedFor] = useState('')
  const seq = useRef(0)

  useEffect(() => {
    const q = text.trim()
    const mine = ++seq.current
    const skip = q.length < 2 || normalizeItemNo(itemType, q) === pickedNo
    const timer = setTimeout(async () => {
      if (skip) {
        setMatches([])
        setSearching(false)
        return
      }
      setSearching(true)
      try {
        const res = await fetch(`/api/catalog/search?type=${itemType}&q=${encodeURIComponent(q)}`)
        const data = res.ok ? await res.json() : []
        if (mine !== seq.current) return // a newer search is on its way
        setMatches(data)
        setSearchedFor(q)
      } finally {
        if (mine === seq.current) setSearching(false)
      }
    }, skip ? 0 : 250)
    return () => clearTimeout(timer)
  }, [text, itemType, pickedNo])

  return { matches, searching: searching || searchedFor !== text.trim(), searchedFor }
}

interface InputProps {
  id: string
  search: ItemSearch
  value: string
  onChange: (text: string) => void
  onPick: (match: CatalogMatch) => void
  placeholder?: string
  className?: string
  /** Say so in the dropdown when a name search finds nothing (for forms with no other status area) */
  showEmpty?: boolean
}

/** Text input with a dropdown of matches; arrow keys and Enter pick, Escape closes. */
export function ItemSearchInput({ id, search, value, onChange, onPick, placeholder, className, showEmpty }: InputProps) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const { matches } = search
  const showList = open && matches.length > 0
  const q = value.trim()
  const showNone = !!showEmpty && open && !search.searching && matches.length === 0 && q.length >= 2 && !looksLikeId(q) && search.searchedFor === q

  function pick(m: CatalogMatch) {
    setOpen(false)
    setActive(-1)
    onPick(m)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showList) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % matches.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i <= 0 ? matches.length - 1 : i - 1)) }
    else if (e.key === 'Enter' && active >= 0 && active < matches.length) { e.preventDefault(); pick(matches[active]) }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
  }

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        required
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-matches`}
        aria-autocomplete="list"
        className={className}
      />
      {showNone && (
        <div className="absolute z-20 left-0 right-0 mt-1 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-gray-400 shadow-xl">
          No matches by that name. Try a different spelling or the BrickLink ID.
        </div>
      )}
      {showList && (
        <ul
          id={`${id}-matches`}
          role="listbox"
          className="absolute z-20 left-0 right-0 mt-1 min-w-72 max-h-80 overflow-auto rounded-lg border border-gray-700 bg-gray-800 shadow-xl"
        >
          {matches.map((m, i) => (
            <li
              key={`${m.bricklinkType}|${m.itemNo}`}
              role="option"
              aria-selected={i === active}
              // mousedown, not click: the input's blur would close the list before a click lands
              onMouseDown={(e) => { e.preventDefault(); pick(m) }}
              onMouseEnter={() => setActive(i)}
              className={`flex items-center gap-3 px-3 py-2 cursor-pointer ${i === active ? 'bg-gray-700' : ''}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- BrickLink's CDN images, as elsewhere in the app */}
              <img
                src={largeImageUrl('ITEM', m.itemNo, m.bricklinkType)}
                alt=""
                loading="lazy"
                className="w-9 h-9 shrink-0 object-contain rounded bg-gray-900"
              />
              <div className="min-w-0">
                <div className="text-sm text-white truncate" title={decodeEntities(m.name)}>{formatItemName(m.name)}</div>
                <div className="text-xs text-gray-400">
                  {m.itemNo}{m.year ? ` · ${m.year}` : ''}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
