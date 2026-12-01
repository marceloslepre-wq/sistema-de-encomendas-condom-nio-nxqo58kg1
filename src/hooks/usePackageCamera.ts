import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraFacing = 'environment' | 'user'

export type CameraErrorKind = 'permission' | 'notfound' | 'busy' | 'insecure' | 'generic'

export interface CameraError {
  kind: CameraErrorKind
  message: string
  steps: string[]
  canRetry: boolean
}

export interface CameraDevice {
  deviceId: string
  label: string
}

export interface StartCameraOverrides {
  deviceId?: string | null
  facing?: CameraFacing
}

/**
 * Lógica de câmera do seletor "Foto do Pacote" (Triagem).
 * Encapsula getUserMedia com tratamento detalhado de erros
 * (permissão negada, sem câmera, câmera ocupada), enumeração de
 * dispositivos com devicechange, re-tentativa automática quando a
 * permissão é concedida depois de negada e facingMode environment
 * por padrão em celular (Android/iOS).
 */
export function usePackageCamera(active: boolean) {
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<CameraError | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [devices, setDevices] = useState<CameraDevice[]>([])
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null)
  const [facing, setFacing] = useState<CameraFacing>(() =>
    isMobileLike() ? 'environment' : 'user',
  )

  const streamRef = useRef<MediaStream | null>(null)
  const activeDeviceIdRef = useRef<string | null>(null)
  const facingRef = useRef<CameraFacing>(facing)
  const lastErrorKindRef = useRef<CameraErrorKind | null>(null)

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setStream(null)
  }, [])

  const refreshDevices = useCallback(async (live?: MediaStream | null) => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return
      const all = await navigator.mediaDevices.enumerateDevices()
      const cams = all.filter((d) => d.kind === 'videoinput')
      setDevices(
        cams.map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Câmera ${i + 1}`,
        })),
      )
      const track = live?.getVideoTracks()[0]
      const settingsId = track?.getSettings?.().deviceId
      if (settingsId) setActiveDeviceId(settingsId)
    } catch {
      // enumeração é best-effort; não bloqueia a captura
    }
  }, [])

  const handleTrackEnded = useCallback(() => {
    stopStream()
    lastErrorKindRef.current = 'notfound'
    setError({
      kind: 'notfound',
      canRetry: true,
      message: 'A câmera foi desconectada ou ficou indisponível durante o uso.',
      steps: [
        'Verifique a conexão da webcam (USB/cabo) e se ela continua ligada.',
        'Se ela voltar, o diálogo detecta sozinho e reabre a câmera — ou toque em "Tentar novamente".',
        'Sem câmera? Use "Escolher arquivo do computador" abaixo.',
      ],
    })
  }, [stopStream])

  const start = useCallback(
    async (overrides?: StartCameraOverrides) => {
      stopStream()
      setError(null)
      lastErrorKindRef.current = null

      if (overrides?.deviceId !== undefined) {
        activeDeviceIdRef.current = overrides.deviceId
        setActiveDeviceId(overrides.deviceId)
      }
      if (overrides?.facing) {
        facingRef.current = overrides.facing
        setFacing(overrides.facing)
      }

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        lastErrorKindRef.current = 'insecure'
        setError({
          kind: 'insecure',
          canRetry: false,
          message:
            'Este navegador não permite acesso à câmera. Verifique se o site está aberto em HTTPS (cadeado no endereço).',
          steps: [
            'Abra o sistema pelo endereço https:// (cadeado na barra do navegador).',
            'No computador, prefira Chrome, Edge ou Firefox atualizados.',
            'Sem câmera disponível? Use "Escolher arquivo do computador" abaixo.',
          ],
        })
        return
      }

      setStarting(true)
      try {
        const base: MediaTrackConstraints = {
          width: { ideal: 1280 },
          height: { ideal: 1280 },
        }
        const video: MediaTrackConstraints = activeDeviceIdRef.current
          ? { ...base, deviceId: { exact: activeDeviceIdRef.current } }
          : { ...base, facingMode: { ideal: facingRef.current } }

        let newStream: MediaStream
        try {
          newStream = await navigator.mediaDevices.getUserMedia({
            video,
            audio: false,
          })
        } catch (constraintErr) {
          // Câmera não atende a deviceId/facingMode pedidos: tenta genérico
          const name = (constraintErr as { name?: string })?.name || ''
          if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
            newStream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            })
          } else {
            throw constraintErr
          }
        }

        streamRef.current = newStream
        setStream(newStream)
        newStream
          .getVideoTracks()
          .forEach((t) => t.addEventListener('ended', handleTrackEnded, { once: true }))
        await refreshDevices(newStream)
      } catch (err) {
        const cameraError = buildCameraError(err)
        lastErrorKindRef.current = cameraError.kind
        setError(cameraError)
      } finally {
        setStarting(false)
      }
    },
    [handleTrackEnded, refreshDevices, stopStream],
  )

  const stop = useCallback(() => {
    stopStream()
    setError(null)
    lastErrorKindRef.current = null
    setStarting(false)
  }, [stopStream])

  const selectDevice = useCallback(
    (deviceId: string) => {
      void start({ deviceId })
    },
    [start],
  )

  const toggleFacing = useCallback(() => {
    const next: CameraFacing = facingRef.current === 'environment' ? 'user' : 'environment'
    void start({ facing: next, deviceId: null })
  }, [start])

  // Detecta câmeras que aparecem depois (webcam USB ligada atrasada):
  // re-lista dispositivos e, se a última tentativa falhou por falta de
  // câmera e agora existe uma, tenta abrir automaticamente.
  useEffect(() => {
    if (!active || !navigator.mediaDevices?.addEventListener) return
    const handler = () => {
      void refreshDevices(streamRef.current).then(() => {
        if (
          !streamRef.current &&
          lastErrorKindRef.current === 'notfound' &&
          navigator.mediaDevices
        ) {
          return navigator.mediaDevices.enumerateDevices().then((all) => {
            if (all.some((d) => d.kind === 'videoinput')) {
              void start()
            }
          })
        }
      })
    }
    navigator.mediaDevices.addEventListener('devicechange', handler)
    return () => navigator.mediaDevices.removeEventListener('devicechange', handler)
  }, [active, refreshDevices, start])

  // Permissão concedida depois de negada: reabre a câmera sem recarregar.
  useEffect(() => {
    if (!active || error?.kind !== 'permission') return
    if (!navigator.permissions?.query) return
    let status: PermissionStatus | null = null
    const onChange = () => {
      if (status?.state === 'granted') void start()
    }
    navigator.permissions
      .query({ name: 'camera' as PermissionName })
      .then((s) => {
        status = s
        s.addEventListener('change', onChange)
      })
      .catch(() => {})
    return () => status?.removeEventListener('change', onChange)
  }, [active, error?.kind, start])

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [])

  return {
    starting,
    error,
    stream,
    devices,
    activeDeviceId,
    facing,
    isMobile: isMobileLike(),
    start,
    stop,
    selectDevice,
    toggleFacing,
  }
}

function buildCameraError(err: unknown): CameraError {
  const name = (err as { name?: string })?.name || ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        kind: 'permission',
        canRetry: true,
        message: 'A permissão de acesso à câmera foi negada para este site.',
        steps: [
          'No computador: clique no ícone de cadeado (ou câmera) à esquerda do endereço do site, na barra do navegador.',
          'Localize "Câmera" nas permissões do site e escolha "Permitir".',
          'No celular: Android toque no cadeado ao lado do endereço → Permissões → Câmera → Permitir. iPhone: Ajustes → Safari (ou Chrome) → Câmera → Permitir.',
          'Depois toque em "Tentar novamente" — não é preciso fechar nem recarregar nada.',
        ],
      }
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return {
        kind: 'notfound',
        canRetry: true,
        message: 'Nenhuma câmera foi encontrada neste dispositivo.',
        steps: [
          'Confira se a webcam está conectada (USB/cabo) e ligada.',
          'Se ela foi conectada agora, aguarde alguns segundos: o diálogo detecta sozinho e abre a câmera.',
          'Sem webcam? Use "Escolher arquivo do computador" abaixo.',
        ],
      }
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return {
        kind: 'notfound',
        canRetry: true,
        message: 'Não foi possível abrir a câmera com as configurações pedidas neste dispositivo.',
        steps: [
          'Toque em "Tentar novamente" para abrir com configuração simplificada.',
          'Sem câmera? Use "Escolher arquivo do computador" abaixo.',
        ],
      }
    case 'NotReadableError':
    case 'TrackStartError':
      return {
        kind: 'busy',
        canRetry: true,
        message:
          'A câmera está ocupada, em uso por outro aplicativo (Zoom, Teams, WhatsApp Desktop etc.).',
        steps: [
          'Feche o outro programa que está usando a câmera.',
          'Toque em "Tentar novamente" aqui embaixo.',
        ],
      }
    default:
      return {
        kind: 'generic',
        canRetry: true,
        message: 'Não foi possível acessar a câmera.',
        steps: [
          'Toque em "Tentar novamente".',
          'Se o problema persistir, use "Escolher arquivo do computador" abaixo.',
        ],
      }
  }
}

function isMobileLike(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true
  // iPadOS se reporta como Macintosh com ponteiro coarse
  try {
    return /Macintosh/i.test(ua) && window.matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}
