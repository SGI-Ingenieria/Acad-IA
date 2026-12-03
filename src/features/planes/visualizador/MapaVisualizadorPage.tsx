import { useCallback, useEffect, useRef, useState } from 'react'
import { ExternalLink, Loader2, RefreshCw } from 'lucide-react'

import { usePrevisualizarMapa } from '@/data'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

type MapaVisualizadorPageProps = {
  planId: string
}

export function MapaVisualizadorPage({ planId }: MapaVisualizadorPageProps) {
  const { mutateAsync: prepararMapaPreview, isPending } = usePrevisualizarMapa()
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState(false)
  const [previewLoaded, setPreviewLoaded] = useState(false)
  const previewUrlRef = useRef<string | null>(null)

  const cargarPreview = useCallback(async () => {
    setPreviewError(false)
    setPreviewLoaded(false)

    try {
      const preview = await prepararMapaPreview(planId)
      if (previewUrlRef.current) {
        window.URL.revokeObjectURL(previewUrlRef.current)
      }
      previewUrlRef.current = preview.url
      setPreviewUrl(preview.url)
    } catch (error) {
      console.error('Error cargando la previsualización del mapa:', error)
      setPreviewUrl(null)
      setPreviewError(true)
    }
  }, [planId, prepararMapaPreview])

  useEffect(() => {
    void cargarPreview()
    return () => {
      if (previewUrlRef.current) {
        window.URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
      }
    }
  }, [cargarPreview])

  return (
    <section
      aria-labelledby="mapa-visualizador-heading"
      className="bg-muted/40 overflow-hidden rounded-xl"
    >
      <header className="gap-control px-control py-relacionado flex flex-wrap items-center justify-between">
        <div>
          <h1
            id="mapa-visualizador-heading"
            className="text-foreground text-lg font-semibold"
          >
            Visualizador del mapa curricular
          </h1>
          <p className="text-muted-foreground mt-micro text-sm">
            Consulta el Excel generado sin descargarlo.
          </p>
        </div>
        {previewUrl && !isPending && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Abrir el visualizador en nueva pestaña"
                onClick={() =>
                  window.open(previewUrl, '_blank', 'noopener,noreferrer')
                }
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Abrir en nueva pestaña</TooltipContent>
          </Tooltip>
        )}
      </header>

      {isPending || !previewUrl ? (
        <div className="text-muted-foreground gap-relacionado px-seccion py-pagina flex min-h-80 flex-col items-center justify-center">
          {previewError ? (
            <>
              <p className="text-sm">No se pudo generar el visualizador.</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void cargarPreview()}
              >
                <RefreshCw className="mr-relacionado h-4 w-4" />
                Reintentar
              </Button>
            </>
          ) : (
            <>
              <Loader2 size={32} className="motion-safe:animate-spin" />
              <p className="text-sm">Generando vista previa…</p>
            </>
          )}
        </div>
      ) : (
        <div className="relative">
          {!previewLoaded && (
            <div className="text-muted-foreground gap-relacionado bg-muted/40 absolute inset-0 z-10 flex min-h-80 flex-col items-center justify-center">
              <Loader2 size={32} className="motion-safe:animate-spin" />
              <p className="text-sm">Cargando el visualizador…</p>
            </div>
          )}
          <iframe
            src={previewUrl}
            onLoad={() => setPreviewLoaded(true)}
            className="h-200 w-full border-none dark:hue-rotate-180 dark:invert"
            title="Visualizador del mapa curricular"
          />
        </div>
      )}
    </section>
  )
}
