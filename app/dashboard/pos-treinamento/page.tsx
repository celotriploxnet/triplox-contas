'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { onAuthStateChanged, User } from 'firebase/auth'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore'

import { auth, db } from '@/lib/firebase'

type Agendamento = {
  chaveLoja: string
  trainerUid: string
  trainerEmail: string
  trainerNome?: string
  scheduledAt?: Timestamp
  status?: 'agendado' | 'concluido'
  nomeLoja?: string
  razaoSocial?: string
  municipio?: string
  cnpj?: string
  agencia?: string
  pacb?: string
}

type SimNao = '' | 'Sim' | 'Não'
type Respostas = Record<string, SimNao>

type Retorno = {
  chaveLoja: string
  callerName: string
  phone: string
  answers: Respostas
  notes: string
  savedByName: string
  savedByEmail: string
  savedAt?: Timestamp | Date | null
  realizedByUid?: string
  realizedByName?: string
  realizedByEmail?: string
  realizedAt?: Timestamp | Date | null
  updatedByName?: string
  updatedByEmail?: string
  updatedAt?: Timestamp | Date | null
}

const ADMIN_EMAIL = 'marcelo@treinexpresso.com.br'

const produtos = [
  ['aberturaConta', 'Abertura de conta'],
  ['cartaoCredito', 'Cartão de crédito'],
  ['lime', 'Limite de crédito pessoal (LIME)'],
  ['consignadoInss', 'Empréstimo consignado INSS'],
  ['consignadoPrivado', 'Empréstimo consignado privado'],
  ['consignadoPublico', 'Empréstimo consignado público'],
  ['seguroOdontologico', 'Seguro odontológico'],
  ['seguroResidencial', 'Seguro residencial'],
  ['vivaVida', 'Viva Vida'],
  ['microsseguro', 'Microsseguro'],
  ['sorteExpressa', 'Sorte Expressa'],
  ['saqueSemCartao', 'Saque sem cartão'],
  ['desbloqueioCartao', 'Desbloqueio de cartão'],
  ['provaDeVida', 'Prova de vida'],
] as const

const yesNoQuestions = [
  ['realizadoNoHorario', 'O treinamento foi realizado no dia e no horário marcado?'],
  ...produtos.map(([key, label]) => [`produto_${key}`, `${label} foi abordado?`] as const),
  ['seguroParaOperar', 'Você se sente seguro para realizar as operações?'],
] as const

function text(value: unknown) {
  return value === null || value === undefined ? '' : String(value).trim()
}

function asTimestamp(value: any): Date | null {
  if (value?.toDate) return value.toDate()
  if (value instanceof Date) return value
  if (value) {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date
  }
  return null
}

function formatDate(value: any) {
  const date = asTimestamp(value)
  if (!date) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

function YesNo({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string
  value: SimNao
  onChange: (value: SimNao) => void
  disabled?: boolean
}) {
  return (
    <fieldset
      style={{
        border: '1px solid rgba(30,41,59,.12)',
        borderRadius: 14,
        padding: '.75rem',
        margin: 0,
        minWidth: 0,
        display: 'grid',
        gap: '.55rem',
        background: '#fff',
      }}
    >
      <legend style={{ padding: '0 .25rem', fontSize: '.9rem', fontWeight: 750, lineHeight: 1.4 }}>
        {label}
      </legend>
      <div style={{ display: 'flex', gap: '.5rem' }}>
        {(['Sim', 'Não'] as const).map((option) => (
          <label
            key={option}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '.4rem',
              padding: '.42rem .7rem',
              borderRadius: 999,
              border: `1px solid ${value === option ? '#be123c' : 'rgba(30,41,59,.18)'}`,
              background: value === option ? 'rgba(190,18,60,.08)' : '#fff',
              cursor: 'pointer',
              fontWeight: 750,
              fontSize: '.88rem',
            }}
          >
            <input
              type="radio"
              name={`resposta-${label}`}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              disabled={disabled}
              style={{ accentColor: '#be123c' }}
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-soft" style={{ minWidth: 0 }}>
      <div className="p-muted" style={{ fontSize: 12 }}>{label}</div>
      <div style={{ fontWeight: 850, overflowWrap: 'anywhere', marginTop: '.2rem' }}>{value || '—'}</div>
    </div>
  )
}

export default function PosTreinamentoPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [userName, setUserName] = useState('')
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(false)
  const [savingKey, setSavingKey] = useState('')
  const [appointments, setAppointments] = useState<Agendamento[]>([])
  const [returns, setReturns] = useState<Record<string, Retorno>>({})
  const [selectedKey, setSelectedKey] = useState('')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState<Retorno | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadData = useCallback(async (activeUser: User) => {
    setLoading(true)
    setError('')
    try {
      const agendaSnap = await getDocs(collection(db, 'treinamentos_agendamentos'))
      const agendaForUser = agendaSnap.docs
        .map((item) => item.data() as Agendamento)
        .filter((item) => item.chaveLoja)
        .sort((a, b) => (b.scheduledAt?.toMillis?.() ?? 0) - (a.scheduledAt?.toMillis?.() ?? 0))
      const trainerUids = [...new Set(agendaForUser.map((item) => item.trainerUid).filter(Boolean))]
      const trainerProfiles = await Promise.all(trainerUids.map(async (uid) => {
        try {
          const profile = await getDoc(doc(db, 'users', uid))
          const data = profile.exists() ? profile.data() : {}
          return [uid, text(data.nome || data.name)] as const
        } catch {
          return [uid, ''] as const
        }
      }))
      const namesByUid = new Map(trainerProfiles)
      const agenda = agendaForUser.map((item) => ({
        ...item,
        trainerNome: item.trainerNome || namesByUid.get(item.trainerUid) || item.trainerEmail,
      }))
      const saved: Record<string, Retorno> = {}
      const records = await Promise.all(agenda.map(async (item) => {
        const snapshot = await getDoc(doc(db, 'treinamentos_pos_venda', item.chaveLoja))
        return snapshot.exists() ? [item.chaveLoja, snapshot.data() as Retorno] as const : null
      }))
      records.forEach((record) => {
        if (record) saved[record[0]] = record[1]
      })
      setAppointments(agenda)
      setReturns(saved)

      let displayName = activeUser.displayName || ''
      try {
        const profile = await getDoc(doc(db, 'users', activeUser.uid))
        const data = profile.exists() ? profile.data() : {}
        displayName = text(data.nome || data.name || displayName || activeUser.email)
      } catch {
        displayName = text(displayName || activeUser.email)
      }
      setUserName(displayName || 'Usuário do portal')
    } catch (cause: any) {
      console.error('Falha ao carregar pós-treinamentos:', cause)
      setError(`Não consegui carregar os treinamentos (${cause?.code || 'erro'}).`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (activeUser) => {
      setUser(activeUser)
      setCheckingAuth(false)
      if (!activeUser) {
        setIsAdmin(false)
        router.push('/login')
        return
      }
      setIsAdmin(activeUser.email?.trim().toLowerCase() === ADMIN_EMAIL)
      await loadData(activeUser)
    })
    return () => unsubscribe()
  }, [loadData, router])

  const visible = useMemo(() => {
    const term = search.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    if (!term) return appointments
    return appointments.filter((item) =>
      [item.chaveLoja, item.nomeLoja, item.razaoSocial, item.municipio, item.cnpj, item.agencia, item.pacb, item.trainerNome, item.trainerEmail]
        .map((value) => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
        .some((value) => value.includes(term))
    )
  }, [appointments, search])

  function openForm(item: Agendamento) {
    const existing = returns[item.chaveLoja]
    setSelectedKey(item.chaveLoja)
    setDraft(existing ? { ...existing, answers: { ...(existing.answers || {}) } } : {
      chaveLoja: item.chaveLoja,
      callerName: '',
      phone: '',
      answers: {},
      notes: '',
      savedByName: '',
      savedByEmail: '',
      savedAt: null,
    })
    setError('')
    setNotice('')
  }

  async function saveReturn(item: Agendamento) {
    if (!user || !draft) return
    const existing = returns[item.chaveLoja]
    const ownTraining = item.trainerUid === user.uid
    if (ownTraining && !existing) {
      setError('Você não pode fazer o pós-venda do treinamento que você mesmo realizou.')
      return
    }
    if (existing && !isAdmin) {
      setError('Este pós-venda já foi realizado. Somente o administrador pode alterar as informações.')
      return
    }
    if (!draft.callerName.trim() || !draft.phone.trim()) {
      setError('Preencha o nome da pessoa contatada e o telefone.')
      return
    }
    const missingAnswer = yesNoQuestions.find(([key]) => !draft.answers[key])
    if (missingAnswer) {
      setError('Responda Sim ou Não em todas as perguntas antes de salvar.')
      return
    }

    const savedRecord: Retorno = {
      ...draft,
      chaveLoja: item.chaveLoja,
      callerName: draft.callerName.trim(),
      phone: draft.phone.trim(),
      notes: draft.notes.slice(0, 300),
      savedByName: userName || user.displayName || user.email || 'Usuário do portal',
      savedByEmail: user.email || '',
      savedAt: Timestamp.now(),
      ...(existing
        ? {
            realizedByUid: existing.realizedByUid || existing.savedByEmail,
            realizedByName: existing.realizedByName || existing.savedByName,
            realizedByEmail: existing.realizedByEmail || existing.savedByEmail,
            realizedAt: existing.realizedAt || existing.savedAt,
            updatedByName: userName || user.displayName || user.email || 'Administrador',
            updatedByEmail: user.email || '',
            updatedAt: Timestamp.now(),
          }
        : {
            realizedByUid: user.uid,
            realizedByName: userName || user.displayName || user.email || 'Usuário do portal',
            realizedByEmail: user.email || '',
            realizedAt: Timestamp.now(),
          }),
    }

    setSavingKey(item.chaveLoja)
    setError('')
    setNotice('')
    try {
      const savedData = {
        ...savedRecord,
        appointment: {
          chaveLoja: item.chaveLoja,
          nomeLoja: item.nomeLoja || '',
          razaoSocial: item.razaoSocial || '',
          cnpj: item.cnpj || '',
          municipio: item.municipio || '',
          agencia: item.agencia || '',
          pacb: item.pacb || '',
          trainerUid: item.trainerUid || '',
          trainerEmail: item.trainerEmail || '',
          trainerNome: item.trainerNome || '',
          scheduledAt: item.scheduledAt || null,
        },
        savedAt: serverTimestamp(),
        ...(existing ? { updatedAt: serverTimestamp() } : { realizedAt: serverTimestamp() }),
      }
      if (existing) {
        await setDoc(doc(db, 'treinamentos_pos_venda', item.chaveLoja), savedData, { merge: true })
      } else {
        await runTransaction(db, async (transaction) => {
          const recordRef = doc(db, 'treinamentos_pos_venda', item.chaveLoja)
          const current = await transaction.get(recordRef)
          if (current.exists()) throw new Error('already-realized')
          transaction.set(recordRef, savedData)
        })
      }
      setReturns((current) => ({ ...current, [item.chaveLoja]: savedRecord }))
      setDraft(savedRecord)
      setNotice('Pós-treinamento salvo ✅')
    } catch (cause: any) {
      console.error('Falha ao salvar pós-treinamento:', cause)
      setError(cause?.message === 'already-realized'
        ? 'Outro colaborador já realizou este pós-venda. Atualize a lista para visualizar as respostas.'
        : `Não consegui salvar as respostas (${cause?.code || 'erro'}).`)
    } finally {
      setSavingKey('')
    }
  }

  return (
    <section style={{ display: 'grid', gap: '1rem' }}>
      <header>
        <span className="pill">Capacitação</span>
        <h1 className="h1" style={{ marginTop: '.65rem' }}>Pós-treinamento</h1>
        <p className="p-muted" style={{ marginTop: '.35rem' }}>
          Todos podem consultar os treinamentos e os retornos registrados. Cada colaborador pode registrar o pós-venda de treinamentos realizados por outra pessoa; depois de salvo, somente o administrador pode editar.
        </p>
      </header>

      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '.65rem', flexWrap: 'wrap' }}>
        <span className="pill">Treinamentos: {visible.length}</span>
        <button className="btn-ghost" type="button" onClick={() => user && void loadData(user)} disabled={loading || !user}>
          {loading ? 'Carregando…' : 'Atualizar lista'}
        </button>
        <input
          className="input"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por Expresso, chave, cidade ou colaborador"
          style={{ flex: '1 1 280px' }}
        />
      </div>

      {error && <div className="card-soft" role="alert" style={{ color: '#b42318' }}>{error}</div>}
      {notice && <div className="card-soft" role="status" style={{ color: '#166534' }}>{notice}</div>}

      <div style={{ display: 'grid', gap: '1rem' }}>
        {visible.map((item) => {
          const record = returns[item.chaveLoja]
          const isOpen = selectedKey === item.chaveLoja
          const ownTraining = item.trainerUid === user?.uid
          const readOnly = Boolean(record && !isAdmin)
          const canSave = (Boolean(record) && isAdmin) || (!record && !ownTraining)
          return (
            <article key={item.chaveLoja} className="card" style={{ display: 'grid', gap: '.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.7rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{item.nomeLoja || item.razaoSocial || 'Expresso sem nome'}</h2>
                  {item.razaoSocial && item.nomeLoja && <div className="p-muted" style={{ marginTop: '.15rem' }}>{item.razaoSocial}</div>}
                </div>
                <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="pill">{item.status === 'concluido' ? 'Concluído' : 'Agendado'}</span>
                  <span className="pill">{record ? 'Pós-treinamento registrado' : 'Aguardando pós-treinamento'}</span>
                  <button className={record && !isAdmin ? 'btn-ghost' : 'btn-primary'} type="button" disabled={!record && ownTraining} onClick={() => isOpen ? setSelectedKey('') : openForm(item)}>
                    {isOpen ? 'Fechar formulário' : record ? isAdmin ? 'Editar pós-venda' : 'Ver pós-venda' : ownTraining ? 'Não pode fazer o próprio' : 'Registrar pós-venda'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '.55rem' }}>
                <Field label="Chave Loja" value={item.chaveLoja} />
                <Field label="CNPJ" value={item.cnpj || ''} />
                <Field label="Agência / PACB" value={`${item.agencia || '—'} / ${item.pacb || '—'}`} />
                <Field label="Município" value={item.municipio || ''} />
                <Field label="Colaborador que treinou" value={item.trainerNome || item.trainerEmail || ''} />
                <Field label="Data e horário agendados" value={formatDate(item.scheduledAt)} />
              </div>

              {record && !isOpen && (
                <p className="p-muted" style={{ margin: 0 }}>
                  Pós-venda realizado por <b>{record.realizedByName || record.savedByName || record.savedByEmail || '—'}</b> em <b>{formatDate(record.realizedAt || record.savedAt)}</b>
                  {record.updatedByName && <> • Última alteração por <b>{record.updatedByName}</b> em <b>{formatDate(record.updatedAt)}</b></>}
                </p>
              )}

              {isOpen && draft && (
                <div style={{ display: 'grid', gap: '1rem', borderTop: '1px solid rgba(30,41,59,.12)', paddingTop: '1rem' }}>
                  {record && (
                    <div className="card-soft" style={{ display: 'grid', gap: '.2rem' }}>
                      <span>✅ Pós-venda realizado por <b>{record.realizedByName || record.savedByName || record.savedByEmail || '—'}</b> em <b>{formatDate(record.realizedAt || record.savedAt)}</b>.</span>
                      {record.updatedByName && <span className="p-muted">Última alteração administrativa por <b>{record.updatedByName}</b> em {formatDate(record.updatedAt)}.</span>}
                      {readOnly && <span className="p-muted">As respostas estão disponíveis para consulta. Somente o administrador pode alterá-las.</span>}
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '.75rem' }}>
                    <label>
                      <span className="label">Nome da pessoa que você ligou</span>
                      <input className="input" value={draft.callerName} onChange={(event) => setDraft({ ...draft, callerName: event.target.value })} maxLength={120} disabled={readOnly} />
                    </label>
                    <label>
                      <span className="label">Telefone</span>
                      <input className="input" type="tel" inputMode="tel" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} maxLength={30} disabled={readOnly} />
                    </label>
                  </div>

                  <YesNo
                    label={yesNoQuestions[0][1]}
                    value={draft.answers[yesNoQuestions[0][0]] || ''}
                    disabled={readOnly}
                    onChange={(value) => setDraft({ ...draft, answers: { ...draft.answers, [yesNoQuestions[0][0]]: value } })}
                  />

                  <div>
                    <h3 style={{ margin: '0 0 .65rem', fontSize: '1rem' }}>Os produtos abaixo foram abordados?</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '.6rem' }}>
                      {yesNoQuestions.slice(1, -1).map(([key, label]) => (
                        <YesNo
                          key={key}
                          label={label.replace(' foi abordado?', '?')}
                          value={draft.answers[key] || ''}
                          disabled={readOnly}
                          onChange={(value) => setDraft({ ...draft, answers: { ...draft.answers, [key]: value } })}
                        />
                      ))}
                    </div>
                  </div>

                  <YesNo
                    label={yesNoQuestions[yesNoQuestions.length - 1][1]}
                    value={draft.answers[yesNoQuestions[yesNoQuestions.length - 1][0]] || ''}
                    disabled={readOnly}
                    onChange={(value) => setDraft({ ...draft, answers: { ...draft.answers, [yesNoQuestions[yesNoQuestions.length - 1][0]]: value } })}
                  />

                  <label>
                    <span className="label">Observações (resumo de até 300 caracteres)</span>
                    <textarea
                      className="input"
                      value={draft.notes}
                      onChange={(event) => setDraft({ ...draft, notes: event.target.value.slice(0, 300) })}
                      maxLength={300}
                      rows={4}
                      disabled={readOnly}
                      style={{ resize: 'vertical' }}
                    />
                    <span className="p-muted" style={{ display: 'block', textAlign: 'right', fontSize: 12 }}>{draft.notes.length}/300</span>
                  </label>

                  <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                    {canSave && <button className="btn-primary" type="button" onClick={() => void saveReturn(item)} disabled={savingKey === item.chaveLoja}>
                      {savingKey === item.chaveLoja ? 'Salvando…' : record ? 'Salvar alterações' : 'Concluir e salvar pós-venda'}
                    </button>}
                    <button className="btn-ghost" type="button" onClick={() => setSelectedKey('')} disabled={savingKey === item.chaveLoja}>Cancelar</button>
                  </div>
                </div>
              )}
            </article>
          )
        })}
        {!loading && visible.length === 0 && (
          <div className="card"><p className="p-muted" style={{ margin: 0 }}>Nenhum treinamento encontrado para sua busca.</p></div>
        )}
      </div>

      {!checkingAuth && user && <p className="p-muted">Logado como: <b>{user.email}</b></p>}
    </section>
  )
}
