'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'

const ADMIN_EMAIL = 'marcelo@treinexpresso.com.br'

export default function ExpressosMenuPage() {
  const [emailUsuario, setEmailUsuario] = useState('')

  useEffect(() => onAuthStateChanged(auth, (user) => {
    setEmailUsuario(user?.email?.trim().toLowerCase() || '')
  }), [])

  const cards = [
    // GERAL
    {
      title: '📊 Expresso Geral (visão completa)',
      desc: 'Resumo geral, filtros e contadores (transacional, treinado, certificação).',
      href: '/dashboard/expressos/geral-junho-2026',
      enabled: true,
      pill: 'Geral',
    },
    {
      title: '📈 Análise Geral da Produção',
      desc: 'Compare a produção diária de todos os Expressos com o último fechamento e veja quais produtos cresceram ou caíram.',
      href: '/dashboard/expressos/analise-producao',
      enabled: true,
      pill: 'Produção',
      adminOnly: true,
    },

    // PRODUÇÃO
    {
      title: '📘 Expressos Treinados e Zerados',
      desc: 'Expresso com Status de treinado e com produção zerada.',
      href: '/dashboard/expressos/treinados-zerados',
      enabled: true,
      pill: 'Produção',
    },
    {
      title: '🧾 Liberados para Microsseguro',
      desc: 'Expressos ativos para vendas do Microsseguro.',
      href: '/dashboard/expressos/liberados-microsseguro',
      enabled: true,
      pill: 'Produção',
    },
    {
      title: '📄 Consórcio liberado',
      desc: 'Consulte empresas com consórcio liberado e atualize a base de consulta.',
      href: '/dashboard/expressos/consorcio',
      enabled: true,
      pill: 'Produção',
    },
    {
      title: '🗺️ Check-ins dos últimos 2 meses',
      desc: 'Consulte no mapa os Expressos visitados e confira a Chave Loja antes de agendar outro check-in.',
      href: '/dashboard/expressos/checkin-ultimos-meses',
      enabled: true,
      pill: 'Visitas',
    },
    {
      title: '🏛️ Órgãos com consignado público',
      desc: 'Pesquise os convênios e modalidades liberados na Bahia; a busca também pode abrir pelo município no Expresso Geral.',
      href: '/dashboard/expressos/orgaos-publicos',
      enabled: true,
      pill: 'Consignado público',
    },
    {
      title: '🚀 Acelerador (próximos da faixa)',
      desc: 'Ranking dos expressos mais próximos de subir o percentual.',
      href: '/dashboard/expressos/acelerador',
      enabled: true,
      pill: 'Produção',
    },

    // TRANSAÇÃO
    {
      title: '💳 Expressos Somente Transacionando',
      desc: 'Expressos que transacionam, mas não realizam produtos.',
      href: '/dashboard/expressos/transacionando',
      enabled: true,
      pill: 'Transação',
    },

    // GESTÃO
    {
      title: '📊 Regional, Agência e Supervisão',
      desc: 'Relatório agrupado por regional, agência e supervisão, com detalhamento dos expressos.',
      href: '/dashboard/relatoriogestao',
      enabled: true,
      pill: 'Gestão',
    },

    // 🔴 NOVO BLOCO
    {
      title: '📈 Mudança de Status Transacional para Treinados',
      desc: 'Expressos transacionais que atingiram pontuação para mudança de status para treinado.',
      href: '/dashboard/expressos/transacional-para-treinado',
      enabled: true,
      pill: 'Gestão',
    },

    // CERTIFICAÇÃO
    {
      title: '👤 Consultar Pessoa Certificada',
      desc: 'Consulta por colaborador que realizou a certificação dos expressos.',
      href: '/dashboard/expressos/pessoa-certificada',
      enabled: true,
      pill: 'Certificação',
    },
    {
      title: '🚨 Expressos com Certificação Vencida',
      desc: 'Expresso treinado, transacionando e com certificação vencida ou a vencer.',
      href: '/dashboard/expressos/certificacao-vencida',
      enabled: true,
      pill: 'Certificação',
    },
  ]

  return (
    <section style={{ display: 'grid', gap: '1.25rem' }}>
      <div>
        <span className="pill">Expressos</span>
        <h1 className="h1">Relatórios de Expressos</h1>
        <p className="p-muted" style={{ marginTop: '.25rem' }}>
          Acesse os relatórios operacionais e de gestão dos expressos.
        </p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '1rem',
        }}
      >
        {cards.filter((card) => !('adminOnly' in card) || emailUsuario === ADMIN_EMAIL).map((card, i) => (
          <Link key={i} href={card.href} className="card">
            <div className="card-soft" style={{ padding: '1rem' }}>
              <span className="pill">{card.pill}</span>

              <div
                style={{
                  fontWeight: 900,
                  fontSize: '1.05rem',
                  marginTop: '.35rem',
                }}
              >
                {card.title}
              </div>

              <p
                className="p-muted"
                style={{
                  marginTop: '.35rem',
                  fontSize: '.9rem',
                }}
              >
                {card.desc}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}
