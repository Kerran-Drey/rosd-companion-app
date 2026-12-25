import { useState } from 'react'

const MAX_SIDE = 320

/** Shrink a picture to a small JPEG data URL so it is cheap to keep on the device. */
async function toSmallDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.82)
}

/** The hidden file input behind a portrait or a portrait button. */
function PortraitInput({
  src,
  onChange,
  onError,
}: {
  src: string | undefined
  onChange: (src: string) => void
  onError: (error: string | undefined) => void
}) {
  return (
    <input
      type="file"
      accept="image/*"
      aria-label={src ? 'Change portrait' : 'Add portrait'}
      onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        try {
          onChange(await toSmallDataUrl(f))
          onError(undefined)
        } catch {
          onError('That picture could not be read.')
        }
      }}
    />
  )
}

/** Buttons to add, change and remove a portrait, for places that show no placeholder. */
export function PortraitButtons({ src, onChange }: { src: string | undefined; onChange: (src: string | undefined) => void }) {
  const [error, setError] = useState<string>()
  return (
    <>
      <label className="file">
        <span>{src ? 'Change portrait' : 'Add portrait'}</span>
        <PortraitInput src={src} onChange={onChange} onError={setError} />
      </label>
      {src && (
        <button type="button" onClick={() => onChange(undefined)}>
          Remove portrait
        </button>
      )}
      {error && <span className="over">{error}</span>}
    </>
  )
}

/** A round portrait; tap to pick a picture from the phone's gallery or camera. */
export function Portrait({
  src,
  name,
  onChange,
  size = 72,
}: {
  src: string | undefined
  name: string
  onChange?: (src: string | undefined) => void
  size?: number
}) {
  const [error, setError] = useState<string>()
  const initial = name.trim().charAt(0).toUpperCase() || '?'
  const face = src ? (
    <img src={src} alt={`Portrait of ${name || 'this figure'}`} width={size} height={size} />
  ) : (
    <span aria-hidden>{initial}</span>
  )
  if (!onChange) {
    return (
      <span className="portrait" style={{ width: size, height: size }}>
        {face}
      </span>
    )
  }
  return (
    <span className="portrait-edit">
      <label className="portrait" style={{ width: size, height: size }} title={src ? 'Change portrait' : 'Add portrait'}>
        {face}
        <PortraitInput src={src} onChange={onChange} onError={setError} />
        {!src && <span className="portrait-add">+</span>}
      </label>
      {src && (
        <button type="button" className="link" onClick={() => onChange(undefined)}>
          Remove
        </button>
      )}
      {error && <span className="over">{error}</span>}
    </span>
  )
}
