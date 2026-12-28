import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { acaoMLPainel, encerrarLoginMLPainel, iniciarLoginMLPainel, screenshotMLPainel } from "@/lib/mercado-livre-painel";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const limites = new Map<string, { n: number; inicio: number }>();
async function autorizado() {
  const user = await usuarioAtual();
  if (!user) return null;
  const agora = Date.now();
  const item = limites.get(user.id);
  if (!item || agora - item.inicio > 60000) limites.set(user.id, { n: 1, inicio: agora });
  else if (++item.n > 90) return null;
  if (limites.size > 1000) limites.clear();
  return user;
}
function erro(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status, headers: { "Cache-Control": "no-store" } });
}
export async function GET() {
  if (!(await autorizado())) return erro("Sessão inválida ou limite de uso atingido. Entre novamente no painel.", 401);
  try {
    return NextResponse.json(await screenshotMLPainel(), { headers: { "Cache-Control": "no-store, private" } });
  } catch {
    return erro("Não foi possível capturar a tela do Mercado Livre. Tente iniciar o navegador novamente.", 502);
  }
}
export async function POST(req: Request) {
  if (!(await autorizado())) return erro("Sessão inválida ou limite de uso atingido. Entre novamente no painel.", 401);
  try {
    const tamanho = Number(req.headers.get("content-length") || 0);
    if (tamanho > 8192) return erro("Requisição muito grande.", 413);
    const bruto = await req.text();
    if (bruto.length > 8192) return erro("Requisição muito grande.", 413);
    const body = JSON.parse(bruto) as { acao?: string; tipo?: string; x?: number; y?: number; texto?: string; tecla?: string; delta?: number };
    if (body.acao === "iniciar") return NextResponse.json(await iniciarLoginMLPainel());
    if (body.acao === "encerrar") return NextResponse.json(await encerrarLoginMLPainel());
    return NextResponse.json(await acaoMLPainel(body));
  } catch (e) {
    return erro(e instanceof Error ? e.message : "Não foi possível executar a ação.");
  }
}
