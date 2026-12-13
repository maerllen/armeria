import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';
import { appendPrintCodeToTitle, generateUniquePrintCode, isMobileOrTouchPrintContext } from './printHelper';

export interface StampOptions {
  authCode: string;
  verificationUrl: string;
  studentName?: string;
  courseTitle?: string;
  issueDate?: string;
  position?: 'bottom-right' | 'bottom-left' | 'bottom-center' | 'top-right';
  stampAllPages?: boolean;
}

/**
 * Generates a high quality QR Code data URL
 */
export async function generateQrCodeDataUrl(url: string): Promise<string> {
  return await QRCode.toDataURL(url, {
    errorCorrectionLevel: 'H',
    margin: 1,
    width: 300,
    color: {
      dark: '#0f172a', // Slate 900
      light: '#ffffff'
    }
  });
}

/**
 * Stamps a PDF with a verification QR Code and authenticity security box
 */
export async function stampPdfWithQrCode(
  pdfBuffer: ArrayBuffer | Uint8Array,
  options: StampOptions
): Promise<{ stampedPdfBytes: Uint8Array; stampedPdfBase64: string; qrDataUrl: string }> {
  const qrDataUrl = await generateQrCodeDataUrl(options.verificationUrl);
  const qrImageBytes = await fetch(qrDataUrl).then(res => res.arrayBuffer());

  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const qrImage = await pdfDoc.embedPng(qrImageBytes);

  const pages = pdfDoc.getPages();
  const pagesToStamp = options.stampAllPages ? pages : [pages[0]];

  for (const page of pagesToStamp) {
    const { width, height } = page.getSize();

    // Box dimensions (PT)
    const boxWidth = 200;
    const boxHeight = 72;
    const padding = 6;
    const qrSize = 58;

    let boxX = width - boxWidth - 18;
    let boxY = 18;

    if (options.position === 'bottom-left') {
      boxX = 18;
      boxY = 18;
    } else if (options.position === 'bottom-center') {
      boxX = (width - boxWidth) / 2;
      boxY = 18;
    } else if (options.position === 'top-right') {
      boxX = width - boxWidth - 18;
      boxY = height - boxHeight - 18;
    }

    // 1. Draw solid background with subtle security border
    page.drawRectangle({
      x: boxX,
      y: boxY,
      width: boxWidth,
      height: boxHeight,
      color: rgb(0.98, 0.98, 0.99), // White/Off-white
      borderColor: rgb(0.2, 0.25, 0.35),
      borderWidth: 1,
      opacity: 0.95
    });

    // 2. Draw Top decorative header line
    page.drawRectangle({
      x: boxX,
      y: boxY + boxHeight - 3,
      width: boxWidth,
      height: 3,
      color: rgb(0.12, 0.45, 0.35) // Emerald/Dark green
    });

    // 3. Draw QR Code
    const qrX = boxX + padding;
    const qrY = boxY + (boxHeight - qrSize) / 2 - 1;
    page.drawImage(qrImage, {
      x: qrX,
      y: qrY,
      width: qrSize,
      height: qrSize
    });

    // 4. Draw Authenticity Text & Security Metadata
    const textX = qrX + qrSize + 8;
    const textAvailableWidth = boxWidth - qrSize - padding * 2 - 8;

    // Header label
    page.drawText('AUTENTICIDADE DIGITAL', {
      x: textX,
      y: boxY + boxHeight - 14,
      size: 7.5,
      font: helveticaBold,
      color: rgb(0.08, 0.35, 0.25)
    });

    // Security subtitle
    page.drawText('Documento Validado ACADEPOL', {
      x: textX,
      y: boxY + boxHeight - 24,
      size: 6.5,
      font: helveticaFont,
      color: rgb(0.3, 0.35, 0.45)
    });

    // Auth Code Label
    page.drawText('Código de Verificação:', {
      x: textX,
      y: boxY + boxHeight - 35,
      size: 6,
      font: helveticaFont,
      color: rgb(0.4, 0.45, 0.5)
    });

    // Auth Code Value (Bold Monospace look)
    page.drawText(options.authCode, {
      x: textX,
      y: boxY + boxHeight - 46,
      size: 7,
      font: helveticaBold,
      color: rgb(0.1, 0.15, 0.25)
    });

    // Instructions
    page.drawText('Escaneie o QR Code para validar', {
      x: textX,
      y: boxY + boxHeight - 57,
      size: 5.5,
      font: helveticaFont,
      color: rgb(0.2, 0.4, 0.6)
    });

    page.drawText('ou acesse o portal de verificação', {
      x: textX,
      y: boxY + boxHeight - 65,
      size: 5,
      font: helveticaFont,
      color: rgb(0.45, 0.5, 0.55)
    });
  }

  const stampedPdfBytes = await pdfDoc.save();

  // Convert Uint8Array to Base64 cleanly
  let binary = '';
  const len = stampedPdfBytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(stampedPdfBytes[i]);
  }
  const stampedPdfBase64 = btoa(binary);

  return {
    stampedPdfBytes,
    stampedPdfBase64,
    qrDataUrl
  };
}

async function stampUniquePrintCodeOnPdfBytes(
  byteArray: Uint8Array,
  forcedPrintCode?: string
): Promise<Uint8Array> {
  try {
    const printCode = forcedPrintCode || generateUniquePrintCode();
    const issuedAt = new Date().toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    const pdfDoc = await PDFDocument.load(byteArray, { ignoreEncryption: true });
    const fontBold = await pdfDoc.embedFont(StandardFonts.CourierBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const labelText = `COD. UNICO IMPRESSAO: ${printCode}`;
    const metaText = `Emissao: ${issuedAt} | Sistema ARMARIA PCMG`;

    for (const page of pdfDoc.getPages()) {
      const { width } = page.getSize();
      const boxW = Math.min(275, Math.max(180, width - 36));
      const boxH = 16;
      const boxX = 16;
      const boxY = 4;

      page.drawRectangle({
        x: boxX,
        y: boxY,
        width: boxW,
        height: boxH,
        color: rgb(0.98, 0.99, 1),
        borderColor: rgb(0.35, 0.42, 0.52),
        borderWidth: 0.6,
        opacity: 0.96
      });

      page.drawText(labelText, {
        x: boxX + 5,
        y: boxY + 9.2,
        size: 6.5,
        font: fontBold,
        color: rgb(0.05, 0.08, 0.14)
      });

      page.drawText(metaText, {
        x: boxX + 5,
        y: boxY + 2.6,
        size: 5.2,
        font: fontRegular,
        color: rgb(0.3, 0.36, 0.45)
      });
    }

    return await pdfDoc.save();
  } catch (err) {
    console.warn('Não foi possível carimbar código único no PDF antes da impressão:', err);
    return byteArray;
  }
}

/**
 * Utility to print a PDF by stamping a non-repeating unique code and loading it into a temporary iframe
 */
export function printPdfFromBase64(base64Data: string, title?: string) {
  const uniquePrintCode = generateUniquePrintCode();
  const safeTitle = appendPrintCodeToTitle(title || 'Certificado - Sistema Armaria PCMG', uniquePrintCode);

  void (async () => {
    try {
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const byteCharacters = atob(cleanBase64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const rawByteArray = new Uint8Array(byteNumbers);
      const stampedBytes = await stampUniquePrintCodeOnPdfBytes(rawByteArray, uniquePrintCode);
      const pdfBytes = new Uint8Array(stampedBytes);
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);

      // On mobile browsers (Android Chrome / iOS Safari), hidden 0x0 PDF iframes do not print.
      // Deliver the exact stamped A4 PDF directly so the output is 100% identical to desktop.
      if (isMobileOrTouchPrintContext()) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${safeTitle}.pdf`;
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            // ignore
          }
        }, 60000);
        return;
      }

      // Try printing with a hidden iframe (Desktop)
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = blobUrl;

      const previousTitle = typeof document !== 'undefined' ? document.title : '';
      let restored = false;
      const cleanup = () => {
        if (!restored) {
          restored = true;
          if (typeof document !== 'undefined') {
            document.title = previousTitle;
          }
        }
        setTimeout(() => {
          try {
            if (iframe.parentNode) {
              document.body.removeChild(iframe);
            }
            URL.revokeObjectURL(blobUrl);
          } catch {
            // cleanup ignore
          }
        }, 500);
      };

      iframe.onload = () => {
        setTimeout(() => {
          try {
            if (typeof document !== 'undefined' && safeTitle) {
              document.title = safeTitle;
            }
            iframe.contentWindow?.addEventListener('afterprint', cleanup, { once: true });
            window.addEventListener('afterprint', cleanup, { once: true });
            iframe.focus();
            iframe.contentWindow?.print();
          } catch (printErr) {
            console.error('Error triggering PDF iframe print:', printErr);
            cleanup();
          }
        }, 300);
      };

      document.body.appendChild(iframe);

      setTimeout(cleanup, 60000);
    } catch (err) {
      console.error('Error printing PDF:', err);
    }
  })();
}
