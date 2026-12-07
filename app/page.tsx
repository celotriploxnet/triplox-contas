"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { onAuthStateChanged, User } from "firebase/auth";

import { auth } from "@/lib/firebase";

export default function Home() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  /* =========================
     AUTH CHECK
     ========================= */
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setCheckingAuth(false);
    });

    return () => unsub();
  }, []);

  function handleAccessArea() {
    if (checkingAuth) return;

    if (user) {
      router.push("/dashboard");
    } else {
      router.push("/login");
    }
  }

  return (
    <main className="app-shell">
      {/* Topbar */}
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-dot" />
            <div className="leading-tight">
              <div className="brand-title">TRIPLO-X</div>
              <div className="brand-sub">
                Sistema desenvolvido por Marcelo Sant&apos;Anna
              </div>
            </div>
          </div>

          <Link href="/login" className="btn-ghost">
            Entrar
          </Link>
        </div>
      </header>

      {/* Conteúdo */}
      <section className="app-container" style={{ display: 'grid', gap: '1rem', paddingTop: 'clamp(1.25rem, 4vw, 3rem)' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1rem', alignItems: 'stretch' }}>
          <div
            className="card"
            style={{
              minHeight: 330,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: '.8rem',
              padding: 'clamp(1.4rem, 5vw, 3.25rem)',
              color: '#fff',
              border: 'none',
              background: 'radial-gradient(circle at 90% 10%, rgba(255,255,255,.2), transparent 28%), linear-gradient(135deg, #750021 0%, #b70a38 58%, #e22d59 100%)',
              boxShadow: '0 24px 60px rgba(158,0,42,.2)',
            }}
          >
            <span style={{ alignSelf: 'start', borderRadius: 999, padding: '.4rem .75rem', color: '#fff', background: 'rgba(255,255,255,.15)', fontSize: '.8rem', fontWeight: 800 }}>
              ● Sistema online
            </span>
            <h1 style={{ margin: '.25rem 0 0', fontSize: 'clamp(2rem, 5vw, 3.5rem)', lineHeight: 1.04, letterSpacing: '-.045em' }}>
              Bem-vindo ao TreinoExpresso
            </h1>
            <p style={{ maxWidth: 650, margin: 0, color: 'rgba(255,255,255,.86)', fontSize: 'clamp(1rem, 2vw, 1.12rem)', lineHeight: 1.65 }}>
              Acesse treinamentos, agenda e ferramentas de apoio em um só lugar.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '.7rem', marginTop: '.5rem' }}>
              <Link href="/login" className="btn-primary" style={{ background: '#fff', color: '#a9002e', boxShadow: 'none', minHeight: 50 }}>
                Entrar agora <span aria-hidden="true">➜</span>
              </Link>
              <button
                onClick={handleAccessArea}
                disabled={checkingAuth}
                style={{ minHeight: 50, padding: '.75rem 1rem', border: '1px solid rgba(255,255,255,.55)', borderRadius: 999, color: '#fff', background: 'rgba(255,255,255,.12)', fontWeight: 800, cursor: checkingAuth ? 'wait' : 'pointer' }}
              >
                {checkingAuth ? 'Verificando acesso…' : 'Acessar minha área'}
              </button>
            </div>
          </div>

          <Link
            href="/simuladores"
            className="card"
            style={{ minHeight: 260, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.25rem', padding: 'clamp(1.35rem, 4vw, 2rem)', textDecoration: 'none', borderTop: '4px solid #34259b' }}
          >
            <div style={{ display: 'grid', gap: '.7rem' }}>
              <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', width: 54, height: 54, borderRadius: 17, background: '#f0efff', fontSize: '1.7rem' }}>🧮</span>
              <h2 className="h2" style={{ fontSize: '1.35rem' }}>Simuladores</h2>
              <p className="p-muted" style={{ margin: 0 }}>Acesse a área externa de demonstração da abertura de conta e do consignado INSS.</p>
            </div>
            <span style={{ color: '#34259b', fontWeight: 850 }}>Abrir simuladores <span aria-hidden="true">↗</span></span>
          </Link>
        </div>

        <div className="card-soft" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.7rem', flexWrap: 'wrap', padding: '1rem 1.25rem', textAlign: 'center', border: '1px solid #e4e7ec' }}>
          <span aria-hidden="true" style={{ fontSize: '1.25rem' }}>🔒</span>
          <strong>Todos os dados são protegidos.</strong>
        </div>
      </section>
    </main>
  );
}
