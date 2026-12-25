/** Empty boxes to tick with a pencil; the first `marked` are already filled in. */
export function Boxes({ count, marked = 0 }: { count: number; marked?: number }) {
  return (
    <span className="boxes">
      {Array.from({ length: Math.max(0, count) }, (_, n) => (
        <i key={n} className={n < marked ? 'marked' : undefined} />
      ))}
    </span>
  )
}
