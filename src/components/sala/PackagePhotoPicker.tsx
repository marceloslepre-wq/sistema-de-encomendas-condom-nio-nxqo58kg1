import { useState, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Camera,
  FolderOpen,
  RefreshCw,
  Check,
  X,
  Loader2,
  ImageIcon,
  AlertCircle,
  SwitchCamera,
  Info,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePackageCamera } from '@/hooks/usePackageCamera'

type PickerMode = 'choose' | 'camera'

interface PackagePhotoPickerProps {
  photo: File | null
  onChange: (file: File | null) => void
  disabled?: boolean
}

/**
 * Seletor de "Foto do Pacote" do modal Processar Volume (Triagem).
 * Oferece duas opções: capturar com a câmera (getUserMedia) ou escolher
 * um arquivo do computador/celular (input file, accept image/*).
 * O resultado é sempre um File, enviado exatamente como antes.
 */
export function PackagePhotoPicker({ photo, onChange, disabled }: PackagePhotoPickerProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<PickerMode>('choose')
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null)
  const [flash, setFlash] = useState(false)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [captureError, setCaptureError] = useState<string | null>(null)

  // Preview da foto já anexada (revoga o blob quando troca)
  useEffect(() => {
    if (!photo) {
      setPhotoUrl(null)
      return
    }
    const url = URL.createObjectURL(photo)
    setPhotoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  const videoRef = useRef<HTMLVideoElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const capturedFileRef = useRef<File | null>(null)

  // A câmera fica ativa enquanto o diálogo estiver aberto (mesmo trocando
  // de aba interna), para o "Tentar novamente" funcionar sem reabrir nada.
  const camera = usePackageCamera(open)
  const { stream, error: cameraError } = camera

  // Anexa o stream ao <video> sempre que ele muda ou o modo volta pra câmera
  useEffect(() => {
    if (mode === 'camera' && stream && videoRef.current) {
      videoRef.current.srcObject = stream
      videoRef.current.play().catch(() => {})
    }
  }, [mode, stream])

  // Encerra a câmera e limpa o estado ao fechar o modal
  useEffect(() => {
    if (!open) {
      camera.stop()
      setMode('choose')
      setCaptureError(null)
      setCapturedUrl(null)
      capturedFileRef.current = null
      setFlash(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    return () => camera.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Quando o pai reseta a foto (nova triagem), limpa o input interno
  useEffect(() => {
    if (!photo && fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }, [photo])

  const handleCapture = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    setFlash(true)
    window.setTimeout(() => setFlash(false), 220)

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCaptureError(
            'Não foi possível capturar a foto. Tente novamente ou escolha um arquivo.',
          )
          return
        }
        const file = new File([blob], `foto-pacote-${Date.now()}.jpg`, { type: 'image/jpeg' })
        capturedFileRef.current = file
        setCapturedUrl(URL.createObjectURL(blob))
      },
      'image/jpeg',
      0.9,
    )
  }

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl)
    setCapturedUrl(null)
    capturedFileRef.current = null
    // Se o stream ainda está vivo, volta ao vídeo ao vivo sem reiniciar;
    // caso contrário, reabre a câmera.
    if (!stream) void camera.start()
  }

  const handleConfirmCapture = () => {
    if (capturedFileRef.current) {
      onChange(capturedFileRef.current)
      if (capturedUrl) URL.revokeObjectURL(capturedUrl)
      setCapturedUrl(null)
      capturedFileRef.current = null
      setOpen(false)
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      onChange(file)
      setOpen(false)
    }
  }

  const handleOpenPicker = () => {
    setMode('choose')
    setCaptureError(null)
    setOpen(true)
  }

  const handleRemovePhoto = () => {
    onChange(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const hasLiveVideo = mode === 'camera' && !capturedUrl && stream && !cameraError
  const showCameraError = mode === 'camera' && !capturedUrl && !!cameraError

  return (
    <div className="space-y-2">
      <input
        type="file"
        accept="image/*"
        ref={fileInputRef}
        onChange={handleFileSelect}
        className="hidden"
      />

      {photo ? (
        <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-2">
          <img
            src={photoUrl || undefined}
            alt="Foto do pacote"
            className="h-14 w-14 rounded-md object-cover border"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate">{photo.name}</p>
            <p className="text-xs text-muted-foreground">{(photo.size / 1024).toFixed(0)} KB</p>
          </div>
          <div className="flex flex-col gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleOpenPicker}
              disabled={disabled}
            >
              <ImageIcon className="h-4 w-4 mr-1" /> Trocar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={handleRemovePhoto}
              disabled={disabled}
            >
              <X className="h-4 w-4 mr-1" /> Remover
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="w-full h-10 justify-start text-muted-foreground font-normal"
          onClick={handleOpenPicker}
          disabled={disabled}
        >
          <Camera className="h-4 w-4 mr-2" />
          Tirar foto ou escolher arquivo
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-primary" /> Foto do Pacote
            </DialogTitle>
            <DialogDescription>
              {mode === 'choose'
                ? 'Como você quer adicionar a foto do pacote?'
                : 'Centralize o pacote e toque em capturar.'}
            </DialogDescription>
          </DialogHeader>

          {mode === 'choose' && (
            <div className="grid gap-3 py-2">
              <button
                type="button"
                onClick={() => {
                  setMode('camera')
                  void camera.start()
                }}
                className="flex items-center gap-4 rounded-lg border p-4 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <Camera className="h-5 w-5 text-primary" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">Tirar foto com a câmera</span>
                  <span className="block text-xs text-muted-foreground">
                    Usar a câmera do dispositivo agora
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-4 rounded-lg border p-4 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <FolderOpen className="h-5 w-5 text-primary" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">
                    Escolher arquivo do computador
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Selecionar uma imagem de uma pasta (ou da galeria no celular)
                  </span>
                </span>
              </button>
            </div>
          )}

          {mode === 'camera' && (
            <div className="space-y-3 py-2">
              <div className="relative overflow-hidden rounded-lg border bg-black aspect-video">
                {capturedUrl ? (
                  <img
                    src={capturedUrl}
                    alt="Foto capturada"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    className={cn(
                      'h-full w-full object-cover',
                      (cameraError || !stream) && 'hidden',
                    )}
                  />
                )}

                {camera.starting && !capturedUrl && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <p className="text-sm">Abrindo a câmera...</p>
                  </div>
                )}

                {flash && (
                  <div className="absolute inset-0 bg-white animate-out fade-out duration-200 pointer-events-none" />
                )}
              </div>

              {showCameraError && cameraError && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                    <div className="space-y-2">
                      <p className="font-medium">{cameraError.message}</p>
                      <ol className="list-decimal list-inside space-y-1 text-destructive/90">
                        {cameraError.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </div>
              )}

              {captureError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{captureError}</span>
                </div>
              )}

              {hasLiveVideo && camera.devices.length > 1 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="camera-device-select"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Câmera em uso
                  </label>
                  <select
                    id="camera-device-select"
                    value={camera.activeDeviceId ?? ''}
                    onChange={(e) => camera.selectDevice(e.target.value)}
                    className="w-full h-9 rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {camera.devices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex gap-2">
                {capturedUrl ? (
                  <>
                    <Button variant="outline" className="flex-1" onClick={handleRetake}>
                      <RefreshCw className="h-4 w-4 mr-2" /> Repetir
                    </Button>
                    <Button className="flex-1" onClick={handleConfirmCapture}>
                      <Check className="h-4 w-4 mr-2" /> Confirmar
                    </Button>
                  </>
                ) : showCameraError ? (
                  <div className="w-full space-y-2">
                    {cameraError.canRetry && (
                      <Button className="w-full" onClick={() => void camera.start()}>
                        <RefreshCw className="h-4 w-4 mr-2" /> Tentar novamente
                      </Button>
                    )}
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() => setMode('choose')}
                      >
                        <X className="h-4 w-4 mr-2" /> Voltar
                      </Button>
                      <Button
                        variant={cameraError.canRetry ? 'outline' : 'default'}
                        className="flex-1"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <FolderOpen className="h-4 w-4 mr-2" /> Escolher arquivo
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={() => {
                        camera.stop()
                        setMode('choose')
                      }}
                    >
                      <X className="h-4 w-4 mr-2" /> Cancelar
                    </Button>
                    {camera.isMobile && (
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Alternar entre câmera traseira e frontal"
                        onClick={() => camera.toggleFacing()}
                        disabled={camera.starting}
                      >
                        <SwitchCamera className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      className="flex-1"
                      onClick={handleCapture}
                      disabled={camera.starting || !!cameraError}
                    >
                      <Camera className="h-4 w-4 mr-2" /> Capturar
                    </Button>
                  </>
                )}
              </div>

              {hasLiveVideo && (
                <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  Sem câmera funcionando? Toque em "Cancelar" e use{' '}
                  <button
                    type="button"
                    className="underline underline-offset-2 hover:text-foreground"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Escolher arquivo
                  </button>
                  .
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
