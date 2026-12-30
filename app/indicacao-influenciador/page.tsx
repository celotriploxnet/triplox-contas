'use client'

import { useState } from 'react'
import Link from 'next/link'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '@/lib/firebase'

const initialForm = {
  chaveLoja: '',
  razaoSocial: '',
  instagram: '',
  telefone: '',
  email: '',
  possuiCnae: '',
  site: '',
}

export default function IndicacaoInfluenciadorPage() {
  const [form, setForm] = useState(initialForm)
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)

  function update(field: keyof typeof initialForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (form.site.trim()) return // campo-armadilha anti-spam
    setStatus('')

    const chaveLoja = form.chaveLoja.trim()
    const razaoSocial = form.razaoSocial.trim()
    const instagram = form.instagram.trim().replace(/^@/, '')
    const telefone = form.telefone.trim()
    const email = form.email.trim().toLowerCase()

    if (!chaveLoja || !razaoSocial || !instagram || !telefone || !email || !form.possuiCnae) {
      setStatus('Preencha todos os campos para enviar a indicação.')
      return
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setStatus('Confira o endereço de e-mail informado.')
      return
    }

    setSaving(true)
    try {
      await addDoc(collection(db, 'indicacoes_modo_influenciador'), {
        chaveLoja,
        razaoSocial,
        instagram: `@${instagram}`,
        telefone,
        email,
        possuiCnae: form.possuiCnae,
        campanha: 'Modo Influenciador digital',
        criadoEm: serverTimestamp(),
      })
      setForm(initialForm)
      setStatus('Indicação enviada com sucesso. Obrigado!')
    } catch (error) {
      console.error('Falha ao salvar indicação de influenciador:', error)
      setStatus('Não foi possível enviar agora. Tente novamente em instantes.')
    } finally {
      setSaving(false)
    }
  }

  const fieldStyle: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', padding: '13px 14px', border: '1px solid #cbd5e1',
    borderRadius: 12, fontSize: 16, color: '#172033', background: '#fff',
  }
  const labelStyle: React.CSSProperties = { display: 'grid', gap: 7, fontWeight: 700, color: '#253044' }

  return (
    <main style={{ minHeight: '100vh', padding: '28px 16px 48px', background: 'linear-gradient(145deg,#f7f3f5,#eef3fb)', color: '#172033' }}>
      <div style={{ maxWidth: 760, margin: '0 auto' }}>
        <header style={{ marginBottom: 22, display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center' }}>
          <Link href="/" style={{ color: '#9b123b', fontWeight: 750, textDecoration: 'none' }}>← Triplo-X</Link>
          <span style={{ color: '#586174', fontSize: 13 }}>Campanha até 30/12/2026</span>
        </header>

        <section style={{ background: '#fff', borderRadius: 24, padding: 'clamp(22px,5vw,42px)', boxShadow: '0 18px 50px rgba(28,35,52,.10)' }}>
          <div style={{ color: '#a20e3b', textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 800, fontSize: 12 }}>Indicação de marketing</div>
          <h1 style={{ margin: '8px 0 10px', fontSize: 'clamp(27px,5vw,38px)', lineHeight: 1.12 }}>Modo Influenciador Digital</h1>
          <p style={{ margin: '0 0 24px', color: '#596273', lineHeight: 1.6 }}>
            Identifique o Expresso responsável e informe os dados de contato para participar da campanha.
          </p>

          <form onSubmit={submit} style={{ display: 'grid', gap: 17 }}>
            <label style={labelStyle}>Chave Loja
              <input style={fieldStyle} inputMode="numeric" value={form.chaveLoja} onChange={(e) => update('chaveLoja', e.target.value)} maxLength={20} required placeholder="Digite a Chave Loja" />
            </label>
            <label style={labelStyle}>Razão Social
              <input style={fieldStyle} value={form.razaoSocial} onChange={(e) => update('razaoSocial', e.target.value)} maxLength={160} required placeholder="Nome cadastrado do Expresso" />
            </label>
            <label style={labelStyle}>Instagram @
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 14, top: 13, color: '#758096' }}>@</span>
                <input style={{ ...fieldStyle, paddingLeft: 34 }} value={form.instagram} onChange={(e) => update('instagram', e.target.value)} maxLength={80} required placeholder="perfil" />
              </div>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,250px),1fr))', gap: 17 }}>
              <label style={labelStyle}>Telefone
                <input style={fieldStyle} type="tel" inputMode="tel" value={form.telefone} onChange={(e) => update('telefone', e.target.value)} maxLength={24} required placeholder="(11) 99999-9999" />
              </label>
              <label style={labelStyle}>E-mail
                <input style={fieldStyle} type="email" value={form.email} onChange={(e) => update('email', e.target.value)} maxLength={160} required placeholder="nome@exemplo.com" />
              </label>
            </div>
            <label style={labelStyle}>Cliente possui CNAE 6619-3/02?
              <select style={fieldStyle} value={form.possuiCnae} onChange={(e) => update('possuiCnae', e.target.value)} required>
                <option value="">Selecione uma opção</option>
                <option value="Sim">Sim</option>
                <option value="Não">Não</option>
                <option value="Não sei">Não sei</option>
              </select>
            </label>

            <label aria-hidden="true" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
              Site <input tabIndex={-1} autoComplete="off" value={form.site} onChange={(e) => update('site', e.target.value)} />
            </label>

            <p style={{ margin: '0', color: '#687386', fontSize: 13, lineHeight: 1.5 }}>
              Os dados informados serão usados pela equipe para tratar desta campanha e entrar em contato sobre a indicação.
            </p>
            {status && <p role="status" style={{ margin: 0, padding: '12px 14px', borderRadius: 12, background: status.includes('sucesso') ? '#eaf7ef' : '#fff1f2', color: status.includes('sucesso') ? '#166534' : '#9f1239' }}>{status}</p>}
            <button type="submit" disabled={saving} style={{ border: 0, borderRadius: 14, padding: '15px 20px', background: saving ? '#9c8290' : '#a20e3b', color: '#fff', fontSize: 16, fontWeight: 800, cursor: saving ? 'wait' : 'pointer' }}>
              {saving ? 'Enviando…' : 'Enviar indicação'}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}
