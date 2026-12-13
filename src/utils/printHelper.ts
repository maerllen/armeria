import { getRawDeviceInfo } from './deviceDetection';

export function sanitizeDocumentName(rawName: string): string {
  return String(rawName ?? '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*/g, ' - ')
    .replace(/^[-\s.]+|[-\s.]+$/g, '')
    .trim();
}

export function escapeHtmlText(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildStandardDocumentTitle(
  documentTypeWithModule: string,
  identification?: string | number | null,
  signerName?: string | null
): string {
  const parts = [documentTypeWithModule, identification, signerName]
    .map(part => sanitizeDocumentName(String(part ?? '')))
    .filter(Boolean);

  return parts.join(' - ') || 'Documento - Sistema Armaria PCMG';
}

export function buildStandardDocumentFilename(
  documentTypeWithModule: string,
  identification?: string | number | null,
  signerName?: string | null,
  extension: string = 'pdf'
): string {
  const cleanExt = extension.replace(/^\.+/, '').trim() || 'pdf';
  const baseTitle = buildStandardDocumentTitle(documentTypeWithModule, identification, signerName);
  return `${baseTitle}.${cleanExt}`;
}

const PRINT_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 caracteres sem ambiguidade (sem 0/O/1/I/L)
const PRINT_CODE_STORAGE_SEQ_KEY = 'armaria_print_code_monotonic_v1';
const MASK_45 = (1n << 45n) - 1n;

let lastMonotonicCounter = 0n;
const issuedPrintCodesInSession = new Set<string>();
let globalPrintHookInitialized = false;
let activeWindowPrintCode: string | null = null;
let directPrintPreviousTitle: string | null = null;
let isDocumentPrintInProgress = false;

export function isMobileOrTouchPrintContext(): boolean {
  if (typeof window === 'undefined') return false;
  const info = getRawDeviceInfo();
  return info.isMobile || info.isIOS || info.isAndroid || info.isTablet;
}

function temporarilySetDesktopViewport(targetWidthPx: number): () => void {
  if (typeof document === 'undefined' || !document.head) {
    return () => {};
  }
  let viewportMeta = document.querySelector('meta[name="viewport"]') as HTMLMetaElement | null;
  let createdMeta = false;
  const originalContent = viewportMeta ? viewportMeta.getAttribute('content') : null;

  if (!viewportMeta) {
    viewportMeta = document.createElement('meta');
    viewportMeta.name = 'viewport';
    document.head.appendChild(viewportMeta);
    createdMeta = true;
  }

  viewportMeta.setAttribute('content', `width=${targetWidthPx}, initial-scale=1.0`);

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    try {
      if (createdMeta) {
        viewportMeta?.remove();
      } else if (viewportMeta) {
        if (originalContent !== null) {
          viewportMeta.setAttribute('content', originalContent);
        } else {
          viewportMeta.removeAttribute('content');
        }
      }
    } catch {
      // ignore viewport restore errors
    }
  };
}

function attachPrintLifecycleCleanup(
  onCleanup: () => void,
  options?: { iframeWindow?: Window | null; fallbackMs?: number; mobileDialogMode?: boolean }
): () => void {
  const fallbackMs = options?.fallbackMs ?? 60000;
  const mobileDialogMode = options?.mobileDialogMode ?? false;
  const startedAt = Date.now();
  let sawHidden = false;
  let sawPrintMedia = false;
  let done = false;

  const detachListeners: Array<() => void> = [];

  const runCleanup = () => {
    if (done) return;
    done = true;
    detachListeners.forEach(fn => {
      try {
        fn();
      } catch {
        // ignore listener detach errors
      }
    });
    onCleanup();
  };

  if (options?.iframeWindow) {
    const win = options.iframeWindow;
    win.addEventListener('afterprint', runCleanup, { once: true });
    detachListeners.push(() => win.removeEventListener('afterprint', runCleanup));
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('afterprint', runCleanup, { once: true });
    detachListeners.push(() => window.removeEventListener('afterprint', runCleanup));

    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('print');
      const handleMediaChange = (ev: MediaQueryListEvent) => {
        if (ev.matches) {
          sawPrintMedia = true;
        } else if (sawPrintMedia) {
          setTimeout(runCleanup, 120);
        }
      };
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleMediaChange);
        detachListeners.push(() => mql.removeEventListener('change', handleMediaChange));
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(handleMediaChange);
        detachListeners.push(() => mql.removeListener(handleMediaChange));
      }
    }

    if (mobileDialogMode && typeof document !== 'undefined') {
      const handleVisibility = () => {
        if (document.visibilityState === 'hidden') {
          sawHidden = true;
        } else if (sawHidden && document.visibilityState === 'visible') {
          setTimeout(runCleanup, 250);
        }
      };
      document.addEventListener('visibilitychange', handleVisibility);
      detachListeners.push(() => document.removeEventListener('visibilitychange', handleVisibility));

      const handleReturnInteraction = () => {
        if (Date.now() - startedAt >= 800) {
          setTimeout(runCleanup, 150);
        }
      };
      window.addEventListener('pointerdown', handleReturnInteraction, { passive: true });
      window.addEventListener('touchstart', handleReturnInteraction, { passive: true });
      detachListeners.push(() => {
        window.removeEventListener('pointerdown', handleReturnInteraction);
        window.removeEventListener('touchstart', handleReturnInteraction);
      });
    }
  }

  const timerId = setTimeout(runCleanup, fallbackMs);
  detachListeners.push(() => clearTimeout(timerId));

  return runCleanup;
}

function stripCssComments(css: string): string {
  let out = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    const next = css[i + 1];
    if (!inSingle && !inDouble && ch === '/' && next === '*') {
      i += 2;
      while (i < css.length && !(css[i] === '*' && css[i + 1] === '/')) {
        i++;
      }
      i++; // skip '/'
      continue;
    }
    if (ch === '\\' && (inSingle || inDouble)) {
      out += ch + (next ?? '');
      i++;
      continue;
    }
    if (!inDouble && ch === "'") inSingle = !inSingle;
    else if (!inSingle && ch === '"') inDouble = !inDouble;
    out += ch;
  }
  return out;
}

function rewriteRootSelectors(selectorList: string): string {
  // Rewrite standalone html/body/:root type selectors without touching attribute selectors or strings
  let out = '';
  let segment = '';
  let bracketDepth = 0;
  let inSingle = false;
  let inDouble = false;

  const flushSegment = () => {
    if (!segment) return;
    out += segment
      .replace(/(^|[\s,>+~(])html(?=$|[\s,>+~.#[:)])/gi, '$1.armaria-print-html')
      .replace(/(^|[\s,>+~(])body(?=$|[\s,>+~.#[:)])/gi, '$1.armaria-print-body')
      .replace(/:root(?=$|[\s,>+~.#[:)])/gi, ':host');
    segment = '';
  };

  for (let i = 0; i < selectorList.length; i++) {
    const ch = selectorList[i];
    if (ch === '\\' && (inSingle || inDouble)) {
      if (bracketDepth > 0 || inSingle || inDouble) {
        out += ch + (selectorList[i + 1] ?? '');
      } else {
        segment += ch + (selectorList[i + 1] ?? '');
      }
      i++;
      continue;
    }
    if (!inDouble && ch === "'") {
      if (!inSingle && bracketDepth === 0) flushSegment();
      inSingle = !inSingle;
      out += ch;
      continue;
    }
    if (!inSingle && ch === '"') {
      if (!inDouble && bracketDepth === 0) flushSegment();
      inDouble = !inDouble;
      out += ch;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '[') {
        if (bracketDepth === 0) flushSegment();
        bracketDepth++;
        out += ch;
        continue;
      }
      if (ch === ']' && bracketDepth > 0) {
        bracketDepth--;
        out += ch;
        continue;
      }
    }
    if (bracketDepth > 0 || inSingle || inDouble) {
      out += ch;
    } else {
      segment += ch;
    }
  }
  flushSegment();
  return out;
}

function extractAndScopeDocumentCss(rawCss: string): {
  pageRules: string[];
  fontFaceRules: string[];
  scopedCss: string;
} {
  const clean = stripCssComments(rawCss);
  const pageRules: string[] = [];
  const fontFaceRules: string[] = [];
  const scopedParts: string[] = [];

  let i = 0;
  const len = clean.length;

  while (i < len) {
    while (i < len && /\s/.test(clean[i])) i++;
    if (i >= len) break;

    let prelude = '';
    let inSingle = false;
    let inDouble = false;

    while (i < len) {
      const ch = clean[i];
      if (ch === '\\' && (inSingle || inDouble)) {
        prelude += ch + (clean[i + 1] ?? '');
        i += 2;
        continue;
      }
      if (!inDouble && ch === "'") inSingle = !inSingle;
      else if (!inSingle && ch === '"') inDouble = !inDouble;
      if (!inSingle && !inDouble && (ch === '{' || ch === ';')) {
        break;
      }
      prelude += ch;
      i++;
    }

    const trimmedPrelude = prelude.trim();
    if (i >= len) break;

    if (clean[i] === ';') {
      i++;
      if (trimmedPrelude) {
        scopedParts.push(`${trimmedPrelude};`);
      }
      continue;
    }

    // Consume balanced { ... } block
    i++; // skip '{'
    let depth = 1;
    let blockBody = '';
    inSingle = false;
    inDouble = false;

    while (i < len && depth > 0) {
      const ch = clean[i];
      if (ch === '\\' && (inSingle || inDouble)) {
        blockBody += ch + (clean[i + 1] ?? '');
        i += 2;
        continue;
      }
      if (!inDouble && ch === "'") inSingle = !inSingle;
      else if (!inSingle && ch === '"') inDouble = !inDouble;
      if (!inSingle && !inDouble) {
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }
      }
      blockBody += ch;
      i++;
    }

    if (!trimmedPrelude) continue;

    if (/^@page\b/i.test(trimmedPrelude)) {
      pageRules.push(`${trimmedPrelude} { ${blockBody} }`);
    } else if (/^@font-face\b/i.test(trimmedPrelude)) {
      const rule = `${trimmedPrelude} { ${blockBody} }`;
      fontFaceRules.push(rule);
      scopedParts.push(rule);
    } else if (/^@(-webkit-)?keyframes\b/i.test(trimmedPrelude)) {
      scopedParts.push(`${trimmedPrelude} { ${blockBody} }`);
    } else if (/^@(media|supports|layer|container)\b/i.test(trimmedPrelude)) {
      const nested = extractAndScopeDocumentCss(blockBody);
      pageRules.push(...nested.pageRules);
      fontFaceRules.push(...nested.fontFaceRules);
      if (nested.scopedCss.trim()) {
        scopedParts.push(`${trimmedPrelude} { ${nested.scopedCss} }`);
      }
    } else {
      const rewritten = rewriteRootSelectors(trimmedPrelude);
      scopedParts.push(`${rewritten} { ${blockBody} }`);
    }
  }

  return {
    pageRules,
    fontFaceRules,
    scopedCss: scopedParts.join('\n')
  };
}

function injectDesktopPrintNormalizationIntoHtml(htmlContent: string): string {
  const hasPageRule = /@page\b/i.test(htmlContent);
  const normStyle = `<style data-armaria-desktop-print-norm="true">${
    hasPageRule ? '' : '@page { size: A4 portrait; margin: 10mm; }'
  }
    html, body {
      -webkit-text-size-adjust: 100% !important;
      text-size-adjust: 100% !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      -webkit-text-size-adjust: 100% !important;
      text-size-adjust: 100% !important;
    }
  </style>`;
  if (/<\/head>/i.test(htmlContent)) {
    return htmlContent.replace(/<\/head>/i, `${normStyle}</head>`);
  }
  return `${normStyle}${htmlContent}`;
}

export function appendPrintCodeToTitle(baseTitle: string, printCode: string): string {
  const cleanBase = sanitizeDocumentName(baseTitle) || 'Documento - Sistema Armaria PCMG';
  const cleanCode = sanitizeDocumentName(printCode);
  if (!cleanCode) return cleanBase;
  if (cleanBase.includes(cleanCode)) return cleanBase;
  return sanitizeDocumentName(`${cleanBase} - ${cleanCode}`);
}

function readPersistedCounter(): bigint {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(PRINT_CODE_STORAGE_SEQ_KEY);
      if (raw && /^\d+$/.test(raw)) {
        return BigInt(raw);
      }
    }
  } catch {
    // Ignorar falha de acesso ao localStorage em modo privado/restrito
  }
  return 0n;
}

function writePersistedCounter(value: bigint): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PRINT_CODE_STORAGE_SEQ_KEY, value.toString());
    }
  } catch {
    // Ignorar falha de gravação no localStorage
  }
}

/**
 * Permutação bijetiva em 45 bits (cada etapa é invertível mod 2^45):
 * garante que contadores monotônicos distintos NUNCA colidam e tenham aparência totalmente aleatória.
 */
function scramble45Bijective(value: bigint): bigint {
  let x = value & MASK_45;
  x = ((x ^ (x >> 22n)) * 0x1b873593d75n) & MASK_45; // multiplicador ímpar -> bijeção estrita mod 2^45
  x = ((x ^ (x >> 21n)) * 0x165667b19e3n) & MASK_45; // multiplicador ímpar -> bijeção estrita mod 2^45
  x = (x ^ (x >> 22n)) & MASK_45;
  return x;
}

function encodeBase32Fixed(value: bigint, length: number): string {
  let remaining = value;
  const chars = new Array<string>(length);
  for (let i = length - 1; i >= 0; i--) {
    chars[i] = PRINT_CODE_ALPHABET[Number(remaining & 31n)];
    remaining >>= 5n;
  }
  return chars.join('');
}

function generateCryptoBase32(length: number): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += PRINT_CODE_ALPHABET[bytes[i] & 31];
  }
  return out;
}

/**
 * Gera um código aleatório único e irrepetível para documentos impressos.
 * Combina 45 bits de contador monotônico persistido (permutado bijetivamente) + 35 bits de CSPRNG
 * (80 bits totais em 16 caracteres Base32 sem ambiguidade visual): DOC-XXXX-XXXX-XXXX-XXXX.
 */
export function generateUniquePrintCode(): string {
  for (let attempt = 0; attempt < 8; attempt++) {
    const persisted = readPersistedCounter();
    const base = lastMonotonicCounter > persisted ? lastMonotonicCounter : persisted;
    const nowMs = BigInt(Date.now());
    const nextCounter = nowMs > base ? nowMs : base + 1n;
    lastMonotonicCounter = nextCounter;
    writePersistedCounter(nextCounter);

    const uniquePart = encodeBase32Fixed(scramble45Bijective(nextCounter), 9); // 9 chars bijetivos (nunca repete)
    const randomPart = generateCryptoBase32(7); // 7 chars CSPRNG (34,3 bilhões de combinações por ms)

    // Intercala os caracteres para distribuição visual totalmente aleatória
    const merged: string[] = [];
    for (let i = 0; i < 9; i++) {
      merged.push(uniquePart[i]);
      if (i < randomPart.length) {
        merged.push(randomPart[i]);
      }
    }

    const raw = merged.join(''); // 16 caracteres
    const formatted = `DOC-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
    if (!issuedPrintCodesInSession.has(formatted)) {
      issuedPrintCodesInSession.add(formatted);
      return formatted;
    }
  }

  // Fallback extremo (nunca esperado)
  const fallback = generateCryptoBase32(16);
  const formatted = `DOC-${fallback.slice(0, 4)}-${fallback.slice(4, 8)}-${fallback.slice(8, 12)}-${fallback.slice(12, 16)}`;
  issuedPrintCodesInSession.add(formatted);
  return formatted;
}

function formatPrintIssuedAtBr(): string {
  try {
    return new Date().toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return new Date().toLocaleString('pt-BR');
  }
}

const WINDOW_PRINT_STAMP_ID = 'armaria-window-print-stamp';
const WINDOW_PRINT_STYLE_ID = 'armaria-window-print-stamp-style';

function removeWindowPrintCodeStamp(): void {
  activeWindowPrintCode = null;
  if (typeof document === 'undefined') return;
  const el = document.getElementById(WINDOW_PRINT_STAMP_ID);
  if (el) el.remove();
  const st = document.getElementById(WINDOW_PRINT_STYLE_ID);
  if (st) st.remove();
}

function attachWindowPrintCodeStamp(forcedCode?: string): string {
  const code = forcedCode || activeWindowPrintCode || generateUniquePrintCode();
  activeWindowPrintCode = code;

  if (typeof document === 'undefined' || !document.body) return code;

  let styleEl = document.getElementById(WINDOW_PRINT_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = WINDOW_PRINT_STYLE_ID;
    styleEl.textContent = `
      #${WINDOW_PRINT_STAMP_ID} {
        display: none !important;
      }
      @media print {
        body {
          padding-bottom: 24px !important;
        }
        #${WINDOW_PRINT_STAMP_ID} {
          display: flex !important;
          visibility: visible !important;
          position: fixed !important;
          bottom: 0 !important;
          left: 0 !important;
          right: 0 !important;
          z-index: 2147483647 !important;
          justify-content: space-between !important;
          align-items: center !important;
          gap: 12px !important;
          padding: 4px 10px !important;
          background: #ffffff !important;
          border-top: 1px solid #475569 !important;
          color: #0f172a !important;
          font-family: "Courier New", Courier, monospace !important;
          font-size: 8.5px !important;
          line-height: 1.25 !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        #${WINDOW_PRINT_STAMP_ID} .armaria-wp-code {
          font-weight: 900 !important;
          letter-spacing: 0.6px !important;
          color: #000000 !important;
        }
      }
    `;
    document.head.appendChild(styleEl);
  }

  let stampEl = document.getElementById(WINDOW_PRINT_STAMP_ID);
  if (!stampEl) {
    stampEl = document.createElement('div');
    stampEl.id = WINDOW_PRINT_STAMP_ID;
    document.body.appendChild(stampEl);
  }

  const issuedAt = formatPrintIssuedAtBr();
  stampEl.setAttribute('data-armaria-print-code', code);
  stampEl.innerHTML = `
    <span>CÓDIGO ÚNICO DO DOCUMENTO: <span class="armaria-wp-code">${escapeHtmlText(code)}</span></span>
    <span>Emissão: ${escapeHtmlText(issuedAt)} • Sistema ARMARIA PCMG</span>
  `;

  return code;
}

/**
 * Registra gancho global para que até mesmo impressões diretas (Ctrl+P) recebam código único irrepetível.
 */
export function initGlobalPrintCodeHook(): void {
  if (globalPrintHookInitialized || typeof window === 'undefined') return;
  globalPrintHookInitialized = true;

  window.addEventListener('beforeprint', () => {
    if (isDocumentPrintInProgress) return;
    if (!activeWindowPrintCode) {
      const code = attachWindowPrintCodeStamp();
      if (typeof document !== 'undefined') {
        directPrintPreviousTitle = document.title;
        document.title = appendPrintCodeToTitle(document.title || 'Documento - Sistema Armaria PCMG', code);
      }
    }
  });

  window.addEventListener('afterprint', () => {
    if (isDocumentPrintInProgress) return;
    setTimeout(() => {
      if (directPrintPreviousTitle !== null && typeof document !== 'undefined') {
        document.title = directPrintPreviousTitle;
        directPrintPreviousTitle = null;
      }
      removeWindowPrintCodeStamp();
    }, 150);
  });
}

if (typeof window !== 'undefined') {
  initGlobalPrintCodeHook();
}

export function injectUniquePrintCodeIntoHtml(htmlContent: string, printCode?: string): string {
  const code = printCode || generateUniquePrintCode();
  const issuedAt = formatPrintIssuedAtBr();

  if (typeof DOMParser === 'undefined') {
    const fallbackBanner = `<div data-armaria-print-code="${escapeHtmlText(code)}" style="margin-top:8px;padding:5px 10px;border:1px solid #475569;border-radius:4px;background:#f8fafc;color:#0f172a;font-family:'Courier New',Courier,monospace;font-size:9px;display:flex;justify-content:space-between;align-items:center;page-break-inside:avoid;"><span><strong>CÓDIGO ÚNICO DO DOCUMENTO:</strong> <strong style="letter-spacing:0.6px;color:#000;">${escapeHtmlText(code)}</strong></span><span>Emissão: ${escapeHtmlText(issuedAt)} • Sistema ARMARIA PCMG</span></div>`;
    if (/<\/body>/i.test(htmlContent)) {
      return htmlContent.replace(/<\/body>/i, `${fallbackBanner}</body>`);
    }
    return `${htmlContent}${fallbackBanner}`;
  }

  const doc = new DOMParser().parseFromString(htmlContent, 'text/html');
  if (!doc.body || doc.querySelector('[data-armaria-print-code]')) {
    return htmlContent;
  }
  if (doc.title) {
    doc.title = appendPrintCodeToTitle(doc.title, code);
  }

  const stampStyle = doc.createElement('style');
  stampStyle.setAttribute('data-armaria-print-code-style', 'true');
  stampStyle.textContent = `
    .armaria-doc-code-topbar {
      display: flex !important;
      justify-content: space-between !important;
      align-items: center !important;
      gap: 10px !important;
      padding: 2px 6px 4px 6px !important;
      margin: 0 0 6px 0 !important;
      border-bottom: 1px dashed #64748b !important;
      font-family: "Courier New", Courier, monospace !important;
      font-size: 8.5px !important;
      line-height: 1.25 !important;
      color: #0f172a !important;
      background: #ffffff !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .armaria-doc-code-topbar strong,
    .armaria-doc-code-footer strong,
    .armaria-doc-code-inline strong {
      font-weight: 900 !important;
      letter-spacing: 0.6px !important;
      color: #000000 !important;
    }
    .armaria-doc-code-footer {
      display: flex !important;
      justify-content: space-between !important;
      align-items: center !important;
      flex-wrap: wrap !important;
      gap: 8px !important;
      margin-top: 8px !important;
      padding: 5px 10px !important;
      border: 1px solid #475569 !important;
      border-radius: 4px !important;
      background: #f8fafc !important;
      color: #0f172a !important;
      font-family: "Courier New", Courier, monospace !important;
      font-size: 8.5px !important;
      line-height: 1.3 !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .armaria-doc-code-inline {
      margin-top: 3px !important;
      font-family: "Courier New", Courier, monospace !important;
      font-size: 8.5px !important;
      color: #0f172a !important;
      font-weight: 700 !important;
    }
  `;
  doc.head.appendChild(stampStyle);

  // 1. Micro-faixa superior com o código único visível logo no topo do documento
  const topBar = doc.createElement('div');
  topBar.className = 'armaria-doc-code-topbar';
  topBar.setAttribute('data-armaria-print-code', code);
  topBar.innerHTML = `
    <span>CÓDIGO ÚNICO DO DOCUMENTO: <strong>${escapeHtmlText(code)}</strong></span>
    <span>Emissão: ${escapeHtmlText(issuedAt)}</span>
  `;
  doc.body.insertBefore(topBar, doc.body.firstChild);

  // 2. Se o documento possuir múltiplos rodapés por página (ex.: Página 1 de 2 e Página 2 de 2),
  // inclui a referência do código em cada rodapé para rastreabilidade em todas as folhas.
  const existingFooters = Array.from(doc.querySelectorAll('.footer-note, .footer'));
  if (existingFooters.length > 1) {
    existingFooters.forEach(footerEl => {
      const inlineCode = doc.createElement('div');
      inlineCode.className = 'armaria-doc-code-inline';
      inlineCode.innerHTML = `Código Único do Documento: <strong>${escapeHtmlText(code)}</strong>`;
      footerEl.appendChild(inlineCode);
    });
  }

  // 3. Faixa institucional de validação no rodapé final do documento
  const footerBar = doc.createElement('div');
  footerBar.className = 'armaria-doc-code-footer';
  footerBar.setAttribute('data-armaria-print-code-footer', code);
  footerBar.innerHTML = `
    <span>CÓDIGO ÚNICO DE CONTROLE / IMPRESSÃO: <strong>${escapeHtmlText(code)}</strong></span>
    <span>Emissão: ${escapeHtmlText(issuedAt)} • Sistema ARMARIA PCMG</span>
  `;
  doc.body.appendChild(footerBar);

  return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}

const DESKTOP_WINDOW_PRINT_STYLE_ID = 'armaria-desktop-window-print-style';

export function printWithWindowTitle(
  docTitle: string,
  options?: { orientation?: 'portrait' | 'landscape' }
) {
  const uniquePrintCode = generateUniquePrintCode();
  const baseTitle =
    sanitizeDocumentName(docTitle) ||
    sanitizeDocumentName(typeof document !== 'undefined' ? document.title : '') ||
    'Documento - Sistema Armaria PCMG';
  const safeTitle = appendPrintCodeToTitle(baseTitle, uniquePrintCode);
  const previousTitle = typeof document !== 'undefined' ? document.title : '';
  const useMobileDesktopParity = isMobileOrTouchPrintContext();
  let restored = false;

  attachWindowPrintCodeStamp(uniquePrintCode);

  let restoreViewport = () => {};
  let desktopStyleEl: HTMLStyleElement | null = null;

  if (useMobileDesktopParity && typeof document !== 'undefined' && document.head) {
    const targetWidth = options?.orientation === 'landscape' ? 1280 : 1120;
    restoreViewport = temporarilySetDesktopViewport(targetWidth);
    document.documentElement.setAttribute('data-desktop-print', 'true');

    const prevStyle = document.getElementById(DESKTOP_WINDOW_PRINT_STYLE_ID);
    if (prevStyle) prevStyle.remove();

    desktopStyleEl = document.createElement('style');
    desktopStyleEl.id = DESKTOP_WINDOW_PRINT_STYLE_ID;
    desktopStyleEl.textContent = `
      @media print {
        html, body {
          -webkit-text-size-adjust: 100% !important;
          text-size-adjust: 100% !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          width: 100% !important;
          min-width: 0 !important;
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          background-image: none !important;
          overflow: visible !important;
        }
        * {
          -webkit-text-size-adjust: 100% !important;
          text-size-adjust: 100% !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        main {
          padding: 0 !important;
          margin: 0 !important;
          max-width: 100% !important;
          width: 100% !important;
          overflow: visible !important;
        }
        header, nav, aside, footer, .print\\:hidden {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(desktopStyleEl);
  }

  const restoreAll = () => {
    if (restored) return;
    restored = true;
    if (typeof document !== 'undefined') {
      document.title = previousTitle;
      document.documentElement.removeAttribute('data-desktop-print');
    }
    if (desktopStyleEl) {
      try {
        desktopStyleEl.remove();
      } catch {
        // ignore
      }
      desktopStyleEl = null;
    }
    restoreViewport();
    removeWindowPrintCodeStamp();
  };

  if (typeof document !== 'undefined' && safeTitle) {
    document.title = safeTitle;
  }

  if (typeof window !== 'undefined') {
    const triggerNativePrint = () => {
      attachPrintLifecycleCleanup(restoreAll, {
        fallbackMs: 60000,
        mobileDialogMode: useMobileDesktopParity
      });
      window.print();
    };

    if (useMobileDesktopParity) {
      // Allow mobile browser to recalculate desktop media queries (sm:, md:, lg:) before opening print dialog
      requestAnimationFrame(() => {
        setTimeout(triggerNativePrint, 160);
      });
    } else {
      triggerNativePrint();
    }
  }
}

function keepArmorerSignatureOnly(htmlContent: string): string {
  const document = new DOMParser().parseFromString(htmlContent, 'text/html');
  const title = (document.title || '').trim().toLowerCase();

  // Apply this layout change only to printouts from the ammunition, weapons, and vault modules.
  const isAmmoReceipt =
    title.startsWith('recibo de munição -') ||
    title.startsWith('recibo de munição (munições) -');
  const isAmmoMovementReport =
    title.startsWith('relatório de movimentações - cofre ') ||
    title.startsWith('relatório de movimentações (munições) - cofre ');
  const isAmmoVaultReport =
    title.startsWith('relatório de cofres de munições -') ||
    title.startsWith('relatório de cofres de munições (munições) -');
  const isVaultInventory =
    title.startsWith('inventário do cofre - espaço ') ||
    title.startsWith('inventário do cofre (cofres) -');
  const isArsenalInventory =
    title.startsWith('inventário oficial do arsenal -') ||
    title.startsWith('inventário oficial do arsenal (armas) -');

  if (!(isAmmoReceipt || isAmmoMovementReport || isAmmoVaultReport || isVaultInventory || isArsenalInventory)) {
    return htmlContent;
  }

  if (isArsenalInventory) {
    const containers = Array.from(document.querySelectorAll('.signatures-container'));
    containers.forEach(container => {
      const signatureBoxes = Array.from(container.querySelectorAll('.signature-box'));
      signatureBoxes.slice(1).forEach(box => box.remove());
    });
  } else {
    const signatureContainers = Array.from(document.querySelectorAll('.signatures'));
    signatureContainers.forEach(container => {
      const signatureBoxes = Array.from(container.querySelectorAll('.sig-box'));
      if (signatureBoxes.length > 1) {
        signatureBoxes.slice(1).forEach(box => box.remove());
      }

      const signatureLines = Array.from(container.querySelectorAll('.sig-line'));
      if (signatureLines.length > 1) {
        const armorerLine = isAmmoReceipt
          ? signatureLines.find(line => line.textContent?.includes('Armeiro Operador')) || signatureLines[signatureLines.length - 1]
          : signatureLines[0];

        signatureLines.forEach(line => {
          if (line !== armorerLine) line.remove();
        });
      }
    });
  }

  const printStyle = document.createElement('style');
  printStyle.textContent = `
    .signatures {
      display: grid !important;
      grid-template-columns: minmax(0, 250px) !important;
      justify-content: center !important;
      text-align: center !important;
    }
    .signatures .sig-line,
    .signatures .sig-box {
      justify-self: center !important;
      width: 250px !important;
      max-width: 100% !important;
      box-sizing: border-box !important;
    }
    .signatures-container {
      display: grid !important;
      grid-template-columns: minmax(0, 300px) !important;
      justify-content: center !important;
    }
    .signatures-container .signature-box {
      width: 100% !important;
      max-width: 300px !important;
      justify-self: center !important;
      box-sizing: border-box !important;
    }
  `;
  document.head.appendChild(printStyle);

  return `<!DOCTYPE html>${document.documentElement.outerHTML}`;
}

const MOBILE_PRINT_HOST_ID = 'armaria-mobile-print-host';
const MOBILE_PRINT_PAGE_STYLE_ID = 'armaria-mobile-print-page-style';

function waitForImagesReady(images: HTMLImageElement[], onReady: () => void, maxWaitMs = 2500): void {
  if (images.length === 0) {
    setTimeout(onReady, 140);
    return;
  }

  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    onReady();
  };

  const waitForImg = (img: HTMLImageElement) =>
    new Promise<void>(resolve => {
      const done = () => {
        if (typeof img.decode === 'function') {
          img
            .decode()
            .catch(() => {})
            .finally(() => resolve());
        } else {
          resolve();
        }
      };

      if (img.complete) {
        done();
      } else {
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      }
    });

  Promise.all(images.map(waitForImg)).then(() => {
    setTimeout(finishOnce, 120);
  });

  setTimeout(finishOnce, maxWaitMs);
}

function printDocumentInMobileDesktopMode(
  processedHtml: string,
  uniquePrintCode: string,
  overrideTitle?: string
): void {
  if (typeof document === 'undefined' || !document.body || !document.head) return;

  // Clean up any stale mobile print host or style
  document.getElementById(MOBILE_PRINT_HOST_ID)?.remove();
  document.getElementById(MOBILE_PRINT_PAGE_STYLE_ID)?.remove();

  const parsedDoc = new DOMParser().parseFromString(processedHtml, 'text/html');
  const styleElements = Array.from(parsedDoc.querySelectorAll('style'));
  const combinedRawCss = styleElements.map(el => el.textContent || '').join('\n');
  styleElements.forEach(el => el.remove());

  const linkStyles = Array.from(parsedDoc.querySelectorAll('link[rel="stylesheet"]'));
  const { pageRules, fontFaceRules, scopedCss } = extractAndScopeDocumentCss(combinedRawCss);

  const effectivePageRules =
    pageRules.length > 0 ? pageRules.join('\n') : '@page { size: A4 portrait; margin: 10mm; }';
  const isLandscape = /\blandscape\b/i.test(effectivePageRules);
  const desktopA4WidthMm = isLandscape ? '297mm' : '210mm';
  const desktopViewportWidthPx = isLandscape ? 1123 : 794;

  // Normalize relative image URLs against current origin
  const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  if (origin) {
    Array.from(parsedDoc.body.querySelectorAll('img[src]')).forEach(img => {
      const src = img.getAttribute('src') || '';
      if (src && !/^(https?:|data:|blob:|\/)/i.test(src)) {
        img.setAttribute('src', `${origin}/${src.replace(/^\.?\//, '')}`);
      }
    });
  }

  const host = document.createElement('div');
  host.id = MOBILE_PRINT_HOST_ID;

  const htmlClass = parsedDoc.documentElement?.getAttribute('class') || '';
  const htmlStyle = parsedDoc.documentElement?.getAttribute('style') || '';
  const bodyClass = parsedDoc.body?.getAttribute('class') || '';
  const bodyStyle = parsedDoc.body?.getAttribute('style') || '';

  const htmlWrapper = document.createElement('div');
  htmlWrapper.className = `armaria-print-html${htmlClass ? ` ${htmlClass}` : ''}`;
  if (htmlStyle) htmlWrapper.setAttribute('style', htmlStyle);

  const bodyWrapper = document.createElement('div');
  bodyWrapper.className = `armaria-print-body${bodyClass ? ` ${bodyClass}` : ''}`;
  if (bodyStyle) bodyWrapper.setAttribute('style', bodyStyle);
  bodyWrapper.innerHTML = parsedDoc.body?.innerHTML || '';
  htmlWrapper.appendChild(bodyWrapper);

  const shadowBaseCss = `
    :host {
      all: initial;
      display: block !important;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 14px;
      line-height: normal;
      width: 100%;
      box-sizing: border-box;
      -webkit-text-size-adjust: 100% !important;
      text-size-adjust: 100% !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .armaria-print-html,
    .armaria-print-body {
      display: block;
      width: 100%;
      background: #ffffff;
      -webkit-text-size-adjust: 100% !important;
      text-size-adjust: 100% !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    * {
      -webkit-text-size-adjust: 100% !important;
      text-size-adjust: 100% !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
  `;

  let imagesToWait: HTMLImageElement[] = [];

  if (typeof host.attachShadow === 'function') {
    const shadow = host.attachShadow({ mode: 'open' });

    linkStyles.forEach(linkEl => {
      const clonedLink = document.createElement('link');
      clonedLink.rel = 'stylesheet';
      const href = linkEl.getAttribute('href');
      if (href) clonedLink.href = href;
      shadow.appendChild(clonedLink);
    });

    const baseStyleEl = document.createElement('style');
    baseStyleEl.textContent = shadowBaseCss;
    shadow.appendChild(baseStyleEl);

    const docStyleEl = document.createElement('style');
    docStyleEl.textContent = scopedCss;
    shadow.appendChild(docStyleEl);

    shadow.appendChild(htmlWrapper);
    imagesToWait = Array.from(shadow.querySelectorAll('img'));
  } else {
    const fallbackStyle = document.createElement('style');
    fallbackStyle.textContent = `${shadowBaseCss}\n${scopedCss}`;
    host.appendChild(fallbackStyle);
    host.appendChild(htmlWrapper);
    imagesToWait = Array.from(host.querySelectorAll('img'));
  }

  const pageStyleEl = document.createElement('style');
  pageStyleEl.id = MOBILE_PRINT_PAGE_STYLE_ID;
  pageStyleEl.textContent = `
    ${fontFaceRules.join('\n')}
    ${effectivePageRules}
    #${MOBILE_PRINT_HOST_ID} {
      position: fixed !important;
      left: -20000px !important;
      top: 0 !important;
      width: ${desktopA4WidthMm} !important;
      background: #ffffff !important;
      opacity: 0 !important;
      pointer-events: none !important;
      z-index: -9999 !important;
    }
    @media print {
      ${effectivePageRules}
      html, body {
        background: #ffffff !important;
        background-color: #ffffff !important;
        background-image: none !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: auto !important;
        min-height: 0 !important;
        overflow: visible !important;
        -webkit-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body > *:not(#${MOBILE_PRINT_HOST_ID}) {
        display: none !important;
        visibility: hidden !important;
      }
      #${MOBILE_PRINT_HOST_ID} {
        display: block !important;
        position: static !important;
        left: auto !important;
        top: auto !important;
        width: 100% !important;
        min-width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        opacity: 1 !important;
        visibility: visible !important;
        pointer-events: auto !important;
        z-index: auto !important;
        background: #ffffff !important;
      }
    }
  `;

  document.head.appendChild(pageStyleEl);
  document.body.appendChild(host);

  const baseDocTitle = sanitizeDocumentName(overrideTitle || parsedDoc.title || 'Documento - Sistema Armaria PCMG');
  const parsedDocTitle = appendPrintCodeToTitle(baseDocTitle, uniquePrintCode);
  const previousParentTitle = document.title;

  let hasPrinted = false;
  let cleanedUp = false;
  let restoreViewport = () => {};

  isDocumentPrintInProgress = true;

  const cleanupPrintSession = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    isDocumentPrintInProgress = false;
    document.title = previousParentTitle;
    restoreViewport();
    setTimeout(() => {
      try {
        host.remove();
        pageStyleEl.remove();
      } catch {
        // ignore cleanup errors
      }
    }, 300);
  };

  const triggerPrint = () => {
    if (hasPrinted) return;
    hasPrinted = true;
    try {
      restoreViewport = temporarilySetDesktopViewport(desktopViewportWidthPx);
      if (parsedDocTitle) {
        document.title = parsedDocTitle;
      }
      requestAnimationFrame(() => {
        setTimeout(() => {
          attachPrintLifecycleCleanup(cleanupPrintSession, {
            fallbackMs: 60000,
            mobileDialogMode: true
          });
          window.print();
        }, 120);
      });
    } catch (e) {
      console.error('Mobile print error:', e);
      cleanupPrintSession();
    }
  };

  waitForImagesReady(imagesToWait, triggerPrint, 2500);
}

export function printDocumentInPage(htmlContent: string, overrideTitle?: string) {
  const uniquePrintCode = generateUniquePrintCode();
  let processedHtml = keepArmorerSignatureOnly(htmlContent);
  processedHtml = injectUniquePrintCodeIntoHtml(processedHtml, uniquePrintCode);
  processedHtml = injectDesktopPrintNormalizationIntoHtml(processedHtml);

  // On mobile phones & tablets (Android/iOS), hidden 0x0 iframe printing prints the parent UI or collapses to phone width.
  // Render into an isolated Shadow DOM host with exact desktop A4 @page rules and desktop viewport width so printouts are 100% identical to PC.
  if (isMobileOrTouchPrintContext()) {
    printDocumentInMobileDesktopMode(processedHtml, uniquePrintCode, overrideTitle);
    return;
  }

  // Remove any previously existing print iframe
  const existingFrame = document.getElementById('system-print-frame');
  if (existingFrame) {
    existingFrame.remove();
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'system-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0px';
  iframe.style.height = '0px';
  iframe.style.border = '0px';
  iframe.style.zIndex = '-9999';

  document.body.appendChild(iframe);

  const frameDoc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!frameDoc) return;

  if (typeof window !== 'undefined' && window.location?.origin && !/<base\s/i.test(processedHtml)) {
    const baseTag = `<base href="${window.location.origin}/" />`;
    if (/<head[^>]*>/i.test(processedHtml)) {
      processedHtml = processedHtml.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
    } else {
      processedHtml = `${baseTag}${processedHtml}`;
    }
  }

  frameDoc.open();
  frameDoc.write(processedHtml);
  frameDoc.close();

  const baseDocTitle = sanitizeDocumentName(overrideTitle || frameDoc.title || 'Documento - Sistema Armaria PCMG');
  const parsedDocTitle = appendPrintCodeToTitle(baseDocTitle, uniquePrintCode);
  if (parsedDocTitle) {
    frameDoc.title = parsedDocTitle;
  }

  let hasPrinted = false;
  let cleanedUp = false;
  const previousParentTitle = typeof document !== 'undefined' ? document.title : '';

  const cleanupPrintSession = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (typeof document !== 'undefined') {
      document.title = previousParentTitle;
    }
    setTimeout(() => {
      try {
        iframe.remove();
      } catch (e) {}
    }, 500);
  };

  const triggerPrint = () => {
    if (hasPrinted) return;
    hasPrinted = true;
    try {
      if (typeof document !== 'undefined' && parsedDocTitle) {
        document.title = parsedDocTitle;
      }
      attachPrintLifecycleCleanup(cleanupPrintSession, {
        iframeWindow: iframe.contentWindow,
        fallbackMs: 60000,
        mobileDialogMode: false
      });
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (e) {
      console.error('Print error:', e);
    }
  };

  const images = Array.from(frameDoc.images || []);
  waitForImagesReady(images, triggerPrint, 2500);
}
