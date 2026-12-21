// ============================================================================
// WhatsApp Deep-Link Helper para POP (UI, Impressão HTML e PDF jsPDF)
// ============================================================================

export interface PopWhatsAppViewerContext {
  userName?: string | null;
  userCargo?: string | null;
  name?: string | null;
  cargo?: string | null;
  departmentSigla?: string | null;
  unitSigla?: string | null;
}

/**
 * Normaliza e valida telefone para uso exclusivo em links https://wa.me/.
 * Retorna apenas dígitos (incluindo DDI 55 para números brasileiros de 10-11 dígitos)
 * ou null se o número for inválido.
 */
export function sanitizeWhatsAppPhoneDigits(rawPhone?: string | null): string | null {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits || digits.length < 10 || digits.length > 15) return null;
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

/**
 * Monta a mensagem institucional padrão para comunicação operacional via WhatsApp.
 */
export function buildPopWhatsAppMessage(
  viewer: PopWhatsAppViewerContext | null | undefined,
  operationName?: string | null
): string {
  const cargo = String(viewer?.userCargo || viewer?.cargo || '').trim();
  const nome = String(viewer?.userName || viewer?.name || '').trim() || 'Policial';
  const cargoENome = cargo ? `${cargo} ${nome}` : nome;

  const deptSigla = String(viewer?.departmentSigla || '').trim();
  const unitSigla = String(viewer?.unitSigla || '').trim();
  const lotacao =
    deptSigla && unitSigla
      ? `${deptSigla}/${unitSigla}`
      : deptSigla || unitSigla || 'PCMG';

  const opName = String(operationName || '').trim() || 'Operação Policial';

  return `Olá, sou ${cargoENome} lotado em ${lotacao}, gostaria de me comunicar sobre a operação ${opName}, quando for possível, aguardo Vosso retorno.`;
}

/**
 * Gera URL segura https://wa.me/<digits>?text=<encoded> ou null se telefone inválido.
 */
export function buildPopWhatsAppUrl(
  targetPhone: string | null | undefined,
  viewer: PopWhatsAppViewerContext | null | undefined,
  operationName?: string | null
): string | null {
  const digits = sanitizeWhatsAppPhoneDigits(targetPhone);
  if (!digits) return null;
  const msg = buildPopWhatsAppMessage(viewer, operationName);
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}
