export type Ing = { q: number | null; u: string; n: string }
export type RecipeInput = {
  nom: string; auteur: string; type: string; p: number; t: number; d: number; s: string[]; veg: boolean
  desc: string; tip: string; ing: Ing[]; e: string[]; cat?: string
}

export const SEASONS: Array<[string, string]> = [['printemps', 'Printemps'], ['ete', 'Été'], ['automne', 'Automne'], ['hiver', 'Hiver']]
export const ALL_SEASONS = SEASONS.map((s) => s[0])
export const TYPES = ['Entrée', 'Plat', 'Soupe', 'Dessert']
export const CATS = ['Apéro & sirops', 'Entrées froides', 'Entrées chaudes', 'Potages & veloutés', 'Tartes salées & pizzas', 'Poissons & crustacés', 'Viandes & volailles', 'Légumes & gratins', 'Spécialités', 'Pâtisserie', 'Glaces & sorbets']
export function catOf(r: { cat?: string; type: string }) {
  if (r.cat) return r.cat
  return r.type === 'Soupe' ? 'Potages & veloutés' : r.type === 'Dessert' ? 'Pâtisserie' : r.type === 'Entrée' ? 'Entrées chaudes' : 'Spécialités'
}
export function typeOfCat(c: string) {
  if (c === 'Potages & veloutés') return 'Soupe'
  if (c === 'Pâtisserie' || c === 'Glaces & sorbets') return 'Dessert'
  if (c.startsWith('Entrées') || c === 'Apéro & sirops') return 'Entrée'
  return 'Plat'
}
export const STAPLES = ['sel', 'poivre', 'huile', 'eau', 'sucre', 'beurre', 'farine']

export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ')
export const seasonLabel = (id: string) => (SEASONS.find((s) => s[0] === id) ?? [id, id])[1]
export const diffName = (d: number) => ['Facile', 'Moyen', 'Ambitieux'][Math.min(3, Math.max(1, d)) - 1]
export const diffTxt = (d: number) => '●'.repeat(d) + '○'.repeat(3 - d)
export function fmtTime(m: number) {
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : '')
}
export function currentSeason(d: Date) {
  const m = d.getMonth() + 1, day = d.getDate()
  if ((m === 3 && day >= 20) || m === 4 || m === 5 || (m === 6 && day < 21)) return 'printemps'
  if (m === 6 || m === 7 || m === 8 || (m === 9 && day < 22)) return 'ete'
  if (m === 9 || m === 10 || m === 11 || (m === 12 && day < 21)) return 'automne'
  return 'hiver'
}
export function fmtQty(q: number | null) {
  if (q == null) return ''
  if (q >= 10) return String(Math.round(q / 5) * 5)
  const whole = Math.floor(q), rest = q - whole
  const fr: Array<[number, string]> = [[0.25, '¼'], [0.5, '½'], [0.75, '¾'], [0.33, '⅓']]
  for (const [v, s] of fr) if (Math.abs(rest - v) < 0.06) return (whole ? whole + ' ' : '') + s
  if (rest < 0.06) return String(whole)
  return String(Math.round(q * 10) / 10).replace('.', ',')
}

const UNITS = ['kg', 'g', 'mg', 'l', 'dl', 'cl', 'ml', 'c. à s.', 'c. à c.', 'c/s', 'c/c', 'cs', 'cc', 'pincées', 'pincée', 'gousses', 'gousse', 'tranches', 'tranche', 'bouquets', 'bouquet', 'feuilles', 'feuille', 'branches', 'branche', 'bottes', 'botte', 'sachets', 'sachet', 'verres', 'verre', 'tasses', 'tasse', 'cm']
export function parseIng(line: string): Ing {
  const m = line.trim().match(/^(\d+(?:[.,]\d+)?|\d+\/\d+|½|¼|¾)\s*(.*)$/)
  if (!m) return { q: null, u: '', n: line.trim() }
  const raw = m[1]
  let q: number
  if (raw === '½') q = 0.5
  else if (raw === '¼') q = 0.25
  else if (raw === '¾') q = 0.75
  else if (raw.includes('/')) { const [a, b] = raw.split('/'); q = Number(a) / Number(b) }
  else q = parseFloat(raw.replace(',', '.'))
  let rest = m[2].trim(), u = ''
  const low = rest.toLowerCase()
  for (const unit of UNITS) {
    if (low.startsWith(unit + ' ') || low === unit) {
      u = unit === 'c/s' || unit === 'cs' ? 'c. à s.' : unit === 'c/c' || unit === 'cc' ? 'c. à c.' : unit
      rest = rest.slice(unit.length).trim()
      break
    }
  }
  rest = rest.replace(/^(de |d’|d')/i, '')
  return { q: Number.isFinite(q) ? q : null, u, n: rest || line.trim() }
}
export const ingToLine = (i: Ing) => (i.q == null ? '' : fmtQty(i.q) + ' ') + (i.u ? i.u + ' ' : '') + i.n

export function cleanExtracted(r: unknown): RecipeInput | null {
  if (!r || typeof r !== 'object') return null
  const o = r as Record<string, unknown>
  const lines = (v: unknown) => (Array.isArray(v) ? v : String(v ?? '').split('\n')).map((x) => String(x).trim()).filter(Boolean)
  const s = (Array.isArray(o.s) ? o.s : []).map(String).filter((x) => ALL_SEASONS.includes(x))
  const out: RecipeInput = {
    nom: String(o.nom ?? '').trim(),
    auteur: String(o.auteur ?? '').trim(),
    type: TYPES.includes(String(o.type)) ? String(o.type) : 'Plat',
    p: Math.max(1, Math.round(Number(o.p)) || 4),
    t: Math.max(1, Math.round(Number(o.t)) || 30),
    d: Math.min(3, Math.max(1, Math.round(Number(o.d)) || 1)),
    s: s.length ? s : ALL_SEASONS,
    veg: !!o.veg,
    desc: String(o.desc ?? '').trim(),
    tip: String(o.tip ?? '').trim(),
    ing: lines(o.ing).map(parseIng),
    e: lines(o.e),
    cat: CATS.includes(String(o.cat)) ? String(o.cat) : undefined,
  }
  if (!out.s.length) out.s = ALL_SEASONS
  return out.nom && (out.ing.length || out.e.length) ? out : null
}

export async function prepImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85).split(',')[1]
}

export async function docxText(file: File): Promise<string> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const f = zip.file('word/document.xml')
  if (!f) throw new Error('docx')
  let xml = await f.async('string')
  xml = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '')
  const paras = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []
  const tmp = document.createElement('textarea')
  return paras.map((p) => {
    tmp.innerHTML = (p.match(/<w:t[^>]*>[^<]*<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join('')
    return tmp.value
  }).join('\n')
}

export async function pdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  let out = ''
  for (let i = 1; i <= pdf.numPages; i++) {
    const c = await (await pdf.getPage(i)).getTextContent()
    out += c.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join('') + '\n\n'
  }
  return out
}

export function chunks(text: string, size: number) {
  const paras = text.replace(/\n{3,}/g, '\n\n').split('\n'), out: string[] = []
  let cur = ''
  for (const p of paras) { if (cur.length + p.length > size && cur) { out.push(cur); cur = '' } cur += p + '\n' }
  if (cur.trim()) out.push(cur)
  return out
}
