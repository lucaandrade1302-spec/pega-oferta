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
function limparTravasObsoletasDoPerfil() {
  // O volume persistente pode trazer Singleton* de um container anterior (por exemplo,
  // após uma migração de região). Nunca removemos as travas se houver Chrome local
  // usando este mesmo perfil.
  if (process.platform === "linux" && fs.existsSync("/proc")) {
    const processos = fs.readdirSync("/proc", { withFileTypes: true });
    for (const entrada of processos) {
      if (!entrada.isDirectory() || !/^\d+$/.test(entrada.name) || Number(entrada.name) === process.pid) continue;
      try {
        const linha = fs.readFileSync(path.join("/proc", entrada.name, "cmdline"), "utf8");
        if (linha.includes(`--user-data-dir=${PROFILE}`)) {
          throw new Error("O perfil do Mercado Livre ainda está sendo usado por outro processo Chromium. Feche esse navegador antes de tentar novamente.");
        }
      } catch (erro) {
        if (erro instanceof Error && erro.message.includes("ainda está sendo usado")) throw erro;
        // Processos podem terminar durante a leitura de /proc.
      }
    }
  }

  for (const nome of ["SingletonLock", "SingletonCookie", "SingletonSocket"]) {
    try {
      fs.rmSync(path.join(PROFILE, nome), { force: true });
    } catch {
      throw new Error("Não foi possível limpar uma trava antiga do navegador. A sessão foi preservada.");
    }
  }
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
    limparTravasObsoletasDoPerfil();
    const executavel = process.env.CHROME_BIN?.trim() || process.env.CHROMIUM_PATH?.trim() || localizarNavegador(process.env.PEGA_ML_BROWSER);
    ctx = await chromium.launchPersistentContext(PROFILE, {
      executablePath: executavel,
      headless: false,
      chromiumSandbox: true,
      args: ["--disable-dev-shm-usage"],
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

export function loginMLPainelAtivo() {
  return Boolean(state.pegaMLPainelContext);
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
