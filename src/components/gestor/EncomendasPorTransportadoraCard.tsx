import { useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Truck } from 'lucide-react'
import { format, subDays } from 'date-fns'
import type { RecebimentoAuditoria } from '@/services/api'

// O status nas coleções é TEXTO LIVRE: compara sempre case-insensitive
// (existem "Aprovação Manual" Title Case e EM_TRIAGEM/LIBERADO_RETIRADA maiúsculas).
const normStatus = (s?: string | null) =>
  (s || '')
    .toString()
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '')
const STATUS_LIBERADO = 'LIBERADORETIRADA'
const STATUS_ENTREGUE = 'ENTREGUE'

// Transportadora também é texto livre digitado pela portaria: agrupa
// ignorando maiúsculas/minúsculas e espaços ("AMAZON ", "Amazon" e
// "amazon" são a MESMA linha).
const chaveTransportadora = (nome?: string | null) =>
  (nome || '').toString().trim().replace(/\s+/g, ' ').toUpperCase()

const parseDataLocal = (v: string) => {
  const [y, m, d] = (v || '').split('-').map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}

const fimDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)

const pct = (v: number) => `${v.toFixed(1).replace('.', ',')}%`

interface LinhaTransportadora {
  nome: string
  recebidas: number
  emTriagem: number
  liberadas: number
  retiradas: number
  percentual: number
}

interface Props {
  recebimentos: RecebimentoAuditoria[]
  historico: any[]
}

export default function EncomendasPorTransportadoraCard({ recebimentos, historico }: Props) {
  // Mesmo padrão do card "Encomendas no Mês": Hoje (padrão) → Ontem →
  // Escolher período com DOIS campos de data (início e fim), intervalo
  // fechado, fuso de Brasília.
  const [periodo, setPeriodo] = useState<'hoje' | 'ontem' | 'periodo'>('hoje')
  const [dataInicio, setDataInicio] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [dataFim, setDataFim] = useState(format(new Date(), 'yyyy-MM-dd'))

  const { linhas, totalRecebidas, totalTriagem, totalLiberadas, totalRetiradas, rotulo } =
    useMemo(() => {
      const hoje = new Date()

      // Janela do período: [início 00:00:00.000, fim 23:59:59.999].
      // Datas "yyyy-MM-dd" são montadas como data LOCAL (fuso de Brasília);
      // período invertido é normalizado trocando as pontas; datas vazias ou
      // inválidas caem para o padrão (hoje).
      let inicio: Date
      let fim: Date
      if (periodo === 'ontem') {
        const alvo = subDays(hoje, 1)
        inicio = inicioDoDia(alvo)
        fim = fimDoDia(alvo)
      } else if (periodo === 'periodo') {
        let ini = parseDataLocal(dataInicio)
        let f = parseDataLocal(dataFim)
        if (ini && f && ini.getTime() > f.getTime()) {
          const troca = ini
          ini = f
          f = troca
        }
        const padrao = ini || f || hoje
        inicio = ini ? inicioDoDia(ini) : inicioDoDia(padrao)
        fim = f ? fimDoDia(f) : fimDoDia(padrao)
      } else {
        inicio = inicioDoDia(hoje)
        fim = fimDoDia(hoje)
      }

      const noPeriodo = (dateStr?: string | null) => {
        if (!dateStr) return false
        const dt = new Date(dateStr)
        if (isNaN(dt.getTime())) return false
        return dt.getTime() >= inicio.getTime() && dt.getTime() <= fim.getTime()
      }

      // Retiradas CONCLUÍDAS no período (data do evento de entrega), mesma
      // lógica dos cards "Encomendas Retiradas"/"Triagens Concluídas":
      // fonte primária é o Histórico de Validações (transição para Entregue),
      // com fallback para a data da própria encomenda e trava anti-dupla-contagem.
      const comRetiradaNoHistorico = new Set<string>(
        historico
          .filter((h) => normStatus(h.status) === STATUS_ENTREGUE)
          .map((h) => h.recebimento_id as string),
      )
      const retiradasNoPeriodo = new Map<string, RecebimentoAuditoria>()
      historico
        .filter(
          (h) =>
            normStatus(h.status) === STATUS_ENTREGUE && noPeriodo(h.created || h.data_atualizacao),
        )
        .forEach((h) => {
          const rec = h.expand?.recebimento_id as RecebimentoAuditoria | undefined
          if (rec) retiradasNoPeriodo.set(rec.id, rec)
        })
      recebimentos
        .filter(
          (p) =>
            normStatus(p.status) === STATUS_ENTREGUE &&
            !comRetiradaNoHistorico.has(p.id) &&
            noPeriodo(p.updated),
        )
        .forEach((p) => retiradasNoPeriodo.set(p.id, p))

      // "Em Triagem" = MESMA informação do card "Triagens Concluídas": o EVENTO
      // de conclusão da triagem (transição para LIBERADO_RETIRADA) registrado no
      // Histórico de Validações dentro do período, pela data do evento — e não o
      // estoque atual de encomendas em triagem. FALLBACK: encomendas liberadas
      // antes de existir o Histórico usam a data de liberação da própria
      // encomenda (updated). Anti-dupla-contagem: encomenda que já tem registro
      // de liberação no Histórico (qualquer dia) nunca cai no fallback, e cada
      // evento conta a encomenda UMA vez no período (Map por id).
      const comLiberacaoNoHistorico = new Set<string>(
        historico
          .filter((h) => normStatus(h.status) === STATUS_LIBERADO)
          .map((h) => h.recebimento_id as string),
      )
      const triagensNoPeriodo = new Map<string, RecebimentoAuditoria>()
      historico
        .filter(
          (h) =>
            normStatus(h.status) === STATUS_LIBERADO && noPeriodo(h.created || h.data_atualizacao),
        )
        .forEach((h) => {
          const rec = h.expand?.recebimento_id as RecebimentoAuditoria | undefined
          if (rec) triagensNoPeriodo.set(rec.id, rec)
        })
      recebimentos
        .filter(
          (p) =>
            normStatus(p.status) === STATUS_LIBERADO &&
            !comLiberacaoNoHistorico.has(p.id) &&
            noPeriodo(p.updated),
        )
        .forEach((p) => triagensNoPeriodo.set(p.id, p))

      const grupos = new Map<
        string,
        { nome: string; recebidas: number; emTriagem: number; liberadas: number; retiradas: number }
      >()

      recebimentos.forEach((p) => {
        // "Recebidas" = encomendas criadas no período (data_criacao/created).
        const entryStr = p.data_criacao || p.created
        if (!entryStr) return
        const entry = new Date(entryStr)
        if (isNaN(entry.getTime())) return
        if (entry.getTime() < inicio.getTime() || entry.getTime() > fim.getTime()) return

        const chave = chaveTransportadora(p.transportadora) || '__SEM__'
        let g = grupos.get(chave)
        if (!g) {
          g = {
            // Nome exibido: primeira ocorrência, em formato limpo (trim).
            nome: chave === '__SEM__' ? 'Sem transportadora' : (p.transportadora || '').trim(),
            recebidas: 0,
            emTriagem: 0,
            liberadas: 0,
            retiradas: 0,
          }
          grupos.set(chave, g)
        }
        g.recebidas++

        // Status ATUAL (estoque): alimenta a coluna "Liberada Retirada".
        const status = normStatus(p.status)
        if (status === STATUS_LIBERADO) g.liberadas++

        // Retirada concluída no período (evento de entrega desta encomenda).
        if (retiradasNoPeriodo.has(p.id)) g.retiradas++
      })

      // Coluna "Em Triagem": eventos de TRIAGEM CONCLUÍDA no período, atribuídos
      // à transportadora da encomenda do evento. Percorre DEPOIS do loop de
      // recebidas porque pode incluir encomendas criadas antes do período (ex.:
      // recebidas ontem à noite, triadas hoje) e encomendas já retiradas depois.
      triagensNoPeriodo.forEach((rec) => {
        const chave = chaveTransportadora(rec.transportadora) || '__SEM__'
        let g = grupos.get(chave)
        if (!g) {
          g = {
            nome: chave === '__SEM__' ? 'Sem transportadora' : (rec.transportadora || '').trim(),
            recebidas: 0,
            emTriagem: 0,
            liberadas: 0,
            retiradas: 0,
          }
          grupos.set(chave, g)
        }
        g.emTriagem++
      })

      const totalRecebidas = Array.from(grupos.values()).reduce((s, g) => s + g.recebidas, 0)

      const linhas: LinhaTransportadora[] = Array.from(grupos.values())
        .map((g) => ({
          ...g,
          // % = recebidas da transportadora ÷ total geral de recebidas do período.
          percentual: totalRecebidas > 0 ? (g.recebidas / totalRecebidas) * 100 : 0,
        }))
        // Ordena da transportadora com mais Recebidas para a menos.
        .sort((a, b) => b.recebidas - a.recebidas || a.nome.localeCompare(b.nome, 'pt-BR'))

      return {
        linhas,
        totalRecebidas,
        totalTriagem: linhas.reduce((s, l) => s + l.emTriagem, 0),
        totalLiberadas: linhas.reduce((s, l) => s + l.liberadas, 0),
        totalRetiradas: linhas.reduce((s, l) => s + l.retiradas, 0),
        rotulo:
          periodo === 'hoje'
            ? `Hoje: ${format(hoje, 'dd/MM/yyyy')}`
            : periodo === 'ontem'
              ? `Ontem: ${format(subDays(hoje, 1), 'dd/MM/yyyy')}`
              : `${format(inicio, 'dd/MM/yyyy')} – ${format(fim, 'dd/MM/yyyy')}`,
      }
    }, [recebimentos, historico, periodo, dataInicio, dataFim])

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 gap-2">
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
          Encomendas por Transportadora
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={periodo}
            onValueChange={(v) => setPeriodo(v as 'hoje' | 'ontem' | 'periodo')}
          >
            <SelectTrigger
              className="h-8 w-full text-xs sm:w-44"
              aria-label="Período das encomendas por transportadora"
            >
              <SelectValue placeholder="Período" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hoje">Hoje</SelectItem>
              <SelectItem value="ontem">Ontem</SelectItem>
              <SelectItem value="periodo">Escolher período</SelectItem>
            </SelectContent>
          </Select>
          {periodo === 'periodo' && (
            <div className="flex gap-2">
              <Input
                type="date"
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
                className="h-8 text-xs"
                aria-label="Data de início do período por transportadora"
              />
              <Input
                type="date"
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
                className="h-8 text-xs"
                aria-label="Data de fim do período por transportadora"
              />
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{rotulo}</p>

        {linhas.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            Nenhuma encomenda recebida no período selecionado.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Encomendas recebidas por transportadora no período selecionado
              </caption>
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-2 text-left font-medium">
                    Transportadora
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">
                    Recebidas
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">
                    Em Triagem
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">
                    Liberada Retirada
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">
                    Retirada
                  </th>
                  <th scope="col" className="py-2 pl-2 text-right font-medium">
                    %
                  </th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.nome} className="border-b border-border/60 last:border-0">
                    <td className="py-2.5 pr-2 text-left">{l.nome}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{l.recebidas}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{l.emTriagem}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{l.liberadas}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{l.retiradas}</td>
                    <td className="py-2.5 pl-2 text-right font-medium tabular-nums">
                      {pct(l.percentual)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border font-semibold">
                  <td className="py-2.5 pr-2 text-left">Total</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{totalRecebidas}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{totalTriagem}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{totalLiberadas}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{totalRetiradas}</td>
                  <td className="py-2.5 pl-2 text-right tabular-nums">100,0%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
