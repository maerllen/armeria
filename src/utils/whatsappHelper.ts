// ============================================================================
// WhatsApp Deep-Link Helper para POP (UI, Impressão HTML e PDF)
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
 * Verifica se o cargo do destinatário corresponde a Delegado(a) de Polícia.
 */
export function isDelegadoCargo(cargo?: string | null): boolean {
  const normalized = String(cargo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return normalized.includes('delegad');
}

/**
 * Monta a mensagem institucional genérica para comunicação operacional via WhatsApp
 * (mesma regra na interface, na impressão e no arquivo PDF salvo):
 * - Destinatário Delegado(a): tratamento "Vossa Excelência".
 * - Demais cargos: tratamento "Vossa Senhoria".
 */
export function buildPopWhatsAppMessage(
  _viewer: PopWhatsAppViewerContext | null | undefined,
  operationName?: string | null,
  recipientCargo?: string | null
): string {
  const opName = String(operationName || '').trim() || 'Operação Policial';
  const tratamento = isDelegadoCargo(recipientCargo) ? 'Vossa Excelência' : 'Vossa Senhoria';
  return `Olá, sou policial e estou escalado para participar da operação ${opName}, gostaria de alinhar alguns assuntos, quando possível aguardo retorno de ${tratamento}.`;
}

/**
 * Gera URL segura https://wa.me/<digits>?text=<encoded> ou null se telefone inválido.
 */
export function buildPopWhatsAppUrl(
  targetPhone: string | null | undefined,
  viewer: PopWhatsAppViewerContext | null | undefined,
  operationName?: string | null,
  recipientCargo?: string | null
): string | null {
  const digits = sanitizeWhatsAppPhoneDigits(targetPhone);
  if (!digits) return null;
  const msg = buildPopWhatsAppMessage(viewer, operationName, recipientCargo);
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

/**
 * Gera URL segura https://wa.me/ específica para contato imediato com o operador de drone em solo
 * pela equipe aerotática (desconflito de espaço aéreo / solicitação para baixar o drone).
 */
export function buildDroneOperatorWhatsAppUrl(
  targetPhone: string | null | undefined,
  operationName?: string | null,
  targetLabel?: string | null,
  recipientCargo?: string | null
): string | null {
  const digits = sanitizeWhatsAppPhoneDigits(targetPhone);
  if (!digits) return null;
  const opName = String(operationName || '').trim() || 'Operação Policial';
  const alvo = String(targetLabel || '').trim() || 'alvo da operação';
  const tratamento = isDelegadoCargo(recipientCargo) ? 'Vossa Excelência' : 'Vossa Senhoria';
  const msg = `Olá, sou da equipe de apoio aéreo escalada na operação ${opName}. Solicitamos coordenação urgente com ${tratamento} sobre o drone em solo no ${alvo} para baixar a aeronave não tripulada por segurança de voo.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}
