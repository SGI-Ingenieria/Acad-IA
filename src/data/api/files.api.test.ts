import { describe, expect, test } from 'bun:test'

import { isOfficeDoc, toOfficeViewerUrl } from './files.api'

describe('visor de archivos Office', () => {
  test.each(['plan.doc', 'plan.docx', 'mapa.xls', 'mapa.xlsx'])(
    'reconoce %s',
    (path) => {
      expect(isOfficeDoc(path)).toBe(true)
    },
  )

  test('construye una URL embebida de Google Viewer', () => {
    const source =
      'https://storage.example.com/object/sign/documentos-academicos/mapa.xlsx?token=abc'
    const viewer = new URL(toOfficeViewerUrl(source))

    expect(viewer.origin).toBe('https://docs.google.com')
    expect(viewer.pathname).toBe('/gview')
    expect(viewer.searchParams.get('embedded')).toBe('true')
    expect(viewer.searchParams.get('url')).toBe(source)
  })

  test('fuerza HTTPS para URLs de Supabase', () => {
    const viewer = new URL(
      toOfficeViewerUrl(
        'http://exdkssurzmjnnhgtiama.supabase.co/storage/v1/object/sign/mapa.xlsx?token=abc',
      ),
    )

    expect(viewer.searchParams.get('url')).toStartWith('https://')
  })
})
