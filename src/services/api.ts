import pb from '@/lib/pocketbase/client'
import { RecordModel } from 'pocketbase'
import { getActiveCondoId, isSupportModeActive } from './supportSession'

export const getCondo = async () => {
  const activeCondoId = getActiveCondoId()
  if (activeCondoId) {
    try {
      return await pb.collection('condos').getOne(activeCondoId)
    } catch {
      // fallback
    }
  }
  const records = await pb.collection('condos').getFullList()
  return records[0]
}

export const createCondo = (data: any) => pb.collection('condos').create(data)

export const updateCondo = (id: string, data: any) => pb.collection('condos').update(id, data)

export const getUnits = () => {
  const activeCondoId = getActiveCondoId()
  const isMaster = pb.authStore.record?.role === 'master' || pb.authStore.record?.role === 'admin'
  const inSupport = isSupportModeActive()
  const filter = (!isMaster || inSupport) && activeCondoId ? `condo_id = "${activeCondoId}"` : ''
  return pb
    .collection('units')
    .getFullList({ filter, sort: 'tower,apartment', expand: 'tower_id', requestKey: null })
}

export const createUnit = (data: any) => {
  const activeCondoId = getActiveCondoId()
  const payload = { ...data }
  if (activeCondoId && !payload.condo_id) payload.condo_id = activeCondoId
  return pb.collection('units').create(payload)
}
export const updateUnit = (id: string, data: any) => pb.collection('units').update(id, data)
export const deleteUnit = (id: string) => pb.collection('units').delete(id)

export * from './towers'

export type Morador = RecordModel & {
  nome: string
  email: string
  cpf: string
  torre: string
  apartamento: string
  telefone: string
}

export const getMoradores = () => {
  const activeCondoId = getActiveCondoId()
  const isMaster = pb.authStore.record?.role === 'master' || pb.authStore.record?.role === 'admin'
  const inSupport = isSupportModeActive()
  const filter = (!isMaster || inSupport) && activeCondoId ? `condo_id = "${activeCondoId}"` : ''
  return pb.collection('moradores').getFullList({ filter, sort: '-created', requestKey: null })
}

export const createMorador = async (data: any) => {
  const activeCondoId = getActiveCondoId()
  const userPayload: any = {
    name: data.nome,
    email: data.email,
    password: data.password,
    passwordConfirm: data.password,
    cpf: data.cpf,
    phone: data.telefone,
    torre: data.torre,
    unidade: data.apartamento,
    role: 'morador',
    notificacoes_whatsapp:
      data.notificacoes_whatsapp !== undefined ? Boolean(data.notificacoes_whatsapp) : true,
  }
  if (activeCondoId) userPayload.condo_id = activeCondoId

  // Create user first. Any unique constraint error will be thrown to the caller.
  await pb.collection('users').create(userPayload)

  // Create morador with strictly defined payload
  const { password, ...moradorData } = data
  const moradorPayload: any = {
    nome: moradorData.nome,
    email: moradorData.email,
    cpf: moradorData.cpf,
    torre: moradorData.torre,
    apartamento: moradorData.apartamento,
    telefone: moradorData.telefone || '',
    notificacoes_whatsapp:
      moradorData.notificacoes_whatsapp !== undefined
        ? Boolean(moradorData.notificacoes_whatsapp)
        : true,
  }
  if (activeCondoId) moradorPayload.condo_id = activeCondoId
  return await pb.collection('moradores').create(moradorPayload)
}

export const updateMorador = async (id: string, data: any) => {
  const { password, ...moradorData } = data

  const originalMorador = await pb.collection('moradores').getOne(id)

  let user: any
  try {
    user = await pb
      .collection('users')
      .getFirstListItem(`cpf="${originalMorador.cpf}" || email="${originalMorador.email}"`)
  } catch {
    /* intentionally ignored */
  }

  if (user) {
    const userPayload: any = {}

    if (moradorData.nome && moradorData.nome !== user.name) userPayload.name = moradorData.nome
    if (moradorData.email && moradorData.email !== user.email) userPayload.email = moradorData.email
    if (moradorData.cpf && moradorData.cpf !== user.cpf) userPayload.cpf = moradorData.cpf
    if (moradorData.telefone && moradorData.telefone !== user.phone)
      userPayload.phone = moradorData.telefone
    if (moradorData.torre && moradorData.torre !== user.torre) userPayload.torre = moradorData.torre
    if (moradorData.apartamento && moradorData.apartamento !== user.unidade)
      userPayload.unidade = moradorData.apartamento

    if (password && password.trim() !== '') {
      userPayload.password = password
      userPayload.passwordConfirm = password
    }

    if (Object.keys(userPayload).length > 0) {
      if (['gestor', 'admin'].includes(pb.authStore.record?.role || '')) {
        await adminUpdateUser(user.id, userPayload)
      } else {
        await updateUser(user.id, userPayload)
      }
    }
  }

  const updatePayload: any = {}
  if (moradorData.nome !== undefined && String(moradorData.nome).trim() !== '')
    updatePayload.nome = moradorData.nome
  if (moradorData.email !== undefined && String(moradorData.email).trim() !== '')
    updatePayload.email = moradorData.email
  if (moradorData.cpf !== undefined && String(moradorData.cpf).trim() !== '')
    updatePayload.cpf = moradorData.cpf
  if (moradorData.torre !== undefined && String(moradorData.torre).trim() !== '')
    updatePayload.torre = moradorData.torre
  if (moradorData.apartamento !== undefined && String(moradorData.apartamento).trim() !== '')
    updatePayload.apartamento = moradorData.apartamento
  if (moradorData.telefone !== undefined) updatePayload.telefone = moradorData.telefone || ''

  if (Object.keys(updatePayload).length > 0) {
    return await pb.collection('moradores').update(id, updatePayload)
  }

  return originalMorador
}
export const deleteMorador = (id: string) => pb.collection('moradores').delete(id)

export const getUsers = async (): Promise<AppUser[]> => {
  const activeCondoId = getActiveCondoId()
  const filter = activeCondoId ? `condo_id = "${activeCondoId}"` : ''
  try {
    const list: AppUser[] = await pb.send('/backend/v1/admin/users', { method: 'GET' })
    if (activeCondoId) {
      return list.filter((u) => u.condo_id === activeCondoId)
    }
    return list
  } catch {
    return await pb.collection('users').getFullList<AppUser>({ filter, sort: '-created' })
  }
}
export const updateUser = async (id: string, data: any) => {
  const existingRecord = await pb.collection('users').getOne(id)
  const payload: any = {}

  const allowedFields = [
    'name',
    'phone',
    'role',
    'cpf',
    'torre',
    'unidade',
    'permitir_retirada_terceiros',
    'notificacoes_whatsapp',
    'condo_id',
  ]

  allowedFields.forEach((field) => {
    if (field in data) {
      const newValue = data[field] === null ? '' : data[field]
      const existingValue =
        existingRecord[field] === null || existingRecord[field] === undefined
          ? ''
          : existingRecord[field]
      if (newValue !== existingValue) {
        payload[field] = newValue
      }
    }
  })

  if (data.email && data.email !== existingRecord.email) {
    payload.email = data.email
  }

  if (data.password && String(data.password).trim() !== '') {
    payload.password = data.password
    payload.passwordConfirm = data.passwordConfirm || data.password
  }

  if (Object.keys(payload).length === 0) return existingRecord

  return pb.send(`/backend/v1/admin/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  })
}

export const adminUpdateUser = async (id: string, data: any) => {
  const existingRecord = await pb.collection('users').getOne(id)
  const payload: any = {}

  const allowedFields = [
    'name',
    'phone',
    'role',
    'cpf',
    'torre',
    'unidade',
    'permitir_retirada_terceiros',
    'notificacoes_whatsapp',
  ]

  allowedFields.forEach((field) => {
    if (field in data) {
      const newValue = data[field] === null ? '' : data[field]
      const existingValue =
        existingRecord[field] === null || existingRecord[field] === undefined
          ? ''
          : existingRecord[field]
      if (newValue !== existingValue) {
        payload[field] = newValue
      }
    }
  })

  if (data.email && data.email !== existingRecord.email) {
    payload.email = data.email
  }

  if (data.password && String(data.password).trim() !== '') {
    payload.password = data.password
    payload.passwordConfirm = data.passwordConfirm || data.password
  }

  if (Object.keys(payload).length === 0) return existingRecord

  return pb.send(`/backend/v1/admin/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  })
}

export const createUser = (data: any) => {
  const payload: any = {}

  const allowedFields = [
    'name',
    'email',
    'phone',
    'role',
    'cpf',
    'torre',
    'unidade',
    'permitir_retirada_terceiros',
    'notificacoes_whatsapp',
    'condo_id',
  ]

  allowedFields.forEach((field) => {
    if (field in data) {
      payload[field] = data[field] === null ? '' : data[field]
    }
  })

  if (payload.role === 'morador' && payload.notificacoes_whatsapp === undefined) {
    payload.notificacoes_whatsapp = true
  }

  if (data.password && String(data.password).trim() !== '') {
    payload.password = data.password
    payload.passwordConfirm = data.passwordConfirm || data.password
  }

  return pb.collection('users').create(payload)
}
export const deleteUser = (id: string) => pb.collection('users').delete(id)

export type InvitationLink = RecordModel & {
  role: string
  torre?: string
  unidade?: string
  token: string
  active: boolean
}

export const getInvitations = () => {
  const activeCondoId = getActiveCondoId()
  const isMaster = pb.authStore.record?.role === 'master' || pb.authStore.record?.role === 'admin'
  const inSupport = isSupportModeActive()
  const filter = (!isMaster || inSupport) && activeCondoId ? `condo_id = "${activeCondoId}"` : ''
  return pb
    .collection('invitation_links')
    .getFullList<InvitationLink>({ filter, sort: '-created', requestKey: null })
}
export const createInvitation = async (data: any) => {
  const activeCondoId = getActiveCondoId()
  const payload = { ...data }
  if (activeCondoId && !payload.condo_id) payload.condo_id = activeCondoId
  return await pb.collection('invitation_links').create<InvitationLink>(payload, {
    requestKey: null,
  })
}

export const deleteInvitation = (id: string) =>
  pb.collection('invitation_links').delete(id, { requestKey: null })

export const getPublicInvitation = (token: string) =>
  pb.send(`/backend/v1/invitations/${token}`, { method: 'GET' })
export const registerWithInvitation = (token: string, data: any) =>
  pb.send(`/backend/v1/invitations/${token}/register`, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json' },
  })

export const getCarriers = () => {
  const activeCondoId = getActiveCondoId()
  const isMaster = pb.authStore.record?.role === 'master' || pb.authStore.record?.role === 'admin'
  const inSupport = isSupportModeActive()
  const filter = (!isMaster || inSupport) && activeCondoId ? `condo_id = "${activeCondoId}"` : ''
  return pb.collection('carriers').getFullList({ filter, sort: 'name' })
}

export const createCarrier = (data: any) => {
  const activeCondoId = getActiveCondoId()
  const payload = { ...data }
  if (activeCondoId && !payload.condo_id) payload.condo_id = activeCondoId
  return pb.collection('carriers').create(payload)
}

export const updateCarrier = (id: string, data: any) => pb.collection('carriers').update(id, data)
export const deleteCarrier = (id: string) => pb.collection('carriers').delete(id)

export const getParcels = () => {
  const activeCondoId = getActiveCondoId()
  const isMaster = pb.authStore.record?.role === 'master' || pb.authStore.record?.role === 'admin'
  const inSupport = isSupportModeActive()
  const filter = (!isMaster || inSupport) && activeCondoId ? `condo_id = "${activeCondoId}"` : ''
  return pb
    .collection('recebimentos_auditoria')
    .getFullList({ filter, expand: 'unidade_id,morador_id', sort: '-created' })
}

export const getVolumeTypes = () => {
  const activeCondoId = getActiveCondoId()
  const isMaster = pb.authStore.record?.role === 'master' || pb.authStore.record?.role === 'admin'
  const inSupport = isSupportModeActive()
  const filter = (!isMaster || inSupport) && activeCondoId ? `condo_id = "${activeCondoId}"` : ''
  return pb.collection('volume_types').getFullList({ filter })
}

export const createVolumeType = (data: any) => {
  const activeCondoId = getActiveCondoId()
  const payload = { ...data }
  if (activeCondoId && !payload.condo_id) payload.condo_id = activeCondoId
  return pb.collection('volume_types').create(payload)
}

export const updateVolumeType = (id: string, data: any) =>
  pb.collection('volume_types').update(id, data)
export const deleteVolumeType = (id: string) => pb.collection('volume_types').delete(id)

export const getShelfLocations = () => {
  const activeCondoId = getActiveCondoId()
  const isMaster = pb.authStore.record?.role === 'master' || pb.authStore.record?.role === 'admin'
  const inSupport = isSupportModeActive()
  const filter = (!isMaster || inSupport) && activeCondoId ? `condo_id = "${activeCondoId}"` : ''
  return pb.collection('shelf_locations').getFullList({ filter })
}

export const createShelfLocation = (data: any) => {
  const activeCondoId = getActiveCondoId()
  const payload = { ...data }
  if (activeCondoId && !payload.condo_id) payload.condo_id = activeCondoId
  return pb.collection('shelf_locations').create(payload)
}
export const updateShelfLocation = (id: string, data: any) =>
  pb.collection('shelf_locations').update(id, data)
export const deleteShelfLocation = (id: string) => pb.collection('shelf_locations').delete(id)

export const createParcel = (data: any) => pb.collection('recebimentos_auditoria').create(data)
export const updateParcel = (id: string, data: any) =>
  pb.collection('recebimentos_auditoria').update(id, data)
export const updateParcelWithFormData = (id: string, formData: FormData) =>
  pb.collection('recebimentos_auditoria').update(id, formData)
export const createParcelWithFormData = (formData: FormData) =>
  pb.collection('recebimentos_auditoria').create(formData)
export const updateRecebimentoAuditoria = (id: string, data: any) =>
  pb.collection('recebimentos_auditoria').update(id, data)
export const getFileUrl = (record: any, filename: string) => pb.files.getUrl(record, filename)

export const createRecebimentoAuditoria = (data: any) =>
  pb.collection('recebimentos_auditoria').create(data)

export const getRecebimentosAuditoria = (page = 1, filter = '') =>
  pb.collection('recebimentos_auditoria').getList(page, 20, {
    filter,
    sort: '-created',
  })

export type Parcel = RecordModel & {
  tracking_code: string
  unit_id: string
  resident_id?: string
  carrier: string
  courier_name?: string
  courier_cpf?: string
  porter_id?: string
  status: string
  entry_date: string
  exit_date?: string
  volumes?: number
  photo?: string

  shelf_location?: string
  volume_type?: string
  codigo_retirada?: string
}

export type Unit = RecordModel & {
  tower: string
  tower_id?: string
  apartment: string
}

export type Carrier = RecordModel & {
  name: string
  phone?: string
}

export const getUnitParcels = (unitId: string, page = 1, filter = '') =>
  pb.collection('recebimentos_auditoria').getList<any>(page, 20, {
    filter: `unidade_id="${unitId}"${filter ? ` && (${filter})` : ''}`,
    sort: '-created',
  })

export const getParcelById = (id: string) =>
  pb.collection('recebimentos_auditoria').getOne<any>(id, { expand: 'unidade_id' })

export const getParcelAuditLogs = (parcelId: string) =>
  pb.collection('audit_logs').getFullList({ filter: `parcel_id="${parcelId}"`, sort: '-created' })

export type RecebimentoAuditoria = RecordModel & {
  unidade?: string
  morador?: string
  volume?: string
  transportadora?: string
  status?: string
  data_criacao?: string
  entregador_nome?: string
  entregador_cpf?: string
  codigo_rastreio?: string
  observacoes?: string
  unidade_id?: string
  morador_id?: string
  recebido_por?: string
  codigo_retirada?: string
}

export type AppUser = RecordModel & {
  name: string
  email: string
  phone: string
  role: string
  condo_id?: string
  torre?: string
  unidade?: string
  cpf?: string
  permitir_retirada_terceiros?: boolean
  notificacoes_whatsapp?: boolean
  precisa_trocar_senha?: boolean
}
