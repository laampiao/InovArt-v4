"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/safe-link";
import { createClient } from "@/lib/supabase";
import { ArtistAccountForm } from "@/components/artist-account-form";

export default function ConfirmArtistAccountPage() {
  const started = useRef(false);
  const [message, setMessage] = useState("");
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const url = new URL(location.href);
    const code = url.searchParams.get("code");
    const token = url.searchParams.get("token_hash");
    const type = url.searchParams.get("type");
    const recovery = type === "recovery" || url.searchParams.get("fluxo") === "senha";
    history.replaceState(null, "", "/conta/confirmar");
    async function validate() {
      try {
        const auth = createClient().auth;
        const result = token && (type === "email" || type === "signup" || type === "recovery")
          ? await auth.verifyOtp({ token_hash: token, type })
          : code ? await auth.exchangeCodeForSession(code) : null;
        if (!result || result.error) {
          setMessage("Este link expirou ou já foi usado. Solicite um novo link na página de conta.");
          return;
        }
        if (recovery) setRecovering(true);
        else location.replace("/painel-artista");
      } catch {
        setMessage("Não foi possível conectar ao serviço de autenticação. Abra o link novamente para tentar.");
      }
    }
    void validate();
  }, []);
  if (recovering) return <main id="conteudo" className="section site-shell">
    <h1>Definir nova senha</h1>
    <ArtistAccountForm change recovery />
  </main>;
  return <main id="conteudo" className="section site-shell">
    <h1>Verificação da conta</h1>
    {message ? <><p role="alert">{message}</p><Link className="button" href="/conta">Voltar à conta</Link></>
      : <p role="status">Validando o link de acesso…</p>}
  </main>;
}
