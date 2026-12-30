import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

const DESKTOP_PAGE_WIDTH_PX = 1047; // ~277mm a 96dpi (A4 paisagem 297mm - 20mm margens)
const DESKTOP_IFRAME_WIDTH_PX = 1122; // 297mm a 96dpi
const A4_LANDSCAPE_WIDTH_MM = 297;
const A4_LANDSCAPE_HEIGHT_MM = 210;
const PDF_MARGIN_MM = 8;
const PRINTABLE_WIDTH_MM = A4_LANDSCAPE_WIDTH_MM - PDF_MARGIN_MM * 2; // 281mm
const PRINTABLE_HEIGHT_MM = A4_LANDSCAPE_HEIGHT_MM - PDF_MARGIN_MM * 2; // 194mm

export function isMobilePrintEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUa =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isNarrowTouch =
    window.innerWidth <= 900 &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  return isMobileUa || isIpadOs || isNarrowTouch;
}

interface RenderedA4Page {
  dataUrl: string;
  widthMm: number;
  heightMm: number;
}

interface MobilePrintRenderResult {
  pages: RenderedA4Page[];
  pdfBlob: Blob;
  fileName: string;
}

function sanitizeFileName(raw: string): string {
  return (
    String(raw || 'escala-plantao')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 90) || 'escala-plantao'
  );
}

/**
 * Renderiza o HTML completo da escala em um iframe fora da tela com largura fixa
 * de computador (A4 paisagem = 1122px), captura cada página (.print-page) com
 * fidelidade idêntica ao desktop e monta um PDF A4 Paisagem real.
 */
async function renderDesktopPagesAndPdf(
  html: string,
  baseFileName: string
): Promise<MobilePrintRenderResult> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-14000px';
  iframe.style.top = '0';
  iframe.style.width = `${DESKTOP_IFRAME_WIDTH_PX}px`;
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.opacity = '0.01';
  iframe.style.pointerEvents = 'none';
  iframe.style.background = '#ffffff';
  document.body.appendChild(iframe);

  try {
    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!frameDoc) {
      throw new Error('Não foi possível preparar o documento de impressão.');
    }

    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    // Força exatamente o mesmo layout fixo de desktop A4 Paisagem independentemente da tela do celular
    const desktopLockStyle = frameDoc.createElement('style');
    desktopLockStyle.textContent = `
      html, body {
        width: ${DESKTOP_IFRAME_WIDTH_PX}px !important;
        min-width: ${DESKTOP_IFRAME_WIDTH_PX}px !important;
        max-width: ${DESKTOP_IFRAME_WIDTH_PX}px !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        -webkit-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
        overflow: visible !important;
      }
      .print-page {
        width: ${DESKTOP_PAGE_WIDTH_PX}px !important;
        min-width: ${DESKTOP_PAGE_WIDTH_PX}px !important;
        max-width: ${DESKTOP_PAGE_WIDTH_PX}px !important;
        margin: 0 auto 24px auto !important;
        padding: 12px 10px !important;
        background: #ffffff !important;
        page-break-after: auto !important;
        break-after: auto !important;
      }
    `;
    frameDoc.head?.appendChild(desktopLockStyle);

    // Aguarda layout e fontes/SVGs estabilizarem
    await new Promise((resolve) => window.setTimeout(resolve, 180));
    const totalScrollH = Math.max(frameDoc.body.scrollHeight, frameDoc.documentElement.scrollHeight, 900);
    iframe.style.height = `${totalScrollH + 120}px`;
    await new Promise((resolve) => window.setTimeout(resolve, 80));

    const sectionNodes = Array.from(frameDoc.querySelectorAll('.print-page')) as HTMLElement[];
    const targets = sectionNodes.length > 0 ? sectionNodes : [frameDoc.body];

    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const pages: RenderedA4Page[] = [];
    const captureScale = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1.75));

    for (let sIdx = 0; sIdx < targets.length; sIdx++) {
      const sectionEl = targets[sIdx];
      const secRect = sectionEl.getBoundingClientRect();
      const secWidthPx = Math.max(DESKTOP_PAGE_WIDTH_PX, Math.ceil(secRect.width));
      const secHeightPx = Math.max(200, Math.ceil(sectionEl.scrollHeight || secRect.height));

      const fullCanvas = await html2canvas(sectionEl, {
        scale: captureScale,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        width: secWidthPx,
        height: secHeightPx,
        windowWidth: DESKTOP_IFRAME_WIDTH_PX,
        windowHeight: totalScrollH + 120,
        logging: false
      });

      const pxPerMm = secWidthPx / PRINTABLE_WIDTH_MM;
      const naturalHeightMm = secHeightPx / pxPerMm;

      // Caso 1: cabe em 1 folha A4 paisagem (ou até 12% acima — ajusta proporcionalmente para manter 1 folha limpa, igual ao desktop)
      if (naturalHeightMm <= PRINTABLE_HEIGHT_MM * 1.12) {
        const fitRatio =
          naturalHeightMm > PRINTABLE_HEIGHT_MM
            ? PRINTABLE_HEIGHT_MM / naturalHeightMm
            : 1;
        const drawW = PRINTABLE_WIDTH_MM * fitRatio;
        const drawH = naturalHeightMm * fitRatio;
        const offsetX = PDF_MARGIN_MM + (PRINTABLE_WIDTH_MM - drawW) / 2;
        const dataUrl = fullCanvas.toDataURL('image/jpeg', 0.94);

        if (pages.length > 0) pdf.addPage('a4', 'landscape');
        pdf.addImage(dataUrl, 'JPEG', offsetX, PDF_MARGIN_MM, drawW, drawH, undefined, 'FAST');
        pages.push({ dataUrl, widthMm: drawW, heightMm: drawH });
        continue;
      }

      // Caso 2: página de componentes muito extensa -> fatia em múltiplas folhas A4 paisagem respeitando linhas de tabela (<tr>)
      const maxSliceHeightPx = Math.floor(PRINTABLE_HEIGHT_MM * pxPerMm);
      const rowTops = Array.from(sectionEl.querySelectorAll('tr, .note-box, .footer'))
        .map((el) => Math.round(el.getBoundingClientRect().top - secRect.top))
        .filter((y) => y > 30 && y < secHeightPx - 10)
        .sort((a, b) => a - b);

      let curY = 0;
      while (curY < secHeightPx - 4) {
        let targetEnd = Math.min(secHeightPx, curY + maxSliceHeightPx);
        if (targetEnd < secHeightPx) {
          const minAccept = curY + Math.floor(maxSliceHeightPx * 0.68);
          const safeBreaks = rowTops.filter((y) => y >= minAccept && y <= targetEnd);
          if (safeBreaks.length > 0) {
            targetEnd = safeBreaks[safeBreaks.length - 1];
          }
        }
        if (targetEnd <= curY + 20) {
          targetEnd = Math.min(secHeightPx, curY + maxSliceHeightPx);
        }

        const sliceHeightPx = Math.max(1, targetEnd - curY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = fullCanvas.width;
        sliceCanvas.height = Math.max(1, Math.round(sliceHeightPx * captureScale));
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            fullCanvas,
            0,
            Math.round(curY * captureScale),
            fullCanvas.width,
            Math.round(sliceHeightPx * captureScale),
            0,
            0,
            sliceCanvas.width,
            sliceCanvas.height
          );
        }

        const drawW = PRINTABLE_WIDTH_MM;
        const drawH = Math.min(PRINTABLE_HEIGHT_MM, sliceHeightPx / pxPerMm);
        const dataUrl = sliceCanvas.toDataURL('image/jpeg', 0.94);

        if (pages.length > 0) pdf.addPage('a4', 'landscape');
        pdf.addImage(dataUrl, 'JPEG', PDF_MARGIN_MM, PDF_MARGIN_MM, drawW, drawH, undefined, 'FAST');
        pages.push({ dataUrl, widthMm: drawW, heightMm: drawH });

        curY = targetEnd;
      }
    }

    const pdfBlob = pdf.output('blob');
    const fileName = `${sanitizeFileName(baseFileName)}.pdf`;
    return { pages, pdfBlob, fileName };
  } finally {
    try {
      iframe.remove();
    } catch {
      // ignore
    }
  }
}

/**
 * Executa window.print() a partir das páginas A4 paisagem já renderizadas em padrão
 * computador, ocultando toda a interface do app via @media print para garantir que
 * navegadores mobile imprimam exatamente o layout desktop (sem reflow em coluna estreita).
 */
function triggerRootPrintFromDesktopPages(pages: RenderedA4Page[], docTitle: string): void {
  const existingRoot = document.getElementById('plantao-desktop-print-root');
  if (existingRoot) existingRoot.remove();
  const existingStyle = document.getElementById('plantao-desktop-print-style');
  if (existingStyle) existingStyle.remove();

  const styleEl = document.createElement('style');
  styleEl.id = 'plantao-desktop-print-style';
  styleEl.textContent = `
    #plantao-desktop-print-root {
      display: none;
    }
    @media print {
      @page {
        size: A4 landscape;
        margin: 8mm;
      }
      html, body {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
        width: auto !important;
        height: auto !important;
        overflow: visible !important;
      }
      body > *:not(#plantao-desktop-print-root) {
        display: none !important;
      }
      #plantao-desktop-print-root {
        display: block !important;
        background: #ffffff !important;
        width: 100% !important;
      }
      #plantao-desktop-print-root .desktop-print-sheet {
        page-break-after: always;
        break-after: page;
        display: flex;
        align-items: flex-start;
        justify-content: center;
        width: 100%;
        background: #ffffff;
      }
      #plantao-desktop-print-root .desktop-print-sheet:last-child {
        page-break-after: auto;
        break-after: auto;
      }
      #plantao-desktop-print-root .desktop-print-sheet img {
        width: 100%;
        max-width: 281mm;
        max-height: 194mm;
        height: auto;
        object-fit: contain;
        display: block;
      }
    }
  `;

  const rootEl = document.createElement('div');
  rootEl.id = 'plantao-desktop-print-root';
  pages.forEach((p, idx) => {
    const sheet = document.createElement('div');
    sheet.className = 'desktop-print-sheet';
    const img = document.createElement('img');
    img.src = p.dataUrl;
    img.alt = `${docTitle} — Página ${idx + 1}`;
    sheet.appendChild(img);
    rootEl.appendChild(sheet);
  });

  document.head.appendChild(styleEl);
  document.body.appendChild(rootEl);

  const prevTitle = document.title;
  document.title = docTitle;

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = prevTitle;
    try {
      rootEl.remove();
      styleEl.remove();
    } catch {
      // ignore
    }
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  window.setTimeout(cleanup, 60000);

  window.setTimeout(() => {
    window.print();
  }, 160);
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

/**
 * Abre uma tela de pré-visualização e impressão A4 Paisagem (padrão computador)
 * otimizada para celular: renderiza todas as páginas no layout desktop exato e
 * permite imprimir direto, compartilhar para AirPrint/Android Print ou baixar o PDF A4.
 */
export async function openMobileDesktopPrintExperience(params: {
  html: string;
  docTitle: string;
  fileNameBase: string;
}): Promise<void> {
  const { html, docTitle, fileNameBase } = params;

  const existingOverlay = document.getElementById('plantao-mobile-print-overlay');
  if (existingOverlay) existingOverlay.remove();

  const overlay = document.createElement('div');
  overlay.id = 'plantao-mobile-print-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147483640',
    'background:rgba(2,6,23,0.92)',
    'backdrop-filter:blur(6px)',
    'display:flex',
    'flex-direction:column',
    'color:#f1f5f9',
    "font-family:'Segoe UI',system-ui,-apple-system,Arial,sans-serif"
  ].join(';');

  const closeOverlay = () => {
    overlay.remove();
  };

  overlay.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;background:#0f172a;border-bottom:1px solid #334155;flex-shrink:0;">
      <div style="min-width:0;">
        <div style="font-size:14px;font-weight:800;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Impressão da Escala (A4 Paisagem)</div>
        <div id="pmp-subtitle" style="font-size:11px;color:#94a3b8;margin-top:2px;">Gerando layout idêntico ao computador...</div>
      </div>
      <button id="pmp-close-btn" type="button" style="background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:10px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer;flex-shrink:0;">Fechar</button>
    </div>
    <div id="pmp-body" style="flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;">
      <div style="width:36px;height:36px;border:3px solid rgba(245,158,11,0.25);border-top-color:#f59e0b;border-radius:9999px;animation:pmp-spin 0.8s linear infinite;"></div>
      <div style="font-size:13px;color:#cbd5e1;text-align:center;max-width:320px;">Montando páginas A4 Paisagem com o mesmo padrão visual do computador...</div>
    </div>
    <div id="pmp-actions" style="display:none;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;padding:12px 14px;background:#0f172a;border-top:1px solid #334155;flex-shrink:0;"></div>
    <style>@keyframes pmp-spin { to { transform: rotate(360deg); } }</style>
  `;

  document.body.appendChild(overlay);
  overlay.querySelector('#pmp-close-btn')?.addEventListener('click', closeOverlay);

  try {
    const { pages, pdfBlob, fileName } = await renderDesktopPagesAndPdf(html, fileNameBase);

    const subtitleEl = overlay.querySelector('#pmp-subtitle');
    if (subtitleEl) {
      subtitleEl.textContent = `${pages.length} ${
        pages.length === 1 ? 'página' : 'páginas'
      } • Formato A4 Paisagem (padrão computador)`;
    }

    const bodyEl = overlay.querySelector('#pmp-body') as HTMLElement | null;
    if (bodyEl) {
      bodyEl.style.justifyContent = 'flex-start';
      bodyEl.innerHTML = '';

      pages.forEach((p, idx) => {
        const card = document.createElement('div');
        card.style.cssText =
          'width:100%;max-width:780px;background:#1e293b;border:1px solid #334155;border-radius:12px;padding:10px;box-shadow:0 10px 25px rgba(0,0,0,0.4);';

        const lbl = document.createElement('div');
        lbl.textContent = `Página ${idx + 1} de ${pages.length} — A4 Paisagem`;
        lbl.style.cssText =
          'font-size:11px;font-weight:700;color:#cbd5e1;margin-bottom:8px;display:flex;justify-content:space-between;';

        const img = document.createElement('img');
        img.src = p.dataUrl;
        img.alt = `Página ${idx + 1}`;
        img.style.cssText =
          'width:100%;height:auto;display:block;border-radius:6px;background:#ffffff;';

        card.appendChild(lbl);
        card.appendChild(img);
        bodyEl.appendChild(card);
      });
    }

    const actionsEl = overlay.querySelector('#pmp-actions') as HTMLElement | null;
    if (actionsEl) {
      actionsEl.style.display = 'flex';
      actionsEl.innerHTML = '';

      const mkBtn = (label: string, bg: string, color: string, border: string) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = label;
        btn.style.cssText = `background:${bg};color:${color};border:1px solid ${border};border-radius:10px;padding:10px 14px;font-size:12px;font-weight:800;cursor:pointer;flex:1 1 140px;max-width:240px;`;
        return btn;
      };

      // 1. Imprimir diretamente (usa root print portal com as páginas A4 paisagem desktop)
      const printNowBtn = mkBtn('Imprimir Agora', '#f59e0b', '#020617', '#fbbf24');
      printNowBtn.addEventListener('click', () => {
        triggerRootPrintFromDesktopPages(pages, docTitle);
      });
      actionsEl.appendChild(printNowBtn);

      // 2. Baixar PDF A4 Paisagem (idêntico ao computador)
      const downloadPdfBtn = mkBtn('Baixar PDF (A4)', '#0284c7', '#f8fafc', '#38bdf8');
      downloadPdfBtn.addEventListener('click', () => {
        triggerBlobDownload(pdfBlob, fileName);
      });
      actionsEl.appendChild(downloadPdfBtn);

      // 3. Compartilhar / Enviar para Impressora (AirPrint / Android Print / WhatsApp) se suportado
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
      const canShareFile =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [pdfFile] });

      if (canShareFile) {
        const shareBtn = mkBtn('Compartilhar / Imprimir PDF', '#059669', '#ecfdf5', '#34d399');
        shareBtn.addEventListener('click', async () => {
          try {
            await navigator.share({
              title: docTitle,
              files: [pdfFile]
            });
          } catch {
            // Usuário cancelou compartilhamento
          }
        });
        actionsEl.appendChild(shareBtn);
      }
    }
  } catch (err) {
    const bodyEl = overlay.querySelector('#pmp-body') as HTMLElement | null;
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div style="background:#450a0a;border:1px solid #ef4444;border-radius:12px;padding:14px 16px;max-width:360px;text-align:center;">
          <div style="font-size:13px;font-weight:700;color:#fecaca;margin-bottom:6px;">Não foi possível montar o PDF A4 automaticamente.</div>
          <div style="font-size:11px;color:#fca5a5;">${
            err instanceof Error ? err.message : 'Tente novamente.'
          }</div>
        </div>
      `;
    }
  }
}

/**
 * Impressão em desktop via iframe fora da tela com largura real A4 Paisagem (1122px)
 * e remoção segura no evento afterprint (sem remover prematuramente em 1.5s).
 */
export function printDesktopHtmlViaIframe(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-14000px';
  iframe.style.top = '0';
  iframe.style.width = `${DESKTOP_IFRAME_WIDTH_PX}px`;
  iframe.style.height = '794px';
  iframe.style.border = '0';
  iframe.style.opacity = '0.01';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  const frameWin = iframe.contentWindow;
  if (!frameDoc || !frameWin) {
    iframe.remove();
    return;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      frameWin.removeEventListener('afterprint', cleanup);
    } catch {
      // ignore
    }
    try {
      iframe.remove();
    } catch {
      // ignore
    }
  };

  try {
    frameWin.addEventListener('afterprint', cleanup);
  } catch {
    // ignore
  }
  window.setTimeout(cleanup, 60000);

  window.setTimeout(() => {
    try {
      frameWin.focus();
      frameWin.print();
    } catch {
      cleanup();
    }
  }, 260);
}
