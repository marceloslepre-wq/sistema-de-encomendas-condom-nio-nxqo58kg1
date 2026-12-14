import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { updateUser } from '@/services/api'
import { User, Phone, Mail, Hash, MapPin, Building, Shield, Bell } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Skeleton } from '@/components/ui/skeleton'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { isResidentInUnit } from '@/lib/unitMatching'

export default function MoradorDados() {
  const { user } = useAuth()
  const { toast } = useToast()

  const [phone, setPhone] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [permitirTerceiros, setPermitirTerceiros] = useState<string>('true')
  const [notificacoesWhatsapp, setNotificacoesWhatsapp] = useState<string>('true')
  const [moradorData, setMoradorData] = useState<any>(null)
  const [matchedUnit, setMatchedUnit] = useState<{ tower?: string; apartment?: string } | null>(
    null,
  )
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  // Recuperação de acesso: enquanto a senha provisória não for trocada,
  // esconde os campos restantes e mostra apenas a troca obrigatória de senha.
  const trocaObrigatoria = !!(user as any)?.precisa_trocar_senha

  useEffect(() => {
    if (user) {
      console.log('Morador logado:', user.email)
      setPhone(user.phone || '')

      if (user.permitir_retirada_terceiros !== undefined) {
        setPermitirTerceiros(user.permitir_retirada_terceiros ? 'true' : 'false')
      }
      if (user.notificacoes_whatsapp !== undefined) {
        setNotificacoesWhatsapp(user.notificacoes_whatsapp ? 'true' : 'false')
      }

      const loadMoradorAndUnit = async () => {
        try {
          const condoFilter = user.condo_id ? ` && condo_id="${user.condo_id}"` : ''
          const morador = await pb
            .collection('moradores')
            .getFirstListItem(`email="${user.email}"${condoFilter}`)
            .catch(() => null)

          if (morador) {
            setMoradorData(morador)
            if (morador.permitir_retirada_terceiros !== undefined) {
              setPermitirTerceiros(morador.permitir_retirada_terceiros ? 'true' : 'false')
            }
            if (morador.notificacoes_whatsapp !== undefined) {
              setNotificacoesWhatsapp(morador.notificacoes_whatsapp ? 'true' : 'false')
            }
          }

          // Resolver unidade flexível
          const userTorre = morador?.torre || user.torre
          const userUnidade = morador?.apartamento || user.unidade
          if (userTorre || userUnidade) {
            const unitFilter = user.condo_id ? `condo_id = "${user.condo_id}"` : ''
            const units = await pb
              .collection('units')
              .getFullList({ filter: unitFilter, requestKey: null })
              .catch(() => [])

            const found = units.find((u: any) =>
              isResidentInUnit(
                { torre: userTorre, unidade: userUnidade },
                { tower: u.tower, apartment: u.apartment },
              ),
            )

            if (found) {
              setMatchedUnit({ tower: found.tower, apartment: found.apartment })
            }
          }
        } catch (erro) {
          console.log('Erro ao carregar dados do morador:', erro)
        } finally {
          setLoading(false)
        }
      }

      loadMoradorAndUnit()
    }
  }, [user])

  const maskPhone = (value: string) => {
    return value
      .replace(/\D/g, '')
      .replace(/(\d{2})(\d)/, '($1) $2')
      .replace(/(\d{5})(\d{4})/, '$1-$2')
      .replace(/(-\d{4})\d+?$/, '$1')
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSubmitting(true)
    const boolTerceiros = permitirTerceiros === 'true'
    const boolNotificacoes = notificacoesWhatsapp === 'true'
    try {
      const dataToUpdate: any = {
        phone,
        permitir_retirada_terceiros: boolTerceiros,
        notificacoes_whatsapp: boolNotificacoes,
      }

      if (newPassword && newPassword.trim().length >= 8) {
        dataToUpdate.password = newPassword
        dataToUpdate.passwordConfirm = newPassword
      } else if (newPassword && newPassword.trim().length > 0 && newPassword.trim().length < 8) {
        toast({
          title: 'Atenção',
          description: 'A nova senha deve ter no mínimo 8 caracteres.',
          variant: 'destructive',
        })
        setSubmitting(false)
        return
      }

      const updatedUser = await updateUser(user.id, dataToUpdate)
      if (moradorData?.id) {
        try {
          await pb.collection('moradores').update(moradorData.id, {
            telefone: phone,
            permitir_retirada_terceiros: boolTerceiros,
            notificacoes_whatsapp: boolNotificacoes,
          })
        } catch (moradorErr: any) {
          const status = moradorErr?.status || moradorErr?.response?.status
          // 404 (registro não existe / deletado / vínculo obsoleto) ou 403 (permissão):
          // Não interrompe o salvamento nem quebra a experiência do morador.
          if (status === 404 || status === 403) {
            console.warn(
              `Aviso ao atualizar registro em moradores (${moradorData.id}): status ${status}. Vínculo desconsiderado.`,
              moradorErr,
            )
            if (status === 404) {
              setMoradorData(null)
            }
          } else {
            // Se for outro erro inesperado na sincronização com moradores, registra aviso mas preserva o sucesso do usuário
            console.error('Erro ao sincronizar dados na coleção moradores:', moradorErr)
          }
        }
      }

      // Mantém o authStore em sincronia com o que foi salvo, para que a próxima
      // montagem da tela recarregue as preferências do valor recém-gravado
      // (evita que o snapshot antigo sobrescreva a escolha do morador).
      // Recuperação de acesso: se o morador acabou de trocar a própria senha,
      // limpa a trava que obriga a edição obrigatória do usuário.
      const trocouSenha = dataToUpdate.password && String(dataToUpdate.password).trim() !== ''
      if (trocouSenha && (user as any).precisa_trocar_senha) {
        try {
          await pb.collection('users').update(user.id, { precisa_trocar_senha: false })
        } catch (flagErr) {
          console.warn('Não foi possível limpar a flag de senha provisória:', flagErr)
        }
      }

      const mergedUser = {
        ...user,
        ...((updatedUser as any) || {}),
        phone,
        permitir_retirada_terceiros: boolTerceiros,
        notificacoes_whatsapp: boolNotificacoes,
        precisa_trocar_senha: false,
      }
      pb.authStore.save(pb.authStore.token, mergedUser as any)

      setNewPassword('')
      toast({
        title: 'Dados atualizados com sucesso.',
        description: trocouSenha ? 'Sua nova senha já está ativa.' : undefined,
        className: 'bg-success text-white',
      })
    } catch (erro) {
      console.log('ERRO:', erro)
      toast({
        title: 'Erro',
        description: 'Não foi possível atualizar os dados.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-[400px] w-full" />
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-primary">Meus Dados</h2>
        <p className="text-muted-foreground">
          {trocaObrigatoria
            ? 'Você entrou com uma senha provisória. Cadastre uma nova senha para continuar.'
            : 'Visualize e atualize suas informações de contato.'}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            Perfil do Morador
          </CardTitle>
          <CardDescription>
            Alguns campos são gerenciados apenas pela administração do condomínio.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <User className="h-4 w-4 text-muted-foreground" />
                  Nome Completo
                </Label>
                <Input
                  value={moradorData?.nome || user?.name || ''}
                  disabled
                  className="bg-muted"
                />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  E-mail
                </Label>
                <Input
                  value={moradorData?.email || user?.email || ''}
                  disabled
                  className="bg-muted"
                />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Hash className="h-4 w-4 text-muted-foreground" />
                  CPF
                </Label>
                <Input value={moradorData?.cpf || user?.cpf || ''} disabled className="bg-muted" />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  Celular
                </Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(maskPhone(e.target.value))}
                  placeholder="(00) 00000-0000"
                  maxLength={15}
                />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-muted-foreground" />
                  {trocaObrigatoria ? 'Cadastre sua Nova Senha' : 'Nova Senha'}
                </Label>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={
                    trocaObrigatoria
                      ? 'Obrigatório — nova senha (mín. 8 caracteres)'
                      : 'Deixe em branco para manter a atual'
                  }
                  minLength={8}
                  required={trocaObrigatoria}
                  autoFocus={trocaObrigatoria}
                />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Building className="h-4 w-4 text-muted-foreground" />
                  Torre / Bloco
                </Label>
                <Input
                  value={
                    matchedUnit?.tower
                      ? matchedUnit.tower
                      : moradorData?.torre
                        ? `Torre ${moradorData.torre}`
                        : user?.torre
                          ? `Torre ${user.torre}`
                          : '-'
                  }
                  disabled
                  className="bg-muted"
                />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  Apartamento
                </Label>
                <Input
                  value={
                    matchedUnit?.apartment
                      ? matchedUnit.apartment
                      : moradorData?.apartamento
                        ? `Apto ${moradorData.apartamento}`
                        : user?.unidade
                          ? `Apto ${user.unidade}`
                          : '-'
                  }
                  disabled
                  className="bg-muted"
                />
              </div>
            </div>

            {!trocaObrigatoria && (
              <>
                <div className="pt-6 border-t space-y-4">
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2 text-base font-semibold">
                      <Shield className="h-5 w-5 text-primary" />
                      Autorização de Retirada por Terceiros
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      Configure se você permite que outras pessoas retirem suas encomendas usando o
                      seu código de liberação.
                    </p>
                  </div>

                  <RadioGroup
                    value={permitirTerceiros}
                    onValueChange={setPermitirTerceiros}
                    className="space-y-3"
                  >
                    <div className="flex items-start space-x-3 space-y-0 rounded-md border p-4 shadow-sm hover:bg-muted/50 cursor-pointer transition-colors">
                      <RadioGroupItem value="true" id="permitir-sim" className="mt-1" />
                      <div className="space-y-1 leading-none">
                        <Label htmlFor="permitir-sim" className="cursor-pointer font-medium">
                          PERMITIR A RETIRADA DA MINHA ENCOMENDA COM O CODIGO DE LIBERAÇÃO POR
                          TERCEIROS
                        </Label>
                      </div>
                    </div>
                    <div className="flex items-start space-x-3 space-y-0 rounded-md border p-4 shadow-sm hover:bg-muted/50 cursor-pointer transition-colors">
                      <RadioGroupItem value="false" id="permitir-nao" className="mt-1" />
                      <div className="space-y-1 leading-none">
                        <Label htmlFor="permitir-nao" className="cursor-pointer font-medium">
                          NÃO PERMITIR A RETIRADA DA MINHA ENCOMENDA POR TERCEIROS, MESMO COM O
                          CODIGO DE LIBERAÇÃO
                        </Label>
                      </div>
                    </div>
                  </RadioGroup>
                </div>

                <div className="pt-6 border-t space-y-4">
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2 text-base font-semibold">
                      <Bell className="h-5 w-5 text-primary" />
                      Notificações via WhatsApp
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      Configure se deseja receber as mensagens automáticas enviadas pelo sistema
                      sobre a chegada e andamento das suas encomendas.
                    </p>
                  </div>

                  <RadioGroup
                    value={notificacoesWhatsapp}
                    onValueChange={setNotificacoesWhatsapp}
                    className="space-y-3"
                  >
                    <div className="flex items-start space-x-3 space-y-0 rounded-md border p-4 shadow-sm hover:bg-muted/50 cursor-pointer transition-colors">
                      <RadioGroupItem value="true" id="notif-sim" className="mt-1" />
                      <div className="space-y-1 leading-none">
                        <Label htmlFor="notif-sim" className="cursor-pointer font-medium">
                          QUERO RECEBER AS NOTIFICAÇÕES DAS MINHAS ENCOMENDAS PELO WHATSAPP
                        </Label>
                        <p className="text-xs text-muted-foreground mt-1">
                          Você continuará recebendo avisos automáticos de chegada na portaria,
                          triagem, liberação para retirada e lembretes.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start space-x-3 space-y-0 rounded-md border p-4 shadow-sm hover:bg-muted/50 cursor-pointer transition-colors">
                      <RadioGroupItem value="false" id="notif-nao" className="mt-1" />
                      <div className="space-y-1 leading-none">
                        <Label htmlFor="notif-nao" className="cursor-pointer font-medium">
                          NÃO QUERO RECEBER MENSAGENS AUTOMÁTICAS DO SISTEMA
                        </Label>
                        <p className="text-xs text-muted-foreground mt-1">
                          Você não receberá avisos automáticos no celular, mas a portaria e
                          administração continuam gerenciando suas encomendas normalmente. O código
                          de retirada continua visível no seu painel.
                        </p>
                      </div>
                    </div>
                  </RadioGroup>
                </div>
              </>
            )}

            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Salvando...' : 'Salvar Alterações'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
