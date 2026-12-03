/**
 * Comparação da busca por unidade/morador usada nas telas de Triagem, Retirada
 * e Gestão de Usuários.
 *
 * - Ignora maiúsculas, acentos, espaços e pontuação.
 * - Cada palavra digitada precisa aparecer em algum campo (busca por termos).
 * - Reconhece a letra da torre colada ao número do apartamento, em qualquer ordem,
 *   com ou sem espaço: "B703", "703B", "B 703" (ex.: "TORRE B (ACACIA)-703").
 * - Quando a busca combina letra(s) de torre + número de unidade ("D 1603",
 *   "D1603", "torre d 1603"), TODOS os termos precisam casar com a MESMA
 *   unidade: a letra restringe à torre correspondente e NÃO pode ser
 *   satisfeita por nome, e-mail ou CPF. Já "1603" sozinho mostra o apartamento
 *   de todas as torres.
 */

const semAcento = (val: string | null | undefined): string =>
  (val || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

// Mantém somente letras e números: "TORRE B (ACACIA)-703" -> "torrebacacia703"
const chaveBusca = (val: string | null | undefined): string =>
  semAcento(val).replace(/[^a-z0-9]/g, '')

// Gera as formas compactas "letra+número" e "número+letra" de uma unidade.
// Ex.: "TORRE B (ACACIA)-703" -> ["b703", "703b"]
export const codigosTorreApto = (texto: string | null | undefined): string[] => {
  const t = semAcento(texto)
  const torre = t.match(/\btorre\s+([a-z])\b/)
  const apto = t.match(/(\d+)\D*$/)
  if (!torre || !apto) return []
  return [`${torre[1]}${apto[1]}`, `${apto[1]}${torre[1]}`]
}

// Códigos de unidade de um campo, aceitando também formas curtas sem a palavra
// "torre": "D 1603", "D-1603", "1603 D" -> ["d1603", "1603d"].
const codigosUnidadeCampo = (texto: string | null | undefined): string[] => {
  const codigos = codigosTorreApto(texto)
  if (codigos.length > 0) return codigos
  const c = chaveBusca(texto)
  const curta = c.match(/^([a-z])(\d+)$/) || c.match(/^(\d+)([a-z])$/)
  if (!curta) return []
  return [`${curta[1]}${curta[2]}`, `${curta[2]}${curta[1]}`]
}

/**
 * Verdadeiro quando TODAS as palavras da busca aparecem em algum dos campos
 * (ou nas formas compactas letra+número da unidade). Busca vazia casa tudo.
 *
 * Exceção (busca de unidade restrita): se a busca combina letra(s) de torre com
 * número de apartamento, a letra e o número precisam casar com a MESMA unidade
 * (via código compacto "d1603") — a letra não pode ser satisfeita por nome,
 * e-mail ou CPF, e o número não pode ser satisfeito por outro campo qualquer.
 */
export const correspondeBusca = (
  busca: string,
  campos: Array<string | null | undefined>,
): boolean => {
  const termos = busca
    .trim()
    .split(/\s+/)
    .map((t) => chaveBusca(t))
    .filter(Boolean)
  if (termos.length === 0) return true

  const alvos = [...campos.map((c) => chaveBusca(c)), ...campos.flatMap(codigosTorreApto)].filter(
    Boolean,
  )

  // Busca de unidade restrita: letra(s) de torre + número de apartamento.
  // Avaliada ANTES de qualquer outra comparação: a letra e o número precisam
  // casar com a MESMA unidade (código compacto "d1603"/"1603d", igualdade
  // exata), senão o registro NÃO casa — nem via nome/e-mail/CPF. Ex.:
  // "D 1603" acha só a Torre D-1603; "1603" sozinho segue mostrando todas.
  const letrasTorre = termos.filter((t) => /^[a-z]$/.test(t))
  const numerosApto = termos.filter((t) => /^\d+$/.test(t))
  if (letrasTorre.length > 0 && numerosApto.length > 0) {
    const codigosBusca = letrasTorre.flatMap((l) =>
      numerosApto.flatMap((n) => [`${l}${n}`, `${n}${l}`]),
    )
    const codigosUnidade = campos.flatMap(codigosUnidadeCampo)
    // A unidade do registro precisa casar letra + número JUNTOS
    if (!codigosUnidade.some((codigo) => codigosBusca.includes(codigo))) return false
    // Demais termos (nome, "torre", etc.) continuam obrigatórios em algum campo
    const restantes = termos.filter((t) => !letrasTorre.includes(t) && !numerosApto.includes(t))
    return restantes.every((termo) => alvos.some((alvo) => alvo.includes(termo)))
  }

  // Consulta inteira sem espaços ("B 703" -> "b703") casa a forma compacta da unidade
  const consultaCompacta = chaveBusca(busca)
  if (alvos.some((alvo) => alvo.includes(consultaCompacta))) return true

  return termos.every((termo) => alvos.some((alvo) => alvo.includes(termo)))
}
