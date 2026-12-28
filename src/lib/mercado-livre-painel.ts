import fs from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { localizarNavegador } from "./navegador-local";

const LOGIN_URL = "https://www.mercadolivre.com.br/afiliados/linkbuilder";
const PROFILE = path.resolve(process.env.PEGA_DADOS_DIR?.trim() || path.join(process.cwd(), "dados"), "mercado-livre");
const ALLOWED = ["mercadolivre.com.br", "mercadolibre.com", "mercadopago.com.br", "mercadopago.com", "mlstatic.com"];
const state = globalThis as typeof globalThis & { pegaMLPainelContext?: BrowserContext; pegaMLPainelPage?: Page };

function hostPermitido(host: string) {
  const h = host.toLowerCase();
  return ALLOWED.some((domain) => h === domain || h.endsWith("." + domain));
}
async function fecharContexto() {
  const ctx = state.pegaMLPainelContext;
  delete state.pegaMLPainelContext;
  delete state.pegaMLPainelPage;
  if (ctx) await ctx.close().catch(() => {});
}
async function obterPagina() {
  let ctx = state.pegaMLPainelContext;
  if (!ctx) {
    // Fecha o contexto usado pelo extrator antes de abrir o mesmo perfil persistente.
    const compartilhado = globalThis as typeof globalThis & {
      pegaMercadoLivre?: BrowserContext;
      pegaMercadoLivrePagina?: Page;
      pegaMercadoLivreFila?: Promise<unknown>;
    };
    await compartilhado.pegaMercadoLivreFila?.catch(() => {});
    await compartilhado.pegaMercadoLivre?.close().catch(() => {});
    delete compartilhado.pegaMercadoLivre;
    delete compartilhado.pegaMercadoLivrePagina;
    fs.mkdirSync(PROFILE, { recursive: true });
    const executavel = process.env.CHROME_BIN?.trim() || process.env.CHROMIUM_PATH?.trim() || localizarNavegador(process.env.PEGA_ML_BROWSER);
    ctx = await chromium.launchPersistentContext(PROFILE, {
      executablePath: executavel,
      headless: true,
      chromiumSandbox: false,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
      timeout: 30000,
      viewport: { width: 1280, height: 800 },
      locale: "pt-BR",
    });
    state.pegaMLPainelContext = ctx;
    ctx.setDefaultTimeout(10000);
    await ctx.route("**/*", async (route) => {
      try {
        const u = new URL(route.request().url());
        if (u.protocol !== "https:" || !hostPermitido(u.hostname)) return route.abort();
        return route.continue();
      } catch {
        return route.abort();
      }
    });
    ctx.on("close", () => {
      if (state.pegaMLPainelContext === ctx) {
        delete state.pegaMLPainelContext;
        delete state.pegaMLPainelPage;
      }
    });
  }
  let page = state.pegaMLPainelPage;
  if (!page || page.isClosed()) {
    page = ctx.pages()[0] || await ctx.newPage();
    state.pegaMLPainelPage = page;
  }
  return page;
}

export async function iniciarLoginMLPainel() {
  const page = await obterPagina();
  const atual = new URL(page.url() || "about:blank");
  if (atual.protocol === "about:") await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  else if (!hostPermitido(atual.hostname)) await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  return { iniciado: true };
}
export async function screenshotMLPainel() {
  const page = await obterPagina();
  if (page.url() === "about:blank") await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  const imagem = await page.screenshot({ type: "jpeg", quality: 65, scale: "css" });
  return { imagem: imagem.toString("base64"), url: page.url(), titulo: await page.title().catch(() => "Mercado Livre") };
}
export async function acaoMLPainel(acao: unknown) {
  if (!acao || typeof acao !== "object") throw new Error("Ação inválida.");
  const a = acao as Record<string, unknown>;
  const page = await obterPagina();
  if (a.tipo === "click") {
    const x = Number(a.x), y = Number(a.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 1280 || y > 800) throw new Error("Clique fora da área permitida.");
    await page.mouse.click(x, y);
  } else if (a.tipo === "type") {
    const texto = typeof a.texto === "string" ? a.texto : "";
    if (!texto || texto.length > 500) throw new Error("Texto inválido ou muito longo.");
    await page.keyboard.type(texto, { delay: 25 });
  } else if (a.tipo === "key") {
    const tecla = String(a.tecla || "");
    const permitidas = new Set(["Enter", "Tab", "Escape", "Backspace", "Delete", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", " "]);
    if (!permitidas.has(tecla)) throw new Error("Tecla não permitida.");
    await page.keyboard.press(tecla);
  } else if (a.tipo === "scroll") {
    const delta = Math.max(-600, Math.min(600, Number(a.delta) || 0));
    await page.mouse.wheel(0, delta);
  } else {
    throw new Error("Ação não reconhecida.");
  }
  return { ok: true };
}
export async function encerrarLoginMLPainel() {
  await fecharContexto();
  return { encerrado: true, perfilPersistido: fs.existsSync(path.join(PROFILE, "Local State")) };
}
