"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase";
import { adminRequest } from "@/lib/api-client";
import { contactLink } from "@/supabase/functions/_shared/contact-channels";

type Message = { id: string; name: string; email: string; subject: string; message: string; status: string; created_at: string };
const labels: Record<string, string> = { new: "Nova", read: "Lida", replied: "Respondida", resolved: "Resolvida", archived: "Arquivada" };

export function AdminMessages() {
  const [rows, setRows] = useState<Message[]>([]);
  const [state, setState] = useState("Consultando mensagens…");
  const [error, setError] = useState("");
  const [archive, setArchive] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const load = useCallback(async () => {
    const query = createClient().from("contact_messages").select("id,name,email,subject,message,status,created_at").order("created_at", { ascending: false }).limit(100);
    const { data, error } = await (archive ? query.eq("status", "archived") : query.neq("status", "archived"));
    if (error) { setRows([]); setState(""); setError("Não foi possível consultar a caixa de entrada."); return; }
    setError(""); setRows(data ?? []); setState(data?.length ? `${data.length} mensagens.` : "Nenhuma mensagem nesta caixa.");
  }, [archive]);
  useEffect(() => { const timeout = setTimeout(() => void load(), 0); return () => clearTimeout(timeout); }, [load]);
  async function update(id: string, status: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await adminRequest("message_status", { id, status }); await load(); setState("Estado atualizado."); }
    catch (error) { setError(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <>
    <div className="actions"><button className="button" aria-pressed={!archive} onClick={() => setArchive(false)}>Caixa de entrada</button><button className="button" aria-pressed={archive} onClick={() => setArchive(true)}>Arquivadas</button></div>
    {error && <p role="alert">{error}</p>}<p role="status">{busy ? "Atualizando…" : state}</p>
    <div className="admin-list">{rows.map((message) => {
      const href = contactLink("email", message.email);
      return <article key={message.id} className="window form-padding"><span className="chip">{labels[message.status]}</span>
        <h2>{message.subject}</h2><p className="muted">{message.name} · {message.email} · {new Date(message.created_at).toLocaleDateString("pt-BR")}</p>
        <p className="preserve-lines">{message.message}</p>
        <div className="actions">
          {href && <a className="button" href={`${href}?subject=${encodeURIComponent("Re: " + message.subject)}`}>Responder por e-mail</a>}
          {!archive && <><button disabled={busy} className="button" onClick={() => void update(message.id, "read")}>Marcar como lida</button>
          <button disabled={busy} className="button" onClick={() => void update(message.id, "replied")}>Marcar como respondida</button></>}
          <button disabled={busy} className="button" onClick={() => void update(message.id, archive ? "read" : "archived")}>{archive ? "Restaurar" : "Arquivar"}</button>
        </div>
      </article>;
    })}</div>
  </>;
}
