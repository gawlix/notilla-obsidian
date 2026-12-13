// Arten, Status und Einheiten der Literatur wie in Notilla (SlipboxCore/Vault/Literature.swift, LiteratureKinds.swift).

export type KindId = 'buch' | 'hörbuch' | 'film' | 'serie' | 'podcast' | 'artikel' | 'video' | 'dokument' | 'gesetz'
export type Status = 'vorgemerkt' | 'dabei' | 'fertig'
export type Unit = 'seiten' | 'folgen' | 'minuten' | 'kapitel' | 'staffeln' | 'paragraphen'

export interface CustomKind {
  id: string
  name: string
  singular: string | null
  base: KindId
  prefix: string
  unit: Unit | null
}

export interface KindInfo {
  id: string
  /** Grundart (bei eigenen Arten „Verhält sich wie“). */
  base: KindId
  plural: string
  singular: string
  creator: string
  aspect: number
  tracksProgress: boolean
  units: Unit[]
  prefix: string
  platforms: string[]
  again: string
  zettelHeading: string
  /** Überschrift über den eigenen Notizen auf der Werkseite. */
  notesHeading: string
  custom: boolean
}

/** Reiter-Reihenfolge (Gesetze bleiben in Teil 3 draußen). */
export const KIND_ORDER: readonly KindId[] = ['buch', 'hörbuch', 'film', 'serie', 'podcast', 'artikel', 'video', 'dokument']
export const STATUSES: readonly Status[] = ['vorgemerkt', 'dabei', 'fertig']

const fold = (s: string): string => s.trim().normalize('NFC').toLowerCase()

const KIND_WORDS: Record<string, KindId> = {
  buch: 'buch', bücher: 'buch', book: 'buch',
  hörbuch: 'hörbuch', hörbücher: 'hörbuch', hoerbuch: 'hörbuch', hoerbuecher: 'hörbuch', audiobook: 'hörbuch', audiobooks: 'hörbuch',
  film: 'film', filme: 'film', movie: 'film',
  serie: 'serie', serien: 'serie', series: 'serie',
  podcast: 'podcast', podcasts: 'podcast',
  artikel: 'artikel', article: 'artikel',
  video: 'video', videos: 'video', youtube: 'video',
  dokument: 'dokument', dokumente: 'dokument', document: 'dokument', pdf: 'dokument',
  gesetz: 'gesetz', law: 'gesetz',
}

export function parseKind(raw: unknown): KindId | null {
  if (typeof raw !== 'string') return null
  return KIND_WORDS[fold(raw)] ?? null
}

const STATUS_WORDS: Record<string, Status> = {
  vorgemerkt: 'vorgemerkt', leseliste: 'vorgemerkt', merkliste: 'vorgemerkt',
  dabei: 'dabei', 'am lesen': 'dabei', 'am schauen': 'dabei', 'am hören': 'dabei',
  fertig: 'fertig', gelesen: 'fertig', gesehen: 'fertig', gehört: 'fertig',
}

export function parseStatus(raw: unknown): Status | null {
  if (typeof raw !== 'string') return null
  return STATUS_WORDS[fold(raw)] ?? null
}

const UNIT_WORDS: Record<string, Unit> = {
  seiten: 'seiten', seite: 'seiten', folgen: 'folgen', folge: 'folgen', minuten: 'minuten', minute: 'minuten', min: 'minuten',
  kapitel: 'kapitel', staffeln: 'staffeln', staffel: 'staffeln', paragraphen: 'paragraphen', paragraph: 'paragraphen', '§': 'paragraphen',
}

export function parseUnit(raw: unknown): Unit | null {
  if (typeof raw !== 'string') return null
  return UNIT_WORDS[fold(raw)] ?? null
}

interface Builtin { singular: string; plural: string; creator: string; oldUnit: Unit }
const BUILTIN: Record<KindId, Builtin> = {
  buch: { singular: 'Buch', plural: 'Bücher', creator: 'Autor', oldUnit: 'seiten' },
  hörbuch: { singular: 'Hörbuch', plural: 'Hörbücher', creator: 'Autor', oldUnit: 'minuten' },
  film: { singular: 'Film', plural: 'Filme', creator: 'Regie', oldUnit: 'minuten' },
  serie: { singular: 'Serie', plural: 'Serien', creator: 'Regie', oldUnit: 'folgen' },
  podcast: { singular: 'Podcast', plural: 'Podcasts', creator: 'Host', oldUnit: 'folgen' },
  artikel: { singular: 'Artikel', plural: 'Artikel', creator: 'Autor', oldUnit: 'seiten' },
  video: { singular: 'Video', plural: 'Videos', creator: 'Kanal', oldUnit: 'minuten' },
  dokument: { singular: 'Dokument', plural: 'Dokumente', creator: 'Autor', oldUnit: 'seiten' },
  gesetz: { singular: 'Gesetz', plural: 'Gesetze', creator: 'Herausgeber', oldUnit: 'paragraphen' },
}

const SCREEN = ['Netflix', 'Prime Video', 'Disney+', 'Apple TV+', 'Paramount+', 'WOW', 'RTL+', 'Joyn', 'MagentaTV',
  'ARD/ZDF Mediathek', 'YouTube', 'Kino', 'DVD/Blu-ray']
const AUDIO = ['Audible', 'Spotify', 'Apple Books', 'BookBeat', 'Nextory', 'Storytel', 'Onleihe/Libby']

function baseUnits(k: KindId): Unit[] {
  switch (k) {
    case 'buch': case 'hörbuch': case 'dokument': return ['kapitel', BUILTIN[k].oldUnit]
    case 'serie': return ['staffeln', 'folgen']
    case 'film': case 'gesetz': return []
    default: return [BUILTIN[k].oldUnit]
  }
}

function aspectOf(k: KindId): number {
  if (k === 'podcast' || k === 'hörbuch') return 1
  if (k === 'video') return 9 / 16
  return 1.5
}

function prefixOf(k: KindId): string {
  switch (k) {
    case 'buch': case 'dokument': case 'artikel': return 'S.'
    case 'hörbuch': case 'podcast': case 'video': return 'Min.'
    case 'gesetz': return '§'
    default: return ''
  }
}

function againOf(k: KindId): string {
  switch (k) {
    case 'film': case 'serie': case 'video': return 'Erneut ansehen'
    case 'hörbuch': case 'podcast': return 'Erneut hören'
    default: return 'Erneut lesen'
  }
}

function builtinInfo(k: KindId): KindInfo {
  const b = BUILTIN[k]
  return {
    id: k, base: k, plural: b.plural, singular: b.singular, creator: b.creator, aspect: aspectOf(k),
    tracksProgress: k !== 'film' && k !== 'gesetz', units: baseUnits(k), prefix: prefixOf(k),
    platforms: k === 'serie' || k === 'film' ? [...SCREEN] : k === 'hörbuch' ? [...AUDIO] : [],
    again: againOf(k), zettelHeading: k === 'serie' ? 'Zettel aus der Serie' : `Zettel aus dem ${b.singular}`,
    notesHeading: k === 'serie' ? 'Meine Notizen zur Serie' : `Meine Notizen zum ${b.singular}`, custom: false,
  }
}

/** Art eines Werks: feste Art (`buch`) oder Kennung einer eigenen Art; null ohne bekannte Art. */
export function resolveKind(raw: unknown, custom: readonly CustomKind[]): string | null {
  if (typeof raw !== 'string') return null
  const fixed = parseKind(raw)
  if (fixed !== null && fixed !== 'gesetz') return fixed
  const v = fold(raw)
  if (v !== '') {
    const own = custom.find((c) => [c.id, c.name, c.singular ?? ''].some((x) => x !== '' && fold(x) === v))
    if (own) return own.id
  }
  return fixed
}

export function kindInfo(id: string, custom: readonly CustomKind[] = []): KindInfo | null {
  const fixed = (Object.keys(BUILTIN) as KindId[]).find((k) => k === id)
  if (fixed) return builtinInfo(fixed)
  const c = custom.find((x) => x.id === id)
  if (!c) return null
  const base = builtinInfo(c.base)
  const units = !base.tracksProgress ? [] : c.unit ? [c.unit, ...base.units.filter((u) => u !== c.unit)] : base.units
  return { ...base, id: c.id, plural: c.name, singular: c.singular ?? c.name, units, prefix: c.prefix, custom: true }
}

const LAW_NAMES = new Set(['gesetz', 'gesetze'])

/** Gesetz: feste Art „gesetz“ oder eine eigene Art mit Fundstelle „§“ bzw. Namen „Gesetz(e)“ (Notilla 15.10./17.10.). */
export function isLawKind(id: string | null, custom: readonly CustomKind[]): boolean {
  if (id === null) return false
  if (id === 'gesetz') return true
  const c = custom.find((x) => x.id === id)
  if (!c) return false
  return c.prefix === '§' || c.base === 'gesetz' || [c.id, c.name, c.singular ?? ''].some((x) => LAW_NAMES.has(fold(x)))
}

export function statusName(s: Status): string {
  return s === 'vorgemerkt' ? 'Vorgemerkt' : s === 'dabei' ? 'Dabei' : 'Fertig'
}

/** Name eines Status je Art: Leseliste/Am Lesen/Gelesen, Merkliste/Am Schauen/Gesehen, Merkliste/Am Hören/Gehört. */
export function statusLabel(status: Status, kind: string | null, custom: readonly CustomKind[] = []): string {
  const base = kind === null ? null : kindInfo(kind, custom)?.base ?? null
  switch (base) {
    case 'buch': case 'artikel': case 'dokument':
      return status === 'vorgemerkt' ? 'Leseliste' : status === 'dabei' ? 'Am Lesen' : 'Gelesen'
    case 'film': case 'serie': case 'video':
      return status === 'vorgemerkt' ? 'Merkliste' : status === 'dabei' ? 'Am Schauen' : 'Gesehen'
    case 'podcast': case 'hörbuch':
      return status === 'vorgemerkt' ? 'Merkliste' : status === 'dabei' ? 'Am Hören' : 'Gehört'
    default:
      return statusName(status)
  }
}

export function statusChoices(kind: string | null, current: Status | null, custom: readonly CustomKind[] = []): Status[] {
  const base = kind === null ? null : kindInfo(kind, custom)?.base ?? null
  if (base === 'film' && current !== 'dabei') return ['vorgemerkt', 'fertig']
  return [...STATUSES]
}

export const UNIT_PLURAL: Record<Unit, string> = {
  seiten: 'Seiten', folgen: 'Folgen', minuten: 'Minuten', kapitel: 'Kapiteln', staffeln: 'Staffeln', paragraphen: 'Paragraphen',
}
export const UNIT_SINGLE: Record<Unit, string> = {
  seiten: 'Seite', folgen: 'Folge', minuten: 'Minute', kapitel: 'Kapitel', staffeln: 'Staffel', paragraphen: 'Paragraph',
}
/** „+1“ lohnt sich bei Kapiteln, Staffeln, Folgen, Paragraphen. */
export const stepsUnit = (u: Unit): boolean => u === 'kapitel' || u === 'staffeln' || u === 'folgen' || u === 'paragraphen'
/** Schlüssel der Zahlen im Frontmatter. */
export const unitKey = (u: Unit): 'kapitel' | 'staffel' | 'fortschritt' => (u === 'kapitel' ? 'kapitel' : u === 'staffeln' ? 'staffel' : 'fortschritt')

/** `.arten.json` lesen (Notilla CustomKindFile.decode); Unlesbares ergibt keine Arten. */
export function parseCustomKinds(json: string): CustomKind[] {
  let raw: unknown
  try { raw = JSON.parse(json) } catch { return [] }
  if (typeof raw !== 'object' || raw === null) return []
  const list = (raw as { arten?: unknown }).arten
  if (!Array.isArray(list)) return []
  const out: CustomKind[] = []
  const seen = new Set<string>()
  for (const e of list) {
    if (typeof e !== 'object' || e === null) continue
    const r = e as Record<string, unknown>
    const id = typeof r['id'] === 'string' ? fold(r['id']) : ''
    const name = typeof r['name'] === 'string' ? r['name'].trim() : ''
    const base = typeof r['wie'] === 'string' ? parseKind(r['wie']) : null
    if (id === '' || name === '' || parseKind(id) !== null || base === null || seen.has(id)) continue
    seen.add(id)
    const single = typeof r['einzahl'] === 'string' ? r['einzahl'].trim() : ''
    const prefix = typeof r['fundstelle'] === 'string' ? r['fundstelle'].trim().slice(0, 12).trim() : ''
    out.push({ id, name, singular: single === '' ? null : single, base, prefix, unit: parseUnit(r['einheit']) })
  }
  return out
}
