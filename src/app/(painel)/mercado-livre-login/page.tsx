"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { PageHeader } from "@/components/ui/page-header";

type Tela = { imagem: string; url: string; titulo: string };
export default function MercadoLivreLoginPage() {
  const [tela, setTela] = useState<Tela | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [mensagem, setMensagem] = useState("Inicie o navegador para entrar na sua conta do Mercado Livre.");
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const area = useRef<HTMLImageElement>(null);
  const atualizar = useCallback(async () => {
    try {
      const r = await fetch("/api/afiliados/mercadolivre/navegador", { cache: "no-store" });
      if (!r.ok) return;
      setTela(await r.json());
    } catch { /* conexão momentânea */ }
  }, []);
  useEffect(() => {
    if (!carregando) return;
    void atualizar();
    const id = window.setInterval(() => void atualizar(), 1200);
    return () => window.clearInterval(id);
  }, [carregando, atualizar]);
  async function enviar(dados: Record<string, unknown>) {
    setOcupado(true);
    try {
      const r = await fetch("/api/afiliados/mercadolivre/navegador", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro || "Não foi possível executar.");
      if (dados.acao === "iniciar") { setCarregando(true); setMensagem("Navegador aberto dentro do painel. Faça login normalmente."); }
      if (dados.acao === "encerrar") { setCarregando(false); setTela(null); setMensagem(d.perfilPersistido ? "Login finalizado. A sessão foi gravada no armazenamento persistente." : "Navegador encerrado. Confirme se o login foi concluído."); }
      await atualizar();
    } catch (e) { setMensagem(e instanceof Error ? e.message : "Erro de comunicação."); }
    finally { setOcupado(false); }
  }
  function clicar(e: MouseEvent<HTMLImageElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (1280 / rect.width);
    const y = (e.clientY - rect.top) * (800 / rect.height);
    void enviar({ tipo: "click", x, y });
  }
  function digitar(e: FormEvent) { e.preventDefault(); if (texto) { void enviar({ tipo: "type", texto }); setTexto(""); } }
  return (
    <div className="space-y-5">
      <PageHeader sobrelinha="Contas de afiliado" titulo="Login do Mercado Livre" subtitulo="Entre na sua conta em uma janela segura, exibida diretamente aqui no painel." />
      <section className="rounded-[18px] border border-linha bg-superficie p-4 shadow-[var(--sombra-card)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-display text-base font-bold text-tinta">Navegador integrado</h2><p className="mt-1 text-sm text-tinta-3">{mensagem}</p></div>
          <div className="flex flex-wrap gap-2">
            {!carregando ? <button type="button" disabled={ocupado} onClick={() => void enviar({ acao: "iniciar" })} className="btn-primario disabled:opacity-50">{ocupado ? "Abrindo..." : "Abrir login do Mercado Livre"}</button> : <button type="button" disabled={ocupado} onClick={() => void enviar({ acao: "encerrar" })} className="btn-secundario disabled:opacity-50">Concluir e salvar sessão</button>}
          </div>
        </div>
        {carregando && <div className="mt-4 space-y-3">
          <div className="overflow-hidden rounded-xl border border-linha bg-white">
            {tela ? <img ref={area} src={`data:image/jpeg;base64,${tela.imagem}`} alt="Janela de login do Mercado Livre" onClick={clicar} className="block h-auto w-full cursor-crosshair" /> : <div className="grid min-h-72 place-items-center text-sm text-tinta-3">Carregando navegador...</div>}
          </div>
          <p className="text-xs text-tinta-3">Clique na tela para interagir. Digite no campo abaixo para preencher senhas e códigos. A imagem é atualizada automaticamente.</p>
          <form onSubmit={digitar} className="flex gap-2">
            <input value={texto} onChange={e => setTexto(e.target.value)} maxLength={500} autoComplete="off" placeholder="Digite texto ou código de verificação" className="min-w-0 flex-1 rounded-[12px] border border-linha bg-fundo px-3 py-2.5 text-sm text-tinta" />
            <button className="btn-secundario" type="submit" disabled={!texto || ocupado}>Enviar</button>
            <button className="btn-secundario" type="button" onClick={() => void enviar({ tipo: "key", tecla: "Enter" })}>Enter</button>
          </form>
          <div className="flex flex-wrap gap-2">
            {["Tab","Escape","Backspace","ArrowUp","ArrowDown"].map(k => <button key={k} type="button" className="btn-secundario text-xs" onClick={() => void enviar({ tipo: "key", tecla: k })}>{k}</button>)}
            <button type="button" className="btn-secundario text-xs" onClick={() => void enviar({ tipo: "scroll", delta: 500 })}>Rolar para baixo</button>
            <button type="button" className="btn-secundario text-xs" onClick={() => void enviar({ tipo: "scroll", delta: -500 })}>Rolar para cima</button>
          </div>
          <p className="break-all text-[11px] text-tinta-3">Página atual: {tela?.url || "abrindo..."}</p>
        </div>}
      </section>
      <div className="rounded-[14px] border border-linha bg-fundo p-4 text-xs leading-relaxed text-tinta-3">
        <strong className="text-tinta">Proteção:</strong> a tela e os comandos passam pelas rotas privadas do painel, exigem sua sessão e não publicam uma porta de controle do Chrome. Use somente a página oficial do Mercado Livre. Ao terminar, clique em “Concluir e salvar sessão” para liberar o perfil para o coletor.
      </div>
    </div>
  );
}
