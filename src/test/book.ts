import type { PageText, TextRun } from '../pdf/text.ts'

/** Lays out invented pages the way a rulebook PDF stores them. */
export class TestPage {
  private readonly runs: TextRun[] = []
  private y = 740
  private x = 43

  /** Continue at the top of the right column. */
  right(): this {
    this.x = 297
    this.y = 740
    return this
  }
  at(text: string, x: number, y: number, size = 12, font = 'body'): this {
    this.runs.push({ text, x, y, width: text.length * size * 0.45, size, font })
    return this
  }
  private put(text: string, size: number, font: string, dx = 0): this {
    this.y -= size + 6
    return this.at(text, this.x + dx, this.y, size, font)
  }
  chapter = (t: string) => this.put(t, 22, 'title')
  section = (t: string) => this.put(t, 18, 'title')
  entry = (t: string) => this.put(t, 15, 'caps')
  line = (t: string) => this.put(t, 12, 'body')
  indented = (t: string) => this.put(t, 12, 'body', 22)
  /** "Name – text" with a bold name. */
  runIn(name: string, text: string): this {
    this.put(`${name} \u2013 `, 12, 'bold')
    return this.at(text, this.x + (name.length + 3) * 12 * 0.45, this.y)
  }
  /** A stat table across the page. `tag` is "RP" or "XP". */
  block(y: number, name: string, tag: string, cost: string, stats: (string | undefined)[], notes: string[] = []): this {
    this.at(name, 150, y).at(tag, 480, y).at(cost, 520, y)
    this.stats(y - 25, stats).at('Notes', 440, y - 25)
    notes.forEach((n, i) => this.at(n, 380, y - 55 + ((notes.length - 1) / 2 - i) * 14))
    return this
  }
  /** Stat labels, and the values 30 lower. A missing value has no label either. */
  stats(y: number, stats: (string | undefined)[]): this {
    const labels = ['Move', 'Fight', 'Shoot', 'Armour', 'Will', 'Health']
    labels.forEach((l, i) => {
      const v = stats[i]
      if (v === undefined) return
      const middle = 60 + i * 52
      this.at(l, middle - l.length * 2.7, y).at(v, middle - v.length * 2.7, y - 30)
    })
    return this
  }
  page(n: number): PageText {
    this.at(String(n), 300, 20, 24, 'title')
    return { page: n + 2, width: 612, height: 792, runs: this.runs }
  }
}
