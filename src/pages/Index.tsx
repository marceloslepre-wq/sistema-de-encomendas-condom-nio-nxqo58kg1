import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { Button } from '@/components/ui/button'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import logoSimbolo from '@/assets/so-simbolo-condpack-03819.png'

export default function Index() {
  const { signIn, user, isAuthenticated, role, licenseExpired, loading } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRecovering, setIsRecovering] = useState(false)

  useEffect(() => {
    if (!loading && isAuthenticated && role) {
      if (licenseExpired && role !== 'master') {
        navigate('/renovar')
        return
      }
      // Senha provisória (recuperação de acesso): abre direto a edição do usuário
      // para trocar a senha, em qualquer perfil, antes de seguir o fluxo normal.
      if (user?.precisa_trocar_senha) {
        toast({
          title: 'Senha provisória',
          description: 'Cadastre uma nova senha para continuar usando o sistema.',
          variant: 'destructive',
        })
        if (role === 'morador') navigate('/morador/dados')
        else
          navigate(
            role === 'gestor' || role === 'master' ? '/gestor/usuarios' : '/portaria/registro',
          )
        return
      }
      if (role === 'master' || role === 'gestor') navigate('/gestor/dashboard')
      else if (role === 'portaria' || role === 'porteiro') navigate('/portaria/registro')
      else if (role === 'triagem') navigate('/sala/triagem')
      else if (role === 'morador') navigate('/morador/dashboard')
      else navigate('/')
    }
  }, [isAuthenticated, role, licenseExpired, loading, navigate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) return

    setIsSubmitting(true)
    const { error, record, licenseExpired: isExpired } = await signIn(email, password)
    if (error) {
      console.log('ERRO:', error)
      const msg = getErrorMessage(error)
      toast({
        title: 'Acesso Negado',
        description: msg === 'Failed to authenticate.' ? 'E-mail ou senha incorretos.' : msg,
        variant: 'destructive',
      })
      setIsSubmitting(false)
    } else {
      if (isExpired && record?.role !== 'master') {
        toast({
          title: 'Licença Expirada',
          description: 'Sua licença expirou. Renove seu plano para continuar.',
          variant: 'destructive',
        })
        navigate('/renovar')
      } else if (record?.role === 'morador') {
        console.log('Morador logado:', record.email)
      }
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 bg-muted/30"
      style={{
        backgroundImage:
          'url(https://img.usecurling.com/p/1200/800?q=modern%20residential%20building)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"></div>
      <Card className="w-full max-w-md relative z-10 animate-fade-in-up shadow-2xl border-0">
        <CardHeader className="space-y-2 text-center pb-6">
          <div className="flex items-center justify-center gap-3.5 mb-1">
            <div className="flex items-center justify-center w-14 h-14 bg-white/95 rounded-xl border border-slate-200/90 p-1.5 shadow-sm">
              <img
                src={logoSimbolo}
                alt="Símbolo CondPack"
                className="h-11 w-auto object-contain shrink-0"
              />
            </div>
            <div className="text-left select-none">
              <span
                className="text-3xl font-black tracking-tight leading-none block notranslate"
                translate="no"
              >
                <span className="text-[#0d2a58]">Cond</span>
                <span className="text-[#00a896]">Pack</span>
              </span>
              <span className="text-[10px] font-bold tracking-widest text-[#00a896] uppercase block mt-1">
                Soluções Inteligentes
              </span>
            </div>
          </div>
          <CardDescription className="text-xs sm:text-sm pt-1 text-slate-500">
            Sistema de Gestão de Encomendas para Condomínios
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                placeholder="Digite seu e-mail"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={isSubmitting}
                className="h-11"
              />
            </div>
            <div className="space-y-2 relative">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Senha</Label>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.preventDefault()
                    if (!email) {
                      toast({
                        title: 'Atenção',
                        description: 'Preencha o campo e-mail para recuperar sua senha.',
                        variant: 'destructive',
                      })
                      return
                    }
                    setIsRecovering(true)
                    try {
                      await fetch(
                        `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/password-recovery`,
                        {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ email }),
                        },
                      )
                      toast({
                        title: 'E-mail enviado',
                        description:
                          'Se o e-mail estiver cadastrado, você receberá uma senha provisória em instantes.',
                        className: 'bg-success text-white',
                      })
                    } catch (err) {
                      toast({
                        title: 'Erro',
                        description: 'Não foi possível solicitar a recuperação de senha.',
                        variant: 'destructive',
                      })
                    } finally {
                      setIsRecovering(false)
                    }
                  }}
                  className="text-xs text-primary hover:underline font-medium disabled:opacity-50"
                  tabIndex={-1}
                  disabled={isRecovering || isSubmitting}
                >
                  {isRecovering ? 'Enviando...' : 'Esqueci minha senha'}
                </button>
              </div>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={isSubmitting}
                className="h-11"
              />
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                className="w-full h-11 text-base font-medium"
                disabled={isSubmitting}
              >
                {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Entrar
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
