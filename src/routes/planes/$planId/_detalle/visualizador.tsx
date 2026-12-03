import { createFileRoute, useParams } from '@tanstack/react-router'

import { MapaVisualizadorPage } from '@/features/planes/visualizador/MapaVisualizadorPage'

export const Route = createFileRoute('/planes/$planId/_detalle/visualizador')({
  component: VisualizadorRoute,
})

function VisualizadorRoute() {
  const { planId } = useParams({
    from: '/planes/$planId/_detalle/visualizador',
  })

  return <MapaVisualizadorPage planId={planId} />
}
