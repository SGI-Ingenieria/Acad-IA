import {
  useNavigate,
  useRouterState,
  createFileRoute,
} from '@tanstack/react-router'
import {
  AlertTriangle,
  Calculator,
  Download,
  Eye,
  ExternalLink,
  GitBranch,
  Hash,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react'
import {
  useMemo,
  useState,
  useEffect,
  Fragment,
  useRef,
  useLayoutEffect,
  useCallback,
  lazy,
  Suspense,
} from 'react'

import type {
  AsignaturaMapa,
  ContextoMapa,
  PayloadAjustarCreditosHoras,
  PayloadAsignarAsignatura,
  PayloadMejorarCampo,
  PayloadProponerPrerrequisito,
  PayloadProponerParaCelda,
  PayloadReorganizarMapa,
  ResultadoAjustarCreditosHoras,
  ResultadoAsignarAsignatura,
  ResultadoMejorarCampo,
  ResultadoProponerPrerrequisito,
  ResultadoProponerParaCelda,
  ResultadoReorganizarMapa,
  TipoAsignatura,
} from '@/data'
import type {
  GrupoElectivoPlan,
  OperacionGrupoElectivo,
} from '@/data/api/gruposElectivos.api'
import type { EspacioAreaComun } from '@/data/types/areaComun'
import type { OpcionesAccionAgente } from '@/features/agente'
import type { Asignatura } from '@/types/plan'
import type { CSSProperties } from 'react'

import { AlertaConflicto } from '@/components/asignaturas/detalle/mapa/AlertaConflicto'
import AsignaturaCardItem from '@/components/planes/detalle/mapa/AsignaturaCardItem'
import {
  showAppAlert,
  showAppConfirm,
  showAppPrompt,
} from '@/components/ui/app-alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EditableNumber } from '@/components/ui/editable-number'
import { EditableSelect } from '@/components/ui/editable-select'
import { EditableText } from '@/components/ui/editable-text'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { MapTabSkeleton } from '@/components/ui/route-pending-skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  useExportarMapaExcel,
  usePrevisualizarMapa,
  usePlan,
  usePlanAsignaturas,
  usePlanLineas,
  useUpdateAsignatura,
  useUpdatePlanFields,
  useUpdatePlanDesignPhase,
} from '@/data'
import {
  requestAdminOverrideReason,
  usePlanCapabilities,
} from '@/data/auth/planCapabilities'
import { useAreaComun } from '@/data/hooks/useAreaComun'
import {
  useGruposElectivos,
  useGestionarGrupoElectivo,
} from '@/data/hooks/useGruposElectivos'
import { usePermissions } from '@/data/hooks/usePermissions'
import { AccionAgente, useAccionAgente } from '@/features/agente'
import { AreaComunControl } from '@/features/planes/area-comun/AreaComunControl'
import { GrupoSeriacionControl } from '@/features/planes/area-comun/GrupoSeriacionControl'
import { BarraVistaCurricular } from '@/features/planes/curriculo/BarraVistaCurricular'
import { GrupoElectivoPropio } from '@/features/planes/electivas/GrupoElectivoPropio'
import {
  Flip,
  gsap,
  organicDuration,
  organicEase,
  prefersReducedMotion,
} from '@/lib/animations'
import { nombreBloqueAreaComun } from '@/lib/area-comun-bloques'
import {
  aristasSeriacionGrupos,
  esAlternativaElectiva,
  espaciosSeriacionAreaComun,
} from '@/lib/area-comun-seriacion'
import { descripcionBloque } from '@/lib/bloques-conocimiento'
import { formatCiclo, nombreTipoCiclo } from '@/lib/ciclo-utils'
import { HORAS_POR_CREDITO } from '@/lib/creditos-utils'
import { alternativasSinDuplicarCarga } from '@/lib/grupos-electivos'
import {
  colorLineaCurricular,
  PALETA_LINEAS_CURRICULARES,
} from '@/lib/linea-curricular-colors'
import { getPlanDisplayName } from '@/lib/plan-display'
import { obtenerCadenaSeriacion } from '@/lib/seriacion-mapa'
import { notify } from '@/lib/toast'
import { cn } from '@/lib/utils'

const VisualizadorSeriacionModal = lazy(() =>
  import('@/components/planes/detalle/mapa/VisualizadorSeriacionModal').then(
    (m) => ({ default: m.VisualizadorSeriacionModal }),
  ),
)

// --- Mapeadores (Fuera del componente para mayor limpieza) ---
type LineaCurricularUI = {
  id: string
  nombre: string
  orden: number
  color: string
  /**
   * Descripción del bloque de conocimiento que la línea representa. Es un solo
   * texto libre: las tres preguntas que antes eran tres campos obligatorios
   * (qué cuerpo de conocimiento organiza, qué aporta al perfil de egreso, qué
   * queda fuera) viven ahora en el placeholder, porque son una guía para
   * escribir, no un formulario que rellenar.
   */
  descripcion: string
}

/**
 * Texto único del bloque a partir de la fila. `proposito` es la columna
 * canónica; `aporte_perfil_egreso` y `alcance_formativo` son de la versión
 * anterior —que pedía los tres por separado— y se conservan al leer para no
 * perder lo ya escrito. Al guardar se consolidan en `proposito` y las otras
 * dos quedan a null.
 */
type CardRect = {
  x: number
  y: number
  width: number
  height: number
}

const mapLineasToLineaCurricular = (
  lineasApi: Array<any> = [],
): Array<LineaCurricularUI> => {
  return lineasApi.map((linea, index) => ({
    id: linea.id,
    nombre: linea.nombre,
    orden: linea.orden ?? 0,
    color: colorLineaCurricular(linea, index),
    descripcion: descripcionBloque(linea),
  }))
}

const mapAsignaturasToAsignaturas = (
  asigApi: Array<any> = [],
): Array<Asignatura> => {
  return asigApi.map((asig) => {
    return {
      id: asig.id,
      grupoElectivoId: asig.grupo_electivo_id,
      areaComunOrigenId: asig.area_comun_origen_id,
      bloqueAreaComun:
        asig.meta_origen &&
        typeof asig.meta_origen === 'object' &&
        !Array.isArray(asig.meta_origen) &&
        typeof asig.meta_origen.bloque === 'string'
          ? asig.meta_origen.bloque
          : null,
      clave: asig.codigo,
      nombre: asig.nombre,
      creditos: asig.creditos ?? 0,
      ciclo: asig.numero_ciclo ?? null,
      lineaCurricularId: asig.linea_plan_id ?? null,
      tipo: asig.tipo,
      estado: asig.estado ?? 'borrador',
      orden: asig.orden_celda ?? 0,
      // Mapeo directo de los nuevos campos de la API
      hd: asig.horas_academicas ?? 0,
      hi: asig.horas_independientes ?? 0,
      prerrequisito_asignatura_id: asig.prerrequisito_asignatura_id ?? null,
    }
  })
}

const BLOQUES_AREA_COMUN = [
  {
    nombre: 'Pensamiento y Comunicación',
    alias: [],
    color: '#5798c9',
    materias: 2,
    horas: 96,
  },
  {
    nombre: 'Humanismo y Sociedad',
    alias: ['Humanismo Sociedad'],
    color: '#152c72',
    materias: 6,
    horas: 192,
  },
  {
    nombre: 'Lengua Extranjera',
    alias: [],
    color: '#f43b1c',
    materias: 2,
    horas: 144,
  },
  {
    nombre: 'Emprendimiento y Sostenibilidad',
    alias: ['Emprendimiento Sustentabilidad', 'Emprendimiento Sostenibilidad'],
    color: '#8d110b',
    materias: 3,
    horas: 144,
  },
]

function colorBloqueAreaComun(nombre: string | null | undefined) {
  return BLOQUES_AREA_COMUN.find(
    (bloque) => bloque.nombre === nombre || bloque.alias.includes(nombre ?? ''),
  )?.color
}

function AreaComunBloquesLegend({
  bloqueFijado,
  onHighlight,
  onToggle,
}: {
  bloqueFijado: string | null
  onHighlight: (bloque: string | null) => void
  onToggle: (bloque: string) => void
}) {
  return (
    <section
      aria-label="Bloques de Área común"
      className="gap-x-relacionado gap-y-micro flex flex-wrap items-center justify-end text-xs"
    >
      <span className="text-muted-foreground mr-micro text-xs font-medium">
        Bloques de Área común
      </span>
      {BLOQUES_AREA_COMUN.map((bloque) => {
        const estaFijado = bloqueFijado === bloque.nombre
        return (
          <button
            key={bloque.nombre}
            type="button"
            aria-label={`${estaFijado ? 'Quitar resaltado de' : 'Resaltar'} ${bloque.nombre}`}
            aria-pressed={estaFijado}
            onMouseEnter={() => onHighlight(bloque.nombre)}
            onMouseLeave={() => onHighlight(null)}
            onFocus={() => onHighlight(bloque.nombre)}
            onBlur={() => onHighlight(null)}
            onClick={() => onToggle(bloque.nombre)}
            className="gap-micro focus-visible:ring-ring/50 px-micro py-micro hover:bg-muted/40 inline-flex items-center rounded-md text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <span
              className="size-3 rounded-sm border-2 transition-colors"
              style={{
                borderColor: bloque.color,
                backgroundColor: estaFijado
                  ? bloque.color
                  : `color-mix(in oklch, ${bloque.color} 22%, transparent)`,
              }}
              aria-hidden="true"
            />
            <span className="text-foreground/85">{bloque.nombre}</span>
            <span className="text-muted-foreground tabular-nums">
              {bloque.materias} · {bloque.horas} h
            </span>
          </button>
        )
      })}
    </section>
  )
}

/** Posición de una asignatura en el mapa: lo mínimo para deshacer un movimiento. */
type PosicionAsignatura = {
  id: string
  ciclo: number | null
  lineaCurricularId: string | null
}

// --- Subcomponentes ---
// Asignación directa desde la celda: un `+` discreto que abre un buscador con
// las asignaturas pendientes. Solo se renderiza mientras quede alguna.
//
// En modo agente ese mismo `+` deja de abrir el buscador y le pide a la IA que
// elija la pendiente que encaja en esta línea y este ciclo. Es la celda —y no un
// aviso global— quien muestra el rechazo razonado, porque el motivo depende de
// la celda concreta ("ninguna pendiente encaja en Ciencias básicas, 1.º").
function CeldaAgregarAsignatura({
  disponibles,
  ariaLabel,
  onSelect,
  opcionesAgente,
}: {
  disponibles: Array<Asignatura>
  ariaLabel: string
  onSelect: (asignaturaId: string) => void
  opcionesAgente: OpcionesAccionAgente<
    ResultadoProponerParaCelda,
    PosicionAsignatura
  >
}) {
  const [open, setOpen] = useState(false)
  const agente = useAccionAgente(opcionesAgente)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={ariaLabel}
              className={cn(
                'flex min-h-9 w-full flex-1 items-center justify-center rounded-lg transition-colors',
                'text-muted-foreground/20 hover:text-foreground hover:bg-muted/50',
                'focus-visible:ring-ring/40 focus-visible:text-foreground focus-visible:ring-2 focus-visible:outline-none',
                open && 'text-foreground bg-muted/50',
                agente.halo.className,
              )}
              style={agente.halo.style}
              {...agente.props}
            >
              <Plus
                className={cn('h-4 w-4', agente.ejecutando && 'animate-pulse')}
                aria-hidden
              />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {agente.enModoAgente
            ? 'Que la IA elija una pendiente para esta celda'
            : 'Asignar aquí una pendiente'}
        </TooltipContent>
      </Tooltip>

      {agente.rechazo && (
        <p className="text-muted-foreground animate-in fade-in px-micro pb-micro text-[11px] leading-snug">
          {agente.rechazo}
        </p>
      )}
      <PopoverContent className="w-72" spacing="flush" align="start">
        <Command>
          <CommandInput placeholder="Buscar asignatura pendiente..." />
          <CommandList>
            <CommandEmpty>Sin coincidencias.</CommandEmpty>
            <CommandGroup>
              {disponibles.map((asignatura) => (
                <CommandItem
                  key={asignatura.id}
                  value={`${asignatura.clave} ${asignatura.nombre}`}
                  onSelect={() => {
                    setOpen(false)
                    onSelect(asignatura.id)
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {asignatura.nombre}
                  </span>
                  <span className="text-muted-foreground ml-relacionado shrink-0 text-xs tabular-nums">
                    {asignatura.creditos} cr
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function hexToRgba(hex: string, alpha: number) {
  const clean = hex.replace('#', '')
  const bigint = parseInt(clean, 16)
  const r = (bigint >> 16) & 255
  const g = (bigint >> 8) & 255
  const b = bigint & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Trazo de seriación cuando alguno de los extremos no tiene línea asignada. */
const SERIACION_COLOR_NEUTRO = 'oklch(from var(--muted-foreground) l c h)'

function getBezierPath(source: CardRect, target: CardRect): string {
  const startX = source.x + source.width
  const startY = source.y + source.height / 2
  const endX = target.x
  const endY = target.y + target.height / 2
  const bend = Math.max(64, Math.abs(endX - startX) * 0.35)

  return `M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`
}

export const Route = createFileRoute('/planes/$planId/_detalle/mapa')({
  component: MapaCurricularPage,
})

function MapaCurricularPage() {
  const { planId } = Route.useParams() // Idealmente usa el ID de la ruta
  const navigate = useNavigate({ from: Route.fullPath })
  const scrollToMapaPendientes = useRouterState({
    select: (state) => state.location.state.scrollToMapaPendientes,
  })
  const { data } = usePlan(planId)
  const { roleKeys } = usePermissions()
  const capabilities = usePlanCapabilities(data)
  const canEditMapa = capabilities.canEditAsignaturas
  const { data: areaComun } = useAreaComun(planId)
  const { data: gruposPropios = [], error: errorGrupos } =
    useGruposElectivos(planId)
  const gestionGrupo = useGestionarGrupoElectivo(planId)
  const [grupoArrastradoId, setGrupoArrastradoId] = useState<string | null>(
    null,
  )
  const lineaComunId = areaComun?.incorporacion?.linea_id
  const [totalCiclos, setTotalCiclos] = useState(0)
  const { data: asignaturaApi, isLoading: loadingAsig } =
    usePlanAsignaturas(planId)
  const { data: lineasApi, isLoading: loadingLineas } = usePlanLineas(planId)
  const [asignaturas, setAsignaturas] = useState<Array<Asignatura>>([])
  const esPlanAreaComun = data?.categoria === 'AREA_COMUN'
  const lineas = useMemo(() => {
    const lineasPlan = mapLineasToLineaCurricular(lineasApi)
    if (!data || esPlanAreaComun || !areaComun || !asignaturaApi) {
      return lineasPlan
    }

    // Las filas antiguas vacías no representan una incorporación.
    return lineasPlan.filter(
      (linea) =>
        linea.id === lineaComunId ||
        (linea.nombre !== 'Área curricular común' &&
          linea.nombre !== '2. Área curricular común' &&
          linea.nombre !== 'Área curricular común básica') ||
        asignaturaApi.some(
          (asignatura) => asignatura.linea_plan_id === linea.id,
        ),
    )
  }, [lineasApi, data, esPlanAreaComun, areaComun, asignaturaApi, lineaComunId])
  const [draggedAsignatura, setDraggedAsignatura] = useState<string | null>(
    null,
  )
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [electivaActiva, setElectivaActiva] = useState<EspacioAreaComun | null>(
    null,
  )
  const { mutateAsync: updateAsignatura } = useUpdateAsignatura()
  const { mutate: updatePlanFields } = useUpdatePlanFields()
  const { mutate: actualizarFaseDiseno } = useUpdatePlanDesignPhase()
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean
    resolve: (value: boolean) => void
    mensaje: string
  } | null>(null)

  const [hoveredAsignaturaId, setHoveredAsignaturaId] = useState<string | null>(
    null,
  )
  const [bloqueEnHover, setBloqueEnHover] = useState<string | null>(null)
  const [bloqueFijado, setBloqueFijado] = useState<string | null>(null)
  const bloqueDestacado = bloqueEnHover ?? bloqueFijado
  const [cardRects, setCardRects] = useState<Partial<Record<string, CardRect>>>(
    {},
  )
  const mapOverlayRef = useRef<HTMLDivElement>(null)
  const cardRefs = useRef<Record<string, HTMLElement | null>>({})
  const contenedorMapaRef = useRef<HTMLDivElement>(null)
  const flipMapaRef = useRef<ReturnType<typeof Flip.getState> | null>(null)

  useEffect(() => {
    if (!scrollToMapaPendientes || loadingAsig || loadingLineas) return

    const frame = window.requestAnimationFrame(() => {
      contenedorMapaRef.current?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
        block: 'end',
      })
    })

    return () => window.cancelAnimationFrame(frame)
  }, [loadingAsig, loadingLineas, scrollToMapaPendientes])

  /**
   * Congela la posición actual de las tarjetas para animar el reacomodo que
   * viene. Se llama justo antes de mutar el estado, no después: `Flip` necesita
   * el "antes" real, y una vez que React repinta ya no hay forma de recuperarlo.
   *
   * Se consulta el DOM en vez de `cardRefs` porque la bandeja de pendientes no
   * está en ese registro y sus tarjetas también viajan al mapa.
   */
  const capturarLayoutMapa = () => {
    if (prefersReducedMotion()) return
    const tarjetas =
      contenedorMapaRef.current?.querySelectorAll('[data-flip-id]')
    if (!tarjetas || tarjetas.length === 0) return
    flipMapaRef.current = Flip.getState(tarjetas)
  }

  const [selectedVisualizacion, setSelectedVisualizacion] =
    useState<Asignatura | null>(null)
  const [isVisualizadorOpen, setIsVisualizadorOpen] = useState(false)

  const handleViewSeriacion = (asignatura: Asignatura) => {
    setSelectedVisualizacion(asignatura)
    setIsVisualizadorOpen(true)
  }
  const validarConInterrupcion = async (
    asignaturaId: string,
    nuevoCiclo: number | null,
  ): Promise<boolean> => {
    const asignatura = asignaturas.find((a) => a.id === asignaturaId)
    if (!asignatura) return true

    if (nuevoCiclo === null) {
      const materiasConflicto = asignaturas.filter(
        (a) =>
          a.id !== asignatura.id &&
          (asignatura.prerrequisito_asignatura_id === a.id ||
            a.prerrequisito_asignatura_id === asignatura.id),
      )

      if (
        !asignatura.prerrequisito_asignatura_id &&
        materiasConflicto.length === 0
      ) {
        return true
      }

      return new Promise((resolve) => {
        setConfirmState({
          isOpen: true,
          resolve,
          mensaje: JSON.stringify({
            main: `Desasignar "${asignatura.nombre}" del mapa quitará sus relaciones de seriación con:`,
            materias: materiasConflicto.map((m) => m.nombre),
          }),
        })
      })
    }

    // Buscamos las materias que causan el conflicto
    const materiasConflicto = asignaturas.filter((a) => {
      const esPrerrequisitoConflictivo =
        asignatura.prerrequisito_asignatura_id === a.id &&
        (a.ciclo ?? 0) >= nuevoCiclo

      const esDependienteConflictiva =
        a.prerrequisito_asignatura_id === asignatura.id &&
        (a.ciclo ?? 0) <= nuevoCiclo &&
        a.ciclo !== null

      return esPrerrequisitoConflictivo || esDependienteConflictiva
    })

    if (materiasConflicto.length === 0) return true

    // Extraemos solo los nombres para la lista visual
    const listaNombres = materiasConflicto.map((m) => m.nombre)

    return new Promise((resolve) => {
      setConfirmState({
        isOpen: true,
        resolve,
        // Guardamos la lista de nombres en el mensaje de forma que podamos procesarla
        mensaje: JSON.stringify({
          main: `Mover "${asignatura.nombre}" a ${formatCiclo(data?.tipo_ciclo, nuevoCiclo)} genera conflictos con:`,
          materias: listaNombres,
        }),
      })
    })
  }

  useEffect(() => {
    if (data?.numero_ciclos) {
      setTotalCiclos(data.numero_ciclos)
    }
  }, [data])

  useEffect(() => {
    if (asignaturaApi)
      setAsignaturas(mapAsignaturasToAsignaturas(asignaturaApi))
  }, [asignaturaApi])

  const ciclosTotales = Number(totalCiclos)
  const ciclosArray = Array.from({ length: ciclosTotales }, (_, i) => i + 1)
  const distribucionComun =
    (esPlanAreaComun && areaComun?.borrador ? null : areaComun?.distribucion) ??
    (areaComun?.borrador ?? areaComun?.contenido?.distribuciones)?.find(
      (d) =>
        d.numero_ciclos === data?.numero_ciclos &&
        d.tipo_ciclo === data.tipo_ciclo &&
        !d.carrera_id,
    ) ??
    null
  const espaciosElectivos = useMemo(
    () =>
      esPlanAreaComun || lineaComunId
        ? (distribucionComun?.espacios.filter((espacio) => espacio.opciones) ??
          [])
        : [],
    [esPlanAreaComun, lineaComunId, distribucionComun],
  )
  const idsOpcionesElectivas = new Set(
    espaciosElectivos.flatMap((espacio) => espacio.opciones ?? []),
  )
  const lineaAreaComunId = esPlanAreaComun
    ? (lineas.find((linea) => linea.nombre.includes('Área curricular común'))
        ?.id ?? null)
    : lineaComunId
  const esOpcionElectiva = (asignatura: Asignatura) =>
    idsOpcionesElectivas.has(asignatura.areaComunOrigenId ?? asignatura.id)
  const espaciosSeriacion = espaciosSeriacionAreaComun(areaComun)
  const esElectivaParaSeriacion = (a: Asignatura) =>
    Boolean(a.grupoElectivoId) ||
    esAlternativaElectiva(espaciosSeriacion, a.id, a.areaComunOrigenId)
  const fuenteElectiva = (id: string) =>
    asignaturas.find((asignatura) => asignatura.id === id) ??
    areaComun?.contenido?.asignaturas.find((asignatura) => asignatura.id === id)
  const horasElectiva = (id: string) => {
    const asignatura = fuenteElectiva(id)
    if (!asignatura) return { creditos: 0, hd: 0, hi: 0 }
    return {
      creditos: asignatura.creditos ?? 0,
      hd:
        'hd' in asignatura ? asignatura.hd : (asignatura.horas_academicas ?? 0),
      hi:
        'hi' in asignatura
          ? asignatura.hi
          : (asignatura.horas_independientes ?? 0),
    }
  }

  // Filas de presentación: conservan el ID de la línea real al guardar movimientos.
  const vistaPorBloques = esPlanAreaComun && roleKeys.has('AREA_COMUN')
  type FilaMapa = LineaCurricularUI & { bloque?: string }
  const bloqueDeAsignatura = (a: Asignatura) => {
    const nombre = nombreBloqueAreaComun(a.bloqueAreaComun)
    return BLOQUES_AREA_COMUN.some((b) => b.nombre === nombre)
      ? nombre!
      : 'Sin bloque'
  }
  const bloqueDeGrupo = (e: EspacioAreaComun) => {
    const bloques = new Set(
      (e.opciones ?? []).map((id) => {
        const materia = asignaturas.find((a) => a.id === id)
        return materia ? bloqueDeAsignatura(materia) : 'Sin bloque'
      }),
    )
    return bloques.size === 1 ? [...bloques][0] : 'Sin bloque'
  }
  const perteneceFila = (a: Asignatura, fila: FilaMapa) =>
    a.lineaCurricularId === fila.id &&
    (!fila.bloque || bloqueDeAsignatura(a) === fila.bloque)
  const filasMapa: Array<FilaMapa> = lineas.flatMap(
    (linea): Array<FilaMapa> => {
      if (!vistaPorBloques || linea.id !== lineaAreaComunId) return [linea]
      const filas: Array<FilaMapa> = BLOQUES_AREA_COMUN.map((b) => ({
        ...linea,
        nombre: b.nombre,
        color: b.color,
        bloque: b.nombre,
      }))
      if (
        asignaturas.some(
          (a) =>
            a.lineaCurricularId === linea.id &&
            bloqueDeAsignatura(a) === 'Sin bloque',
        ) ||
        espaciosElectivos.some((e) => bloqueDeGrupo(e) === 'Sin bloque')
      ) {
        filas.push({ ...linea, nombre: 'Sin bloque', bloque: 'Sin bloque' })
      }
      return filas
    },
  )

  const asignaturasConCargaUnica = alternativasSinDuplicarCarga(
    asignaturas,
    (a) => a.grupoElectivoId,
  )
  const repartoElectivoVariable = gruposPropios.some((g) => {
    const opciones = asignaturas.filter((a) => a.grupoElectivoId === g.id)
    return opciones.some(
      (a) => a.hd !== opciones[0]?.hd || a.hi !== opciones[0]?.hi,
    )
  })
  const motivoGrupo = async () =>
    capabilities.requiresAdminOverrideForEdit
      ? requestAdminOverrideReason(
          'editar bloques electivos fuera de la etapa normal del plan',
        )
      : null
  const ejecutarGrupo = async (
    grupo: GrupoElectivoPlan,
    operacion: OperacionGrupoElectivo['operacion'],
    datos: OperacionGrupoElectivo['datos'] = {},
  ) => {
    if (!canEditMapa || gestionGrupo.isPending) return
    let confirmar = false
    if (operacion === 'incorporar') {
      const a = asignaturas.find((m) => m.id === datos.asignatura_id)
      if (!a) return
      datos = {
        ...datos,
        grupo_origen_esperado: a.grupoElectivoId ?? null,
        relaciones_esperadas: asignaturas
          .filter(
            (m) =>
              (m.id === a.id && m.prerrequisito_asignatura_id !== null) ||
              m.prerrequisito_asignatura_id === a.id,
          )
          .map((m) => ({
            id: m.id,
            prerrequisito_asignatura_id: m.prerrequisito_asignatura_id,
          }))
          .sort((x, y) => x.id.localeCompare(y.id)),
      }
      const afectadas = asignaturas.filter(
        (m) =>
          m.id === a.prerrequisito_asignatura_id ||
          m.prerrequisito_asignatura_id === a.id,
      )
      if (afectadas.length) {
        confirmar = await showAppConfirm({
          title: 'Incorporar al bloque electivo',
          description:
            'Se retirarán las seriaciones individuales con: ' +
            afectadas.map((m) => m.nombre).join(', ') +
            '.',
          confirmLabel: 'Retirar relaciones e incorporar',
          variant: 'destructive',
        })
        if (!confirmar) return
      }
    }
    if (operacion === 'eliminar') {
      const relacionadas = gruposPropios.filter(
        (g) =>
          g.prerrequisito_grupo_id === grupo.id ||
          g.id === grupo.prerrequisito_grupo_id,
      )
      confirmar = await showAppConfirm({
        title: 'Eliminar bloque electivo',
        description:
          'Sus asignaturas se conservarán como pendientes de ubicar.' +
          (relacionadas.length
            ? ' Se retirarán las dependencias con: ' +
              relacionadas.map((g) => g.nombre).join(', ') +
              '.'
            : ''),
        confirmLabel: 'Eliminar bloque',
        variant: 'destructive',
      })
      if (!confirmar) return
    }
    const motivo = await motivoGrupo()
    if (capabilities.requiresAdminOverrideForEdit && !motivo) return
    await gestionGrupo.mutateAsync({
      planId,
      grupoId: grupo.id,
      operacion,
      datos: {
        ...datos,
        revision: grupo.revision,
        confirmar_retiro_relaciones: confirmar,
      },
      adminOverrideReason: motivo,
    })
  }
  const crearGrupo = async (ciclo: number, linea: string) => {
    const nombre = await showAppPrompt({
      title: 'Agregar bloque electivo',
      label: 'Nombre',
      placeholder: 'Obligatoria Electiva I',
      required: true,
      confirmLabel: 'Crear bloque',
    })
    if (!nombre) return
    const motivo = await motivoGrupo()
    if (capabilities.requiresAdminOverrideForEdit && !motivo) return
    await gestionGrupo.mutateAsync({
      planId,
      grupoId: crypto.randomUUID(),
      operacion: 'crear',
      datos: { nombre, numero_ciclo: ciclo, linea_plan_id: linea },
      adminOverrideReason: motivo,
    })
  }

  const maxCicloUsado = asignaturas.reduce(
    (max, a) => Math.max(max, a.ciclo ?? 0),
    0,
  )
  const minCiclos = Math.max(1, maxCicloUsado)

  const handleCambiarCiclos = async (value: number | null) => {
    if (!canEditMapa) return
    if (value === null) return
    const adminOverrideReason = capabilities.requiresAdminOverrideForEdit
      ? await requestAdminOverrideReason(
          'cambiar los ciclos del plan fuera de su etapa normal',
        )
      : null
    if (capabilities.requiresAdminOverrideForEdit && !adminOverrideReason)
      return

    const nuevo = Math.max(minCiclos, Math.min(99, Math.floor(value)))
    if (nuevo === ciclosTotales) return
    setTotalCiclos(nuevo)
    updatePlanFields(
      { planId, patch: { numero_ciclos: nuevo }, adminOverrideReason },
      {
        onError: (err) => {
          console.error('No se pudo actualizar el número de ciclos', err)
          // Revertimos al valor previo del servidor.
          if (data?.numero_ciclos) setTotalCiclos(data.numero_ciclos)
        },
      },
    )
  }
  const [editingData, setEditingData] = useState<Asignatura | null>(null)
  const [isLineaEditorOpen, setIsLineaEditorOpen] = useState(false)
  const [isSeriacionEditorOpen, setIsSeriacionEditorOpen] = useState(false)
  const [editingCarga, setEditingCarga] = useState<'hd' | 'hi' | null>(null)
  const [isEditingCiclo, setIsEditingCiclo] = useState(false)

  /**
   * Única vía de escritura de una asignatura del mapa: la usan el arrastre, el
   * modal, el `+` de celda y el modo agente.
   *
   * Devuelve si el cambio quedó aplicado —`false` si faltan permisos, si el
   * usuario canceló el override o el conflicto de seriación, o si la escritura
   * falló—, porque el agente necesita saberlo: sin cambio real no hay nada que
   * registrar en la pila de deshacer.
   */
  const procesarCambioAsignatura = async (
    asignaturaId: string,
    nuevosDatos: Partial<Asignatura>,
    opciones: {
      /** El modal se cierra al guardar desde él, pero no al ajustar dentro. */
      cerrarModal?: boolean
    } = {},
  ): Promise<boolean> => {
    const { cerrarModal = true } = opciones
    if (!canEditMapa) return false
    if (
      asignaturas.find((a) => a.id === asignaturaId)?.areaComunOrigenId ||
      (lineaComunId && nuevosDatos.lineaCurricularId === lineaComunId)
    )
      return false
    const adminOverrideReason = capabilities.requiresAdminOverrideForEdit
      ? await requestAdminOverrideReason(
          'modificar una asignatura fuera de la etapa normal del plan',
        )
      : null
    if (capabilities.requiresAdminOverrideForEdit && !adminOverrideReason)
      return false

    const asignaturaOriginal = asignaturas.find((a) => a.id === asignaturaId)
    if (!asignaturaOriginal) return false

    const cambioNormalizado =
      nuevosDatos.ciclo === null
        ? {
            ...nuevosDatos,
            lineaCurricularId: null,
            prerrequisito_asignatura_id: null,
          }
        : nuevosDatos

    // ¿Cambió el ciclo? Si es así, validamos seriación
    if (
      cambioNormalizado.ciclo !== undefined &&
      cambioNormalizado.ciclo !== asignaturaOriginal.ciclo
    ) {
      const acepto = await validarConInterrupcion(
        asignaturaId,
        cambioNormalizado.ciclo ?? null,
      )
      setConfirmState(null)
      if (!acepto) return false // El usuario canceló, no guardamos nada
    }

    // Si llegamos aquí, o no cambió el ciclo o el usuario aceptó el conflicto
    const patch = {
      nombre: cambioNormalizado.nombre ?? asignaturaOriginal.nombre,
      codigo: cambioNormalizado.clave ?? asignaturaOriginal.clave,
      numero_ciclo: cambioNormalizado.ciclo,
      linea_plan_id: cambioNormalizado.lineaCurricularId,
      horas_academicas: cambioNormalizado.hd,
      horas_independientes: cambioNormalizado.hi,
      // Una asignatura sin ciclo no puede participar en una seriación. Las
      // dependencias hacia ella se limpian por el trigger de base de datos.
      prerrequisito_asignatura_id:
        cambioNormalizado.ciclo === null
          ? null
          : cambioNormalizado.prerrequisito_asignatura_id,
      tipo: cambioNormalizado.tipo?.toUpperCase() as TipoAsignatura,
    }

    const previousAsignaturas = asignaturas
    setAsignaturas((prev) =>
      prev.map((m) =>
        m.id === asignaturaId ? { ...m, ...cambioNormalizado } : m,
      ),
    )
    if (editingData?.id === asignaturaId) {
      setEditingData((prev) =>
        prev ? { ...prev, ...cambioNormalizado } : prev,
      )
    }

    try {
      await updateAsignatura({
        asignaturaId,
        patch: patch as any,
        adminOverrideReason,
      })
      if (
        cambioNormalizado.ciclo != null &&
        cambioNormalizado.lineaCurricularId != null &&
        data?.fase_diseno !== 'MAPA'
      ) {
        actualizarFaseDiseno({ planId, fase: 'MAPA' })
      }
      setEditingCarga(null)
      setIsEditingCiclo(false)
      if (cerrarModal) setIsEditModalOpen(false)
      return true
    } catch (err) {
      console.error('Error al guardar:', err)
      setAsignaturas(previousAsignaturas)
      return false
    }
  }

  /**
   * Reacomodo en bloque del mapa. No encadena `procesarCambioAsignatura` por
   * asignatura porque cada llamada pediría su propio motivo de override y su
   * propia confirmación de seriación: mover veinte asignaturas serían veinte
   * diálogos. Aquí se pregunta una vez y se valida el reparto final, que es lo
   * que de verdad importa.
   */
  const aplicarMovimientosMapa = async (
    movimientos: Array<PosicionAsignatura>,
    opciones: {
      /**
       * Motivo ya pedido por quien llama. Se acepta explícitamente para que una
       * reorganización que además crea líneas no pregunte dos veces.
       */
      adminOverrideReason?: string | null
    } = {},
  ): Promise<boolean> => {
    if (!canEditMapa || movimientos.length === 0) return false
    if (
      movimientos.some(
        (m) =>
          asignaturas.find((a) => a.id === m.id)?.areaComunOrigenId ||
          (lineaComunId && m.lineaCurricularId === lineaComunId),
      )
    ) {
      notify.error('Área común conserva sus materias y ubicaciones oficiales.')
      return false
    }

    const adminOverrideReason =
      opciones.adminOverrideReason !== undefined
        ? opciones.adminOverrideReason
        : capabilities.requiresAdminOverrideForEdit
          ? await requestAdminOverrideReason(
              'reorganizar el mapa curricular fuera de la etapa normal del plan',
            )
          : null
    if (capabilities.requiresAdminOverrideForEdit && !adminOverrideReason)
      return false

    // Fuera del mapa no hay línea ni seriación posible; misma regla que aplica
    // el camino manual y que el trigger de base de datos refuerza.
    const destinos = new Map(
      movimientos.map((movimiento) => [
        movimiento.id,
        movimiento.ciclo === null
          ? { ...movimiento, lineaCurricularId: null }
          : movimiento,
      ]),
    )
    const cicloFinal = (asignatura: Asignatura) =>
      destinos.get(asignatura.id)?.ciclo ?? asignatura.ciclo

    const conflictos = asignaturas.filter((asignatura) => {
      const prerrequisito = asignaturas.find(
        (a) => a.id === asignatura.prerrequisito_asignatura_id,
      )
      if (!prerrequisito) return false
      const propio = cicloFinal(asignatura)
      const previo = cicloFinal(prerrequisito)
      if (propio === null || previo === null) return true
      return previo >= propio
    })

    if (conflictos.length > 0) {
      const acepto = await new Promise<boolean>((resolve) => {
        setConfirmState({
          isOpen: true,
          resolve,
          mensaje: JSON.stringify({
            main: 'El reacomodo propuesto rompe la seriación de:',
            materias: conflictos.map((c) => c.nombre),
          }),
        })
      })
      setConfirmState(null)
      if (!acepto) return false
    }

    const previousAsignaturas = asignaturas
    setAsignaturas((prev) =>
      prev.map((asignatura) => {
        const destino = destinos.get(asignatura.id)
        return destino
          ? {
              ...asignatura,
              ciclo: destino.ciclo,
              lineaCurricularId: destino.lineaCurricularId,
            }
          : asignatura
      }),
    )

    try {
      await Promise.all(
        [...destinos.values()].map((destino) =>
          updateAsignatura({
            asignaturaId: destino.id,
            patch: {
              numero_ciclo: destino.ciclo,
              linea_plan_id: destino.lineaCurricularId,
              ...(destino.ciclo === null
                ? { prerrequisito_asignatura_id: null }
                : {}),
            } as any,
            adminOverrideReason,
          }),
        ),
      )
      if (
        data?.fase_diseno !== 'MAPA' &&
        [...destinos.values()].some(
          (destino) =>
            destino.ciclo != null && destino.lineaCurricularId != null,
        )
      ) {
        actualizarFaseDiseno({ planId, fase: 'MAPA' })
      }
      return true
    } catch (err) {
      // El rollback local es provisional: la invalidación de cada mutación
      // refresca el mapa con lo que de verdad quedó escrito.
      console.error('Error al reorganizar el mapa:', err)
      setAsignaturas(previousAsignaturas)
      return false
    }
  }

  const handleSaveChanges = () => {
    if (!editingData) return

    // Llamamos a la lógica centralizada que incluye la alerta
    void procesarCambioAsignatura(editingData.id, editingData)
  }
  const editingLinea = editingData?.lineaCurricularId
    ? (lineas.find((linea) => linea.id === editingData.lineaCurricularId) ??
      null)
    : null
  const editingSeriada = editingData?.prerrequisito_asignatura_id
    ? (asignaturas.find(
        (asignatura) =>
          asignatura.id === editingData.prerrequisito_asignatura_id,
      ) ?? null)
    : null
  const seriacionesElegibles =
    editingData && areaComun
      ? asignaturas
          .filter(
            (asignatura) =>
              asignatura.id !== editingData.id &&
              !esElectivaParaSeriacion(editingData) &&
              !esElectivaParaSeriacion(asignatura) &&
              asignatura.ciclo !== null &&
              editingData.ciclo !== null &&
              asignatura.ciclo < editingData.ciclo,
          )
          .sort(
            (left, right) =>
              Number(
                right.lineaCurricularId === editingData.lineaCurricularId,
              ) -
                Number(
                  left.lineaCurricularId === editingData.lineaCurricularId,
                ) ||
              (right.ciclo ?? 0) - (left.ciclo ?? 0) ||
              left.nombre.localeCompare(right.nombre, 'es'),
          )
      : []
  const muestraControlSeriacion =
    editingSeriada !== null || seriacionesElegibles.length > 0
  const unassignedAsignaturas = asignaturas.filter(
    (m) => m.ciclo === null || m.lineaCurricularId === null,
  )
  const unassignedCount = unassignedAsignaturas.length

  // --- Modo agente ---------------------------------------------------------
  // Cada superficie del mapa declara qué le pide a la IA, cómo se aplica y cómo
  // se deshace; `useAccionAgente` aporta el resto: contexto, sesión, rechazos
  // razonados, errores en español, halo y pila de deshacer.

  // El halo toma los colores de las líneas del plan, no una paleta inventada:
  // el mapa se lee por color de línea y el borde que anuncia "esto lo está
  // tocando la IA" debe hablar el mismo idioma.
  const coloresLineas =
    lineas.length > 0 ? lineas.map((l) => l.color) : PALETA_LINEAS_CURRICULARES

  const asignaturaAMapa = (asignatura: Asignatura): AsignaturaMapa => ({
    solo_lectura:
      Boolean(asignatura.areaComunOrigenId) ||
      esElectivaParaSeriacion(asignatura),
    id: asignatura.id,
    nombre: asignatura.nombre,
    clave: asignatura.clave || null,
    creditos: asignatura.creditos,
    horas_academicas: asignatura.hd,
    horas_independientes: asignatura.hi,
    tipo: asignatura.tipo,
    numero_ciclo: asignatura.ciclo,
    linea_plan_id: asignatura.lineaCurricularId,
    prerrequisito_asignatura_id: asignatura.prerrequisito_asignatura_id,
  })

  const contextoMapa = (): ContextoMapa => ({
    lineas: lineas.map((linea) => ({
      solo_lectura: linea.id === lineaComunId,
      id: linea.id,
      nombre: linea.nombre,
      orden: linea.orden,
    })),
    asignaturas: asignaturas.map(asignaturaAMapa),
    numero_ciclos: ciclosTotales,
    nombre_ciclo: nombreTipoCiclo(data?.tipo_ciclo),
  })

  const posicionDe = (asignaturaId: string): PosicionAsignatura => {
    const asignatura = asignaturas.find((a) => a.id === asignaturaId)
    return {
      id: asignaturaId,
      ciclo: asignatura?.ciclo ?? null,
      lineaCurricularId: asignatura?.lineaCurricularId ?? null,
    }
  }

  const moverAsignatura = async (destino: PosicionAsignatura) => {
    capturarLayoutMapa()
    const aplicado = await procesarCambioAsignatura(
      destino.id,
      { ciclo: destino.ciclo, lineaCurricularId: destino.lineaCurricularId },
      { cerrarModal: false },
    )
    // Lanzar es lo que evita una entrada fantasma en la pila: si el usuario
    // canceló el conflicto de seriación o la escritura falló, no hay nada que
    // deshacer.
    if (!aplicado) throw new Error('No se pudo mover la asignatura.')
  }

  const editarAsignaturaConIA = async (
    asignaturaId: string,
    cambio: Partial<Asignatura>,
  ) => {
    const aplicado = await procesarCambioAsignatura(asignaturaId, cambio, {
      cerrarModal: false,
    })
    if (!aplicado) throw new Error('No se pudo aplicar el cambio.')
  }

  /**
   * Estado previo de un reacomodo. El mapa sólo mueve asignaturas entre los
   * bloques ya definidos; crear o reordenar la estructura corresponde a la
   * vista de Bloques de conocimiento.
   */
  type SnapshotReorganizacion = {
    posiciones: Array<PosicionAsignatura>
    /**
     * Seriaciones previas de todo lo que la propuesta toca. Se guardan aparte de
     * `posiciones` porque una asignatura puede cambiar de prerrequisito sin
     * moverse de celda —y al revés—, y porque sacar una asignatura del mapa le
     * borra la seriación aunque nadie la haya propuesto.
     */
    seriaciones: Array<{ id: string; prerrequisito: string | null }>
  }

  /**
   * Escribe las seriaciones propuestas. Va después de los movimientos y no
   * dentro de `aplicarMovimientosMapa` a propósito: esa función valida la
   * seriación *existente* contra las posiciones nuevas y pregunta al usuario si
   * la rompe. Si escribiera las nuevas a la vez, validaría contra un estado que
   * ella misma está cambiando.
   */
  const aplicarSeriaciones = async (
    entradas: Array<{ id: string; prerrequisito: string | null }>,
    adminOverrideReason: string | null,
  ) => {
    if (entradas.length === 0) return

    const previas = asignaturas
    setAsignaturas((prev) =>
      prev.map((asignatura) => {
        const entrada = entradas.find((e) => e.id === asignatura.id)
        return entrada
          ? {
              ...asignatura,
              prerrequisito_asignatura_id: entrada.prerrequisito,
            }
          : asignatura
      }),
    )

    try {
      await Promise.all(
        entradas.map((entrada) =>
          updateAsignatura({
            asignaturaId: entrada.id,
            patch: {
              prerrequisito_asignatura_id: entrada.prerrequisito,
            } as any,
            adminOverrideReason,
          }),
        ),
      )
    } catch (err) {
      console.error('Error al aplicar las seriaciones propuestas:', err)
      setAsignaturas(previas)
      throw err
    }
  }

  const aplicarReorganizacion = async (resultado: ResultadoReorganizarMapa) => {
    const adminOverrideReason = capabilities.requiresAdminOverrideForEdit
      ? await requestAdminOverrideReason(
          'reorganizar el mapa curricular fuera de la etapa normal del plan',
        )
      : null
    if (capabilities.requiresAdminOverrideForEdit && !adminOverrideReason) {
      throw new Error('Falta el motivo para reorganizar fuera de etapa.')
    }

    capturarLayoutMapa()

    // Una propuesta del mapa nunca crea estructura curricular. Si el modelo
    // sugiere líneas nuevas, se omiten y se mantienen visibles como trabajo
    // pendiente para la vista conceptual de Bloques de conocimiento.
    const lineasValidas = new Set(lineas.map((linea) => linea.id))
    const movimientos = resultado.movimientos
      .map((movimiento) => ({
        id: movimiento.asignatura_id,
        ciclo: movimiento.numero_ciclo,
        lineaCurricularId: movimiento.linea,
      }))
      .filter(
        (movimiento) =>
          asignaturas.some(
            (a) => a.id === movimiento.id && !esElectivaParaSeriacion(a),
          ) && lineasValidas.has(movimiento.lineaCurricularId),
      )

    if (movimientos.length > 0) {
      const aplicado = await aplicarMovimientosMapa(movimientos, {
        adminOverrideReason,
      })
      if (!aplicado) {
        throw new Error('No se aplicó la reorganización del mapa.')
      }
    }

    // Una seriación sólo se escribe si sus dos extremos siguen en el plan y el
    // prerrequisito quedó de verdad en un ciclo anterior. El backend ya lo
    // comprobó sobre el mapa que él propuso; aquí se vuelve a comprobar sobre el
    // que quedó, que puede diferir si el usuario canceló un conflicto.
    const posicionFinal = new Map(asignaturas.map((a) => [a.id, a.ciclo]))
    for (const movimiento of movimientos) {
      posicionFinal.set(movimiento.id, movimiento.ciclo)
    }
    const seriaciones = resultado.seriaciones
      .filter((seriacion) => posicionFinal.has(seriacion.asignatura_id))
      .map((seriacion) => ({
        id: seriacion.asignatura_id,
        prerrequisito: seriacion.prerrequisito_asignatura_id,
      }))
      .filter((seriacion) => {
        if (
          asignaturas.some(
            (a) =>
              (a.id === seriacion.id || a.id === seriacion.prerrequisito) &&
              esElectivaParaSeriacion(a),
          )
        )
          return false
        if (seriacion.prerrequisito === null) return true
        const propio = posicionFinal.get(seriacion.id) ?? null
        const previo = posicionFinal.get(seriacion.prerrequisito) ?? null
        return propio !== null && previo !== null && previo < propio
      })

    await aplicarSeriaciones(seriaciones, adminOverrideReason)
  }

  const deshacerReorganizacion = async (snapshot: SnapshotReorganizacion) => {
    capturarLayoutMapa()
    // Las seriaciones se sueltan antes de mover: si una asignatura vuelve a un
    // ciclo anterior al de su prerrequisito propuesto, restaurar posiciones con
    // la seriación nueva todavía puesta dispararía el aviso de conflicto contra
    // un estado que estamos deshaciendo justamente por eso.
    await aplicarSeriaciones(
      snapshot.seriaciones.map((s) => ({ id: s.id, prerrequisito: null })),
      null,
    )
    if (snapshot.posiciones.length > 0) {
      const restaurado = await aplicarMovimientosMapa(snapshot.posiciones)
      if (!restaurado) throw new Error('No se pudo restaurar el mapa.')
    }
    await aplicarSeriaciones(snapshot.seriaciones, null)
  }

  const puedeAgentar = canEditMapa && capabilities.canUseIA

  const opcionesAsignar = (
    asignatura: Asignatura,
  ): OpcionesAccionAgente<ResultadoAsignarAsignatura, PosicionAsignatura> => ({
    id: `mapa:asignar:${asignatura.id}`,
    accion: 'asignar_asignatura',
    etiqueta: `Colocar «${asignatura.nombre}»`,
    ariaLabel: `Colocar ${asignatura.nombre} en el mapa con IA`,
    disabled: !puedeAgentar || lineas.length === 0,
    colores: coloresLineas,
    payload: () =>
      ({
        ...contextoMapa(),
        asignatura_id: asignatura.id,
      }) satisfies PayloadAsignarAsignatura,
    snapshot: () => posicionDe(asignatura.id),
    aplicar: (resultado) =>
      moverAsignatura({
        id: asignatura.id,
        ciclo: resultado.numero_ciclo,
        lineaCurricularId: resultado.linea_plan_id,
      }),
    restaurar: (previo) => moverAsignatura(previo),
  })

  const opcionesCelda = (
    linea: LineaCurricularUI,
    cicloNumero: number,
  ): OpcionesAccionAgente<ResultadoProponerParaCelda, PosicionAsignatura> => {
    const ubicacion = `${linea.nombre}, ${formatCiclo(data?.tipo_ciclo, cicloNumero)}`

    return {
      id: `mapa:celda:${linea.id}:${cicloNumero}`,
      accion: 'proponer_para_celda',
      etiqueta: `Proponer una asignatura para ${ubicacion}`,
      ariaLabel: `Que la IA elija una asignatura pendiente para ${ubicacion}`,
      disabled: !puedeAgentar,
      colores: [linea.color],
      payload: () =>
        ({
          ...contextoMapa(),
          linea_plan_id: linea.id,
          linea_nombre: linea.nombre,
          numero_ciclo: cicloNumero,
          candidatas: unassignedAsignaturas.map(asignaturaAMapa),
        }) satisfies PayloadProponerParaCelda,
      // El "antes" sólo se conoce cuando el modelo dice a quién eligió.
      snapshot: (resultado) => posicionDe(resultado.asignatura_id),
      aplicar: (resultado) =>
        moverAsignatura({
          id: resultado.asignatura_id,
          ciclo: cicloNumero,
          lineaCurricularId: linea.id,
        }),
      restaurar: (previo) => moverAsignatura(previo),
    }
  }

  const opcionesReorganizar = (
    linea?: LineaCurricularUI,
  ): OpcionesAccionAgente<
    ResultadoReorganizarMapa,
    SnapshotReorganizacion
  > => ({
    id: linea ? `mapa:reorganizar:${linea.id}` : 'mapa:reorganizar',
    accion: 'reorganizar_mapa',
    etiqueta: linea
      ? `Reorganizar «${linea.nombre}»`
      : 'Reorganizar el mapa curricular',
    ariaLabel: linea
      ? `Reorganizar la línea ${linea.nombre} con IA`
      : 'Reorganizar todo el mapa curricular con IA',
    modo: linea ? 'captura' : 'boton',
    disabled: !puedeAgentar || asignaturas.length === 0,
    colores: linea ? [linea.color] : coloresLineas,
    // Reacomodar un mapa entero es la acción más cara del modo: aquí sí se paga
    // razonamiento, porque el resultado depende de carga, seriación y progresión.
    reasoningEffort: 'medium',
    payload: () =>
      ({
        ...contextoMapa(),
        ...(linea ? { linea_plan_id: linea.id } : {}),
      }) satisfies PayloadReorganizarMapa,
    snapshot: (resultado) => {
      // Todo lo que la propuesta toca, se mueva o sólo cambie de seriación:
      // deshacer tiene que devolver ambas cosas, y sacar una asignatura del mapa
      // le borra el prerrequisito aunque nadie lo haya propuesto.
      const tocadas = new Set([
        ...resultado.movimientos.map((m) => m.asignatura_id),
        ...resultado.seriaciones.map((s) => s.asignatura_id),
      ])

      return {
        posiciones: resultado.movimientos
          .filter((movimiento) =>
            asignaturas.some((a) => a.id === movimiento.asignatura_id),
          )
          .map((movimiento) => posicionDe(movimiento.asignatura_id)),
        seriaciones: asignaturas
          .filter((a) => tocadas.has(a.id))
          .map((a) => ({
            id: a.id,
            prerrequisito: a.prerrequisito_asignatura_id ?? null,
          })),
      }
    },
    aplicar: (resultado) => aplicarReorganizacion(resultado),
    restaurar: (snapshot) => deshacerReorganizacion(snapshot),
  })

  const agenteReorganizarTodo = useAccionAgente(opcionesReorganizar())

  const agenteNombreAsignatura = useAccionAgente<ResultadoMejorarCampo, string>(
    {
      id: `mapa:nombre:${editingData?.id ?? 'ninguna'}`,
      accion: 'mejorar_campo',
      etiqueta: 'Ajustar el nombre de la asignatura',
      ariaLabel: 'Ajustar el nombre de la asignatura con IA',
      disabled: !puedeAgentar || !editingData,
      colores: coloresLineas,
      // El título ya es un campo con subrayado (`rounded-none border-b`): el
      // halo enciende esa misma rayita en vez de dibujarle una caja.
      varianteHalo: 'subrayado',
      payload: () =>
        ({
          entidad: 'asignatura',
          entidad_id: editingData?.id ?? '',
          clave: 'nombre',
          label: 'Nombre de la asignatura',
          contenido_actual: editingData?.nombre ?? '',
          es_richtext: false,
        }) satisfies PayloadMejorarCampo,
      snapshot: () => editingData?.nombre ?? '',
      aplicar: (resultado) =>
        editarAsignaturaConIA(editingData?.id ?? '', {
          nombre: resultado.contenido,
        }),
      restaurar: (previo) =>
        editarAsignaturaConIA(editingData?.id ?? '', { nombre: previo }),
    },
  )

  const agenteTipoAsignatura = useAccionAgente<ResultadoMejorarCampo, string>({
    id: `mapa:tipo:${editingData?.id ?? 'ninguna'}`,
    accion: 'mejorar_campo',
    etiqueta: 'Ajustar el tipo de la asignatura',
    ariaLabel: 'Ajustar el tipo de la asignatura con IA',
    disabled: !puedeAgentar || !editingData,
    colores: coloresLineas,
    payload: () =>
      ({
        entidad: 'asignatura',
        entidad_id: editingData?.id ?? '',
        clave: 'tipo',
        label: 'Tipo de asignatura',
        contenido_actual: editingData?.tipo ?? '',
        es_richtext: false,
        opciones: ['OBLIGATORIA', 'OPTATIVA'],
      }) satisfies PayloadMejorarCampo,
    snapshot: () => editingData?.tipo ?? 'OBLIGATORIA',
    aplicar: (resultado) =>
      editarAsignaturaConIA(editingData?.id ?? '', {
        tipo: resultado.contenido as TipoAsignatura,
      }),
    restaurar: (previo) =>
      editarAsignaturaConIA(editingData?.id ?? '', {
        tipo: previo as TipoAsignatura,
      }),
  })

  const agenteCargaAsignatura = useAccionAgente<
    ResultadoAjustarCreditosHoras,
    { hd: number; hi: number }
  >({
    id: `mapa:carga:${editingData?.id ?? 'ninguna'}`,
    accion: 'ajustar_creditos_horas',
    etiqueta: 'Ajustar horas y créditos',
    ariaLabel: 'Ajustar las horas y los créditos con IA',
    disabled: !puedeAgentar || !editingData,
    colores: coloresLineas,
    // Las cifras ya viven sobre un subrayado: encerrarlas además en una caja
    // añadía un borde donde ya había uno. Basta con encender la rayita.
    varianteHalo: 'subrayado',
    payload: () =>
      ({
        asignatura_id: editingData?.id ?? '',
        nombre: editingData?.nombre ?? '',
        horas_academicas: editingData?.hd ?? 0,
        horas_independientes: editingData?.hi ?? 0,
        creditos: editingData?.creditos ?? 0,
        horas_por_credito: HORAS_POR_CREDITO,
      }) satisfies PayloadAjustarCreditosHoras,
    snapshot: () => ({ hd: editingData?.hd ?? 0, hi: editingData?.hi ?? 0 }),
    aplicar: (resultado) =>
      editarAsignaturaConIA(editingData?.id ?? '', {
        hd: resultado.horas_academicas,
        hi: resultado.horas_independientes,
      }),
    restaurar: (previo) =>
      editarAsignaturaConIA(editingData?.id ?? '', {
        hd: previo.hd,
        hi: previo.hi,
      }),
  })

  const agentePosicionAsignatura = useAccionAgente<
    ResultadoAsignarAsignatura,
    PosicionAsignatura
  >({
    ...opcionesAsignar(
      editingData ?? {
        id: '',
        clave: '',
        nombre: '',
        creditos: 0,
        ciclo: null,
        lineaCurricularId: null,
        tipo: 'OBLIGATORIA',
        estado: 'borrador',
        hd: 0,
        hi: 0,
        prerrequisito_asignatura_id: null,
      },
    ),
    disabled: !puedeAgentar || !editingData || lineas.length === 0,
  })

  /**
   * «Añadir seriación» abre un buscador de asignaturas: en modo agente ese
   * menú sobra, porque quien elige entre las candidatas es la IA. Se aplica
   * sobre el formulario abierto —no escribe por su cuenta— para que el usuario
   * siga confirmando el cambio como cualquier otra edición del editor.
   */
  const agenteSeriacion = useAccionAgente<
    ResultadoProponerPrerrequisito,
    string | null
  >({
    id: `mapa:seriacion:${editingData?.id ?? 'sin-asignatura'}`,
    accion: 'proponer_prerrequisito',
    etiqueta: editingData
      ? `Ajustar la seriación de «${editingData.nombre}»`
      : 'Ajustar la seriación',
    ariaLabel: editingData
      ? `Proponer la seriación de ${editingData.nombre} con IA`
      : 'Proponer la seriación con IA',
    disabled:
      !puedeAgentar || !editingData || seriacionesElegibles.length === 0,
    colores: coloresLineas,
    payload: () =>
      ({
        asignatura_id: editingData?.id ?? '',
        asignatura_nombre: editingData?.nombre ?? '',
        numero_ciclo: editingData?.ciclo ?? null,
        nombre_ciclo: nombreTipoCiclo(data?.tipo_ciclo),
        prerrequisito_actual: editingData?.prerrequisito_asignatura_id ?? null,
        candidatas: seriacionesElegibles.map((candidata) => ({
          id: candidata.id,
          nombre: candidata.nombre,
          clave: candidata.clave || null,
          numero_ciclo: candidata.ciclo,
          misma_linea:
            candidata.lineaCurricularId !== null &&
            candidata.lineaCurricularId === editingData?.lineaCurricularId,
        })),
      }) satisfies PayloadProponerPrerrequisito,
    snapshot: () => editingData?.prerrequisito_asignatura_id ?? null,
    aplicar: (resultado) => {
      setEditingData((previo) =>
        previo
          ? { ...previo, prerrequisito_asignatura_id: resultado.asignatura_id }
          : previo,
      )
    },
    restaurar: (previo) => {
      setEditingData((actual) =>
        actual ? { ...actual, prerrequisito_asignatura_id: previo } : actual,
      )
    },
  })

  // --- Selectores/Cálculos ---
  const getTotalesCiclo = (cicloNumero: number) => {
    const totales = asignaturasConCargaUnica
      .filter(
        (m) =>
          m.ciclo === cicloNumero && !(esPlanAreaComun && esOpcionElectiva(m)),
      )
      .reduce(
        (acc, m) => ({
          cr: acc.cr + (m.creditos || 0),
          hd: acc.hd + (m.hd || 0),
          hi: acc.hi + (m.hi || 0),
        }),
        { cr: 0, hd: 0, hi: 0 },
      )
    if (esPlanAreaComun) {
      for (const espacio of espaciosElectivos.filter(
        (item) => item.numero_ciclo === cicloNumero,
      )) {
        const opcion = horasElectiva(espacio.opciones?.[0] ?? '')
        totales.cr += opcion.creditos
        totales.hd += opcion.hd
        totales.hi += opcion.hi
      }
    }
    return totales
  }

  const getSubtotalLinea = (lineaId: string) => {
    const totales = asignaturasConCargaUnica
      .filter(
        (m) =>
          m.lineaCurricularId === lineaId &&
          m.ciclo !== null &&
          !(esPlanAreaComun && esOpcionElectiva(m)),
      ) // Mantiene las opciones del catálogo fuera de los totales curriculares.
      .reduce(
        (acc, m) => ({
          cr: acc.cr + (m.creditos || 0),
          hd: acc.hd + (m.hd || 0),
          hi: acc.hi + (m.hi || 0),
        }),
        { cr: 0, hd: 0, hi: 0 },
      )
    if (esPlanAreaComun && lineaId === lineaAreaComunId) {
      for (const espacio of espaciosElectivos) {
        const opcion = horasElectiva(espacio.opciones?.[0] ?? '')
        totales.cr += opcion.creditos
        totales.hd += opcion.hd
        totales.hi += opcion.hi
      }
    }
    return totales
  }

  const limpiarArrastre = () => {
    setDraggedAsignatura(null)
    setGrupoArrastradoId(null)
  }

  const handleDragStart = (e: React.DragEvent, id: string) => {
    if (
      !canEditMapa ||
      asignaturas.find((a) => a.id === id)?.areaComunOrigenId
    ) {
      e.preventDefault()
      return
    }
    setDraggedAsignatura(id)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
  }

  const handleDragEnd = () => {
    limpiarArrastre()
  }

  const handleDragOver = (e: React.DragEvent) => {
    if (!canEditMapa) return
    e.preventDefault()
  }

  const handleDrop = async (
    e: React.DragEvent,
    cicloDestino: number | null,
    lineaId: string | null,
  ) => {
    e.preventDefault()
    if (!canEditMapa) return
    const asignaturaId =
      draggedAsignatura || e.dataTransfer.getData('text/plain')
    const grupoId =
      grupoArrastradoId ??
      (asignaturaId.startsWith('grupo-propio:')
        ? asignaturaId.slice('grupo-propio:'.length)
        : null)
    if (grupoId) {
      const grupo = gruposPropios.find((g) => g.id === grupoId)
      if (grupo && cicloDestino !== null && lineaId) {
        try {
          await ejecutarGrupo(grupo, 'mover', {
            numero_ciclo: cicloDestino,
            linea_plan_id: lineaId,
          })
        } finally {
          limpiarArrastre()
        }
      } else {
        limpiarArrastre()
        notify.error('Ubica el bloque en una celda del mapa.')
      }
      return
    }
    if (!asignaturaId) return
    const alternativa = asignaturas.find(
      (a) => a.id === asignaturaId && a.grupoElectivoId,
    )
    if (alternativa) {
      const grupo = gruposPropios.find(
        (g) => g.id === alternativa.grupoElectivoId,
      )
      if (grupo)
        await ejecutarGrupo(grupo, 'retirar', { asignatura_id: asignaturaId })
      limpiarArrastre()
      return
    }

    try {
      // Solo disparamos la lógica si realmente hay un cambio de posición
      await procesarCambioAsignatura(asignaturaId, {
        ciclo: cicloDestino,
        lineaCurricularId: lineaId,
      })
    } finally {
      limpiarArrastre()
    }
  }

  useEffect(() => {
    // Fallback global: limpia estado incluso si sueltan fuera de cualquier dropzone React.
    const resetDragState = () => {
      limpiarArrastre()
    }

    window.addEventListener('drop', resetDragState)
    window.addEventListener('dragend', resetDragState)

    return () => {
      window.removeEventListener('drop', resetDragState)
      window.removeEventListener('dragend', resetDragState)
    }
  }, [])

  const stats = (() => {
    const totales = asignaturasConCargaUnica.reduce(
      (acc, m) => {
        if (m.ciclo !== null && !(esPlanAreaComun && esOpcionElectiva(m))) {
          acc.cr += m.creditos || 0
          acc.hd += m.hd || 0
          acc.hi += m.hi || 0
        }
        return acc
      },
      { cr: 0, hd: 0, hi: 0 },
    )
    if (esPlanAreaComun) {
      for (const espacio of espaciosElectivos) {
        const opcion = horasElectiva(espacio.opciones?.[0] ?? '')
        totales.cr += opcion.creditos
        totales.hd += opcion.hd
        totales.hi += opcion.hi
      }
    }
    return totales
  })()

  const { mutateAsync: prepararExcel, isPending: preparandoExcel } =
    useExportarMapaExcel()
  const { mutateAsync: prepararMapaPreview, isPending: preparandoMapaPreview } =
    usePrevisualizarMapa()
  const [mapaPreviewUrl, setMapaPreviewUrl] = useState<string | null>(null)
  const [mapaPreviewOpen, setMapaPreviewOpen] = useState(false)
  const [mapaPreviewRequested, setMapaPreviewRequested] = useState(false)
  const [mapaPreviewError, setMapaPreviewError] = useState(false)
  const [mapaPreviewLoaded, setMapaPreviewLoaded] = useState(false)
  const mapaPreviewUrlRef = useRef<string | null>(null)

  const descargarExcel = async () => {
    try {
      const blob = await prepararExcel(planId)
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${data ? getPlanDisplayName(data) : 'plan'}.xlsx`
      document.body.appendChild(link)
      link.click()

      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (error) {
      console.error(error)
      await showAppAlert({
        title: 'No se pudo generar el Excel',
        description: 'Intenta exportar el mapa curricular nuevamente.',
        variant: 'destructive',
      })
    }
  }

  const cargarMapaPreview = useCallback(async () => {
    setMapaPreviewRequested(false)
    setMapaPreviewError(false)
    setMapaPreviewLoaded(false)
    try {
      const preview = await prepararMapaPreview(planId)
      if (mapaPreviewUrlRef.current) {
        window.URL.revokeObjectURL(mapaPreviewUrlRef.current)
      }
      mapaPreviewUrlRef.current =
        preview.source === 'local-html' ? preview.url : null
      setMapaPreviewUrl(preview.url)
    } catch (error) {
      console.error('Error cargando la previsualización del mapa:', error)
      setMapaPreviewUrl(null)
      setMapaPreviewError(true)
    } finally {
      setMapaPreviewRequested(true)
    }
  }, [planId, prepararMapaPreview])

  useEffect(() => {
    return () => {
      if (mapaPreviewUrlRef.current) {
        window.URL.revokeObjectURL(mapaPreviewUrlRef.current)
        mapaPreviewUrlRef.current = null
      }
    }
  }, [])

  /**
   * Cada trazo de seriación lleva el color de la línea curricular a la que
   * pertenece la asignatura: un gris único para todos obligaba a seguir la
   * curva con la vista hasta sus dos extremos para saber de qué parte del plan
   * hablaba. Cuando el antecedente y la seriada viven en líneas distintas —el
   * caso interesante, el que cruza el mapa— el trazo va en degradado del color
   * de origen al de destino, para que el cruce se lea como tal y no como una
   * línea de una de las dos.
   */
  const seriacionEdges = useMemo(() => {
    const colorPorLinea = new Map(
      lineas.map((linea) => [linea.id, linea.color]),
    )
    const lineaPorAsignatura = new Map(
      asignaturas.map((asignatura) => [
        asignatura.id,
        asignatura.lineaCurricularId,
      ]),
    )
    const colorDe = (asignaturaId: string): string | null => {
      const lineaId = lineaPorAsignatura.get(asignaturaId) ?? null
      if (!lineaId) return null
      return colorPorLinea.get(lineaId) ?? null
    }

    const individuales = asignaturas
      .filter((asignatura) => asignatura.prerrequisito_asignatura_id)
      .map((asignatura) => {
        const source = asignatura.prerrequisito_asignatura_id as string
        const colorOrigen = colorDe(source)
        const colorDestino = colorDe(asignatura.id)
        return {
          source,
          target: asignatura.id,
          colorOrigen,
          colorDestino,
          // Sin línea asignada en alguno de los dos extremos no hay degradado
          // que contar: se cae al color que sí exista, o al trazo neutro.
          degradado: Boolean(
            colorOrigen && colorDestino && colorOrigen !== colorDestino,
          ),
        }
      })
    return [
      ...individuales,
      ...gruposPropios
        .filter((g) => g.prerrequisito_grupo_id)
        .map((g) => ({
          source: 'propio-' + g.prerrequisito_grupo_id,
          target: 'propio-' + g.id,
          colorOrigen: colorPorLinea.get(g.linea_plan_id) ?? null,
          colorDestino: colorPorLinea.get(g.linea_plan_id) ?? null,
          degradado: false,
        })),
      ...aristasSeriacionGrupos(espaciosElectivos).map((arista) => ({
        ...arista,
        colorOrigen: colorPorLinea.get(lineaAreaComunId ?? '') ?? null,
        colorDestino: colorPorLinea.get(lineaAreaComunId ?? '') ?? null,
        degradado: false,
      })),
    ]
  }, [asignaturas, lineas, espaciosElectivos, lineaAreaComunId, gruposPropios])

  const highlightedChainIds = useMemo(
    () => obtenerCadenaSeriacion(hoveredAsignaturaId, seriacionEdges),
    [hoveredAsignaturaId, seriacionEdges],
  )

  const renderSeriacionEdges = (soloDestacadas: boolean) =>
    seriacionEdges.map((edge) => {
      const sourceRect = cardRects[edge.source]
      const targetRect = cardRects[edge.target]

      if (!sourceRect || !targetRect) return null

      const isHighlighted =
        highlightedChainIds !== null &&
        highlightedChainIds.has(edge.source) &&
        highlightedChainIds.has(edge.target)

      if (isHighlighted !== soloDestacadas) return null

      const colorTrazo =
        edge.colorDestino ?? edge.colorOrigen ?? SERIACION_COLOR_NEUTRO
      const capa = soloDestacadas ? 'destacada' : 'base'
      const gradienteId = `seriacion-degradado-${capa}-${edge.source}-${edge.target}`
      const puntaId = `seriacion-punta-${capa}-${edge.source}-${edge.target}`

      return (
        <g key={`${edge.source}-${edge.target}`}>
          <defs>
            {edge.degradado && (
              /* `userSpaceOnUse` con los extremos reales del trazo: con
                 el `objectBoundingBox` por defecto, el degradado se
                 orienta según la caja de la curva y se invierte cuando
                 la seriada queda por encima del antecedente. */
              <linearGradient
                id={gradienteId}
                gradientUnits="userSpaceOnUse"
                x1={sourceRect.x + sourceRect.width}
                y1={sourceRect.y + sourceRect.height / 2}
                x2={targetRect.x}
                y2={targetRect.y + targetRect.height / 2}
              >
                <stop offset="0%" stopColor={edge.colorOrigen ?? ''} />
                <stop offset="100%" stopColor={edge.colorDestino ?? ''} />
              </linearGradient>
            )}
            <marker
              id={puntaId}
              viewBox="0 0 10 10"
              refX="5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
            >
              <circle cx="5" cy="5" r="3.5" fill={colorTrazo} />
            </marker>
          </defs>
          <path
            d={getBezierPath(sourceRect, targetRect)}
            fill="none"
            stroke={edge.degradado ? `url(#${gradienteId})` : colorTrazo}
            strokeWidth={soloDestacadas ? 2.2 : 1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            markerEnd={`url(#${puntaId})`}
            opacity={soloDestacadas ? 1 : 0.35}
          />
        </g>
      )
    })

  const refreshCardRects = useCallback(() => {
    const overlay = mapOverlayRef.current
    if (!overlay) return

    const overlayBox = overlay.getBoundingClientRect()
    const nextRects: Record<string, CardRect> = {}

    Object.entries(cardRefs.current).forEach(([id, element]) => {
      if (!element) return

      const box = element.getBoundingClientRect()
      nextRects[id] = {
        x: box.left - overlayBox.left,
        y: box.top - overlayBox.top,
        width: box.width,
        height: box.height,
      }
    })

    setCardRects(nextRects)
  }, [])

  useLayoutEffect(() => {
    if (!asignaturas.length) return

    const frame = window.requestAnimationFrame(() => {
      refreshCardRects()
    })

    return () => window.cancelAnimationFrame(frame)
  }, [
    asignaturas,
    lineas,
    totalCiclos,
    distribucionComun,
    gruposPropios,
    vistaPorBloques,
    refreshCardRects,
  ])

  useEffect(() => {
    const overlay = mapOverlayRef.current
    if (!overlay) return

    const observer = new ResizeObserver(() => {
      refreshCardRects()
    })

    observer.observe(overlay)
    window.addEventListener('resize', refreshCardRects)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', refreshCardRects)
    }
  }, [refreshCardRects])

  // Reacomodo animado: cuando la IA mueve asignaturas, saltar de una celda a
  // otra sin transición hace imposible seguir qué se movió. `Flip` compara la
  // foto tomada antes de mutar con el DOM ya pintado y reproduce el trayecto;
  // el emparejamiento va por `data-flip-id`, no por nodo, porque React
  // desmonta la tarjeta de una celda y monta otra en la de destino.
  useLayoutEffect(() => {
    const estado = flipMapaRef.current
    if (!estado) return
    flipMapaRef.current = null

    const animacion = Flip.from(estado, {
      duration: organicDuration.slow,
      ease: organicEase,
      stagger: 0.015,
      absolute: true,
      onEnter: (elementos) =>
        gsap.fromTo(
          elementos,
          { opacity: 0, scale: 0.92 },
          {
            opacity: 1,
            scale: 1,
            duration: organicDuration.base,
            ease: organicEase,
          },
        ),
      onLeave: (elementos) =>
        gsap.to(elementos, { opacity: 0, duration: organicDuration.quick }),
      // Las curvas de seriación se dibujan desde los rectángulos de las
      // tarjetas: hay que recalcularlas cuando ya están en su sitio final.
      onComplete: refreshCardRects,
    })

    return () => {
      animacion.kill()
    }
  }, [asignaturas, lineas, refreshCardRects])

  if (loadingAsig || loadingLineas) return <MapTabSkeleton />

  return (
    <div
      ref={contenedorMapaRef}
      className="space-y-seccion"
      data-guia="mapa-curricular"
    >
      {/* Toolbar: créditos como dato principal; horas consultables en discreto */}
      <BarraVistaCurricular
        contexto={
          unassignedCount > 0 ? (
            <Badge className="border-border bg-accent/50 text-accent-foreground hover:bg-accent/50">
              <AlertTriangle size={14} className="mr-micro" />
              {unassignedCount} sin asignar
            </Badge>
          ) : undefined
        }
      >
        {data && <AreaComunControl plan={data} editable={canEditMapa} />}
        <span className="text-foreground/80 text-2l font-medium">
          {nombreTipoCiclo(data?.tipo_ciclo)}s
        </span>
        <EditableNumber
          value={ciclosTotales}
          min={minCiclos}
          max={99}
          editable={canEditMapa}
          underline
          ariaLabel={`Número de ${nombreTipoCiclo(data?.tipo_ciclo).toLowerCase()}s del plan`}
          onSave={(value) => void handleCambiarCiclos(value)}
          className="text-foreground text-base font-semibold"
        />

        {agenteReorganizarTodo.enModoAgente && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className={cn('h-9 w-9', agenteReorganizarTodo.halo.className)}
                style={agenteReorganizarTodo.halo.style}
                {...agenteReorganizarTodo.props}
              >
                <Sparkles
                  className={cn(
                    'h-4 w-4',
                    agenteReorganizarTodo.ejecutando && 'animate-pulse',
                  )}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reorganizar todo el mapa con la IA</TooltipContent>
          </Tooltip>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label="Ver bloques de conocimiento"
              data-guia="alternar-vista-curricular"
              onClick={() =>
                void navigate({
                  to: '/planes/$planId/bloques',
                  params: { planId },
                  resetScroll: false,
                  viewTransition: true,
                })
              }
            >
              <Layers className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Ver bloques de conocimiento</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label="Previsualizar mapa curricular"
              onClick={() => {
                setMapaPreviewOpen(true)
                if (!mapaPreviewRequested) void cargarMapaPreview()
              }}
            >
              <Eye className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Previsualizar mapa curricular</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size={preparandoExcel ? 'default' : 'icon'}
              aria-label={
                preparandoExcel ? 'Preparando Excel' : 'Exportar a Excel'
              }
              onClick={descargarExcel}
              disabled={
                preparandoExcel ||
                asignaturas.length === 0 ||
                lineas.length === 0 ||
                asignaturas.every(
                  (a) => a.ciclo === null || a.lineaCurricularId === null,
                )
              }
            >
              {preparandoExcel ? (
                <>
                  <Loader2 className="size-4 motion-safe:animate-spin" />
                  Preparando Excel…
                </>
              ) : (
                <Download className="size-4" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>Exportar a Excel</TooltipContent>
        </Tooltip>
        <span className="sr-only" role="status">
          {preparandoExcel ? 'Preparando Excel' : ''}
        </span>
      </BarraVistaCurricular>

      {mapaPreviewOpen && (
        <section
          aria-labelledby="mapa-preview-heading"
          className="bg-muted/40 overflow-hidden rounded-xl"
        >
          <header className="gap-control px-control py-relacionado flex flex-wrap items-center justify-between">
            <h2
              id="mapa-preview-heading"
              className="text-foreground text-sm font-semibold"
            >
              Previsualización del mapa curricular
            </h2>
            <div className="gap-micro flex items-center">
              {mapaPreviewUrl && !preparandoMapaPreview && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      aria-label="Abrir la previsualización en nueva pestaña"
                      onClick={() => window.open(mapaPreviewUrl, '_blank')}
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Abrir en nueva pestaña</TooltipContent>
                </Tooltip>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label="Cerrar previsualización"
                    onClick={() => setMapaPreviewOpen(false)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Cerrar previsualización</TooltipContent>
              </Tooltip>
            </div>
          </header>

          {preparandoMapaPreview || !mapaPreviewRequested ? (
            <div className="text-muted-foreground gap-relacionado px-seccion py-pagina flex min-h-80 flex-col items-center justify-center">
              <Loader2 size={32} className="motion-safe:animate-spin" />
              <p className="text-sm">Generando vista previa…</p>
            </div>
          ) : mapaPreviewUrl ? (
            <div className="relative">
              {!mapaPreviewLoaded && (
                <div className="text-muted-foreground gap-relacionado bg-muted/40 absolute inset-0 z-10 flex min-h-80 flex-col items-center justify-center">
                  <Loader2 size={32} className="motion-safe:animate-spin" />
                  <p className="text-sm">Cargando el visor de Excel…</p>
                </div>
              )}
              <iframe
                src={mapaPreviewUrl}
                onLoad={() => setMapaPreviewLoaded(true)}
                className="h-200 w-full border-none dark:hue-rotate-180 dark:invert"
                title="Previsualización del mapa curricular"
              />
            </div>
          ) : (
            <div className="gap-relacionado px-seccion py-pagina flex min-h-40 flex-col items-center justify-center text-center">
              <p className="text-muted-foreground text-sm">
                No se pudo generar la previsualización.
              </p>
              {mapaPreviewError && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void cargarMapaPreview()}
                >
                  <RefreshCw className="mr-relacionado h-4 w-4" />
                  Reintentar
                </Button>
              )}
            </div>
          )}
        </section>
      )}

      {data?.categoria === 'AREA_COMUN' && (
        <AreaComunBloquesLegend
          bloqueFijado={bloqueFijado}
          onHighlight={setBloqueEnHover}
          onToggle={(bloque) =>
            setBloqueFijado((actual) => (actual === bloque ? null : bloque))
          }
        />
      )}

      {errorGrupos && (
        <p role="alert" className="text-destructive text-sm">
          No se pudieron cargar los bloques electivos: {errorGrupos.message}
        </p>
      )}
      <div className="pb-seccion overflow-x-auto">
        <div ref={mapOverlayRef} className="relative">
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            {renderSeriacionEdges(false)}
          </svg>

          <div
            className="gap-control pl-micro grid"
            style={{
              gridTemplateColumns: `140px repeat(${ciclosTotales}, 178px) 110px`,
            }}
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() =>
                    void navigate({
                      search: (prev) => ({ ...prev, creditos: true }),
                      resetScroll: false,
                    })
                  }
                  className="hover:bg-muted/50 focus-visible:ring-ring/40 gap-relacionado px-relacionado py-micro flex items-baseline rounded-lg transition-colors focus-visible:ring-2 focus-visible:outline-none"
                >
                  <Calculator
                    className="text-muted-foreground h-4 w-4 self-center"
                    aria-hidden
                  />
                  <span className="text-foreground text-2xl font-bold tabular-nums">
                    {stats.cr.toFixed(2)}
                  </span>
                  <span className="text-muted-foreground text-xs font-medium">
                    CR
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent>Ver desglose de créditos</TooltipContent>
            </Tooltip>

            {ciclosArray.map((n) => (
              <div
                key={`header-${n}`}
                className="bg-card dark:bg-muted/70 text-muted-foreground border-border/80 dark:border-border/70 p-relacionado rounded-xl border text-center text-sm font-bold shadow-xs dark:shadow-none"
              >
                {formatCiclo(data?.tipo_ciclo, n)}
              </div>
            ))}

            <div className="text-muted-foreground self-end text-center text-xs font-bold">
              SUBTOTAL
            </div>

            {filasMapa.map((linea) => {
              const sub = linea.bloque
                ? asignaturas
                    .filter(
                      (a) =>
                        perteneceFila(a, linea) &&
                        a.ciclo !== null &&
                        !esOpcionElectiva(a),
                    )
                    .reduce(
                      (acc, a) => ({
                        cr: acc.cr + a.creditos,
                        hd: acc.hd + a.hd,
                        hi: acc.hi + a.hi,
                      }),
                      { cr: 0, hd: 0, hi: 0 },
                    )
                : getSubtotalLinea(linea.id)
              if (linea.bloque) {
                for (const grupo of espaciosElectivos.filter(
                  (e) => bloqueDeGrupo(e) === linea.bloque,
                )) {
                  const carga = horasElectiva(grupo.opciones?.[0] ?? '')
                  sub.cr += carga.creditos
                  sub.hd += carga.hd
                  sub.hi += carga.hi
                }
              }

              return (
                <Fragment key={linea.id + (linea.bloque ?? '')}>
                  <div
                    className="group gap-relacionado p-control relative flex flex-col rounded-xl border transition-all"
                    style={{
                      borderColor: hexToRgba(linea.color || '#1976d2', 0.24),
                      backgroundColor: hexToRgba(
                        linea.color || '#1976d2',
                        0.08,
                      ),
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="text-foreground block w-full cursor-default text-sm leading-snug wrap-break-word outline-none">
                            {linea.nombre}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-xs text-sm">
                          {linea.nombre}
                        </TooltipContent>
                      </Tooltip>
                    </div>

                    <div
                      className="mt-auto h-1.5 w-8 rounded-full"
                      style={{ backgroundColor: linea.color || '#1976d2' }}
                      aria-hidden
                    />
                  </div>

                  {ciclosArray.map((cicloNumero) => (
                    <div
                      key={`${linea.id}-${cicloNumero}`}
                      onDragOver={handleDragOver}
                      onDrop={(e) =>
                        canEditMapa
                          ? (() => {
                              const materia = asignaturas.find(
                                (a) => a.id === draggedAsignatura,
                              )
                              if (
                                linea.bloque &&
                                materia &&
                                bloqueDeAsignatura(materia) !== linea.bloque
                              ) {
                                e.preventDefault()
                                notify.error(
                                  'Mueve la asignatura dentro de la fila de su bloque.',
                                )
                                return
                              }
                              handleDrop(e, cicloNumero, linea.id)
                            })()
                          : undefined
                      }
                      className={`gap-relacionado p-relacionado flex min-h-48 flex-col rounded-xl border border-dashed transition-colors ${
                        draggedAsignatura
                          ? 'border-primary/35 bg-primary/6'
                          : 'border-border/80 bg-secondary/30 dark:border-border/70 dark:bg-muted/15'
                      }`}
                    >
                      {asignaturas
                        .filter(
                          (m) =>
                            m.ciclo === cicloNumero &&
                            perteneceFila(m, linea) &&
                            !esOpcionElectiva(m) &&
                            !m.grupoElectivoId,
                        )
                        .map((m) =>
                          (() => {
                            const bloqueMateria = BLOQUES_AREA_COMUN.find(
                              (bloque) =>
                                bloque.nombre === m.bloqueAreaComun ||
                                bloque.alias.includes(m.bloqueAreaComun ?? ''),
                            )
                            const coincideBloque =
                              bloqueDestacado !== null &&
                              bloqueMateria?.nombre === bloqueDestacado
                            const atenuadaPorBloque =
                              data?.categoria === 'AREA_COMUN' &&
                              bloqueDestacado !== null &&
                              !coincideBloque
                            const atenuadaPorCadena = Boolean(
                              highlightedChainIds &&
                              !highlightedChainIds.has(m.id),
                            )
                            return (
                              <div
                                key={m.id}
                                data-flip-id={m.id}
                                ref={(element) => {
                                  cardRefs.current[m.id] = element
                                }}
                                onMouseEnter={() =>
                                  setHoveredAsignaturaId(m.id)
                                }
                                onMouseLeave={() =>
                                  setHoveredAsignaturaId(null)
                                }
                                className={[
                                  'w-fit shrink-0 transition-opacity duration-200',
                                  atenuadaPorBloque || atenuadaPorCadena
                                    ? 'opacity-25'
                                    : 'opacity-100',
                                ].join(' ')}
                              >
                                <AsignaturaCardItem
                                  asignatura={m}
                                  lineaColor={
                                    data?.categoria === 'AREA_COMUN'
                                      ? (colorBloqueAreaComun(
                                          m.bloqueAreaComun,
                                        ) ?? linea.color)
                                      : linea.color || '#1976d2'
                                  }
                                  lineaNombre={linea.nombre}
                                  isActive={coincideBloque}
                                  isDragging={draggedAsignatura === m.id}
                                  onDragStart={handleDragStart}
                                  onDragEnd={handleDragEnd}
                                  onClick={() => {
                                    if (m.areaComunOrigenId) {
                                      void navigate({
                                        to: '/planes/$planId/asignaturas/$asignaturaId',
                                        params: { planId, asignaturaId: m.id },
                                      })
                                      return
                                    }
                                    if (!canEditMapa) return
                                    setEditingData(m)
                                    setIsEditModalOpen(true)
                                  }}
                                  onViewSeriacion={handleViewSeriacion}
                                  hasSeriacion={
                                    !!m.prerrequisito_asignatura_id ||
                                    asignaturas.some(
                                      (a) =>
                                        a.prerrequisito_asignatura_id === m.id,
                                    )
                                  }
                                />
                              </div>
                            )
                          })(),
                        )}

                      {linea.id === lineaAreaComunId &&
                        espaciosElectivos
                          .filter(
                            (espacio) =>
                              espacio.numero_ciclo === cicloNumero &&
                              (!linea.bloque ||
                                bloqueDeGrupo(espacio) === linea.bloque),
                          )
                          .map((espacio, index) => (
                            <Tooltip key={espacio.clave}>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="outline"
                                  ref={(element) => {
                                    cardRefs.current['grupo-' + espacio.clave] =
                                      element
                                  }}
                                  onMouseEnter={() =>
                                    setHoveredAsignaturaId(
                                      'grupo-' + espacio.clave,
                                    )
                                  }
                                  onMouseLeave={() =>
                                    setHoveredAsignaturaId(null)
                                  }
                                  onFocus={() =>
                                    setHoveredAsignaturaId(
                                      'grupo-' + espacio.clave,
                                    )
                                  }
                                  onBlur={() => setHoveredAsignaturaId(null)}
                                  type="button"
                                  onClick={() => setElectivaActiva(espacio)}
                                  className={cn(
                                    'border-primary/35 bg-card hover:border-primary organic-interactive p-grupo flex h-44 min-h-44 w-40 min-w-40 shrink-0 flex-col items-center justify-between rounded-xl border text-center whitespace-normal',
                                    highlightedChainIds &&
                                      !highlightedChainIds.has(
                                        'grupo-' + espacio.clave,
                                      )
                                      ? 'opacity-25'
                                      : 'opacity-100',
                                  )}
                                  aria-label={`Abrir ${espacio.nombre ?? `Electiva ${index + 1}`} en ${formatCiclo(data?.tipo_ciclo, cicloNumero)}`}
                                >
                                  <span className="text-muted-foreground block text-xs">
                                    {formatCiclo(data?.tipo_ciclo, cicloNumero)}
                                  </span>
                                  <span className="text-foreground line-clamp-3 flex flex-1 items-center justify-center font-semibold">
                                    {espacio.nombre ?? `Electiva ${index + 1}`}
                                  </span>
                                  <span className="text-muted-foreground text-xs">
                                    {espacio.opciones?.length ?? 0} opciones ·
                                    Ver catálogo
                                  </span>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="bottom">
                                <div className="text-lg">
                                  <span className="font-bold">
                                    C{espacio.numero_ciclo} ·{' '}
                                  </span>
                                  <span className="font-medium">
                                    {linea.nombre} ·{' '}
                                  </span>
                                  {espacio.nombre ?? 'Electiva ' + (index + 1)}
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          ))}

                      {gruposPropios
                        .filter(
                          (g) =>
                            g.linea_plan_id === linea.id &&
                            g.numero_ciclo === cicloNumero,
                        )
                        .map((grupo) => (
                          <GrupoElectivoPropio
                            key={grupo.id}
                            grupo={grupo}
                            grupos={gruposPropios}
                            asignaturas={asignaturaApi ?? []}
                            editable={canEditMapa}
                            pendiente={gestionGrupo.isPending}
                            atenuado={Boolean(
                              highlightedChainIds &&
                              !highlightedChainIds.has('propio-' + grupo.id),
                            )}
                            registrar={(elemento) => {
                              cardRefs.current['propio-' + grupo.id] = elemento
                            }}
                            onHover={(activo) =>
                              setHoveredAsignaturaId(
                                activo ? 'propio-' + grupo.id : null,
                              )
                            }
                            onArrastrar={(e) => {
                              setGrupoArrastradoId(grupo.id)
                              e.dataTransfer.setData(
                                'text/plain',
                                'grupo-propio:' + grupo.id,
                              )
                              e.dataTransfer.effectAllowed = 'move'
                            }}
                            onFinArrastre={limpiarArrastre}
                            onSoltarAsignatura={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              if (!canEditMapa || gestionGrupo.isPending) return
                              const id =
                                draggedAsignatura ||
                                e.dataTransfer.getData('text/plain')
                              if (id && !id.startsWith('grupo-propio:'))
                                void ejecutarGrupo(grupo, 'incorporar', {
                                  asignatura_id: id,
                                })
                                  .catch(() => undefined)
                                  .finally(limpiarArrastre)
                            }}
                            ejecutar={ejecutarGrupo}
                            onAbrirAsignatura={(id) => {
                              const materia = asignaturas.find(
                                (a) => a.id === id,
                              )
                              if (materia) {
                                setEditingData(materia)
                                setIsEditModalOpen(true)
                              }
                            }}
                          />
                        ))}
                      {canEditMapa &&
                        !esPlanAreaComun &&
                        linea.id !== lineaComunId && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={gestionGrupo.isPending}
                            className="text-muted-foreground whitespace-normal"
                            onClick={() => {
                              void crearGrupo(cicloNumero, linea.id).catch(
                                () => undefined,
                              )
                            }}
                          >
                            Agregar bloque electivo
                          </Button>
                        )}

                      {canEditMapa &&
                        linea.id !== lineaComunId &&
                        unassignedAsignaturas.length > 0 && (
                          <CeldaAgregarAsignatura
                            disponibles={
                              linea.bloque
                                ? unassignedAsignaturas.filter(
                                    (a) =>
                                      bloqueDeAsignatura(a) === linea.bloque,
                                  )
                                : unassignedAsignaturas
                            }
                            ariaLabel={`Asignar una asignatura pendiente a ${linea.nombre}, ${formatCiclo(data?.tipo_ciclo, cicloNumero)}`}
                            opcionesAgente={opcionesCelda(linea, cicloNumero)}
                            onSelect={(asignaturaId) =>
                              void procesarCambioAsignatura(asignaturaId, {
                                ciclo: cicloNumero,
                                lineaCurricularId: linea.id,
                              })
                            }
                          />
                        )}
                    </div>
                  ))}

                  {/* El subtotal es donde se ve que una línea quedó irregular
                      (un ciclo cargadísimo y el siguiente vacío), así que es
                      donde se ofrece reacomodarla. */}
                  <AccionAgente
                    opciones={{
                      ...opcionesReorganizar(linea),
                      ...(linea.bloque ? { disabled: true } : {}),
                    }}
                  >
                    {(agenteFila) => {
                      const vacia = sub.cr === 0 && sub.hd === 0 && sub.hi === 0

                      const celda = (
                        <div
                          className={cn(
                            'p-grupo flex flex-col justify-center rounded-xl border text-[11px] font-medium',
                            vacia
                              ? 'border-border/50 bg-muted/20 text-muted-foreground/70'
                              : 'border-border bg-card text-muted-foreground',
                            agenteFila.enModoAgente &&
                              'hover:border-primary/40 cursor-pointer transition-colors',
                            agenteFila.halo.className,
                          )}
                          style={agenteFila.halo.style}
                          {...(agenteFila.enModoAgente
                            ? { role: 'button' as const, tabIndex: 0 }
                            : {})}
                          {...agenteFila.props}
                        >
                          {vacia ? (
                            <div className="text-muted-foreground">—</div>
                          ) : (
                            <div className="space-y-micro">
                              <div className="text-foreground text-base font-bold tabular-nums">
                                {sub.cr}
                                <span className="text-muted-foreground ml-micro text-[10px] font-medium">
                                  cr
                                </span>
                              </div>
                              {/* Fuera del modo agente el desglose vive en su
                                  propio tooltip; dentro, el de la celda explica
                                  qué hará el clic y no se anidan dos. */}
                              {agenteFila.enModoAgente ? (
                                <span className="text-muted-foreground/80 tabular-nums">
                                  {sub.hd + sub.hi} h
                                </span>
                              ) : (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="text-muted-foreground/80 tabular-nums">
                                      {sub.hd + sub.hi} h
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent
                                    side="bottom"
                                    className="max-w-xs text-sm"
                                  >
                                    {repartoElectivoVariable
                                      ? 'Referencia HD'
                                      : 'HD'}{' '}
                                    {sub.hd} + HI {sub.hi} = {sub.hd + sub.hi} h
                                    {repartoElectivoVariable && (
                                      <span className="block">
                                        HD/HI según alternativa electiva
                                      </span>
                                    )}
                                  </TooltipContent>
                                </Tooltip>
                              )}
                            </div>
                          )}
                        </div>
                      )

                      if (!agenteFila.enModoAgente) return celda

                      return (
                        <Tooltip>
                          <TooltipTrigger asChild>{celda}</TooltipTrigger>
                          <TooltipContent side="left" className="max-w-xs">
                            Reorganizar «{linea.nombre}» con la IA
                          </TooltipContent>
                        </Tooltip>
                      )
                    }}
                  </AccionAgente>
                </Fragment>
              )
            })}

            <div className="border-border my-relacionado col-span-full border-t"></div>

            <div className="text-foreground p-relacionado self-center font-bold">
              Totales por {nombreTipoCiclo(data?.tipo_ciclo)}
            </div>

            {ciclosArray.map((cicloNumero) => {
              const t = getTotalesCiclo(cicloNumero)
              const isEmpty = t.cr === 0 && t.hd === 0 && t.hi === 0

              return (
                <div
                  key={`footer-${cicloNumero}`}
                  className={`p-relacionado rounded-xl border text-center text-[11px] ${
                    isEmpty
                      ? 'border-border/50 bg-muted/30 text-muted-foreground'
                      : 'border-border bg-card'
                  }`}
                >
                  {isEmpty ? (
                    <div className="text-muted-foreground py-micro text-xs">
                      —
                    </div>
                  ) : (
                    <>
                      <div className="text-foreground text-base font-bold tabular-nums">
                        {t.cr}
                        <span className="text-muted-foreground ml-micro text-[10px] font-medium">
                          cr
                        </span>
                      </div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="text-muted-foreground/80 tabular-nums">
                            {t.hd + t.hi} h
                          </span>
                        </TooltipTrigger>
                        <TooltipContent
                          side="bottom"
                          className="max-w-xs text-sm"
                        >
                          {repartoElectivoVariable ? 'Referencia HD' : 'HD'}{' '}
                          {t.hd} + HI {t.hi} = {t.hd + t.hi} h
                          {repartoElectivoVariable && (
                            <span className="block">
                              HD/HI según alternativa electiva
                            </span>
                          )}
                        </TooltipContent>
                      </Tooltip>
                    </>
                  )}
                </div>
              )
            })}

            <div className="text-accent-foreground border-accent/40 bg-accent p-relacionado flex flex-col justify-center rounded-xl border text-center shadow-sm">
              <div className="text-base font-bold tabular-nums">
                {stats.cr} cr
              </div>
              <div className="text-accent-foreground/80 text-[11px] tabular-nums">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>{stats.hd + stats.hi} h</span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-xs text-sm">
                    {repartoElectivoVariable ? 'Referencia HD' : 'HD'}{' '}
                    {stats.hd} + HI {stats.hi} = {stats.hd + stats.hi} h
                    {repartoElectivoVariable && (
                      <span className="block">
                        HD/HI según alternativa electiva
                      </span>
                    )}
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>

          {highlightedChainIds && (
            <svg
              aria-hidden
              className="pointer-events-none absolute inset-0 z-60 h-full w-full overflow-visible"
            >
              {renderSeriacionEdges(true)}
            </svg>
          )}
        </div>
      </div>

      <Dialog
        open={electivaActiva !== null}
        onOpenChange={(open) => !open && setElectivaActiva(null)}
      >
        {electivaActiva && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {electivaActiva.nombre ?? 'Asignaturas electivas'}
              </DialogTitle>
              <DialogDescription>
                {formatCiclo(data?.tipo_ciclo, electivaActiva.numero_ciclo)} ·{' '}
                {electivaActiva.opciones?.length ?? 0} opciones disponibles
              </DialogDescription>
            </DialogHeader>
            <GrupoSeriacionControl
              contexto={areaComun}
              distribucion={distribucionComun}
              grupoClave={electivaActiva.clave}
              editable={esPlanAreaComun && canEditMapa}
            />
            <div className="gap-grupo flex flex-wrap">
              {(electivaActiva.opciones ?? []).map((id) => {
                const original = fuenteElectiva(id)
                const materia = asignaturas.find(
                  (asignatura) =>
                    asignatura.id === id || asignatura.areaComunOrigenId === id,
                )
                const nombre =
                  materia?.nombre ?? original?.nombre ?? 'Asignatura electiva'
                const codigo =
                  materia?.clave ??
                  (original && 'codigo' in original
                    ? original.codigo
                    : undefined)
                const seleccionada =
                  areaComun?.incorporacion?.electivas[electivaActiva.clave] ===
                  id
                const carga = horasElectiva(id)
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!materia}
                    aria-label={`Abrir ${nombre}${codigo ? `, ${codigo}` : ''}${seleccionada ? ', elegida en este plan' : ''}`}
                    onClick={() => {
                      if (!materia) return
                      setElectivaActiva(null)
                      setEditingData(materia)
                      setIsEditModalOpen(true)
                    }}
                    className="organic-interactive bg-card border-border hover:border-primary focus-visible:ring-ring/30 p-grupo flex h-44 min-h-44 w-40 min-w-40 shrink-0 flex-col items-center justify-between overflow-hidden rounded-xl border text-center focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="text-muted-foreground flex w-full items-center justify-between text-xs">
                      <span className="truncate">{codigo ?? 'Sin clave'}</span>
                      {seleccionada && <span aria-hidden="true">✓</span>}
                    </span>
                    <span className="text-foreground line-clamp-3 flex flex-1 items-center justify-center text-sm leading-tight font-semibold">
                      {nombre}
                    </span>
                    <span className="text-muted-foreground flex w-full items-end justify-between text-xs">
                      <span>{carga.creditos} CR</span>
                      <span>{carga.hd + carga.hi} h</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* Asignaturas sin asignar: bandeja plana, también es dropzone para desasignar */}
      {unassignedAsignaturas.length > 0 && (
        <div
          onDragOver={handleDragOver}
          onDrop={(e) => (canEditMapa ? handleDrop(e, null, null) : undefined)}
          aria-label="Asignaturas pendientes de asignar"
          className={[
            'p-grupo rounded-2xl border-2 border-dashed transition-colors',
            draggedAsignatura
              ? 'border-primary/35 bg-primary/6'
              : 'border-border bg-muted/20',
          ].join(' ')}
        >
          <p className="text-muted-foreground mb-control text-[10px] font-bold tracking-widest uppercase">
            Pendientes
          </p>
          <div className="gap-grupo flex flex-wrap">
            {unassignedAsignaturas.map((m) => (
              <AccionAgente key={m.id} opciones={opcionesAsignar(m)}>
                {(agenteTarjeta) => (
                  <div
                    data-flip-id={m.id}
                    className={cn(
                      'w-fit shrink-0 transition-opacity duration-200',
                      highlightedChainIds && !highlightedChainIds.has(m.id)
                        ? 'opacity-25'
                        : 'opacity-100',
                      agenteTarjeta.halo.className,
                    )}
                    style={agenteTarjeta.halo.style}
                    {...agenteTarjeta.props}
                  >
                    <AsignaturaCardItem
                      asignatura={m}
                      lineaColor="#94A3B8"
                      lineaNombre="Sin asignar"
                      isDragging={draggedAsignatura === m.id}
                      onDragStart={handleDragStart}
                      onDragEnd={handleDragEnd}
                      ariaLabel={
                        agenteTarjeta.enModoAgente
                          ? `Colocar ${m.nombre} en el mapa con IA`
                          : undefined
                      }
                      onClick={() => {
                        if (!canEditMapa) return
                        setEditingData(m)
                        setIsEditModalOpen(true)
                      }}
                    />
                    {agenteTarjeta.rechazo && (
                      <p className="text-muted-foreground animate-in fade-in mt-micro max-w-44 text-[11px] leading-snug">
                        {agenteTarjeta.rechazo}
                      </p>
                    )}
                  </div>
                )}
              </AccionAgente>
            ))}
          </div>
        </div>
      )}

      <Dialog
        open={isEditModalOpen}
        onOpenChange={(open) => {
          setIsEditModalOpen(open)
          if (!open) {
            setIsLineaEditorOpen(false)
            setIsSeriacionEditorOpen(false)
            setEditingCarga(null)
            setIsEditingCiclo(false)
          }
        }}
      >
        <DialogContent
          className="w-full overflow-hidden p-0 sm:max-w-4xl"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Editar asignatura</DialogTitle>
          </DialogHeader>

          {editingData ? (
            <div
              className="asignatura-acento max-h-[88vh] overflow-y-auto"
              style={
                {
                  '--asignatura-acento':
                    editingLinea?.color ?? 'var(--primary)',
                } as CSSProperties
              }
            >
              <div className="space-y-region px-seccion pt-region pb-seccion sm:px-region">
                <div className="space-y-relacionado pr-region">
                  {/* En modo agente el clic no abre el editor: lo intercepta la
                      IA y reescribe el nombre con las palabras de contexto. */}
                  <span
                    className={cn(
                      'block',
                      agenteNombreAsignatura.halo.className,
                    )}
                    style={agenteNombreAsignatura.halo.style}
                    {...agenteNombreAsignatura.props}
                  >
                    <EditableText
                      value={editingData.nombre}
                      maxLength={200}
                      editable={canEditMapa}
                      ariaLabel={
                        agenteNombreAsignatura.enModoAgente
                          ? 'Ajustar el nombre de la asignatura con IA'
                          : 'Nombre de la asignatura'
                      }
                      placeholder="Nombre de la asignatura"
                      onSave={(nombre) =>
                        setEditingData((current) =>
                          current ? { ...current, nombre } : current,
                        )
                      }
                      className="subrayado-acento border-border/70 pb-relacionado block w-full rounded-none border-b px-0 text-3xl leading-tight font-bold"
                    />
                  </span>

                  <div className="text-muted-foreground gap-relacionado flex items-center text-sm">
                    <Hash className="size-4" aria-hidden />
                    <span>Clave</span>
                    <EditableText
                      value={editingData.clave}
                      maxLength={100}
                      editable={canEditMapa}
                      ariaLabel="Clave de la asignatura"
                      placeholder="Pendiente"
                      onSave={(clave) =>
                        setEditingData((current) =>
                          current ? { ...current, clave } : current,
                        )
                      }
                      className="text-foreground min-w-16 font-mono font-medium"
                    />
                  </div>
                </div>

                <div className="gap-x-relacionado gap-y-relacionado py-control flex flex-wrap items-center justify-center text-2xl sm:text-3xl">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className={cn(
                          'gap-micro inline-flex items-baseline transition-opacity',
                          editingCarga === 'hi' && 'opacity-20',
                          agenteCargaAsignatura.halo.className,
                        )}
                        style={agenteCargaAsignatura.halo.style}
                        {...agenteCargaAsignatura.props}
                      >
                        <EditableNumber
                          value={editingData.hd}
                          min={0}
                          max={999}
                          size="lg"
                          underline
                          overlayControls
                          editable={canEditMapa}
                          ariaLabel={
                            agenteCargaAsignatura.enModoAgente
                              ? 'Ajustar las horas y los créditos con IA'
                              : 'Horas docente'
                          }
                          onEditStart={() => setEditingCarga('hd')}
                          onEditEnd={() => setEditingCarga(null)}
                          onSave={(hd) =>
                            setEditingData((current) =>
                              current ? { ...current, hd: hd ?? 0 } : current,
                            )
                          }
                          className="subrayado-acento"
                        />
                        <span
                          className={cn(
                            'text-muted-foreground text-sm font-semibold transition-opacity',
                            editingCarga !== null && 'opacity-20',
                          )}
                        >
                          HD
                        </span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {agenteCargaAsignatura.enModoAgente
                        ? 'Ajustar horas y créditos con la IA'
                        : 'Horas docente'}
                    </TooltipContent>
                  </Tooltip>

                  <span
                    className={cn(
                      'gap-relacionado inline-flex items-baseline transition-opacity',
                      editingCarga === 'hd' && 'opacity-20',
                    )}
                  >
                    <span
                      className={cn(
                        'text-muted-foreground/50 transition-opacity',
                        editingCarga !== null && 'opacity-20',
                      )}
                      aria-hidden
                    >
                      +
                    </span>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span
                          className={cn(
                            'gap-micro inline-flex items-baseline',
                            agenteCargaAsignatura.halo.className,
                          )}
                          style={agenteCargaAsignatura.halo.style}
                          {...agenteCargaAsignatura.props}
                        >
                          <EditableNumber
                            value={editingData.hi}
                            min={0}
                            max={999}
                            size="lg"
                            underline
                            overlayControls
                            editable={canEditMapa}
                            ariaLabel={
                              agenteCargaAsignatura.enModoAgente
                                ? 'Ajustar las horas y los créditos con IA'
                                : 'Horas independientes'
                            }
                            onEditStart={() => setEditingCarga('hi')}
                            onEditEnd={() => setEditingCarga(null)}
                            onSave={(hi) =>
                              setEditingData((current) =>
                                current ? { ...current, hi: hi ?? 0 } : current,
                              )
                            }
                            className="subrayado-acento"
                          />
                          <span
                            className={cn(
                              'text-muted-foreground text-sm font-semibold transition-opacity',
                              editingCarga !== null && 'opacity-20',
                            )}
                          >
                            HI
                          </span>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        {agenteCargaAsignatura.enModoAgente
                          ? 'Ajustar horas y créditos con la IA'
                          : 'Horas independientes'}
                      </TooltipContent>
                    </Tooltip>
                  </span>

                  <span
                    className={cn(
                      'text-muted-foreground/50 transition-opacity',
                      editingCarga !== null && 'opacity-20',
                    )}
                    aria-hidden
                  >
                    =
                  </span>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className={cn(
                          'gap-micro inline-flex items-baseline font-bold tabular-nums transition-opacity',
                          editingCarga !== null && 'opacity-20',
                        )}
                      >
                        {(
                          Math.floor(
                            ((editingData.hd + editingData.hi) / 16) * 100,
                          ) / 100
                        ).toFixed(2)}
                        <span
                          className="text-primary text-sm font-semibold"
                          style={
                            editingLinea
                              ? { color: editingLinea.color }
                              : undefined
                          }
                        >
                          CR
                        </span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>Créditos calculados</TooltipContent>
                  </Tooltip>
                </div>

                <div className="border-border gap-control py-seccion sm:gap-grupo grid grid-cols-[minmax(0,1fr)_auto] items-center border-y sm:grid-cols-[minmax(11rem,0.7fr)_minmax(16rem,1.3fr)_2.5rem]">
                  {/* Ciclo y línea son una sola decisión curricular: en modo
                      agente ambos disparan la misma acción, que devuelve la
                      pareja completa. */}
                  <div
                    className={cn(
                      'border-border/70 bg-muted/10 gap-micro px-grupo col-span-2 flex h-14 min-w-0 items-center justify-center rounded-xl border sm:col-span-1',
                      agentePosicionAsignatura.enModoAgente && 'cursor-pointer',
                      agentePosicionAsignatura.halo.className,
                    )}
                    style={agentePosicionAsignatura.halo.style}
                    {...agentePosicionAsignatura.props}
                  >
                    <span
                      className={cn(
                        'text-foreground/80 text-sm font-medium transition-opacity',
                        isEditingCiclo && 'opacity-20',
                      )}
                    >
                      {nombreTipoCiclo(data?.tipo_ciclo)}
                    </span>
                    {editingData.ciclo === null ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={!canEditMapa}
                        onClick={() =>
                          setEditingData({ ...editingData, ciclo: minCiclos })
                        }
                      >
                        <Plus className="size-4" />
                        Añadir
                      </Button>
                    ) : (
                      <EditableNumber
                        value={editingData.ciclo}
                        min={1}
                        max={Math.max(1, ciclosTotales || 1)}
                        underline
                        overlayControls
                        editable={canEditMapa}
                        ariaLabel={
                          agentePosicionAsignatura.enModoAgente
                            ? 'Recolocar la asignatura en el mapa con IA'
                            : nombreTipoCiclo(data?.tipo_ciclo)
                        }
                        onEditStart={() => setIsEditingCiclo(true)}
                        onEditEnd={() => setIsEditingCiclo(false)}
                        onSave={(ciclo) =>
                          setEditingData((current) =>
                            current ? { ...current, ciclo } : current,
                          )
                        }
                        className="subrayado-acento text-foreground text-lg font-semibold"
                      />
                    )}
                  </div>

                  <Select
                    value={editingData.lineaCurricularId ?? ''}
                    onValueChange={(lineaCurricularId) =>
                      setEditingData({ ...editingData, lineaCurricularId })
                    }
                    open={isLineaEditorOpen}
                    onOpenChange={setIsLineaEditorOpen}
                    disabled={!canEditMapa || lineas.length === 0}
                  >
                    <SelectTrigger
                      size="lg"
                      className={cn(
                        'subrayado-acento px-relacionado relative w-full min-w-0 overflow-hidden rounded-none border-0 border-b-2 bg-transparent text-left shadow-none',
                        agentePosicionAsignatura.halo.className,
                      )}
                      style={{
                        ...(editingLinea
                          ? {
                              backgroundColor: hexToRgba(
                                editingLinea.color,
                                0.1,
                              ),
                            }
                          : {}),
                        ...agentePosicionAsignatura.halo.style,
                      }}
                      {...agentePosicionAsignatura.props}
                    >
                      <SelectValue placeholder="Elegir línea curricular" />
                    </SelectTrigger>
                    <SelectContent>
                      {lineas.map((linea) => (
                        <SelectItem
                          key={linea.id}
                          value={linea.id}
                          className="focus:text-foreground! py-control transition-colors focus:bg-[var(--linea-hover)]!"
                          style={
                            {
                              '--linea-hover': hexToRgba(linea.color, 0.16),
                            } as CSSProperties
                          }
                        >
                          <span className="gap-control flex items-center">
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: linea.color }}
                            />
                            {linea.nombre}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {(editingData.ciclo !== null ||
                    editingData.lineaCurricularId !== null) &&
                  canEditMapa ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Quitar asignatura del mapa"
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive size-10 shrink-0"
                          onClick={() => {
                            setIsLineaEditorOpen(false)
                            setEditingData({
                              ...editingData,
                              ciclo: null,
                              lineaCurricularId: null,
                              prerrequisito_asignatura_id: null,
                            })
                          }}
                        >
                          <X className="size-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        Quitar del mapa y de la línea
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <span className="hidden size-10 sm:block" aria-hidden />
                  )}
                </div>

                <div
                  className={cn(
                    'gap-grupo grid items-center',
                    muestraControlSeriacion
                      ? 'md:grid-cols-[minmax(0,1fr)_15rem]'
                      : 'justify-items-center',
                  )}
                >
                  {esElectivaParaSeriacion(editingData) && (
                    <p className="text-muted-foreground text-sm">
                      Seriación del grupo:{' '}
                      {espaciosElectivos.find(
                        (e) =>
                          e.clave ===
                          espaciosElectivos.find((g) =>
                            g.opciones?.includes(
                              editingData.areaComunOrigenId ?? editingData.id,
                            ),
                          )?.prerrequisito_grupo_clave,
                      )?.nombre ?? 'Sin seriación'}
                    </p>
                  )}
                  {editingSeriada &&
                    (esElectivaParaSeriacion(editingData) ||
                      esElectivaParaSeriacion(editingSeriada)) && (
                      <p role="alert" className="text-destructive text-sm">
                        Esta alternativa conserva una seriación individual
                        incompatible. Quita la relación y configura la seriación
                        desde su grupo.
                      </p>
                    )}
                  {muestraControlSeriacion && (
                    <Popover
                      open={
                        agenteSeriacion.enModoAgente
                          ? false
                          : isSeriacionEditorOpen
                      }
                      onOpenChange={setIsSeriacionEditorOpen}
                    >
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={!canEditMapa}
                          className={cn(
                            'px-relacionado min-w-0 justify-start',
                            agenteSeriacion.halo.className,
                          )}
                          style={agenteSeriacion.halo.style}
                          {...(agenteSeriacion.enModoAgente
                            ? agenteSeriacion.props
                            : {})}
                        >
                          {agenteSeriacion.ejecutando ? (
                            <>
                              <Loader2 className="size-4 animate-spin" />
                              Proponiendo seriación…
                            </>
                          ) : editingSeriada ? (
                            <>
                              <GitBranch className="size-4" />
                              <span className="truncate">
                                <span className="text-muted-foreground">
                                  Seriación
                                </span>
                                <span className="mx-relacionado" aria-hidden>
                                  ←
                                </span>
                                <span className="text-foreground font-medium">
                                  {editingSeriada.clave
                                    ? `[${editingSeriada.clave}] `
                                    : ''}
                                  {editingSeriada.nombre}
                                </span>
                              </span>
                            </>
                          ) : (
                            <>
                              <Plus className="size-4" />
                              {agenteSeriacion.enModoAgente
                                ? 'Proponer seriación con IA'
                                : 'Añadir seriación'}
                            </>
                          )}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="start"
                        spacing="flush"
                        className="w-96"
                      >
                        <Command>
                          <CommandInput placeholder="Buscar asignatura…" />
                          <CommandList>
                            <CommandEmpty>
                              No hay asignaturas elegibles.
                            </CommandEmpty>
                            <CommandGroup>
                              {seriacionesElegibles.map((asignatura) => (
                                <CommandItem
                                  key={asignatura.id}
                                  value={`${asignatura.clave} ${asignatura.nombre}`}
                                  onSelect={() => {
                                    setEditingData({
                                      ...editingData,
                                      prerrequisito_asignatura_id:
                                        asignatura.id,
                                    })
                                    setIsSeriacionEditorOpen(false)
                                  }}
                                  className="py-control items-start"
                                >
                                  <span className="min-w-0">
                                    <span className="block truncate font-medium">
                                      {asignatura.nombre}
                                    </span>
                                    <span className="text-muted-foreground block text-xs">
                                      {asignatura.clave || 'Sin clave'} ·{' '}
                                      {formatCiclo(
                                        data?.tipo_ciclo,
                                        asignatura.ciclo,
                                      )}
                                    </span>
                                  </span>
                                </CommandItem>
                              ))}
                            </CommandGroup>
                            {editingSeriada && (
                              <>
                                <CommandSeparator />
                                <CommandGroup>
                                  <CommandItem
                                    value="quitar seriación"
                                    className="text-destructive data-[selected=true]:text-destructive"
                                    onSelect={() => {
                                      setEditingData({
                                        ...editingData,
                                        prerrequisito_asignatura_id: null,
                                      })
                                      setIsSeriacionEditorOpen(false)
                                    }}
                                  >
                                    <X className="size-4" />
                                    Quitar seriación
                                  </CommandItem>
                                </CommandGroup>
                              </>
                            )}
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  )}
                  {agenteSeriacion.rechazo && (
                    <p className="text-muted-foreground animate-in fade-in text-[11px] leading-snug">
                      {agenteSeriacion.rechazo}
                    </p>
                  )}

                  {/* `rounded-xl` iguala el radio del botón que envuelve: el
                      halo lo hereda, y sin él se dibujaba un marco cuadrado
                      alrededor de un control redondeado. */}
                  <span
                    className={cn(
                      'block rounded-xl',
                      agenteTipoAsignatura.halo.className,
                    )}
                    style={agenteTipoAsignatura.halo.style}
                    {...agenteTipoAsignatura.props}
                  >
                    <EditableSelect
                      value={editingData.tipo}
                      options={['OBLIGATORIA', 'OPTATIVA', 'TRONCAL', 'OTRA']}
                      editable={canEditMapa}
                      ariaLabel={
                        agenteTipoAsignatura.enModoAgente
                          ? 'Ajustar el tipo de la asignatura con IA'
                          : 'Tipo de asignatura'
                      }
                      onSave={(tipo) =>
                        setEditingData((current) =>
                          current
                            ? {
                                ...current,
                                tipo: tipo as
                                  | 'OBLIGATORIA'
                                  | 'OPTATIVA'
                                  | 'TRONCAL'
                                  | 'OTRA',
                              }
                            : current,
                        )
                      }
                      underline
                      className="subrayado-acento px-relacionado py-relacionado justify-center"
                    />
                  </span>
                </div>
              </div>

              <div className="border-border bg-background/95 px-seccion py-grupo sm:px-region sticky bottom-0 flex justify-end border-t backdrop-blur">
                <Button
                  onClick={handleSaveChanges}
                  disabled={!canEditMapa}
                  className="px-seccion h-10"
                >
                  Guardar cambios
                </Button>
              </div>
            </div>
          ) : (
            <div className="py-exhibicion text-center">
              No hay datos seleccionados
            </div>
          )}
        </DialogContent>
      </Dialog>

      {confirmState && (
        <AlertaConflicto
          isOpen={confirmState.isOpen}
          onOpenChange={(open) => {
            if (!open) {
              confirmState.resolve(false)
              setConfirmState(null)
            }
          }}
          onConfirm={() => {
            confirmState.resolve(true)
          }}
          titulo="Conflicto de Seriación"
          descripcion={confirmState.mensaje}
        />
      )}

      <Suspense fallback={null}>
        <VisualizadorSeriacionModal
          asignatura={selectedVisualizacion}
          todasLasAsignaturas={asignaturas}
          lineas={lineas}
          isOpen={isVisualizadorOpen}
          onClose={() => setIsVisualizadorOpen(false)}
        />
      </Suspense>
    </div>
  )
}
