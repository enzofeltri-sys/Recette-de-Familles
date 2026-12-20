import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { checkCode, readRecipes, removePhoto, removeRecipe, saveRecipe, setPhoto, usePhotoUrls, useRecipes } from './lib/db'
import type { Recipe } from './lib/db'
import './atlas.css'
import './atlas-v4.css'
import {
  ALL_SEASONS, CATS, SEASONS, STAPLES, catOf, typeOfCat, chunks, cleanExtracted, currentSeason, diffName, diffTxt, docxText,
  fmtQty, fmtTime, ingToLine, norm, parseIng, pdfText, prepImage, seasonLabel,
} from './lib/recipe-utils'
import type { RecipeInput } from './lib/recipe-utils'


type ShopItem = { id: string; n: string; q: number | null; u: string; from: string[]; done: boolean }
const CODE_KEY = 'atlas-code'
const FAV_KEY = 'atlas-favs'
const SHOP_KEY = 'atlas-courses'
const SKIP_SHOP = ['sel', 'poivre', 'eau']

function lsGet(k: string) { try { return localStorage.getItem(k) } catch { return null } }
function lsSet(k: string, v: string | null) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* ignore */ } }

function Modal({ open, onClose, className, labelledBy, children }: { open: boolean; onClose: () => void; className?: string; labelledBy: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className={className} aria-labelledby={labelledBy} onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      {open ? children : null}
    </dialog>
  )
}

export default function App() {
  const [mounted, setMounted] = useState(false)
  const [code, setCode] = useState('')
  const [editor, setEditor] = useState(false)
  const [favs, setFavs] = useState<Set<string>>(new Set())
  const [checking, setChecking] = useState(true)
  const lock = () => { setEditor(false); setCode(''); lsSet(CODE_KEY, null) }
  const recipes = useRecipes(editor ? code : null, lock)

  const [mode, setMode] = useState<'text' | 'fridge'>('text')
  const [q, setQ] = useState('')
  const [fridge, setFridge] = useState<string[]>([])
  const [fridgeInput, setFridgeInput] = useState('')
  const [season, setSeason] = useState('Toutes')
  const [type, setType] = useState('Toutes')
  const [veg, setVeg] = useState(false)
  const [quick, setQuick] = useState(false)
  const [favOnly, setFavOnly] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const [openId, setOpenId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Recipe | null>(null)
  const [codeOpen, setCodeOpen] = useState(false)
  const [dailyPick, setDailyPick] = useState<string | null>(null)
  const [shop, setShop] = useState<ShopItem[]>([])
  const [shopOpen, setShopOpen] = useState(false)
  const saveShop = (items: ShopItem[]) => { setShop(items); lsSet(SHOP_KEY, JSON.stringify(items)) }
  const addToShop = (r: Recipe, servings: number) => {
    const k = servings / r.p
    const items = shop.map((x) => ({ ...x, from: [...x.from] }))
    for (const i of r.ing) {
      const nn = norm(i.n)
      if (SKIP_SHOP.includes(nn)) continue
      const id = nn + '|' + i.u
      const q = i.q == null ? null : i.q * k
      const ex = items.find((x) => x.id === id)
      if (ex) {
        ex.q = ex.q != null && q != null ? ex.q + q : ex.q ?? q
        if (!ex.from.includes(r.nom)) ex.from.push(r.nom)
        ex.done = false
      } else items.push({ id, n: i.n, q, u: i.u, from: [r.nom], done: false })
    }
    saveShop(items)
  }

  const now = useMemo(() => new Date(), [])
  const SEASON = currentSeason(now)

  useEffect(() => {
    setMounted(true)
    try { setFavs(new Set(JSON.parse(lsGet(FAV_KEY) ?? '[]') as string[])) } catch { /* ignore */ }
    try { setShop(JSON.parse(lsGet(SHOP_KEY) ?? '[]') as ShopItem[]) } catch { /* ignore */ }
    const saved = lsGet(CODE_KEY)
    if (saved) {
      setCode(saved)
      checkCode(saved).then((ok) => { if (ok) setEditor(true); else lsSet(CODE_KEY, null) })
        .catch(() => setEditor(true)) // hors connexion : on garde le code, le chargement réessaiera
        .finally(() => setChecking(false))
    } else setChecking(false)
    const m = location.hash.match(/^#recette-([A-Za-z0-9_-]+)$/)
    if (m) setOpenId(m[1])
  }, [])

  const list = recipes ?? []
  const photoPaths = useMemo(() => list.flatMap((r) => (r.photo ? [r.photo] : [])), [list])
  const photoUrls = usePhotoUrls(editor ? code : null, photoPaths)
  const photoOf = (r: Recipe | null) => (r?.photo ? photoUrls[r.photo] : undefined)
  const byId = (id: string | null) => list.find((r) => r._id === id) ?? null

  // Idée du jour
  const dayIndex = Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 864e5)
  const daily = useMemo(() => {
    if (!list.length) return null
    if (dailyPick) { const r = list.find((x) => x._id === dailyPick); if (r) return r }
    const seas = list.filter((r) => r.s.includes(SEASON))
    const pool = seas.length ? seas : list
    return pool[(dayIndex * 7) % pool.length]
  }, [list, dailyPick, SEASON, dayIndex])

  const fridgeMatch = (r: Recipe) => {
    const terms = fridge.map(norm)
    const have: string[] = [], missing: string[] = []
    r.ing.forEach((i) => {
      const n = norm(i.n)
      if (terms.some((t) => n.includes(t) || t.includes(n))) have.push(i.n)
      else if (!STAPLES.some((s) => n === s || n.startsWith(s + ' '))) missing.push(i.n)
    })
    return { have, missing }
  }

  const shown = useMemo(() => {
    let out = list.filter((r) =>
      (season === 'Toutes' || r.s.includes(season)) && (type === 'Toutes' || catOf(r) === type) &&
      (!veg || r.veg) && (!quick || r.t <= 30) && (!favOnly || favs.has(r._id)))
    if (mode === 'text' && q.trim()) {
      const words = norm(q).split(/\s+/).filter(Boolean)
      out = out.filter((r) => {
        const hay = norm([r.nom, r.auteur, r.type, catOf(r), r.desc, ...r.ing.map((i) => i.n)].join(' '))
        return words.every((w) => hay.includes(w))
      })
    }
    if (mode === 'fridge' && fridge.length) {
      out = out.map((r) => ({ r, m: fridgeMatch(r) })).filter((x) => x.m.have.length)
        .sort((a, b) => b.m.have.length - a.m.have.length || a.m.missing.length - b.m.missing.length).map((x) => x.r)
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, season, type, veg, quick, favOnly, favs, mode, q, fridge])

  const toggleFav = (id: string) => {
    const n = new Set(favs)
    if (n.has(id)) n.delete(id); else n.add(id)
    setFavs(n); lsSet(FAV_KEY, JSON.stringify([...n]))
  }
  const openRecipe = (id: string) => {
    setOpenId(id)
    try { history.replaceState(null, '', '#recette-' + id) } catch { /* ignore */ }
  }
  const closeRecipe = () => {
    setOpenId(null)
    try { history.replaceState(null, '', location.pathname + location.search) } catch { /* ignore */ }
  }
  const startAdd = () => { setEditing(null); if (editor) setFormOpen(true); else setCodeOpen(true) }

  const activeFilters = (season !== 'Toutes' ? 1 : 0) + (type !== 'Toutes' ? 1 : 0) + (veg ? 1 : 0) + (quick ? 1 : 0) + (favOnly ? 1 : 0)
  const ingNames = useMemo(() => [...new Set(list.flatMap((r) => r.ing.map((i) => i.n)))].sort((a, b) => a.localeCompare(b, 'fr')), [list])
  const dateStr = mounted ? now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : ''
  const current = byId(openId)

  let title = 'Toutes les recettes'
  if (mode === 'fridge') title = 'Avec ce que vous avez'
  else if (favOnly) title = 'Mes favoris'
  else if (type !== 'Toutes') title = type
  else if (season !== 'Toutes') title = 'Recettes de ' + (season === 'ete' ? 'l’été' : season === 'automne' ? 'l’automne' : season === 'hiver' ? 'l’hiver' : 'printemps')

  if (!editor) return (
    <div className="atlas">
      <div className="wrap">
        <header className="masthead gate">
          <img className="mast-logo" src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" width="64" height="64" />
          <h1>Recettes <em>de</em> Familles</h1>
          <Ornament />
          <p className="mast-sub">Recettes de la maison, réunies et classées pour toute la famille.</p>
        </header>
        <div className="gate-box">
          {checking ? <p className="gate-wait">Chargement…</p> : (
            <CodeForm gate onClose={() => undefined} onOk={(c) => { setCode(c); setEditor(true); lsSet(CODE_KEY, c) }} />
          )}
        </div>
      </div>
    </div>
  )

  return (
    <div className="atlas">
      <div className="wrap">
        <header className="masthead">
          <div className="mast-meta">
            <span>{mounted ? dateStr.charAt(0).toUpperCase() + dateStr.slice(1) : '\u00a0'}</span>
            <span>Cuisine de la maison</span>
            <span>{mounted ? 'Saison : ' + seasonLabel(SEASON).toLowerCase() : '\u00a0'}</span>
          </div>
          <img className="mast-logo" src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" width="64" height="64" />
          <h1>Recettes <em>de</em> Familles</h1>
          <Ornament />
          <p className="mast-sub">Recettes de la maison, réunies et classées pour toute la famille.</p>
          <div className="mast-actions">
            <button className="btn btn-line" type="button" onClick={() => setShopOpen(true)}>Liste de courses{mounted && shop.filter((x) => !x.done).length ? ` · ${shop.filter((x) => !x.done).length}` : ''}</button>
            <button className="btn btn-teal" type="button" onClick={startAdd}>Ajouter une recette</button>
          </div>
          <span className="editor-badge">Code famille retenu sur cet appareil
            <button type="button" className="linkbtn" onClick={lock}>Se déconnecter</button></span>
        </header>

        <section className="daily" aria-label="Idée du jour">
          {recipes === undefined ? (
            <div><div className="eyebrow">Idée du jour</div><h2>Chargement…</h2></div>
          ) : !daily ? (
            <div><div className="eyebrow">Idée du jour</div><h2>Le livre attend vos recettes</h2>
              <p>Ajoutez une recette à la main, avec une photo ou un fichier : elle apparaîtra ici et dans la liste.</p></div>
          ) : (<>
            <div>
              <div className="eyebrow">{dailyPick ? 'Une autre idée' : 'Idée du jour'}</div>
              <h2>{daily.nom}</h2>
              {daily.desc && <p>{daily.desc}</p>}
              <div className="meta"><span>{fmtTime(daily.t)}</span><span>{diffName(daily.d)}</span><span>{daily.p} pers.</span>{daily.auteur && <span>De {daily.auteur}</span>}{daily.veg && <span>Végétarien</span>}</div>
            </div>
            <div className="actions">
              <button className="btn btn-saffron" type="button" onClick={() => openRecipe(daily._id)}>Voir la recette</button>
              {list.length > 1 && <button className="btn btn-ghost-light" type="button" onClick={() => {
                const others = list.filter((x) => x._id !== daily._id)
                setDailyPick(others[Math.floor(Math.random() * others.length)]._id)
              }}>Une autre idée</button>}
            </div>
          </>)}
        </section>

        <section className="panel" aria-label="Recherche">
          <div className="modes" role="group" aria-label="Mode de recherche">
            <button type="button" aria-pressed={mode === 'text'} onClick={() => setMode('text')}>Par nom</button>
            <button type="button" aria-pressed={mode === 'fridge'} onClick={() => setMode('fridge')}>Par ingrédients</button>
          </div>
          {mode === 'text' ? (
            <label className="search">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex. saumon, soupe, Mamie…" autoComplete="off" aria-label="Rechercher une recette" />
            </label>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <form className="search" onSubmit={(e) => {
                e.preventDefault()
                const v = fridgeInput.trim()
                if (v && !fridge.some((f) => norm(f) === norm(v))) setFridge([...fridge, v])
                setFridgeInput('')
              }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                <input id="fridge-input" list="ing-list" value={fridgeInput} onChange={(e) => setFridgeInput(e.target.value)} placeholder="Ajoutez un ingrédient : saumon, carottes…" autoComplete="off" aria-label="Ajouter un ingrédient" />
                <button className="btn btn-teal" type="submit">Ajouter</button>
              </form>
              <datalist id="ing-list">{ingNames.map((i) => <option key={i} value={i} />)}</datalist>
              <div className="fridge-chips">{fridge.map((f, i) => (
                <span key={f} className="fchip">{f}<button type="button" aria-label={'Retirer ' + f} onClick={() => setFridge(fridge.filter((_, k) => k !== i))}>×</button></span>
              ))}</div>
              <p className="hint">{fridge.length ? 'Les recettes qui utilisent le plus de vos ingrédients apparaissent en premier. Sel, poivre, huile, beurre, sucre et farine sont supposés dans le placard.' : 'Ajoutez ce que vous avez sous la main pour trouver quoi cuisiner.'}</p>
            </div>
          )}
          <div className="filter-bar">
            <button type="button" className="filter-toggle" aria-expanded={filtersOpen} aria-controls="filters" onClick={() => setFiltersOpen(!filtersOpen)}>
              Filtres{activeFilters ? <span className="filter-count">{activeFilters}</span> : null}
              <span className="chev" aria-hidden="true" />
            </button>
            {activeFilters > 0 && <button type="button" className="linkbtn" onClick={() => { setSeason('Toutes'); setType('Toutes'); setVeg(false); setQuick(false); setFavOnly(false) }}>Tout effacer</button>}
          </div>
          <div className="filters" id="filters" hidden={!filtersOpen}>
            <div className="frow"><span className="label">Saison</span>
              <button type="button" className="chip" aria-pressed={season === 'Toutes'} onClick={() => setSeason('Toutes')}>Toutes</button>
              {SEASONS.map(([id, lab]) => (
                <button key={id} type="button" className="chip" aria-pressed={season === id} onClick={() => setSeason(id)}>
                  <span className="dot" style={{ background: `var(--s-${id})` }} />{lab}{mounted && id === SEASON && <small>maintenant</small>}
                </button>
              ))}
            </div>
            <div className="frow"><span className="label">Catégorie</span>
              <button type="button" className="chip" aria-pressed={type === 'Toutes'} onClick={() => setType('Toutes')}>Toutes</button>
              {CATS.filter((c) => list.some((r) => catOf(r) === c)).map((c) => (
                <button key={c} type="button" className="chip" aria-pressed={type === c} onClick={() => setType(c)}>{c}<small>{list.filter((r) => catOf(r) === c).length}</small></button>
              ))}
            </div>
            <div className="frow"><span className="label">Autres</span>
              <button type="button" className="chip" aria-pressed={veg} onClick={() => setVeg(!veg)}>Végétarien</button>
              <button type="button" className="chip" aria-pressed={quick} onClick={() => setQuick(!quick)}>Moins de 30 min</button>
              <button type="button" className="chip" aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}>★ Mes favoris</button>
            </div>
          </div>
        </section>

        <section aria-live="polite">
          <div className="results-head">
            <h2>{title}</h2>
            <span className="count">{recipes === undefined ? '' : shown.length + (shown.length > 1 ? ' recettes' : ' recette')}</span>
          </div>
          <div className="grid">
            {recipes === undefined ? (
              <div className="empty"><span className="spin" />Chargement des recettes…</div>
            ) : !shown.length ? (
              <div className="empty"><h3>{list.length ? 'Aucune recette ne correspond' : 'Aucune recette pour l’instant'}</h3>
                {!list.length ? 'Touchez « + Ajouter une recette » pour écrire la première.' :
                  favOnly && !favs.size ? 'Ouvrez une recette et touchez l’étoile pour l’ajouter à vos favoris.' :
                    mode === 'fridge' && !fridge.length ? 'Ajoutez au moins un ingrédient.' : 'Retirez un filtre ou essayez un autre mot.'}</div>
            ) : shown.map((r) => {
              const m = mode === 'fridge' && fridge.length ? fridgeMatch(r) : null
              return (
                <button key={r._id} className={'card' + (photoOf(r) ? ' has-photo' : '')} type="button" onClick={() => openRecipe(r._id)}>
                  {photoOf(r) && <img className="card-photo" src={photoOf(r)} alt="" loading="lazy" />}
                  <div className="row1">
                    <span className="origin">{catOf(r)}{r.auteur ? ' · ' + r.auteur : ''}</span>{favs.has(r._id) && <span className="fav-mark" aria-label="Favori">★</span>}</div>
                  <h3>{r.nom}</h3>
                  {r.desc && <p>{r.desc}</p>}
                  {m && <div className="match"><b>{m.have.length}/{m.have.length + m.missing.length}</b> ingrédients en main<br />
                    <span>{m.missing.length ? 'Il manque : ' + m.missing.slice(0, 4).join(', ') + (m.missing.length > 4 ? '…' : '') : 'Vous avez tout !'}</span></div>}
                  <div className="foot"><span>{fmtTime(r.t)}</span><span title={diffName(r.d)}>{diffTxt(r.d)}</span>
                    <span className="seasons" aria-label={'Saisons : ' + r.s.map(seasonLabel).join(', ')}>
                      {SEASONS.map(([id]) => <i key={id} className={r.s.includes(id) ? 'on' : ''} style={r.s.includes(id) ? { background: `var(--s-${id})` } : undefined} />)}
                    </span>{r.veg && <span className="pill">Végé</span>}</div>
                </button>
              )
            })}
          </div>
        </section>
      </div>

      <Modal open={!!current} onClose={closeRecipe} labelledBy="dlg-title">
        {current && <RecipeSheet r={current} photoUrl={photoOf(current)} fav={favs.has(current._id)} onFav={() => toggleFav(current._id)} onClose={closeRecipe}
          have={mode === 'fridge' && fridge.length ? fridgeMatch(current).have : []} editor={editor} code={code}
          onAddShop={(n) => addToShop(current, n)} onOpenShop={() => { closeRecipe(); setShopOpen(true) }}
          onEdit={() => { setEditing(current); closeRecipe(); setFormOpen(true) }}
          onNeedCode={() => { closeRecipe(); setCodeOpen(true) }} />}
      </Modal>

      <Modal open={shopOpen} onClose={() => setShopOpen(false)} labelledBy="shop-title">
        <ShoppingList items={shop} onChange={saveShop} onClose={() => setShopOpen(false)} />
      </Modal>

      <Modal open={codeOpen} onClose={() => setCodeOpen(false)} className="small" labelledBy="code-title">
        <CodeForm onClose={() => setCodeOpen(false)} onOk={(c) => {
          setCode(c); setEditor(true); lsSet(CODE_KEY, c); setCodeOpen(false); setFormOpen(true)
        }} />
      </Modal>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} labelledBy="add-title">
        <RecipeForm code={code} editing={editing} editingPhoto={photoOf(editing)} onClose={() => setFormOpen(false)}
          onSaved={(id) => { setFormOpen(false); setTimeout(() => openRecipe(id), 250) }}
          onBadCode={() => { setFormOpen(false); lock() }} />
      </Modal>
    </div>
  )
}

function Ornament() {
  return (
    <svg className="ornament" viewBox="0 0 240 16" aria-hidden="true">
      <line x1="0" y1="8" x2="96" y2="8" />
      <line x1="144" y1="8" x2="240" y2="8" />
      <path d="M104 8 L112 3 L120 8 L112 13 Z" />
      <path d="M120 8 L128 3 L136 8 L128 13 Z" />
      <circle cx="100" cy="8" r="1.6" />
      <circle cx="140" cy="8" r="1.6" />
    </svg>
  )
}

function RecipeSheet({ r, photoUrl, fav, onFav, onClose, have, editor, code, onEdit, onNeedCode, onAddShop, onOpenShop }: {
  r: Recipe; photoUrl?: string; fav: boolean; onFav: () => void; onClose: () => void; have: string[]; editor: boolean; code: string
  onEdit: () => void; onNeedCode: () => void; onAddShop: (servings: number) => void; onOpenShop: () => void
}) {
  const [added, setAdded] = useState(false)
  const [servings, setServings] = useState(r.p)
  const [done, setDone] = useState<Set<number>>(new Set())
  const [confirm, setConfirm] = useState(false)
  const [msg, setMsg] = useState('')
  const k = servings / r.p
  const toggle = (i: number) => { const n = new Set(done); if (n.has(i)) n.delete(i); else n.add(i); setDone(n) }
  return (
    <div className="sheet">
      {photoUrl && <img className="sheet-photo" src={photoUrl} alt={'Photo : ' + r.nom} />}
      <div className="sheet-head">
        <div className="t">
          <div className="eyebrow">{catOf(r)}{r.veg ? ' · Végétarien' : ''}</div>
          <h2 id="dlg-title">{r.nom}</h2>
          {r.desc && <p>{r.desc}</p>}
          {r.auteur && <p className="from">Recette de {r.auteur}</p>}
        </div>
        <div className="sheet-tools">
          <button className="icon-btn" type="button" aria-pressed={fav} aria-label={fav ? 'Retirer des favoris' : 'Ajouter aux favoris'} onClick={onFav}>★</button>
          <button className="icon-btn" type="button" aria-label="Fermer" onClick={onClose}>×</button>
        </div>
      </div>
      <div className="sheet-body">
        <div className="facts">
          <span>Temps <b>{fmtTime(r.t)}</b></span>
          <span>Niveau <b>{diffName(r.d)}</b></span>
          <span>Saison <b>{r.s.length === 4 ? 'toute l’année' : r.s.map(seasonLabel).join(', ').toLowerCase()}</b></span>
        </div>
        <div>
          <h3>Ingrédients</h3>
          <div className="servings">Pour
            <span className="stepper">
              <button type="button" aria-label="Moins de personnes" onClick={() => setServings(Math.max(1, servings - 1))}>−</button>
              <output>{servings}</output>
              <button type="button" aria-label="Plus de personnes" onClick={() => setServings(Math.min(30, servings + 1))}>+</button>
            </span> personnes
          </div>
          <ul className="ing">{r.ing.map((i, n) => (
            <li key={n} className={have.includes(i.n) ? 'have' : ''}><span className="q">{i.q == null ? '' : fmtQty(i.q * k) + (i.u ? ' ' + i.u : '')}</span><span>{i.n}</span></li>
          ))}</ul>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
            <button className="btn btn-saffron" type="button" onClick={() => { onAddShop(servings); setAdded(true) }}>
              {added ? '✓ Ajouté à la liste' : `Ajouter à la liste de courses (${servings} pers.)`}</button>
            {added && <button type="button" className="linkbtn" onClick={onOpenShop}>Voir la liste de courses</button>}
          </div>
        </div>
        <div>
          <h3>Préparation</h3>
          <ol className="steps">{r.e.map((s, n) => (
            <li key={n} tabIndex={0} className={done.has(n) ? 'done' : ''} onClick={() => toggle(n)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(n) } }}>{s}</li>
          ))}</ol>
          <p className="tip">Touchez une étape pour la cocher au fil de la cuisson.{r.tip && <><br /><b>Astuce :</b> {r.tip}</>}</p>
        </div>
        <div className="sheet-actions">
          {!confirm ? (<>
            <button className="btn btn-line" type="button" onClick={editor ? onEdit : onNeedCode}>Modifier</button>
            <button className="btn btn-danger" type="button" onClick={() => editor ? setConfirm(true) : onNeedCode()}>Supprimer</button>
            {!editor && <span>Code famille demandé</span>}
          </>) : (<>
            <span>Supprimer « {r.nom} » pour tout le monde ?</span>
            <button className="btn btn-danger" type="button" onClick={async () => {
              const res = await removeRecipe(code, r._id, r.photo).catch(() => null)
              if (res && res.ok) onClose(); else setMsg('Suppression refusée. Vérifiez le code famille.')
            }}>Oui, supprimer</button>
            <button className="btn btn-line" type="button" onClick={() => setConfirm(false)}>Non</button>
          </>)}
          {msg && <span className="form-msg err">{msg}</span>}
        </div>
      </div>
    </div>
  )
}

function CodeForm({ onClose, onOk, gate }: { onClose: () => void; onOk: (code: string) => void; gate?: boolean }) {
  const [value, setValue] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="sheet">
      <div className="sheet-head">
        <div className="t"><div className="eyebrow">Accès famille</div><h2 id="code-title">Code famille</h2>
          <p>{gate ? 'Le livre est réservé à la famille. Entrez le code que la famille s’est partagé : il est retenu sur cet appareil.'
            : 'Pour ajouter ou modifier une recette, entrez le code que la famille s’est partagé. Il est retenu sur cet appareil.'}</p></div>
        {!gate && <div className="sheet-tools"><button className="icon-btn" type="button" aria-label="Fermer" onClick={onClose}>×</button></div>}
      </div>
      <div className="scroll">
        <form className="addf" onSubmit={async (e: FormEvent) => {
          e.preventDefault()
          if (!value.trim()) return
          setBusy(true); setMsg('')
          const ok = await checkCode(value.trim()).catch(() => false)
          setBusy(false)
          if (ok) onOk(value.trim()); else setMsg('Ce code n’est pas le bon. Demandez-le à la personne qui gère le livre.')
        }}>
          <label className="f">Code<input type="password" id="family-code" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} autoFocus /></label>
          <p className={'form-msg' + (msg ? ' err' : '')} role="status">{msg}</p>
          <div className="form-foot">
            {!gate && <button className="btn btn-line" type="button" onClick={onClose}>Annuler</button>}
            <button className="btn btn-teal" type="submit" disabled={busy}>{busy ? 'Vérification…' : gate ? 'Entrer' : 'Continuer'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

type Found = RecipeInput & { done?: boolean; keep: boolean }

function RecipeForm({ code, editing, editingPhoto, onClose, onSaved, onBadCode }: {
  code: string; editing: Recipe | null; editingPhoto?: string; onClose: () => void; onSaved: (id: string) => void; onBadCode: () => void
}) {
  const read = readRecipes
  // Photo du plat : on garde l'actuelle, on en met une nouvelle, ou on la retire.
  const [dish, setDish] = useState<{ mode: 'keep' | 'new' | 'remove'; data?: string }>({ mode: 'keep' })
  const [dishMsg, setDishMsg] = useState('')
  const dishRef = useRef<HTMLInputElement>(null)
  const dishPreview = dish.mode === 'new' ? 'data:image/jpeg;base64,' + dish.data : dish.mode === 'keep' ? editingPhoto : undefined
  const pickDish = async (files: FileList | null) => {
    const file = files?.[0]
    if (dishRef.current) dishRef.current.value = ''
    if (!file) return
    setDishMsg('Préparation de la photo…')
    try { setDish({ mode: 'new', data: await prepImage(file) }); setDishMsg('') }
    catch { setDishMsg('Cette photo n’a pas pu être ouverte. Essayez avec une autre (format JPEG ou PNG).') }
  }
  const blank = { nom: '', auteur: '', cat: 'Spécialités', type: 'Plat', p: '4', t: '45', d: '1', s: ALL_SEASONS, veg: false, ing: '', e: '', desc: '', tip: '' }
  const fromRecipe = (r: RecipeInput) => ({
    nom: r.nom, auteur: r.auteur, cat: catOf(r), type: r.type, p: String(r.p), t: String(r.t), d: String(r.d), s: r.s, veg: r.veg,
    ing: r.ing.map(ingToLine).join('\n'), e: r.e.join('\n'), desc: r.desc, tip: r.tip,
  })
  const [f, setF] = useState(editing ? fromRecipe(editing) : blank)
  const [msg, setMsg] = useState<{ text: string; err?: boolean }>({ text: '' })
  const [saving, setSaving] = useState(false)
  const [imp, setImp] = useState<{ text: string; err?: boolean; busy?: boolean }>({ text: '' })
  const [found, setFound] = useState<Found[]>([])
  const photoRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (k: keyof typeof blank, v: string | boolean | string[]) => setF({ ...f, [k]: v })

  const toInput = (): RecipeInput | null => {
    const ingLines = f.ing.split('\n').map((x) => x.trim()).filter(Boolean)
    const steps = f.e.split('\n').map((x) => x.trim()).filter(Boolean)
    if (!f.nom.trim() || !ingLines.length || !steps.length) return null
    return {
      nom: f.nom.trim(), auteur: f.auteur.trim(), cat: f.cat, type: typeOfCat(f.cat), p: parseInt(f.p, 10) || 4, t: parseInt(f.t, 10) || 30,
      d: parseInt(f.d, 10) || 1, s: f.s.length ? f.s : ALL_SEASONS, veg: f.veg, desc: f.desc.trim(), tip: f.tip.trim(),
      ing: ingLines.map(parseIng), e: steps,
    }
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const recipe = toInput()
    if (!recipe) { setMsg({ text: 'Il faut au moins un nom, un ingrédient et une étape de préparation.', err: true }); return }
    setSaving(true); setMsg({ text: 'Enregistrement…' })
    try {
      const res = await saveRecipe(code, recipe, editing?._id)
      if (res.ok) {
        if (dish.mode === 'new' && dish.data) {
          setMsg({ text: 'Envoi de la photo…' })
          const ph = await setPhoto(code, res.id, dish.data).catch(() => ({ ok: false }))
          if (!ph.ok) { setMsg({ text: 'La recette est enregistrée, mais pas la photo. Réessayez avec « Modifier ».', err: true }); return }
        } else if (dish.mode === 'remove' && editing?.photo) await removePhoto(code, res.id).catch(() => undefined)
        onSaved(res.id)
      }
      else if (res.error === 'code') onBadCode()
      else setMsg({ text: 'Impossible d’enregistrer cette recette.', err: true })
    } catch {
      setMsg({ text: 'Impossible d’enregistrer. Vérifiez votre connexion internet.', err: true })
    } finally { setSaving(false) }
  }

  // Plusieurs photos et fichiers à la fois, mélangés : les photos sont lues par paquets de 4
  // (une recette sur plusieurs pages reste ensemble), chaque fichier séparément.
  const runImport = async (list: FileList | null) => {
    if (!list || !list.length) return
    setFound([])
    const all = Array.from(list)
    const isImg = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(f.name)
    const photos = all.filter(isImg)
    const docs = all.filter((f) => !isImg(f))
    const skipped: string[] = []
    const failed: string[] = []
    try {
      let results: unknown[] = []
      const groups: File[][] = []
      for (let n = 0; n < photos.length; n += 4) groups.push(photos.slice(n, n + 4))
      const steps = groups.length + docs.length
      let step = 0
      const progress = (what: string) => {
        step++
        setImp({ text: what + (steps > 1 ? ` (${step} sur ${steps})` : '') + '…', busy: true })
      }
      for (const g of groups) {
        progress(photos.length > 1 ? 'Lecture des photos' : 'Lecture de la photo')
        const imgs: string[] = []
        for (const file of g) {
          try { imgs.push(await prepImage(file)) } catch { failed.push(file.name) }
        }
        if (!imgs.length) continue
        const res = await read({ code, images: imgs })
        if (!res.ok) throw new Error(res.error)
        results = results.concat(res.recettes)
      }
      for (const file of docs) {
        progress('Lecture de « ' + file.name + ' »')
        const name = file.name.toLowerCase()
        if (name.endsWith('.doc')) { skipped.push(file.name); continue }
        let text = ''
        try {
          if (name.endsWith('.docx')) text = await docxText(file)
          else if (name.endsWith('.pdf')) text = await pdfText(file)
          else text = await file.text()
        } catch { failed.push(file.name); continue }
        text = text.trim()
        if (!text) { failed.push(file.name); continue }
        for (const part of chunks(text, 12000)) {
          const res = await read({ code, text: part })
          if (!res.ok) throw new Error(res.error)
          results = results.concat(res.recettes)
        }
      }
      const notes = [
        skipped.length ? `Les anciens fichiers .doc ne sont pas lus (${skipped.join(', ')}) : enregistrez-les en .docx dans Word, ou prenez-les en photo.` : '',
        failed.length ? `Illisible : ${failed.join(', ')}. Pour un scan, prenez plutôt une photo de chaque page.` : '',
      ].filter(Boolean).join(' ')
      const seen = new Set<string>()
      const clean = results.map(cleanExtracted).filter((x): x is RecipeInput => !!x)
        .filter((r) => { const key = norm(r.nom); if (seen.has(key)) return false; seen.add(key); return true })
      if (!clean.length) { setImp({ text: (notes ? notes + ' ' : '') + 'Aucune recette trouvée. Essayez une photo plus nette et bien éclairée, ou remplissez le formulaire à la main.', err: true }); return }
      if (clean.length === 1) {
        setF(fromRecipe(clean[0]))
        setImp({ text: `Recette trouvée : « ${clean[0].nom} ». Relisez le formulaire ci-dessous puis enregistrez.` + (notes ? ' ' + notes : '') })
        return
      }
      setFound(clean.map((r) => ({ ...r, keep: true })))
      setImp({ text: `${clean.length} recettes trouvées. Décochez celles à ignorer, ou touchez « Vérifier » pour relire une recette dans le formulaire.` + (notes ? ' ' + notes : '') })
    } catch (err) {
      const c = err instanceof Error ? err.message : ''
      if (c === 'code') { onBadCode(); return }
      setImp({ text: c === 'credits' ? 'La lecture automatique n’est pas disponible pour le moment (crédits IA épuisés). Remplissez le formulaire à la main.' : 'La lecture n’a pas marché. Réessayez, ou remplissez le formulaire à la main.', err: true })
    } finally {
      if (photoRef.current) photoRef.current.value = ''
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const saveFound = async () => {
    const pick = found.filter((r) => r.keep && !r.done)
    if (!pick.length) { setImp({ text: 'Cochez au moins une recette.', err: true }); return }
    let ok = 0
    for (const r of pick) {
      setImp({ text: `Enregistrement ${ok + 1} sur ${pick.length}…`, busy: true })
      const { keep: _k, done: _d, ...recipe } = r
      const res = await saveRecipe(code, recipe).catch(() => null)
      if (!res || !res.ok) { setImp({ text: `${ok} recette(s) enregistrée(s), puis l’enregistrement a échoué.`, err: true }); return }
      ok++
    }
    onClose()
  }

  return (
    <div className="sheet">
      <div className="sheet-head">
        <div className="t"><div className="eyebrow">Recettes de famille</div><h2 id="add-title">{editing ? 'Modifier la recette' : 'Ajouter une recette'}</h2></div>
        <div className="sheet-tools"><button className="icon-btn" type="button" aria-label="Fermer" onClick={onClose}>×</button></div>
      </div>
      <div className="scroll">
        {!editing && (
          <section className="imp">
            <div><b>Remplir avec des photos ou des fichiers</b>
              <p className="hint">Une ou plusieurs photos (fiches, pages de livre, notes manuscrites) et un ou plusieurs fichiers Word (.docx), PDF ou texte. L’IA lit les recettes et remplit le formulaire ; s’il y en a plusieurs, vous choisissez celles à ajouter.</p></div>
            <div className="imp-btns">
              <button className="btn btn-teal" type="button" disabled={imp.busy} onClick={() => photoRef.current?.click()}>Ajouter des photos</button>
              <button className="btn btn-line" type="button" disabled={imp.busy} onClick={() => fileRef.current?.click()}>Choisir des fichiers</button>
              <input ref={photoRef} type="file" accept="image/*" multiple hidden onChange={(e) => runImport(e.target.files)} />
              <input ref={fileRef} type="file" accept=".docx,.doc,.pdf,.txt,.md,image/*" multiple hidden onChange={(e) => runImport(e.target.files)} />
            </div>
            {imp.text && <p className={'form-msg' + (imp.err ? ' err' : '')} role="status">{imp.busy && <span className="spin" />}{imp.text}</p>}
            {found.length > 0 && (<>
              <div className="found-list">{found.map((r, n) => (
                <div key={n} className="found">
                  <input type="checkbox" checked={r.keep && !r.done} disabled={r.done} aria-label={'Ajouter ' + r.nom}
                    onChange={(e) => setFound(found.map((x, m) => m === n ? { ...x, keep: e.target.checked } : x))} />
                  <span>{r.nom}{r.done ? ' · dans le formulaire' : ''}</span>
                  {!r.done && <button type="button" className="linkbtn" onClick={() => {
                    setF(fromRecipe(r)); setFound(found.map((x, m) => m === n ? { ...x, done: true } : x))
                  }}>Vérifier</button>}
                </div>
              ))}</div>
              <div><button className="btn btn-teal" type="button" disabled={imp.busy} onClick={saveFound}>Ajouter les recettes cochées</button></div>
            </>)}
          </section>
        )}
        <form className="addf" onSubmit={onSubmit} noValidate>
          <div className="two">
            <label className="f">Nom de la recette<input type="text" id="a-nom" value={f.nom} onChange={(e) => set('nom', e.target.value)} placeholder="Blanquette de saumon" /></label>
            <label className="f">De qui ?<input type="text" id="a-auteur" value={f.auteur} onChange={(e) => set('auteur', e.target.value)} placeholder="Mamie, Philipe…" /></label>
          </div>
          <div className="two">
            <label className="f">Catégorie<select id="a-cat" value={f.cat} onChange={(e) => set('cat', e.target.value)}>{CATS.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="f">Personnes<input type="number" id="a-p" min={1} max={30} value={f.p} onChange={(e) => set('p', e.target.value)} /></label>
            <label className="f">Temps total (min)<input type="number" id="a-t" min={1} max={1440} value={f.t} onChange={(e) => set('t', e.target.value)} /></label>
            <label className="f">Niveau<select id="a-d" value={f.d} onChange={(e) => set('d', e.target.value)}><option value="1">Facile</option><option value="2">Moyen</option><option value="3">Ambitieux</option></select></label>
          </div>
          <fieldset><legend>Saisons</legend>
            {SEASONS.map(([id, lab]) => (
              <label key={id} className="ck"><input type="checkbox" id={'a-s-' + id} checked={f.s.includes(id)}
                onChange={(e) => set('s', e.target.checked ? [...f.s, id] : f.s.filter((x) => x !== id))} />{lab}</label>
            ))}
            <label className="ck"><input type="checkbox" id="a-veg" checked={f.veg} onChange={(e) => set('veg', e.target.checked)} />Végétarien</label>
          </fieldset>
          <label className="f">Ingrédients <span className="h">Un par ligne, quantité en premier : « 200 g farine », « 3 carottes », « sel »</span>
            <textarea id="a-ing" value={f.ing} onChange={(e) => set('ing', e.target.value)} placeholder={'6 pavés de saumon\n2 blancs de poireaux\n40 cl crème liquide\nsel'} /></label>
          <label className="f">Préparation <span className="h">Une étape par ligne</span>
            <textarea id="a-e" value={f.e} onChange={(e) => set('e', e.target.value)} placeholder={'Couper le saumon en cubes.\nCuire les carottes 10 min.'} /></label>
          <label className="f">Courte description <span className="h">Facultatif</span><input type="text" id="a-desc" value={f.desc} onChange={(e) => set('desc', e.target.value)} /></label>
          <label className="f">Astuce <span className="h">Facultatif</span><input type="text" id="a-tip" value={f.tip} onChange={(e) => set('tip', e.target.value)} /></label>
          <div className="f dish">
            <span>Photo du plat <span className="h">Facultatif</span></span>
            {dishPreview && <img className="dish-preview" src={dishPreview} alt="Photo du plat" />}
            <div className="dish-btns">
              <button className="btn btn-line" type="button" onClick={() => dishRef.current?.click()}>{dishPreview ? 'Changer la photo' : 'Ajouter une photo du plat'}</button>
              {dishPreview && <button className="linkbtn" type="button" onClick={() => setDish({ mode: editing?.photo ? 'remove' : 'keep' })}>Retirer la photo</button>}
              <input ref={dishRef} type="file" accept="image/*" hidden onChange={(e) => pickDish(e.target.files)} />
            </div>
            {dishMsg && <p className="form-msg">{dishMsg}</p>}
          </div>
          <p className={'form-msg' + (msg.err ? ' err' : '')} role="status">{msg.text}</p>
          <div className="form-foot">
            <button className="btn btn-line" type="button" onClick={onClose}>Annuler</button>
            <button className="btn btn-teal" type="submit" disabled={saving}>{editing ? 'Enregistrer les modifications' : 'Enregistrer la recette'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ShoppingList({ items, onChange, onClose }: { items: ShopItem[]; onChange: (items: ShopItem[]) => void; onClose: () => void }) {
  const [extra, setExtra] = useState('')
  const [msg, setMsg] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const todo = items.filter((x) => !x.done)
  const text = todo.map((x) => ingToLine({ q: x.q, u: x.u, n: x.n })).join('\n')
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg('Liste copiée. Ouvrez Rappels et collez-la dans une liste.') }
    catch { setMsg('La copie n’a pas marché : sélectionnez la liste à la main.') }
  }
  const share = async () => {
    try { await navigator.share({ title: 'Liste de courses', text }) } catch { /* annulé */ }
  }
  const recipes = [...new Set(items.flatMap((x) => x.from))]
  return (
    <div className="sheet">
      <div className="sheet-head">
        <div className="t"><div className="eyebrow">{recipes.length ? recipes.join(' · ') : 'Courses'}</div><h2 id="shop-title">Liste de courses</h2>
          <p>{todo.length ? `${todo.length} article${todo.length > 1 ? 's' : ''} à acheter. Cochez ce que vous avez déjà.` : 'Ajoutez une recette à la liste depuis sa fiche, ou un article à la main.'}</p></div>
        <div className="sheet-tools"><button className="icon-btn" type="button" aria-label="Fermer" onClick={onClose}>×</button></div>
      </div>
      <div className="scroll">
        <form className="search" style={{ marginBottom: 12 }} onSubmit={(e) => {
          e.preventDefault()
          const v = extra.trim(); if (!v) return
          const p = parseIng(v)
          onChange([...items, { id: 'm-' + Date.now(), n: p.n, q: p.q, u: p.u, from: [], done: false }]); setExtra('')
        }}>
          <input id="shop-extra" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Ajouter un article : 1 l lait, pain…" aria-label="Ajouter un article" />
          <button className="btn btn-teal" type="submit">Ajouter</button>
        </form>
        {items.length > 0 && (
          <ul className="ing shop">{items.map((x) => (
            <li key={x.id} className={x.done ? 'done' : ''}>
              <label style={{ display: 'contents', cursor: 'pointer' }}>
                <span className="q"><input type="checkbox" checked={x.done} aria-label={'Déjà pris : ' + x.n}
                  onChange={(e) => onChange(items.map((y) => y.id === x.id ? { ...y, done: e.target.checked } : y))} /> {x.q == null ? '' : fmtQty(x.q) + (x.u ? ' ' + x.u : '')}</span>
                <span>{x.n}{recipes.length > 1 && x.from.length > 0 && <small className="from-r"> · {x.from.join(', ')}</small>}</span>
              </label>
              <button type="button" className="icon-del" aria-label={'Retirer ' + x.n} onClick={() => onChange(items.filter((y) => y.id !== x.id))}>×</button>
            </li>
          ))}</ul>
        )}
        {todo.length > 0 && (
          <div className="imp" style={{ marginTop: 18, marginBottom: 0 }}>
            <b>Envoyer dans Rappels sur iPhone</b>
            <p className="hint">Touchez « Copier la liste », ouvrez l’app Rappels, créez ou ouvrez une liste « Courses », touchez une ligne vide puis Coller : chaque article devient un rappel à cocher.</p>
            <div className="imp-btns">
              <button className="btn btn-teal" type="button" onClick={copy}>Copier la liste</button>
              {canShare && <button className="btn btn-line" type="button" onClick={share}>Partager…</button>}
            </div>
            {msg && <p className="form-msg" role="status">{msg}</p>}
          </div>
        )}
        {items.length > 0 && (
          <div className="form-foot" style={{ marginTop: 16, justifyContent: 'flex-start' }}>
            {!confirmClear ? (<>
              <button className="btn btn-line" type="button" onClick={() => onChange(items.filter((x) => !x.done))}>Retirer les articles cochés</button>
              <button className="btn btn-danger" type="button" onClick={() => setConfirmClear(true)}>Vider la liste</button>
            </>) : (<>
              <span className="hint">Vider toute la liste ?</span>
              <button className="btn btn-danger" type="button" onClick={() => { onChange([]); setConfirmClear(false) }}>Oui, vider</button>
              <button className="btn btn-line" type="button" onClick={() => setConfirmClear(false)}>Non</button>
            </>)}
          </div>
        )}
      </div>
    </div>
  )
}
