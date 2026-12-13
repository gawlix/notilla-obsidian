/** Kennungen, an denen gerade gearbeitet wird; ein zweiter Aufruf in der Zeit wird übersprungen. */
export class BusySet {
  private readonly ids = new Set<string>()

  has(id: string): boolean {
    return this.ids.has(id)
  }

  keys(): string[] {
    return [...this.ids]
  }

  /** false: war schon belegt, nichts getan. */
  async run(id: string, work: () => Promise<void>): Promise<boolean> {
    if (this.ids.has(id)) return false
    this.ids.add(id)
    try {
      await work()
    } finally {
      this.ids.delete(id)
    }
    return true
  }
}
