import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import {
  PopOperacional,
  PopLocalPonto,
  PopHospedagem,
  PopAerodromo,
  PopAlvoEndereco,
  PopAlvoPessoa,
  PopAlvoMandadoTipo,
  PopDistanciaPonto,
  PopLocalEncerramento,
  PopAlvoInteligenciaTatica,
  PopAlvoVeiculo,
  PopConsolidadoDepartamentoResponse,
  getSystemLogo,
  formatCoeLabelForReports
} from '../types';
import {
  printDocumentInPage,
  escapeHtmlText,
  buildStandardDocumentTitle
} from './printHelper';
import {
  buildPopWhatsAppUrl,
  PopWhatsAppViewerContext
} from './whatsappHelper';

const TIPO_IMOVEL_PDF_LABEL: Record<string, string> = {
  CASA: 'Casa',
  CASA_GEMINADA: 'Casa Geminada',
  PREDIO: 'Prédio / Apartamento',
  COMERCIO: 'Comércio / Galpão',
  SITIO_CHACARA: 'Sítio / Chácara',
  OUTRO: 'Outro'
};

const APREENSAO_PDF_LABEL: Record<string, string> = {
  ELETRONICOS: 'Eletrônicos',
  ARMAS: 'Armas',
  INSTRUMENTOS_DIVERSOS: 'Instrumentos diversos'
};

function renderWhatsAppHtml(
  phone?: string | null,
  viewer?: PopWhatsAppViewerContext | null,
  opName?: string | null
): string {
  const clean = String(phone || '').trim();
  if (!clean) return '-';
  const waUrl = buildPopWhatsAppUrl(clean, viewer, opName);
  if (!waUrl) return escapeHtmlText(clean);
  return `<a href="${escapeHtmlText(waUrl)}" class="wa-link" target="_blank" rel="noopener noreferrer">${escapeHtmlText(clean)} (WhatsApp)</a>`;
}

function formatTacticalIntelLines(intel?: PopAlvoInteligenciaTatica | null): string[] {
  if (!intel) return [];
  const lines: string[] = [];
  if (intel.possuiArma) {
    const nivel = intel.armaNivel === 'CERTEZA' ? 'CERTEZA' : 'SUSPEITA';
    lines.push(`Armamento: Possui arma (${nivel})${intel.armaDescricao ? ` — ${intel.armaDescricao}` : ''}`);
  }
  if (Array.isArray(intel.interesseApreensao) && intel.interesseApreensao.length > 0) {
    const itens = intel.interesseApreensao.map((a) =>
      a === 'INSTRUMENTOS_DIVERSOS' && intel.apreensaoInstrumentosDescricao
        ? `Instrumentos diversos (${intel.apreensaoInstrumentosDescricao})`
        : APREENSAO_PDF_LABEL[a] || a
    );
    lines.push(`Interesse em Apreensão: ${itens.join(', ')}`);
  }
  const vuln: string[] = [];
  if (intel.presencaCriancas) vuln.push('Crianças');
  if (intel.presencaIdosos) vuln.push('Idosos');
  if (intel.presencaPcd) vuln.push('PCD');
  if (intel.presencaAnimais) {
    vuln.push(`Animais${intel.animaisDescricao ? ` (${intel.animaisDescricao})` : ''}`);
  }
  if (intel.cercaEletrica) vuln.push('Cerca elétrica');
  if (intel.portaoDificilAcesso) vuln.push('Portão de difícil acesso');
  if (vuln.length > 0 || intel.observacoesVulneraveis) {
    lines.push(
      `Vulneráveis / Barreiras: ${vuln.join(', ') || 'Obs.'}${
        intel.observacoesVulneraveis ? ` — ${intel.observacoesVulneraveis}` : ''
      }`
    );
  }
  const propParts: string[] = [];
  if (intel.tipoImovel) propParts.push(`Tipo: ${TIPO_IMOVEL_PDF_LABEL[intel.tipoImovel] || intel.tipoImovel}`);
  if (intel.andar) propParts.push(`Andar: ${intel.andar}`);
  if (intel.acessoDiferenciado) propParts.push(`Acesso: ${intel.acessoDiferenciado}`);
  if (propParts.length > 0) lines.push(`Imóvel: ${propParts.join(' • ')}`);

  const taticParts: string[] = [];
  if (intel.possuiRotasFuga) {
    taticParts.push(`Rotas de fuga${intel.rotasFugaDescricao ? ` (${intel.rotasFugaDescricao})` : ''}`);
  }
  if (intel.precisaDrones) taticParts.push('Necessário uso de drones');
  if (intel.precisaPerimetro) taticParts.push('Necessário fazer perímetro');
  if (taticParts.length > 0) lines.push(`Emprego Tático: ${taticParts.join(' • ')}`);
  return lines;
}

function formatVehiclesLine(veiculos?: PopAlvoVeiculo[] | null): string {
  if (!Array.isArray(veiculos) || veiculos.length === 0) return '';
  return veiculos
    .map(
      (v) =>
        `${v.placa || 'S/ Placa'}${v.modeloMarca ? ` — ${v.modeloMarca}` : ''}${v.cor ? ` (${v.cor})` : ''}${
          v.observacao ? ` [${v.observacao}]` : ''
        }`
    )
    .join('; ');
}

function resolveTiposDemanda(pop: PopOperacional): string[] {
  if (Array.isArray(pop.tiposDemanda) && pop.tiposDemanda.length > 0) {
    return pop.tiposDemanda.map(s => String(s || '').trim()).filter(Boolean);
  }
  if (pop.tipoDemanda) {
    return String(pop.tipoDemanda)
      .split(/[,;|]/)
      .map(s => s.trim())
      .filter(Boolean);
  }
  return [];
}

function resolvePossuiMandadoBusca(alvo: PopAlvoEndereco): boolean {
  if (typeof alvo.possuiMandadoBusca === 'boolean') return alvo.possuiMandadoBusca;
  const legacy = (alvo.pessoas || []).map(p => String(p.situacao || '').toLowerCase());
  if (legacy.length > 0 && legacy.every(s => s.includes('sem busca'))) return false;
  return true;
}

function resolveTipoMandadoPessoa(pessoa: PopAlvoPessoa): PopAlvoMandadoTipo {
  if (
    pessoa.tipoMandado === 'COM_MANDADO_PRISAO' ||
    pessoa.tipoMandado === 'SEM_MANDADO_PRISAO' ||
    pessoa.tipoMandado === 'MANDADO_APREENSAO_MENOR'
  ) {
    return pessoa.tipoMandado;
  }
  const s = String(pessoa.situacao || '').toLowerCase();
  if (s.includes('menor') || s.includes('apreens')) return 'MANDADO_APREENSAO_MENOR';
  if (s.includes('com pris') || s.includes('prisão sem busca') || s.includes('prisao sem busca')) {
    return 'COM_MANDADO_PRISAO';
  }
  return 'SEM_MANDADO_PRISAO';
}

function formatMandadoPessoa(pessoa: PopAlvoPessoa): string {
  const tm = resolveTipoMandadoPessoa(pessoa);
  if (tm === 'COM_MANDADO_PRISAO') return 'Com Mandado de Prisão';
  if (tm === 'MANDADO_APREENSAO_MENOR') return 'Mandado de Apreensão (Menor de Idade)';
  return 'Sem Mandado de Prisão';
}

function estimateRoadDist(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): { distanciaKm: number; tempoMin: number } {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const straight = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const roadKm = Math.round(straight * 1.25 * 10) / 10;
  const avgKmh = roadKm > 40 ? 68 : roadKm > 15 ? 48 : 34;
  const tempoMin = Math.max(1, Math.round((roadKm / avgKmh) * 60));
  return { distanciaKm: roadKm, tempoMin };
}

function resolveAlvoDistances(pop: PopOperacional, alvo: PopAlvoEndereco): {
  briefing: { distanciaKm: number; tempoMin: number } | null;
  hospitais: PopDistanciaPonto[];
  veterinarias: PopDistanciaPonto[];
} {
  let briefing: { distanciaKm: number; tempoMin: number } | null =
    alvo.distanciaBriefingKm != null
      ? { distanciaKm: alvo.distanciaBriefingKm, tempoMin: alvo.tempoBriefingMin ?? 0 }
      : null;

  if (
    !briefing &&
    alvo.lat != null &&
    alvo.lng != null &&
    pop.briefingLat != null &&
    pop.briefingLng != null
  ) {
    briefing = estimateRoadDist(
      Number(pop.briefingLat),
      Number(pop.briefingLng),
      Number(alvo.lat),
      Number(alvo.lng)
    );
  }

  const calcPoints = (
    existing: PopDistanciaPonto[] | undefined,
    points: PopLocalPonto[]
  ): PopDistanciaPonto[] => {
    if (Array.isArray(existing) && existing.length > 0) return existing;
    if (alvo.lat == null || alvo.lng == null) return [];
    return points
      .filter(pt => pt.lat != null && pt.lng != null)
      .map(pt => {
        const est = estimateRoadDist(
          Number(alvo.lat),
          Number(alvo.lng),
          Number(pt.lat),
          Number(pt.lng)
        );
        return {
          id: pt.id,
          nome: pt.nome,
          cidade: pt.cidade,
          distanciaKm: est.distanciaKm,
          tempoMin: est.tempoMin
        };
      })
      .sort((a, b) => a.distanciaKm - b.distanciaKm);
  };

  return {
    briefing,
    hospitais: calcPoints(alvo.distanciasHospitais, pop.hospitais || []),
    veterinarias: calcPoints(alvo.distanciasVeterinarias, pop.clinicasVeterinarias || [])
  };
}

function formatEquipeAlvoLabel(eq: PopAlvoEndereco['equipes'][number]): string {
  const quotaTxt =
    eq.quantidadePoliciais && eq.quantidadePoliciais > 0
      ? ` (Qtd. exigida: ${eq.quantidadePoliciais} policial(is))`
      : '';
  const vtrTxt =
    eq.viaturas && eq.viaturas.length > 0
      ? ` — VTR: ${eq.viaturas.map(v => v.placa || v.descricao).filter(Boolean).join(', ')}`
      : '';
  const members =
    eq.membros && eq.membros.length > 0
      ? ` — Policiais: ${eq.membros.map(m => (m.masp ? `${m.name} (MASP ${m.masp})` : m.name)).join(', ')}`
      : '';
  if (eq.origem === 'UNIDADE') {
    const base = `Unidade (${eq.equipeNome || eq.unitName || 'Própria'})`;
    return base + quotaTxt + vtrTxt + members;
  }
  if (eq.origem === 'EXTERNO') {
    return `Dept. Externo (${formatCoeLabelForReports(eq.departmentName || 'Externo')})${quotaTxt}${vtrTxt}${members}`;
  }
  return `Departamento (${formatCoeLabelForReports(eq.unitName || eq.departmentName || '')})${quotaTxt}${vtrTxt}${members}`;
}

export function buildPopNavigationUrl(
  lat?: number | null,
  lng?: number | null,
  address?: string | null
): string {
  if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
    return `https://www.google.com/maps/dir/?api=1&destination=${Number(lat)},${Number(lng)}`;
  }
  const cleanAddr = String(address || '').trim();
  if (!cleanAddr) return 'https://www.google.com/maps';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cleanAddr)}`;
}

export async function generatePopQrDataUrl(url: string): Promise<string> {
  try {
    return await QRCode.toDataURL(url, {
      width: 140,
      margin: 1,
      errorCorrectionLevel: 'M'
    });
  } catch {
    return '';
  }
}

const formatDateBr = (iso?: string | null): string => {
  if (!iso) return '-';
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const renderQrCardHtml = (
  title: string,
  subtitle: string,
  extraHtml: string,
  qrDataUrl: string,
  navUrl: string
): string => `
  <div class="qr-card">
    <div class="qr-card-info">
      <div class="qr-card-title">${escapeHtmlText(title)}</div>
      <div class="qr-card-sub">${escapeHtmlText(subtitle)}</div>
      ${extraHtml}
    </div>
    ${
      qrDataUrl
        ? `<div class="qr-box">
             <img src="${qrDataUrl}" alt="QR Code Navegação" class="qr-img" />
             <a href="${escapeHtmlText(navUrl)}" target="_blank" rel="noopener noreferrer" class="nav-link">Navegar</a>
           </div>`
        : `<div class="qr-box">
             <a href="${escapeHtmlText(navUrl)}" target="_blank" rel="noopener noreferrer" class="nav-link">Navegar</a>
           </div>`
    }
  </div>
`;

export async function printPopDocument(
  pop: PopOperacional,
  options?: { isAircraftView?: boolean; viewer?: PopWhatsAppViewerContext | null }
): Promise<void> {
  const logo = getSystemLogo();
  const isAircraftView = Boolean(options?.isAircraftView);
  const viewer = options?.viewer || null;
  const opName = pop.tituloPop || pop.codigoUnico || 'Operação Policial';

  // Pré-gera todos os QR Codes em paralelo
  const briefingNavUrl =
    pop.enderecoBriefing || (pop.briefingLat != null && pop.briefingLng != null) || pop.cidadeBriefing
      ? buildPopNavigationUrl(
          pop.briefingLat,
          pop.briefingLng,
          pop.enderecoBriefing || `${pop.cidadeBriefing || ''} - ${pop.estadoBriefing || 'MG'}`
        )
      : '';
  const briefingQr = briefingNavUrl ? await generatePopQrDataUrl(briefingNavUrl) : '';

  const hospitaisQr = await Promise.all(
    (pop.hospitais || []).map(async (h: PopLocalPonto) => {
      const url = buildPopNavigationUrl(h.lat, h.lng, h.endereco || h.nome);
      return { item: h, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const vetQr = await Promise.all(
    (pop.clinicasVeterinarias || []).map(async (v: PopLocalPonto) => {
      const url = buildPopNavigationUrl(v.lat, v.lng, v.endereco || v.nome);
      return { item: v, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const hospedagensQr = await Promise.all(
    (pop.hospedagens || []).map(async (h: PopHospedagem) => {
      const url = buildPopNavigationUrl(h.lat, h.lng, h.endereco || h.nome);
      return { item: h, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const aeroQr = await Promise.all(
    (pop.aeroportosHeliportos || []).map(async (a: PopAerodromo) => {
      const url = buildPopNavigationUrl(a.lat, a.lng, a.endereco || a.nome);
      return { item: a, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const encerramentoQr = await Promise.all(
    (pop.locaisEncerramento || []).map(async (loc: PopLocalEncerramento) => {
      const url = buildPopNavigationUrl(loc.lat, loc.lng, loc.endereco || loc.nome);
      return { item: loc, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const pernoiteAeronaveQr = await Promise.all(
    (pop.pernoiteAeronave || []).map(async (p: PopLocalPonto) => {
      const url = buildPopNavigationUrl(p.lat, p.lng, p.endereco || p.nome);
      return { item: p, url, qr: await generatePopQrDataUrl(url) };
    })
  );

  const resolveAlvoIdxLabel = (alvoId: string): string => {
    const idx = (pop.alvos || []).findIndex(a => a.id === alvoId);
    return idx >= 0 ? `Alvo #${idx + 1}` : alvoId;
  };

  const alvosQr = await Promise.all(
    (pop.alvos || []).map(async (alvo: PopAlvoEndereco) => {
      if (alvo.sigiloso) {
        return { item: alvo, url: '', qr: '', extraQrs: [] as Array<{ addr: any; url: string; qr: string }> };
      }
      const url = buildPopNavigationUrl(alvo.lat, alvo.lng, alvo.endereco);
      const extraQrs = await Promise.all(
        (alvo.enderecosAdicionais || []).map(async (addr) => {
          if (addr.sigiloso) return { addr, url: '', qr: '' };
          const aUrl = buildPopNavigationUrl(addr.lat, addr.lng, addr.endereco);
          return { addr, url: aUrl, qr: await generatePopQrDataUrl(aUrl) };
        })
      );
      return { item: alvo, url, qr: await generatePopQrDataUrl(url), extraQrs };
    })
  );

  const codeDisplay =
    pop.codigoUnico ||
    (pop.popReferenciaCodigo ? `Ref.: ${pop.popReferenciaCodigo}` : `POP-${pop.id.slice(-8)}`);

  const cidadesOpText =
    pop.cidadesOperacaoSigilosas || pop.alvosSigilosos
      ? 'Sigilo operacional (liberação 30 min após o briefing)'
      : pop.cidadeOperacaoDesconhecida
      ? 'Cidade da operação não informada / sigilosa'
      : (pop.cidadesOperacao || []).map(c => `${c.municipio}/${c.uf}`).join(' • ') || '-';

  const cidadesPernoiteText =
    (pop.cidadesPernoite || []).map(c => `${c.municipio}/${c.uf}`).join(' • ') || '-';

  const docTitle = buildStandardDocumentTitle(
    `POP ${pop.tipoPop === 'GERENCIA' ? 'DE GERÊNCIA' : 'DE APOIO'} ${codeDisplay}`
  );

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
    body { margin: 0; color: #0f172a; font-size: 11px; line-height: 1.4; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
    .header-left { display: flex; align-items: center; gap: 12px; }
    .logo { width: 54px; height: 54px; object-fit: contain; }
    .title { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; }
    .subtitle { font-size: 11px; color: #334155; font-weight: 600; }
    .code-badge { border: 2px solid #0f172a; background: #f8fafc; padding: 6px 12px; border-radius: 6px; text-align: right; }
    .code-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #475569; }
    .code-val { font-size: 14px; font-weight: 900; font-family: monospace; color: #0f172a; }
    .section { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; page-break-inside: avoid; }
    .section-title { font-size: 11px; font-weight: 800; text-transform: uppercase; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 8px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; }
    .field-lbl { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .field-val { font-size: 11px; font-weight: 600; color: #0f172a; }
    .qr-card { display: flex; justify-content: space-between; align-items: center; gap: 12px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; background: #f8fafc; page-break-inside: avoid; }
    .qr-card-info { flex: 1; }
    .qr-card-title { font-size: 12px; font-weight: 800; color: #0f172a; }
    .qr-card-sub { font-size: 10px; color: #334155; margin-top: 2px; }
    .qr-meta { font-size: 10px; color: #0f172a; margin-top: 4px; }
    .qr-box { display: flex; flex-direction: column; align-items: center; min-width: 82px; }
    .qr-img { width: 76px; height: 76px; border: 1px solid #cbd5e1; background: #fff; padding: 2px; }
    .nav-link { display: inline-block; margin-top: 4px; font-size: 10px; font-weight: 800; color: #1d4ed8; text-decoration: underline; text-transform: uppercase; }
    .wa-link { color: #047857; font-weight: 800; text-decoration: underline; }
    .alvo-box { border: 1.5px solid #334155; border-radius: 6px; padding: 10px; margin-bottom: 10px; page-break-inside: avoid; }
    .pessoa-card { border: 1px solid #cbd5e1; border-radius: 5px; padding: 7px 9px; margin-top: 6px; background: #fff; }
    .risk-badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 9px; font-weight: 800; text-transform: uppercase; background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; }
    .risk-ALTO, .risk-EXTREMO { background: #fee2e2; color: #991b1b; border-color: #ef4444; }
    .photos-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .photo-thumb { width: 92px; height: 70px; object-fit: cover; border: 1px solid #94a3b8; border-radius: 4px; }
    .tag { display: inline-block; background: #e2e8f0; color: #0f172a; font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 4px; margin: 2px 4px 2px 0; }
    .logistics-box { border: 1.5px solid #0284c7; background: #f0f9ff; border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; page-break-inside: avoid; }
    .alvo-sheet { page-break-before: always; break-before: page; }
    .alvo-sheet-header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 12px; }
    .footer { margin-top: 14px; border-top: 1px solid #cbd5e1; padding-top: 6px; font-size: 9px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      ${logo ? `<img src="${logo}" class="logo" alt="Brasão" />` : ''}
      <div>
        <div class="title">POP — PLANEJAMENTO OPERACIONAL (${pop.tipoPop === 'GERENCIA' ? 'GERÊNCIA' : 'APOIO'})</div>
        <div class="subtitle">${escapeHtmlText(formatCoeLabelForReports(pop.unidadeCriadoraNome))}${
          pop.departamentoCriadorNome
            ? ` • ${escapeHtmlText(formatCoeLabelForReports(pop.departamentoCriadorNome))}`
            : ''
        }</div>
        ${pop.tituloPop ? `<div class="subtitle">Operação: ${escapeHtmlText(pop.tituloPop)}</div>` : ''}
      </div>
    </div>
    <div class="code-badge">
      <div class="code-label">${pop.codigoUnico ? 'Código Único POP' : 'Referência POP'}</div>
      <div class="code-val">${escapeHtmlText(codeDisplay)}</div>
      <div class="code-label">Status: ${pop.status === 'ENCERRADO' ? 'ENCERRADO' : 'EM ABERTO'}</div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">1. Dados Gerais, Briefing e Localidades</div>
    <div class="grid-3">
      <div><div class="field-lbl">Responsável</div><div class="field-val">${escapeHtmlText(pop.criadorNome)} (${escapeHtmlText(pop.criadorMasp || '-')})</div></div>
      <div><div class="field-lbl">Data / Hora do Briefing</div><div class="field-val">${formatDateBr(pop.dataBriefing)} às ${escapeHtmlText(pop.horaBriefing || '-')}</div></div>
      <div><div class="field-lbl">Cidade do Briefing</div><div class="field-val">${escapeHtmlText(pop.cidadeBriefing ? `${pop.cidadeBriefing}/${pop.estadoBriefing || 'MG'}` : '-')}</div></div>
      ${
        pop.dataSaidaUnidade || pop.horaSaidaUnidade
          ? `<div><div class="field-lbl">Saída da Unidade</div><div class="field-val">${formatDateBr(pop.dataSaidaUnidade)} às ${escapeHtmlText(pop.horaSaidaUnidade || '-')}</div></div>`
          : ''
      }
      <div><div class="field-lbl">Cidades da Operação</div><div class="field-val">${escapeHtmlText(cidadesOpText)}</div></div>
      <div><div class="field-lbl">Cidades Sugeridas p/ Pernoite</div><div class="field-val">${escapeHtmlText(cidadesPernoiteText)}</div></div>
    </div>
    ${
      pop.departamentosOperacao && pop.departamentosOperacao.length > 0
        ? `<div style="margin-top:8px;"><div class="field-lbl">Departamentos da Operação</div><div>${pop.departamentosOperacao
            .map(d => `<span class="tag">${escapeHtmlText(formatCoeLabelForReports(d))}</span>`)
            .join('')}</div></div>`
        : ''
    }
    ${
      briefingNavUrl
        ? `<div style="margin-top:8px;">${renderQrCardHtml(
            'Local do Briefing',
            pop.enderecoBriefing || `${pop.cidadeBriefing || ''}/${pop.estadoBriefing || 'MG'}`,
            pop.briefingLat != null && pop.briefingLng != null
              ? `<div class="qr-meta">Coordenadas: ${Number(pop.briefingLat).toFixed(6)}, ${Number(pop.briefingLng).toFixed(6)}</div>`
              : '',
            briefingQr,
            briefingNavUrl
          )}</div>`
        : ''
    }
  </div>

  ${
    pop.autoridadeSigilosa
      ? `<div class="section">
          <div class="section-title">Autoridade Responsável pela Operação</div>
          <div class="field-val">Sigilo operacional — identificação liberada automaticamente no horário de início do briefing.</div>
        </div>`
      : pop.autoridadeResponsavel && (pop.autoridadeResponsavel.name || pop.autoridadeResponsavel.cargo)
      ? `<div class="section">
          <div class="section-title">Autoridade Responsável pela Operação</div>
          <div class="grid-3">
            <div><div class="field-lbl">Cargo</div><div class="field-val">${escapeHtmlText(pop.autoridadeResponsavel.cargo || '-')}</div></div>
            <div><div class="field-lbl">Nome</div><div class="field-val">${escapeHtmlText(pop.autoridadeResponsavel.name || '-')}${pop.autoridadeResponsavel.masp ? ` (MASP ${escapeHtmlText(pop.autoridadeResponsavel.masp)})` : ''}</div></div>
            <div><div class="field-lbl">Telefone / WhatsApp</div><div class="field-val">${renderWhatsAppHtml(pop.autoridadeResponsavel.telefone, viewer, opName)}</div></div>
          </div>
          ${
            Array.isArray(pop.gestoresAuxiliares) && pop.gestoresAuxiliares.length > 0
              ? `<div style="margin-top:8px; border-top:1px solid #e2e8f0; padding-top:6px;">
                  <div class="field-lbl" style="margin-bottom:4px;">Gestores Auxiliares com Plenos Poderes</div>
                  ${pop.gestoresAuxiliares
                    .map(
                      (g) =>
                        `<div style="margin-top:2px;"><strong>${escapeHtmlText(g.cargo ? `${g.cargo} — ` : '')}${escapeHtmlText(g.name)}</strong>${
                          g.masp ? ` (MASP ${escapeHtmlText(g.masp)})` : ''
                        }${g.telefone ? ` • ${renderWhatsAppHtml(g.telefone, viewer, opName)}` : ''}</div>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>`
      : Array.isArray(pop.gestoresAuxiliares) && pop.gestoresAuxiliares.length > 0
      ? `<div class="section">
          <div class="section-title">Gestores Auxiliares com Plenos Poderes</div>
          ${pop.gestoresAuxiliares
            .map(
              (g) =>
                `<div style="margin-top:2px;"><strong>${escapeHtmlText(g.cargo ? `${g.cargo} — ` : '')}${escapeHtmlText(g.name)}</strong>${
                  g.masp ? ` (MASP ${escapeHtmlText(g.masp)})` : ''
                }${g.telefone ? ` • ${renderWhatsAppHtml(g.telefone, viewer, opName)}` : ''}</div>`
            )
            .join('')}
        </div>`
      : ''
  }

  ${
    (pop.contatoLogistica && (pop.contatoLogistica.name || pop.contatoLogistica.telefone)) ||
    (pop.contatosLogisticaApoio && pop.contatosLogisticaApoio.length > 0)
      ? `<div class="logistics-box">
          <div class="section-title" style="color:#0369a1; border-bottom-color:#bae6fd;">Contatos para Logística</div>
          ${
            pop.contatoLogistica && (pop.contatoLogistica.name || pop.contatoLogistica.telefone)
              ? `<div class="grid-3">
                  <div><div class="field-lbl">Cargo (Gerência)</div><div class="field-val">${escapeHtmlText(pop.contatoLogistica.cargo || '-')}</div></div>
                  <div><div class="field-lbl">Nome</div><div class="field-val">${escapeHtmlText(pop.contatoLogistica.name || '-')}</div></div>
                  <div><div class="field-lbl">Telefone / WhatsApp</div><div class="field-val">${renderWhatsAppHtml(pop.contatoLogistica.telefone, viewer, opName)}</div></div>
                </div>`
              : ''
          }
          ${
            (pop.contatosLogisticaApoio || []).length > 0
              ? `<div style="margin-top:8px; border-top:1px solid #bae6fd; padding-top:6px;">
                  <div class="field-lbl" style="margin-bottom:4px;">Contatos de Logística / Apoio</div>
                  ${(pop.contatosLogisticaApoio || [])
                    .map(c => {
                      const fnLbl =
                        c.funcao === 'LOGISTICA_DEPARTAMENTO'
                          ? 'Logística do Departamento'
                          : c.funcao === 'LOGISTICA_UNIDADE'
                          ? 'Logística da Unidade'
                          : c.funcao === 'LOGISTICA_ALVO'
                          ? 'Logística do Alvo'
                          : 'Chefe de Equipe';
                      return `<div style="margin-top:2px;"><strong>${escapeHtmlText(fnLbl)}:</strong> ${escapeHtmlText(
                        `${c.cargo ? `${c.cargo} ` : ''}${c.name || '-'}`
                      )}${c.telefone ? ` • ${renderWhatsAppHtml(c.telefone, viewer, opName)}` : ''}${
                        c.unitName ? ` (${escapeHtmlText(formatCoeLabelForReports(c.unitName))})` : ''
                      }</div>`;
                    })
                    .join('')}
                </div>`
              : ''
          }
        </div>`
      : ''
  }

  ${(() => {
    const tiposDemanda = resolveTiposDemanda(pop);
    const hasEscoltaMat = tiposDemanda.includes('Escolta de materiais');
    const externalDepts = (pop.departamentosApoio || []).filter(
      d =>
        d.departmentId !== pop.departamentoCriadorId &&
        !(pop.unidadesApoio || []).some(u => u.departmentId === d.departmentId)
    );
    return `
  ${
    pop.tipoPop === 'APOIO' ||
    pop.origemDemanda ||
    tiposDemanda.length > 0 ||
    (pop.equipesUnidade || []).length > 0 ||
    (pop.viaturas || []).length > 0
      ? `<div class="section">
          <div class="section-title">2. Origem, Tipo(s) de Demanda, Equipes e Meios Empregados</div>
          <div class="grid-2">
            <div><div class="field-lbl">Origem da Demanda</div><div class="field-val">${escapeHtmlText(pop.origemDemanda || '-')}${
              pop.origemDemandaDescricao ? ` — ${escapeHtmlText(pop.origemDemandaDescricao)}` : ''
            }</div></div>
            <div><div class="field-lbl">Tipo(s) de Demanda</div><div class="field-val">${escapeHtmlText(
              tiposDemanda.join(' • ') || '-'
            )}${
              hasEscoltaMat && pop.escoltaMaterialSubtipo
                ? ` (Escolta de Materiais: ${escapeHtmlText(pop.escoltaMaterialSubtipo)})`
                : ''
            }</div></div>
          </div>
          ${
            (pop.equipesUnidade || []).length > 0
              ? `<div style="margin-top:8px;"><div class="field-lbl">Equipes da Unidade</div>${pop.equipesUnidade
                  .map(
                    eq =>
                      `<div style="margin-top:4px;"><strong>${escapeHtmlText(eq.nome)}:</strong> ${(eq.membros || [])
                        .map(m => `${escapeHtmlText(m.name)}${m.masp ? ` (${escapeHtmlText(m.masp)})` : ''}`)
                        .join(', ')}</div>`
                  )
                  .join('')}</div>`
              : ''
          }
          ${
            (pop.viaturas || []).length > 0
              ? `<div style="margin-top:8px;"><div class="field-lbl">Viaturas</div><div>${pop.viaturas
                  .map(v => `<span class="tag">${escapeHtmlText(v.placa)} — ${escapeHtmlText(v.descricao)}</span>`)
                  .join('')}</div></div>`
              : ''
          }
          ${
            (pop.aeronaves || []).length > 0
              ? `<div style="margin-top:8px;"><div class="field-lbl">Aeronaves</div><div>${pop.aeronaves
                  .map(a => `<span class="tag">${escapeHtmlText(a.tipo)} • ${escapeHtmlText(a.prefixo)}</span>`)
                  .join('')}</div></div>`
              : ''
          }
        </div>`
      : ''
  }

  ${
    pop.preveApoio && ((pop.unidadesApoio || []).length > 0 || externalDepts.length > 0)
      ? `<div class="section">
          <div class="section-title">Unidades / Departamentos em Apoio</div>
          <div>
            ${(pop.unidadesApoio || [])
              .map(
                u =>
                  `<span class="tag">${escapeHtmlText(formatCoeLabelForReports(u.unitName))} (${escapeHtmlText(
                    formatCoeLabelForReports(u.departmentName)
                  )})</span>`
              )
              .join('')}
            ${externalDepts
              .map(
                d =>
                  `<span class="tag">Dept. Externo: ${escapeHtmlText(
                    formatCoeLabelForReports(d.departmentName)
                  )}</span>`
              )
              .join('')}
          </div>
        </div>`
      : ''
  }`;
  })()}

  ${
    hospedagensQr.length > 0
      ? `<div class="section">
          <div class="section-title">Hospedagens / Pernoite (${hospedagensQr.length})</div>
          ${hospedagensQr
            .map(({ item: h, url, qr }) => {
              const distHosp =
                h.distanciaBriefingKm != null
                  ? { km: h.distanciaBriefingKm, min: h.tempoBriefingMin }
                  : h.lat != null &&
                    h.lng != null &&
                    pop.briefingLat != null &&
                    pop.briefingLng != null
                  ? (() => {
                      const est = estimateRoadDist(
                        Number(h.lat),
                        Number(h.lng),
                        Number(pop.briefingLat),
                        Number(pop.briefingLng)
                      );
                      return { km: est.distanciaKm, min: est.tempoMin };
                    })()
                  : null;
              return renderQrCardHtml(
                h.nome,
                h.endereco,
                `<div class="qr-meta">
                  ${h.rating != null ? `Avaliação: ★ ${h.rating.toFixed(1)}${h.userRatingCount ? ` (${h.userRatingCount})` : ''} • ` : ''}
                  Valor: ${escapeHtmlText(h.precoInformado || h.precoEstimado || 'Consultar')}
                  ${
                    distHosp
                      ? ` • Hospedagem → Briefing: ${distHosp.km} km (${distHosp.min ?? '-'} min)`
                      : ''
                  }
                </div>`,
                qr,
                url
              );
            })
            .join('')}
        </div>`
      : ''
  }

  ${
    pop.hospitaisSigilosos && hospitaisQr.length === 0
      ? `<div class="section">
          <div class="section-title">Hospitais e Clínicas de Referência</div>
          <div class="field-val">Sigilo operacional — liberados automaticamente 30 minutos após o início do briefing.</div>
        </div>`
      : hospitaisQr.length > 0
      ? `<div class="section">
          <div class="section-title">Hospitais e Clínicas de Referência (${hospitaisQr.length})</div>
          ${hospitaisQr
            .map(({ item: h, url, qr }) =>
              renderQrCardHtml(
                `${h.nome}${h.cidade ? ` (${h.cidade}${h.uf ? `/${h.uf}` : ''})` : ''}`,
                h.endereco,
                h.telefone ? `<div class="qr-meta">Tel.: ${escapeHtmlText(h.telefone)}</div>` : '',
                qr,
                url
              )
            )
            .join('')}
        </div>`
      : ''
  }

  ${
    pop.hospitaisSigilosos && vetQr.length === 0 && pop.empregoCanino
      ? `<div class="section">
          <div class="section-title">Clínicas / Hospitais Veterinários — Suporte K9</div>
          <div class="field-val">Sigilo operacional — liberadas automaticamente 30 minutos após o início do briefing.</div>
        </div>`
      : vetQr.length > 0
      ? `<div class="section">
          <div class="section-title">Clínicas / Hospitais Veterinários — Suporte K9 (${vetQr.length})</div>
          ${vetQr
            .map(({ item: v, url, qr }) =>
              renderQrCardHtml(
                `${v.nome}${v.cidade ? ` (${v.cidade}${v.uf ? `/${v.uf}` : ''})` : ''}`,
                v.endereco,
                v.telefone ? `<div class="qr-meta">Tel.: ${escapeHtmlText(v.telefone)}</div>` : '',
                qr,
                url
              )
            )
            .join('')}
        </div>`
      : ''
  }

  ${
    aeroQr.length > 0 || pernoiteAeronaveQr.length > 0 || (pop.pontosTaticosAereo || []).length > 0
      ? `<div class="section">
          <div class="section-title">Apoio Aerotático — Aeródromos, Pernoite e Pontos Táticos</div>
          ${aeroQr
            .map(({ item: a, url, qr }) =>
              renderQrCardHtml(
                `${a.tipo} — ${a.nome}`,
                a.endereco,
                a.lat != null && a.lng != null
                  ? `<div class="qr-meta">Coordenadas: ${Number(a.lat).toFixed(6)}, ${Number(a.lng).toFixed(6)}</div>`
                  : '',
                qr,
                url
              )
            )
            .join('')}
          ${pernoiteAeronaveQr
            .map(({ item: p, url, qr }) =>
              renderQrCardHtml(
                `Pernoite da Aeronave — ${p.nome || 'Local demarcado'}`,
                p.endereco || '-',
                p.lat != null && p.lng != null
                  ? `<div class="qr-meta">Coordenadas: ${Number(p.lat).toFixed(6)}, ${Number(p.lng).toFixed(6)}</div>`
                  : '',
                qr,
                url
              )
            )
            .join('')}
          ${
            (pop.pontosTaticosAereo || []).length > 0
              ? `<div style="margin-top:8px;">
                  <div class="field-lbl" style="margin-bottom:4px;">Pontos Táticos Demarcados pelo Aerotático (${(pop.pontosTaticosAereo || []).length})</div>
                  ${(pop.pontosTaticosAereo || [])
                    .map(
                      pt =>
                        `<div class="qr-meta"><strong>[${escapeHtmlText(pt.tipo)}] ${escapeHtmlText(pt.nome)}</strong> — Coord.: ${Number(pt.lat).toFixed(6)}, ${Number(pt.lng).toFixed(6)}${
                          pt.observacao ? ` • ${escapeHtmlText(pt.observacao)}` : ''
                        }</div>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>`
      : ''
  }

  ${
    (pop.distanciasEntreAlvos || []).length > 0
      ? `<div class="section">
          <div class="section-title">Distâncias Entre Alvos (Planejamento de Deslocamento / K9)</div>
          ${(pop.distanciasEntreAlvos || [])
            .map(
              d =>
                `<div class="qr-meta"><strong>${escapeHtmlText(resolveAlvoIdxLabel(d.alvoAId))} → ${escapeHtmlText(resolveAlvoIdxLabel(d.alvoBId))}:</strong> ${d.distanciaKm} km${
                  d.tempoVooMin != null ? ` (~${d.tempoVooMin} min voo)` : ''
                }</div>`
            )
            .join('')}
        </div>`
      : ''
  }

  ${
    pop.locaisEncerramentoSigilosos && encerramentoQr.length === 0
      ? `<div class="section">
          <div class="section-title">Locais de Encerramento</div>
          <div class="field-val">Sigilo operacional — liberados automaticamente 30 minutos após o início do briefing.</div>
        </div>`
      : encerramentoQr.length > 0
      ? `<div class="section">
          <div class="section-title">Locais de Encerramento (${encerramentoQr.length})</div>
          ${encerramentoQr
            .map(({ item: loc, url, qr }) => {
              const tiposLabel =
                Array.isArray(loc.tiposDescricao) && loc.tiposDescricao.length > 0
                  ? loc.tiposDescricao.join(' • ')
                  : loc.tipoDescricao || loc.descricaoTipo || 'Todos';
              return renderQrCardHtml(
                `${loc.nome || 'Local de Encerramento'} — [${tiposLabel}]`,
                loc.endereco || `${loc.cidade || ''}${loc.uf ? `/${loc.uf}` : ''}`,
                `${
                  loc.lat != null && loc.lng != null
                    ? `<div class="qr-meta">Coordenadas: ${Number(loc.lat).toFixed(6)}, ${Number(loc.lng).toFixed(6)}</div>`
                    : ''
                }${loc.observacao ? `<div class="qr-meta">Obs.: ${escapeHtmlText(loc.observacao)}</div>` : ''}`,
                qr,
                url
              );
            })
            .join('')}
        </div>`
      : ''
  }

  ${
    pop.informacoesComplementares || pop.observacoes
      ? `<div class="section">
          <div class="section-title">Informações Complementares e Observações</div>
          ${
            pop.informacoesComplementares
              ? `<div><div class="field-lbl">Informações Complementares</div><div class="field-val" style="white-space:pre-wrap;">${escapeHtmlText(
                  pop.informacoesComplementares
                )}</div></div>`
              : ''
          }
          ${
            pop.observacoes
              ? `<div style="margin-top:6px;"><div class="field-lbl">Observações</div><div class="field-val" style="white-space:pre-wrap;">${escapeHtmlText(
                  pop.observacoes
                )}</div></div>`
              : ''
          }
        </div>`
      : ''
  }

  ${
    alvosQr.length > 0
      ? alvosQr
          .map(({ item: alvo, url, qr }, idx) => {
            const equipesHtml =
              (alvo.equipes || []).length > 0
                ? `<div style="margin-top:6px;"><div class="field-lbl">Equipes Designadas</div>${alvo.equipes
                    .map(eq => `<span class="tag">${escapeHtmlText(formatEquipeAlvoLabel(eq))}</span>`)
                    .join('')}</div>`
                : '';

            if (alvo.sigiloso) {
              const qtdAlvos = alvo.quantidadeAlvosNoEndereco ?? (alvo.pessoas || []).length;
              const riscosHtml = (alvo.periculosidades || [])
                .map(r => `<span class="risk-badge risk-${escapeHtmlText(r)}">Risco: ${escapeHtmlText(r)}</span>`)
                .join(' ');
              return `
                <div class="alvo-sheet">
                  <div class="alvo-sheet-header">
                    <div>
                      <div class="title" style="font-size:13px;">ENDEREÇO ALVO #${idx + 1} DE ${alvosQr.length} — SIGILO OPERACIONAL</div>
                      <div class="subtitle">${escapeHtmlText(pop.tituloPop || 'Planejamento Operacional')} • ${escapeHtmlText(formatCoeLabelForReports(pop.unidadeCriadoraNome))}</div>
                    </div>
                    <div class="code-badge" style="padding:4px 10px;">
                      <div class="code-label">POP</div>
                      <div class="code-val" style="font-size:12px;">${escapeHtmlText(codeDisplay)}</div>
                    </div>
                  </div>
                  <div class="alvo-box">
                    <div class="qr-card-title">Dados sigilosos até 30 minutos após o horário do briefing</div>
                    <div class="qr-meta" style="margin-top:6px;"><strong>Quantidade de alvos neste endereço:</strong> ${qtdAlvos}</div>
                    <div class="qr-meta" style="margin-top:4px;"><strong>Periculosidade(s):</strong> ${riscosHtml || 'Não informada'}</div>
                    ${equipesHtml}
                  </div>
                </div>
              `;
            }

            const possuiBusca = resolvePossuiMandadoBusca(alvo);
            const dists = resolveAlvoDistances(pop, alvo);
            const coordsText =
              alvo.lat != null && alvo.lng != null
                ? `Coordenadas: ${Number(alvo.lat).toFixed(6)}, ${Number(alvo.lng).toFixed(6)}`
                : 'Coordenadas não informadas';
            const flightText =
              alvo.distanciaReferenciaKm != null
                ? ` • Distância aérea: ${alvo.distanciaReferenciaKm} km (Tempo aprox. voo: ${alvo.tempoVooAproximadoMin || '-'} min)`
                : '';

            const distParts: string[] = [];
            if (dists.briefing) {
              distParts.push(
                `Briefing → Alvo: ${dists.briefing.distanciaKm} km (~${dists.briefing.tempoMin || '-'} min)`
              );
            }
            if (dists.hospitais.length > 0) {
              const h0 = dists.hospitais[0];
              distParts.push(
                `Alvo → Hospital (${h0.nome}${h0.cidade ? ` - ${h0.cidade}` : ''}): ${h0.distanciaKm} km (~${h0.tempoMin} min)`
              );
            }
            if (dists.veterinarias.length > 0) {
              const v0 = dists.veterinarias[0];
              distParts.push(
                `Alvo → Clínica Vet (${v0.nome}${v0.cidade ? ` - ${v0.cidade}` : ''}): ${v0.distanciaKm} km (~${v0.tempoMin} min)`
              );
            }
            const distancesHtml =
              distParts.length > 0
                ? `<div class="qr-meta"><strong>Distâncias:</strong> ${escapeHtmlText(
                    distParts.join(' | ')
                  )}</div>`
                : '';

            const guiaHtml = alvo.guia
              ? `<div style="margin-top:6px;"><div class="field-lbl">Guia de Navegação${
                  alvo.guia.externo ? ' [Guia Externo]' : ''
                }</div><div class="field-val">${escapeHtmlText(
                  `${alvo.guia.cargo ? `${alvo.guia.cargo} — ` : ''}${alvo.guia.name}${
                    alvo.guia.masp ? ` (MASP ${alvo.guia.masp})` : ''
                  }${alvo.guia.unitName ? ` — ${formatCoeLabelForReports(alvo.guia.unitName)}` : ''}`
                )}${alvo.guia.telefone ? ` • ${renderWhatsAppHtml(alvo.guia.telefone, viewer, opName)}` : ''}</div></div>`
              : '';

            const tacticalLines = formatTacticalIntelLines(alvo.inteligenciaTatica);
            const tacticalHtml =
              tacticalLines.length > 0
                ? `<div style="margin-top:6px; border:1px solid #fde68a; background:#fffbeb; border-radius:5px; padding:6px 8px;">
                    <div class="field-lbl" style="color:#92400e;">Inteligência Tática e Características do Imóvel</div>
                    ${tacticalLines.map((l) => `<div class="qr-meta">${escapeHtmlText(l)}</div>`).join('')}
                  </div>`
                : '';

            const vehLine = formatVehiclesLine(alvo.veiculos);
            const vehiclesHtml = vehLine
              ? `<div style="margin-top:6px;"><div class="field-lbl">Veículos Alvo</div><div class="field-val">${escapeHtmlText(vehLine)}</div></div>`
              : '';

            const alvoExtraInfoHtml = alvo.informacoesComplementares
              ? `<div style="margin-top:6px;"><div class="field-lbl">Informações Complementares do Alvo</div><div class="field-val" style="white-space:pre-wrap;">${escapeHtmlText(
                  alvo.informacoesComplementares
                )}</div></div>`
              : '';

            const caninoTagHtml = alvo.solicitarApoioCanino
              ? `<div style="margin-top:4px;"><span class="tag" style="background:#fef3c7;color:#92400e;border:1px solid #f59e0b;">APOIO CANINO (K9) SOLICITADO</span></div>`
              : '';

            const propPhotosHtml =
              (alvo.fotosImovel || []).length > 0
                ? `<div style="margin-top:6px;"><div class="field-lbl">Fotos do Imóvel</div><div class="photos-row">${alvo.fotosImovel
                    .map(src => `<img src="${src}" class="photo-thumb" alt="Imóvel" />`)
                    .join('')}</div></div>`
                : '';
            const pessoasHtml = (alvo.pessoas || [])
              .map(
                (p, pIdx) => `
                <div class="pessoa-card">
                  <div>
                    <strong>Alvo ${idx + 1}.${pIdx + 1}: ${escapeHtmlText(p.nome || 'Não identificado')}</strong>
                    ${p.cpf ? ` • CPF: ${escapeHtmlText(p.cpf)}` : ''}
                    &nbsp;<span class="risk-badge risk-${escapeHtmlText(p.grauRisco)}">Risco: ${escapeHtmlText(p.grauRisco)}</span>
                  </div>
                  <div class="qr-meta"><strong>Mandado (Indivíduo):</strong> ${escapeHtmlText(
                    formatMandadoPessoa(p)
                  )}${p.possuiMandadoBusca ? ' • Com Mandado de Busca' : ''}${
                    p.possuiArma
                      ? ` • Arma: ${p.armaNivel === 'CERTEZA' ? 'CERTEZA' : 'SUSPEITA'}${
                          p.armaDescricao ? ` (${escapeHtmlText(p.armaDescricao)})` : ''
                        }`
                      : ''
                  }</div>
                  ${
                    (p.fotosAlvo || []).length > 0
                      ? `<div class="photos-row">${p.fotosAlvo
                          .map(src => `<img src="${src}" class="photo-thumb" alt="Alvo" />`)
                          .join('')}</div>`
                      : ''
                  }
                </div>
              `
              )
              .join('');

            const extraAddrsHtml = (alvosQr[idx]?.extraQrs || [])
              .map(({ addr, url: aUrl, qr: aQr }, aIdx) => {
                const aTacLines = formatTacticalIntelLines(addr.inteligenciaTatica);
                const aVeh = formatVehiclesLine(addr.veiculos);
                const aGuia = addr.guia
                  ? `<div class="qr-meta"><strong>Guia:</strong> ${escapeHtmlText(
                      `${addr.guia.cargo ? `${addr.guia.cargo} — ` : ''}${addr.guia.name}`
                    )}${addr.guia.telefone ? ` • ${renderWhatsAppHtml(addr.guia.telefone, viewer, opName)}` : ''}</div>`
                  : '';
                const aEquipes =
                  Array.isArray(addr.equipes) && addr.equipes.length > 0
                    ? `<div class="qr-meta"><strong>Equipes:</strong> ${escapeHtmlText(
                        addr.equipes.map(formatEquipeAlvoLabel).join('; ')
                      )}</div>`
                    : '';
                return `
                  <div style="margin-top:8px; border:1px dashed #64748b; border-radius:6px; padding:8px;">
                    ${renderQrCardHtml(
                      `${addr.rotulo || `Endereço Adicional #${aIdx + 2}`} — ${
                        addr.possuiMandadoBusca ? 'COM MANDADO DE BUSCA' : 'SEM MANDADO DE BUSCA'
                      }`,
                      addr.endereco || '-',
                      `${
                        addr.lat != null && addr.lng != null
                          ? `<div class="qr-meta">Coordenadas: ${Number(addr.lat).toFixed(6)}, ${Number(addr.lng).toFixed(6)}</div>`
                          : ''
                      }${aGuia}${aEquipes}${aVeh ? `<div class="qr-meta"><strong>Veículos:</strong> ${escapeHtmlText(aVeh)}</div>` : ''}${
                        aTacLines.length > 0
                          ? `<div class="qr-meta"><strong>Tática:</strong> ${escapeHtmlText(aTacLines.join(' | '))}</div>`
                          : ''
                      }`,
                      aQr,
                      aUrl
                    )}
                  </div>
                `;
              })
              .join('');

            const prioridadeLbl = alvo.prioridadeAlvo === 'PESSOA' ? 'PRIORIDADE: PESSOA' : 'PRIORIDADE: IMÓVEL';

            return `
              <div class="alvo-sheet">
                <div class="alvo-sheet-header">
                  <div>
                    <div class="title" style="font-size:13px;">ALVO #${idx + 1} DE ${alvosQr.length} (${prioridadeLbl})${
                      isAircraftView ? ' — APOIO AÉREO' : ''
                    }</div>
                    <div class="subtitle">${escapeHtmlText(pop.tituloPop || 'Planejamento Operacional')} • ${escapeHtmlText(formatCoeLabelForReports(pop.unidadeCriadoraNome))}</div>
                  </div>
                  <div class="code-badge" style="padding:4px 10px;">
                    <div class="code-label">POP</div>
                    <div class="code-val" style="font-size:12px;">${escapeHtmlText(codeDisplay)}</div>
                  </div>
                </div>
                <div class="alvo-box">
                  ${renderQrCardHtml(
                    `Endereço Alvo #${idx + 1} — ${
                      possuiBusca ? 'COM MANDADO DE BUSCA' : 'SEM MANDADO DE BUSCA'
                    }`,
                    alvo.endereco || '-',
                    `<div class="qr-meta">${escapeHtmlText(coordsText + flightText)}</div>${distancesHtml}`,
                    qr,
                    url
                  )}
                  ${caninoTagHtml}
                  ${tacticalHtml}
                  ${vehiclesHtml}
                  ${alvoExtraInfoHtml}
                  ${propPhotosHtml}
                  ${pessoasHtml}
                  ${guiaHtml}
                  ${equipesHtml}
                  ${extraAddrsHtml}
                </div>
              </div>
            `;
          })
          .join('')
      : ''
  }

  <div class="footer">
    <span>Documento Operacional Restrito • Gerado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span>
    <span>${escapeHtmlText(codeDisplay)}</span>
  </div>
</body>
</html>
  `;

  printDocumentInPage(html, docTitle);
}

export async function downloadPopPdf(
  pop: PopOperacional,
  options?: { isAircraftView?: boolean; viewer?: PopWhatsAppViewerContext | null }
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;
  const viewer = options?.viewer || null;
  const opName = pop.tituloPop || pop.codigoUnico || 'Operação Policial';

  const drawWhatsAppLinkLine = (label: string, phone?: string | null) => {
    const clean = String(phone || '').trim();
    if (!clean) return;
    const waUrl = buildPopWhatsAppUrl(clean, viewer, opName);
    if (!waUrl) return;
    ensureSpace(6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(4, 120, 87);
    const linkText = `${label}: ${clean} (Abrir WhatsApp)`;
    doc.textWithLink(linkText, margin + 2, y, { url: waUrl });
    const w = doc.getTextWidth(linkText);
    doc.setDrawColor(4, 120, 87);
    doc.line(margin + 2, y + 0.6, margin + 2 + w, y + 0.6);
    doc.setTextColor(15, 23, 42);
    y += 4.8;
  };

  const codeDisplay =
    pop.codigoUnico ||
    (pop.popReferenciaCodigo ? `Ref.: ${pop.popReferenciaCodigo}` : `POP-${pop.id.slice(-8)}`);

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 14) {
      doc.addPage();
      y = 14;
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`POP ${codeDisplay} — ${formatCoeLabelForReports(pop.unidadeCriadoraNome)}`, margin, 9);
      doc.setTextColor(15, 23, 42);
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text(title.toUpperCase(), margin + 2.5, y + 4.5);
    doc.setTextColor(15, 23, 42);
    y += 9;
  };

  const drawKeyValue = (label: string, value: string) => {
    const lines = doc.splitTextToSize(`${label}: ${value || '-'}`, contentWidth);
    ensureSpace(lines.length * 4.2 + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(lines, margin, y);
    y += lines.length * 4.2 + 1.5;
  };

  const drawLocationCardWithQr = async (
    title: string,
    address: string,
    extraLines: string[],
    lat?: number | null,
    lng?: number | null
  ) => {
    const navUrl = buildPopNavigationUrl(lat, lng, address || title);
    const qrDataUrl = await generatePopQrDataUrl(navUrl);
    const textWidth = contentWidth - 30;
    const titleLines = doc.splitTextToSize(title, textWidth);
    const addrLines = doc.splitTextToSize(address || '-', textWidth);
    const extraWrapped: string[] = [];
    for (const ex of extraLines) {
      if (!ex) continue;
      extraWrapped.push(...doc.splitTextToSize(ex, textWidth));
    }
    const textHeight = (titleLines.length + addrLines.length + extraWrapped.length) * 4 + 4;
    const cardHeight = Math.max(29, textHeight + 3);
    ensureSpace(cardHeight + 3);

    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, contentWidth, cardHeight, 2, 2, 'FD');

    let ty = y + 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(titleLines, margin + 3, ty);
    ty += titleLines.length * 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(addrLines, margin + 3, ty);
    ty += addrLines.length * 4;

    if (extraWrapped.length > 0) {
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(extraWrapped, margin + 3, ty);
    }

    // QR Code + link clicável "Navegar" imediatamente abaixo
    const qrSize = 20;
    const qrX = margin + contentWidth - qrSize - 4;
    const qrY = y + 2.5;
    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(29, 78, 216);
    doc.textWithLink('Navegar', qrX + 3, qrY + qrSize + 4.2, { url: navUrl });
    doc.setTextColor(15, 23, 42);

    y += cardHeight + 3;
  };

  // Cabeçalho
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(
    `POP — PLANEJAMENTO OPERACIONAL (${pop.tipoPop === 'GERENCIA' ? 'GERÊNCIA' : 'APOIO'})`,
    margin,
    y
  );
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `${formatCoeLabelForReports(pop.unidadeCriadoraNome)}${
      pop.departamentoCriadorNome ? ` • ${formatCoeLabelForReports(pop.departamentoCriadorNome)}` : ''
    }`,
    margin,
    y
  );
  y += 5;

  // Destaque Código Único POP
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(217, 119, 6);
  doc.roundedRect(margin, y, contentWidth, 9, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(120, 53, 15);
  doc.text(
    `${pop.codigoUnico ? 'CÓDIGO ÚNICO POP' : 'REFERÊNCIA POP'}: ${codeDisplay}   |   STATUS: ${
      pop.status === 'ENCERRADO' ? 'ENCERRADO' : 'EM ABERTO'
    }`,
    margin + 3,
    y + 6
  );
  doc.setTextColor(15, 23, 42);
  y += 12;

  // 1. Dados Gerais e Briefing
  drawSectionHeader('1. Dados Gerais, Briefing e Localidades');
  if (pop.tituloPop) drawKeyValue('Operação', pop.tituloPop);
  drawKeyValue('Responsável', `${pop.criadorNome} (MASP: ${pop.criadorMasp || '-'})`);
  drawKeyValue('Briefing', `${formatDateBr(pop.dataBriefing)} às ${pop.horaBriefing || '-'} — ${pop.cidadeBriefing || '-'}/${pop.estadoBriefing || 'MG'}`);
  if (pop.dataSaidaUnidade || pop.horaSaidaUnidade) {
    drawKeyValue('Saída da Unidade', `${formatDateBr(pop.dataSaidaUnidade)} às ${pop.horaSaidaUnidade || '-'}`);
  }
  const cidadesOpText =
    pop.cidadesOperacaoSigilosas || pop.alvosSigilosos
      ? 'Sigilo operacional (liberacao 30 min apos o briefing)'
      : pop.cidadeOperacaoDesconhecida
      ? 'Não informada / sigilosa'
      : (pop.cidadesOperacao || []).map(c => `${c.municipio}/${c.uf}`).join(', ') || '-';
  drawKeyValue('Cidades da Operação', cidadesOpText);
  if ((pop.departamentosOperacao || []).length > 0) {
    drawKeyValue('Departamentos da Operação', pop.departamentosOperacao.map(formatCoeLabelForReports).join(', '));
  }
  if ((pop.cidadesPernoite || []).length > 0) {
    drawKeyValue('Cidades p/ Pernoite', pop.cidadesPernoite.map(c => `${c.municipio}/${c.uf}`).join(', '));
  }

  if (pop.enderecoBriefing || (pop.briefingLat != null && pop.briefingLng != null) || pop.cidadeBriefing) {
    await drawLocationCardWithQr(
      'Local do Briefing',
      pop.enderecoBriefing || `${pop.cidadeBriefing || ''}/${pop.estadoBriefing || 'MG'}`,
      pop.briefingLat != null && pop.briefingLng != null
        ? [`Coordenadas: ${Number(pop.briefingLat).toFixed(6)}, ${Number(pop.briefingLng).toFixed(6)}`]
        : [],
      pop.briefingLat,
      pop.briefingLng
    );
  }

  if (pop.autoridadeSigilosa) {
    drawSectionHeader('Autoridade Responsavel pela Operacao');
    drawKeyValue(
      'Sigilo Operacional',
      'Identificacao liberada automaticamente no horario de inicio do briefing.'
    );
  } else if (pop.autoridadeResponsavel && (pop.autoridadeResponsavel.name || pop.autoridadeResponsavel.cargo)) {
    drawSectionHeader('Autoridade Responsavel pela Operacao');
    drawKeyValue(
      'Autoridade',
      `${pop.autoridadeResponsavel.cargo ? `${pop.autoridadeResponsavel.cargo} — ` : ''}${
        pop.autoridadeResponsavel.name || '-'
      }${pop.autoridadeResponsavel.masp ? ` (MASP ${pop.autoridadeResponsavel.masp})` : ''}`
    );
    drawWhatsAppLinkLine('WhatsApp Autoridade', pop.autoridadeResponsavel.telefone);
  }

  if (Array.isArray(pop.gestoresAuxiliares) && pop.gestoresAuxiliares.length > 0 && !pop.autoridadeSigilosa) {
    drawSectionHeader('Gestores Auxiliares com Plenos Poderes');
    for (const g of pop.gestoresAuxiliares) {
      drawKeyValue(
        'Gestor Auxiliar',
        `${g.cargo ? `${g.cargo} — ` : ''}${g.name}${g.masp ? ` (MASP ${g.masp})` : ''}`
      );
      drawWhatsAppLinkLine(`WhatsApp ${g.name}`, g.telefone);
    }
  }

  if (
    (pop.contatoLogistica && (pop.contatoLogistica.name || pop.contatoLogistica.telefone)) ||
    (pop.contatosLogisticaApoio && pop.contatosLogisticaApoio.length > 0)
  ) {
    drawSectionHeader('Contatos para Logistica');
    if (pop.contatoLogistica && (pop.contatoLogistica.name || pop.contatoLogistica.telefone)) {
      drawKeyValue(
        'Logistica (Gerencia)',
        `${pop.contatoLogistica.cargo ? `${pop.contatoLogistica.cargo} — ` : ''}${pop.contatoLogistica.name || '-'}`
      );
      drawWhatsAppLinkLine('WhatsApp Logistica', pop.contatoLogistica.telefone);
    }
    for (const c of pop.contatosLogisticaApoio || []) {
      const fnLbl =
        c.funcao === 'LOGISTICA_DEPARTAMENTO'
          ? 'Logistica Dept.'
          : c.funcao === 'LOGISTICA_UNIDADE'
          ? 'Logistica Unidade'
          : c.funcao === 'LOGISTICA_ALVO'
          ? 'Logistica Alvo'
          : 'Chefe de Equipe';
      drawKeyValue(
        fnLbl,
        `${c.cargo ? `${c.cargo} — ` : ''}${c.name || '-'}${
          c.unitName ? ` (${formatCoeLabelForReports(c.unitName)})` : ''
        }`
      );
      drawWhatsAppLinkLine(`WhatsApp ${c.name || fnLbl}`, c.telefone);
    }
  }

  // 2. Demanda, Equipes e Meios (Apoio ou quando preenchido)
  const pdfTiposDemanda = resolveTiposDemanda(pop);
  if (
    pop.origemDemanda ||
    pdfTiposDemanda.length > 0 ||
    (pop.equipesUnidade || []).length > 0 ||
    (pop.viaturas || []).length > 0
  ) {
    drawSectionHeader('2. Demanda, Equipes e Meios');
    if (pop.origemDemanda) {
      drawKeyValue(
        'Origem da Demanda',
        `${pop.origemDemanda}${pop.origemDemandaDescricao ? ` — ${pop.origemDemandaDescricao}` : ''}`
      );
    }
    if (pdfTiposDemanda.length > 0) {
      drawKeyValue(
        'Tipo(s) de Demanda',
        `${pdfTiposDemanda.join(', ')}${
          pdfTiposDemanda.includes('Escolta de materiais') && pop.escoltaMaterialSubtipo
            ? ` (Escolta de Materiais: ${pop.escoltaMaterialSubtipo})`
            : ''
        }`
      );
    }
    for (const eq of pop.equipesUnidade || []) {
      drawKeyValue(
        `Equipe ${eq.nome}`,
        (eq.membros || []).map(m => `${m.name}${m.masp ? ` (${m.masp})` : ''}`).join(', ') || '-'
      );
    }
    if ((pop.viaturas || []).length > 0) {
      drawKeyValue('Viaturas', pop.viaturas.map(v => `${v.placa} (${v.descricao})`).join(', '));
    }
    if ((pop.aeronaves || []).length > 0) {
      drawKeyValue('Aeronaves', pop.aeronaves.map(a => `${a.tipo} ${a.prefixo}`).join(', '));
    }
  }

  const pdfExternalDepts = (pop.departamentosApoio || []).filter(
    d =>
      d.departmentId !== pop.departamentoCriadorId &&
      !(pop.unidadesApoio || []).some(u => u.departmentId === d.departmentId)
  );
  if (pop.preveApoio && ((pop.unidadesApoio || []).length > 0 || pdfExternalDepts.length > 0)) {
    drawSectionHeader('Apoio Previsto (Departamentos e Unidades)');
    if ((pop.unidadesApoio || []).length > 0) {
      drawKeyValue(
        'Unidades do Departamento',
        pop.unidadesApoio
          .map(u => `${formatCoeLabelForReports(u.unitName)} (${formatCoeLabelForReports(u.departmentName)})`)
          .join('; ')
      );
    }
    if (pdfExternalDepts.length > 0) {
      drawKeyValue(
        'Departamentos Externos',
        pdfExternalDepts.map(d => formatCoeLabelForReports(d.departmentName)).join('; ')
      );
    }
  }

  // 3. Hospedagens
  if ((pop.hospedagens || []).length > 0) {
    drawSectionHeader(`Hospedagens / Pernoite (${pop.hospedagens.length})`);
    for (const h of pop.hospedagens) {
      const extra: string[] = [];
      if (h.rating != null) extra.push(`Avaliacao: ${h.rating.toFixed(1)} (${h.userRatingCount || 0} aval.)`);
      extra.push(`Valor: ${h.precoInformado || h.precoEstimado || 'Consultar'}`);
      const distHosp =
        h.distanciaBriefingKm != null
          ? { km: h.distanciaBriefingKm, min: h.tempoBriefingMin }
          : h.lat != null && h.lng != null && pop.briefingLat != null && pop.briefingLng != null
          ? (() => {
              const est = estimateRoadDist(
                Number(h.lat),
                Number(h.lng),
                Number(pop.briefingLat),
                Number(pop.briefingLng)
              );
              return { km: est.distanciaKm, min: est.tempoMin };
            })()
          : null;
      if (distHosp) {
        extra.push(`Hospedagem -> Briefing: ${distHosp.km} km (${distHosp.min ?? '-'} min)`);
      }
      await drawLocationCardWithQr(h.nome, h.endereco, extra, h.lat, h.lng);
    }
  }

  // 4. Hospitais
  if (pop.hospitaisSigilosos && (pop.hospitais || []).length === 0) {
    drawSectionHeader('Hospitais de Referencia');
    drawKeyValue(
      'Sigilo Operacional',
      'Liberados automaticamente 30 minutos apos o inicio do briefing.'
    );
  } else if ((pop.hospitais || []).length > 0) {
    drawSectionHeader(`Hospitais de Referencia (${pop.hospitais.length})`);
    for (const h of pop.hospitais) {
      await drawLocationCardWithQr(
        `${h.nome}${h.cidade ? ` (${h.cidade}${h.uf ? `/${h.uf}` : ''})` : ''}`,
        h.endereco,
        h.telefone ? [`Telefone: ${h.telefone}`] : [],
        h.lat,
        h.lng
      );
    }
  }

  // 5. Clínicas Veterinárias
  if (pop.hospitaisSigilosos && (pop.clinicasVeterinarias || []).length === 0 && pop.empregoCanino) {
    drawSectionHeader('Clinicas Veterinarias K9');
    drawKeyValue(
      'Sigilo Operacional',
      'Liberadas automaticamente 30 minutos apos o inicio do briefing.'
    );
  } else if ((pop.clinicasVeterinarias || []).length > 0) {
    drawSectionHeader(`Clinicas Veterinarias K9 (${pop.clinicasVeterinarias.length})`);
    for (const v of pop.clinicasVeterinarias) {
      await drawLocationCardWithQr(
        `${v.nome}${v.cidade ? ` (${v.cidade}${v.uf ? `/${v.uf}` : ''})` : ''}`,
        v.endereco,
        v.telefone ? [`Telefone: ${v.telefone}`] : [],
        v.lat,
        v.lng
      );
    }
  }

  // 6. Aeroportos, Heliportos, Pernoite da Aeronave e Pontos Táticos
  if (
    (pop.aeroportosHeliportos || []).length > 0 ||
    (pop.pernoiteAeronave || []).length > 0 ||
    (pop.pontosTaticosAereo || []).length > 0
  ) {
    drawSectionHeader('Apoio Aerotatico — Aerodromos, Pernoite e Pontos Taticos');
    for (const a of pop.aeroportosHeliportos || []) {
      await drawLocationCardWithQr(
        `${a.tipo} — ${a.nome}`,
        a.endereco,
        a.lat != null && a.lng != null
          ? [`Coordenadas: ${Number(a.lat).toFixed(6)}, ${Number(a.lng).toFixed(6)}`]
          : [],
        a.lat,
        a.lng
      );
    }
    for (const p of pop.pernoiteAeronave || []) {
      await drawLocationCardWithQr(
        `Pernoite da Aeronave — ${p.nome || 'Local demarcado'}`,
        p.endereco || '-',
        p.lat != null && p.lng != null
          ? [`Coordenadas: ${Number(p.lat).toFixed(6)}, ${Number(p.lng).toFixed(6)}`]
          : [],
        p.lat,
        p.lng
      );
    }
    for (const pt of pop.pontosTaticosAereo || []) {
      drawKeyValue(
        `Ponto Tatico [${pt.tipo}]`,
        `${pt.nome} — Coord.: ${Number(pt.lat).toFixed(6)}, ${Number(pt.lng).toFixed(6)}${
          pt.observacao ? ` | ${pt.observacao}` : ''
        }`
      );
    }
  }

  // 6b. Distâncias Entre Alvos
  if ((pop.distanciasEntreAlvos || []).length > 0) {
    const resolvePdfAlvoLabel = (alvoId: string): string => {
      const idx = (pop.alvos || []).findIndex(a => a.id === alvoId);
      return idx >= 0 ? `Alvo #${idx + 1}` : alvoId;
    };
    drawSectionHeader('Distancias Entre Alvos');
    for (const d of pop.distanciasEntreAlvos || []) {
      drawKeyValue(
        `${resolvePdfAlvoLabel(d.alvoAId)} -> ${resolvePdfAlvoLabel(d.alvoBId)}`,
        `${d.distanciaKm} km${d.tempoVooMin != null ? ` (~${d.tempoVooMin} min voo)` : ''}`
      );
    }
  }

  // 7. Locais de Encerramento
  if (pop.locaisEncerramentoSigilosos && (pop.locaisEncerramento || []).length === 0) {
    drawSectionHeader('Locais de Encerramento');
    drawKeyValue(
      'Sigilo Operacional',
      'Liberados automaticamente 30 minutos apos o inicio do briefing.'
    );
  } else if ((pop.locaisEncerramento || []).length > 0) {
    drawSectionHeader(`Locais de Encerramento (${pop.locaisEncerramento.length})`);
    for (const loc of pop.locaisEncerramento) {
      const tiposLabel =
        Array.isArray(loc.tiposDescricao) && loc.tiposDescricao.length > 0
          ? loc.tiposDescricao.join(', ')
          : loc.tipoDescricao || loc.descricaoTipo || 'Todos';
      const extra: string[] = [`Descrição: ${tiposLabel}`];
      if (loc.lat != null && loc.lng != null) {
        extra.push(`Coordenadas: ${Number(loc.lat).toFixed(6)}, ${Number(loc.lng).toFixed(6)}`);
      }
      if (loc.observacao) extra.push(`Obs.: ${loc.observacao}`);
      await drawLocationCardWithQr(
        loc.nome || 'Local de Encerramento',
        loc.endereco || `${loc.cidade || ''}${loc.uf ? `/${loc.uf}` : ''}`,
        extra,
        loc.lat,
        loc.lng
      );
    }
  }

  if (pop.informacoesComplementares || pop.observacoes) {
    drawSectionHeader('Informações Complementares e Observações');
    if (pop.informacoesComplementares) {
      drawKeyValue('Informações Complementares', pop.informacoesComplementares);
    }
    if (pop.observacoes) {
      drawKeyValue('Observações', pop.observacoes);
    }
  }

  // 8. Grupo de Alvos — OBRIGATÓRIO: 1 ALVO POR FOLHA (cada alvo inicia em nova página)
  if ((pop.alvos || []).length > 0) {
    for (let i = 0; i < pop.alvos.length; i++) {
      doc.addPage();
      y = 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `POP ${codeDisplay} — ${formatCoeLabelForReports(pop.unidadeCriadoraNome)} | FOLHA DE ALVO ${i + 1} DE ${pop.alvos.length}`,
        margin,
        9
      );
      doc.setTextColor(15, 23, 42);

      const alvo = pop.alvos[i];
      const prioridadeLbl = alvo.prioridadeAlvo === 'PESSOA' ? 'PRIORIDADE: PESSOA' : 'PRIORIDADE: IMOVEL';
      drawSectionHeader(
        `Alvo #${i + 1} de ${pop.alvos.length} (${prioridadeLbl})${options?.isAircraftView ? ' — Apoio Aereo' : ''}`
      );

      if (alvo.sigiloso) {
        const qtdAlvos = alvo.quantidadeAlvosNoEndereco ?? (alvo.pessoas || []).length;
        drawKeyValue(
          'Sigilo Operacional',
          'Endereco, cidade, identificacao e fotos liberados automaticamente 30 minutos apos o horario do briefing.'
        );
        drawKeyValue('Quantidade de Alvos neste Endereco', String(qtdAlvos));
        drawKeyValue(
          'Periculosidade(s)',
          (alvo.periculosidades || []).join(', ') || 'Nao informada'
        );
        if ((alvo.equipes || []).length > 0) {
          drawKeyValue('Equipes', alvo.equipes.map(formatEquipeAlvoLabel).join('; '));
        }
        continue;
      }

      const possuiBusca = resolvePossuiMandadoBusca(alvo);
      const dists = resolveAlvoDistances(pop, alvo);
      const extraLines: string[] = [];
      if (alvo.lat != null && alvo.lng != null) {
        extraLines.push(`Coord.: ${Number(alvo.lat).toFixed(6)}, ${Number(alvo.lng).toFixed(6)}`);
      }
      if (dists.briefing) {
        extraLines.push(
          `Briefing -> Alvo: ${dists.briefing.distanciaKm} km (~${dists.briefing.tempoMin || '-'} min)`
        );
      }
      if (dists.hospitais.length > 0) {
        const h0 = dists.hospitais[0];
        extraLines.push(
          `Alvo -> Hospital (${h0.nome}${h0.cidade ? ` - ${h0.cidade}` : ''}): ${h0.distanciaKm} km (~${h0.tempoMin} min)`
        );
      }
      if (dists.veterinarias.length > 0) {
        const v0 = dists.veterinarias[0];
        extraLines.push(
          `Alvo -> Clinica Vet (${v0.nome}${v0.cidade ? ` - ${v0.cidade}` : ''}): ${v0.distanciaKm} km (~${v0.tempoMin} min)`
        );
      }
      if (alvo.distanciaReferenciaKm != null) {
        extraLines.push(
          `Distancia aerea: ${alvo.distanciaReferenciaKm} km • Tempo aprox. voo: ${alvo.tempoVooAproximadoMin || '-'} min`
        );
      }
      if (alvo.solicitarApoioCanino) {
        extraLines.push('APOIO CANINO (K9) SOLICITADO PARA ESTE ALVO');
      }
      if (alvo.informacoesComplementares) {
        extraLines.push(`Info. Complementares: ${alvo.informacoesComplementares}`);
      }
      if (alvo.guia) {
        extraLines.push(
          `Guia de Navegacao${alvo.guia.externo ? ' [Externo]' : ''}: ${
            alvo.guia.cargo ? `${alvo.guia.cargo} — ` : ''
          }${alvo.guia.name}${alvo.guia.masp ? ` (MASP ${alvo.guia.masp})` : ''}${
            alvo.guia.unitName ? ` — ${formatCoeLabelForReports(alvo.guia.unitName)}` : ''
          }`
        );
      }
      if ((alvo.equipes || []).length > 0) {
        extraLines.push(`Equipes: ${alvo.equipes.map(formatEquipeAlvoLabel).join('; ')}`);
      }
      await drawLocationCardWithQr(
        `Alvo #${i + 1} — ${possuiBusca ? 'COM MANDADO DE BUSCA' : 'SEM MANDADO DE BUSCA'}`,
        alvo.endereco || '-',
        extraLines,
        alvo.lat,
        alvo.lng
      );

      if (alvo.guia?.telefone) {
        drawWhatsAppLinkLine(`WhatsApp Guia (${alvo.guia.name})`, alvo.guia.telefone);
      }

      const tacticalLinesPdf = formatTacticalIntelLines(alvo.inteligenciaTatica);
      for (const tl of tacticalLinesPdf) {
        drawKeyValue('Tatica / Imovel', tl);
      }

      const vehLinePdf = formatVehiclesLine(alvo.veiculos);
      if (vehLinePdf) {
        drawKeyValue('Veiculos Alvo', vehLinePdf);
      }

      for (let j = 0; j < (alvo.pessoas || []).length; j++) {
        const p = alvo.pessoas[j];
        const armaTxt = p.possuiArma
          ? ` | Arma: ${p.armaNivel === 'CERTEZA' ? 'CERTEZA' : 'SUSPEITA'}${p.armaDescricao ? ` (${p.armaDescricao})` : ''}`
          : '';
        drawKeyValue(
          `  Individuo ${i + 1}.${j + 1}`,
          `${p.nome || 'Nao identificado'} | CPF: ${p.cpf || '-'} | Risco: ${p.grauRisco} | Mandado: ${formatMandadoPessoa(p)}${
            p.possuiMandadoBusca ? ' | Mandado de Busca' : ''
          }${armaTxt}`
        );
      }

      // Endereços Adicionais (ex.: Prioridade Pessoa com múltiplos endereços)
      for (let k = 0; k < (alvo.enderecosAdicionais || []).length; k++) {
        const addr = alvo.enderecosAdicionais![k];
        const aExtra: string[] = [];
        if (addr.lat != null && addr.lng != null) {
          aExtra.push(`Coord.: ${Number(addr.lat).toFixed(6)}, ${Number(addr.lng).toFixed(6)}`);
        }
        if (addr.guia) {
          aExtra.push(`Guia: ${addr.guia.cargo ? `${addr.guia.cargo} — ` : ''}${addr.guia.name}`);
        }
        if ((addr.equipes || []).length > 0) {
          aExtra.push(`Equipes: ${addr.equipes.map(formatEquipeAlvoLabel).join('; ')}`);
        }
        const aVeh = formatVehiclesLine(addr.veiculos);
        if (aVeh) aExtra.push(`Veiculos: ${aVeh}`);
        await drawLocationCardWithQr(
          `${addr.rotulo || `Endereco Adicional #${k + 2}`} — ${
            addr.possuiMandadoBusca ? 'COM MANDADO DE BUSCA' : 'SEM MANDADO DE BUSCA'
          }`,
          addr.endereco || '-',
          aExtra,
          addr.lat,
          addr.lng
        );
        if (addr.guia?.telefone) {
          drawWhatsAppLinkLine(`WhatsApp Guia (${addr.guia.name})`, addr.guia.telefone);
        }
        for (const tl of formatTacticalIntelLines(addr.inteligenciaTatica)) {
          drawKeyValue('Tatica / Imovel', tl);
        }
      }
    }
  }

  const safeFile = `POP_${(pop.codigoUnico || pop.id).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
  doc.save(safeFile);
}

export function printConsolidatedDepartmentPop(
  data: PopConsolidadoDepartamentoResponse,
  viewer?: PopWhatsAppViewerContext | null
): void {
  const logo = getSystemLogo();
  const gerencia = data.gerenciaPop;
  const opName = gerencia.tituloPop || gerencia.codigoUnico || 'Operação Policial';
  const codeDisplay = gerencia.codigoUnico || gerencia.id;
  const scopeLabel =
    data.scope === 'ALL_DEPARTMENTS'
      ? 'CONSOLIDADO GERAL — TODAS AS UNIDADES'
      : `CONSOLIDADO DO DEPARTAMENTO — ${data.departmentName || 'DEPARTAMENTO'}`;
  const docTitle = buildStandardDocumentTitle(`POP CONSOLIDADO ${codeDisplay}`);

  const unitsHtml = (data.apoiosPorUnidade || [])
    .map(
      (grp) => `
      <div class="unit-block">
        <div class="unit-header">
          <div><strong>${escapeHtmlText(formatCoeLabelForReports(grp.unitName))}</strong>${
        grp.departmentName ? ` • ${escapeHtmlText(formatCoeLabelForReports(grp.departmentName))}` : ''
      }</div>
          <div>${grp.pops.length} POP(s) de Apoio</div>
        </div>
        ${grp.pops
          .map(
            (ap) => `
            <div class="pop-card">
              <div class="meta-row">
                <strong>${escapeHtmlText(ap.id)}</strong> • Status: <strong>${escapeHtmlText(ap.status)}</strong> • Criado por: ${escapeHtmlText(ap.criadorNome)}${
              ap.dataSaidaUnidade
                ? ` • Saída: ${formatDateBr(ap.dataSaidaUnidade)} ${escapeHtmlText(ap.horaSaidaUnidade || '')}`
                : ''
            }
              </div>
              ${
                (ap.contatosLogisticaApoio || []).length > 0
                  ? `<div class="meta-row"><strong>Contatos Apoio:</strong> ${(ap.contatosLogisticaApoio || [])
                      .map(
                        (c) =>
                          `${escapeHtmlText(c.name || '-')}${
                            c.telefone ? ` (${renderWhatsAppHtml(c.telefone, viewer, opName)})` : ''
                          }`
                      )
                      .join(' · ')}</div>`
                  : ''
              }
              ${(ap.alvos || [])
                .map((alvo, aIdx) => {
                  const allEq = [
                    ...(alvo.equipes || []),
                    ...((alvo.enderecosAdicionais || []).flatMap((ad) => ad.equipes || []))
                  ];
                  return `
                    <div class="alvo-mini">
                      <div><strong>Alvo #${aIdx + 1} (${alvo.prioridadeAlvo === 'PESSOA' ? 'PESSOA' : 'IMÓVEL'}):</strong> ${escapeHtmlText(
                    alvo.sigiloso ? 'Endereço sigiloso' : alvo.endereco || '-'
                  )}</div>
                      ${
                        alvo.guia && !alvo.sigiloso
                          ? `<div><strong>Guia:</strong> ${escapeHtmlText(alvo.guia.name)}${
                              alvo.guia.telefone ? ` • ${renderWhatsAppHtml(alvo.guia.telefone, viewer, opName)}` : ''
                            }</div>`
                          : ''
                      }
                      ${allEq
                        .map(
                          (eq) =>
                            `<div>• <strong>${escapeHtmlText(eq.equipeNome || eq.unitName || 'Equipe')}</strong>: ${
                              eq.membros && eq.membros.length > 0
                                ? escapeHtmlText(eq.membros.map((m) => `${m.name} (${m.masp})`).join(', '))
                                : `${eq.quantidadePoliciais || 0} policial(is) previsto(s)`
                            }${
                              eq.viaturas && eq.viaturas.length > 0
                                ? ` | Vtrs: ${escapeHtmlText(eq.viaturas.map((v) => v.placa).join(', '))}`
                                : ''
                            }</div>`
                        )
                        .join('')}
                    </div>
                  `;
                })
                .join('')}
            </div>
          `
          )
          .join('')}
      </div>
    `
    )
    .join('');

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
    body { margin: 0; color: #0f172a; font-size: 11px; line-height: 1.4; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; }
    .header-left { display: flex; align-items: center; gap: 10px; }
    .logo { width: 48px; height: 48px; object-fit: contain; }
    .title { font-size: 14px; font-weight: 800; text-transform: uppercase; }
    .sub { font-size: 10px; color: #334155; }
    .wa-link { color: #047857; font-weight: 800; text-decoration: underline; }
    .unit-block { border: 1.5px solid #334155; border-radius: 6px; margin-bottom: 12px; page-break-inside: avoid; overflow: hidden; }
    .unit-header { background: #0f172a; color: #fff; padding: 7px 10px; display: flex; justify-content: space-between; font-size: 11px; }
    .pop-card { padding: 8px 10px; border-top: 1px solid #cbd5e1; }
    .meta-row { margin-bottom: 4px; font-size: 10.5px; }
    .alvo-mini { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px 8px; margin-top: 5px; font-size: 10px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      ${logo ? `<img src="${logo}" class="logo" alt="Brasão" />` : ''}
      <div>
        <div class="title">POP CONSOLIDADO — ${escapeHtmlText(opName)}</div>
        <div class="sub">${escapeHtmlText(scopeLabel)} • Ref.: ${escapeHtmlText(codeDisplay)}</div>
        <div class="sub">Briefing: ${formatDateBr(gerencia.dataBriefing)} às ${escapeHtmlText(gerencia.horaBriefing || '-')} • ${escapeHtmlText(gerencia.cidadeBriefing || '-')}</div>
      </div>
    </div>
    <div style="text-align:right; font-size:10px;">
      <div><strong>Unidades:</strong> ${data.apoiosPorUnidade.length}</div>
      <div><strong>Abertos:</strong> ${data.totalApoiosAbertos} • <strong>Encerrados:</strong> ${data.totalApoiosEncerrados}</div>
    </div>
  </div>
  ${unitsHtml || '<p>Nenhum POP de Apoio vinculado encontrado.</p>'}
</body>
</html>`;

  printDocumentInPage(html, docTitle);
}

function formatCurrencyBrl(value?: number | null): string {
  const n = Number(value || 0);
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatFlightMinutesPrint(min?: number | null): string {
  const m = Math.max(0, Math.round(Number(min || 0)));
  if (m === 0) return '0h 00min';
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h ${String(rem).padStart(2, '0')}min`;
}

const MATERIAL_CAT_PRINT_LABEL: Record<string, string> = {
  ARMA_FOGO: 'Arma de Fogo',
  MUNICAO: 'Munição',
  DROGA: 'Entorpecente / Droga',
  VEICULO: 'Veículo',
  ELETRONICO: 'Eletrônico',
  DINHEIRO: 'Valores / Espécie',
  DOCUMENTO: 'Documento',
  OUTRO: 'Outro Material'
};

const PRISAO_TIPO_PRINT_LABEL: Record<string, string> = {
  MANDADO: 'Cumprimento de Mandado',
  FLAGRANTE: 'Prisão em Flagrante',
  MENOR_APREENDIDO: 'Apreensão de Menor',
  OUTRO: 'Outro'
};

export function printPopLogisticaFinancasReport(pop: PopOperacional): void {
  const logo = getSystemLogo();
  const resumo = pop.resumoEncerramento;
  const codeDisplay = pop.codigoUnico || pop.id;
  const opName = pop.tituloPop || 'Operação Policial';
  const docTitle = buildStandardDocumentTitle('Relatorio_Logistica_Financas', codeDisplay, opName);

  const distPorUnidade = resumo?.distanciasPorUnidade || [];
  const hospResumo = resumo?.hospedagensResumo || [];

  const unitsRowsHtml =
    distPorUnidade.length > 0
      ? distPorUnidade
          .map(
            u => `
            <tr>
              <td><strong>${escapeHtmlText(formatCoeLabelForReports(u.unidadeNome))}</strong></td>
              <td>${u.popTipo === 'GERENCIA' ? 'Gerência' : 'Apoio'}</td>
              <td class="num">${Number(u.distanciaKm || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</td>
              <td class="num">${formatFlightMinutesPrint(u.tempoVooMin)}</td>
              <td class="num">${Number(u.policiais || 0)}</td>
              <td class="num">${Number(u.viaturas || 0)}</td>
              <td class="num">${Number(u.aeronaves || 0)}</td>
              <td class="num">${Number(u.animais || 0)}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="8" style="text-align:center;color:#64748b;">Sem detalhamento por unidade registrado.</td></tr>`;

  const hospRowsHtml =
    hospResumo.length > 0
      ? hospResumo
          .map(
            h => `
            <tr>
              <td>${escapeHtmlText(h.grupoOuLocal || '-')}</td>
              <td>${escapeHtmlText(h.cidade || '-')}</td>
              <td class="num">${Number(h.policiaisHospedados || 0)}</td>
              <td class="num">${Number(h.diarias || 1)}</td>
              <td class="num">${formatCurrencyBrl(h.diariaUnitaria)}</td>
              <td class="num"><strong>${formatCurrencyBrl(h.subtotal)}</strong></td>
            </tr>`
          )
          .join('')
      : '';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm 14mm 16mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; margin: 0; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
    .header-left { display: flex; align-items: center; gap: 10px; }
    .logo { height: 48px; width: auto; object-fit: contain; }
    .title { font-size: 15px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; }
    .sub { font-size: 10.5px; color: #334155; }
    .kpi-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #f8fafc; }
    .kpi-lbl { font-size: 9px; text-transform: uppercase; font-weight: 700; color: #475569; }
    .kpi-val { font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .section { margin-bottom: 14px; page-break-inside: avoid; }
    .section-title { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; background: #0f172a; color: #fff; padding: 5px 10px; border-radius: 4px; margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; font-size: 9.5px; text-transform: uppercase; color: #334155; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .total-row td { background: #e2e8f0; font-weight: 800; font-size: 11.5px; }
    .sinopse-box { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; }
    .footer { margin-top: 20px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 9.5px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      ${logo ? `<img src="${logo}" class="logo" alt="Brasão" />` : ''}
      <div>
        <div class="title">Relatório de Logística e Finanças</div>
        <div class="sub"><strong>${escapeHtmlText(opName)}</strong> • POP ${escapeHtmlText(codeDisplay)}</div>
        <div class="sub">${escapeHtmlText(formatCoeLabelForReports(pop.unidadeCriadoraNome))} • Briefing: ${formatDateBr(pop.dataBriefing)} ${escapeHtmlText(pop.horaBriefing || '')}</div>
      </div>
    </div>
    <div style="text-align:right;font-size:10px;">
      <div><strong>Status:</strong> ${escapeHtmlText(pop.status)}</div>
      <div><strong>Encerrado em:</strong> ${pop.encerradoEm ? escapeHtmlText(new Date(pop.encerradoEm).toLocaleString('pt-BR')) : '-'}</div>
      <div><strong>Encerrado por:</strong> ${escapeHtmlText(pop.encerradoPorNome || '-')}</div>
    </div>
  </div>

  ${
    pop.sinopseEncerramento || resumo?.sinopse
      ? `<div class="sinopse-box"><strong>Sinopse da Operação:</strong> ${escapeHtmlText(
          pop.sinopseEncerramento || resumo?.sinopse || ''
        )}</div>`
      : ''
  }

  <div class="kpi-grid">
    <div class="kpi"><div class="kpi-lbl">Policiais</div><div class="kpi-val">${Number(resumo?.totalPoliciais || 0)}</div></div>
    <div class="kpi"><div class="kpi-lbl">Viaturas</div><div class="kpi-val">${Number(resumo?.totalViaturas || 0)}</div></div>
    <div class="kpi"><div class="kpi-lbl">Aeronaves</div><div class="kpi-val">${Number(resumo?.totalAeronaves || 0)}</div></div>
    <div class="kpi"><div class="kpi-lbl">Animais (Cães)</div><div class="kpi-val">${Number(resumo?.totalAnimais || 0)}</div></div>
    <div class="kpi"><div class="kpi-lbl">Distância Total</div><div class="kpi-val">${Number(resumo?.distanciaTotalKm || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</div></div>
    <div class="kpi"><div class="kpi-lbl">Tempo de Voo</div><div class="kpi-val">${formatFlightMinutesPrint(resumo?.tempoVooTotalMin)}</div></div>
  </div>

  <div class="section">
    <div class="section-title">1. Emprego Logístico e Distâncias por Unidade</div>
    <table>
      <thead>
        <tr>
          <th>Unidade</th>
          <th>Papel</th>
          <th class="num">Distância (km)</th>
          <th class="num">Tempo de Voo</th>
          <th class="num">Policiais</th>
          <th class="num">Viaturas</th>
          <th class="num">Aeronaves</th>
          <th class="num">Animais</th>
        </tr>
      </thead>
      <tbody>
        ${unitsRowsHtml}
      </tbody>
    </table>
  </div>

  ${
    hospRowsHtml
      ? `<div class="section">
          <div class="section-title">2. Detalhamento de Hospedagens e Pernoite</div>
          <table>
            <thead>
              <tr>
                <th>Grupo / Local de Hospedagem</th>
                <th>Cidade</th>
                <th class="num">Policiais</th>
                <th class="num">Diárias</th>
                <th class="num">Valor Diária</th>
                <th class="num">Subtotal</th>
              </tr>
            </thead>
            <tbody>${hospRowsHtml}</tbody>
          </table>
        </div>`
      : ''
  }

  <div class="section">
    <div class="section-title">${hospRowsHtml ? '3' : '2'}. Consolidado Financeiro Estimado da Operação</div>
    <table>
      <thead>
        <tr>
          <th>Rubrica / Categoria de Custo</th>
          <th>Referência Operacional</th>
          <th class="num">Valor Estimado (R$)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Hospedagens / Pernoite</strong></td>
          <td>${hospResumo.length > 0 ? `${hospResumo.length} grupo(s) / local(is)` : 'Sem pernoite registrado'}</td>
          <td class="num">${formatCurrencyBrl(resumo?.gastoHospedagem)}</td>
        </tr>
        <tr>
          <td><strong>Possível Gasto com Alimentação / Diárias</strong></td>
          <td>${Number(resumo?.totalPoliciais || 0)} policial(is) participante(s)${resumo?.valorDiariaAlimentacaoRef ? ` (ref. ${formatCurrencyBrl(resumo.valorDiariaAlimentacaoRef)}/policial)` : ''}</td>
          <td class="num">${formatCurrencyBrl(resumo?.gastoAlimentacao)}</td>
        </tr>
        <tr>
          <td><strong>Deslocamento Terrestre / Combustível</strong></td>
          <td>${Number(resumo?.distanciaTotalKm || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km percorridos (${Number(resumo?.totalViaturas || 0)} viatura(s))</td>
          <td class="num">${formatCurrencyBrl(resumo?.gastoCombustivel)}</td>
        </tr>
        <tr>
          <td><strong>Emprego Aerotático / Horas de Voo</strong></td>
          <td>${Number(resumo?.totalAeronaves || 0)} aeronave(s) • ${formatFlightMinutesPrint(resumo?.tempoVooTotalMin)}</td>
          <td class="num">${formatCurrencyBrl(resumo?.gastoVoo)}</td>
        </tr>
        <tr>
          <td><strong>Outros Gastos Operacionais</strong></td>
          <td>Despesas complementares / insumos / apoio canino</td>
          <td class="num">${formatCurrencyBrl(resumo?.outrosGastos)}</td>
        </tr>
        <tr class="total-row">
          <td colspan="2">CUSTO TOTAL ESTIMADO DA OPERAÇÃO</td>
          <td class="num">${formatCurrencyBrl(resumo?.custoTotalEstimado)}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="footer">
    <span>POP ${escapeHtmlText(codeDisplay)} • Arquivo de Operações — Logística e Finanças</span>
    <span>Emitido em ${escapeHtmlText(new Date().toLocaleString('pt-BR'))}</span>
  </div>
</body>
</html>`;

  printDocumentInPage(html, docTitle);
}

export function printPopEfetividadeReport(pop: PopOperacional): void {
  const logo = getSystemLogo();
  const resumo = pop.resumoEncerramento;
  const codeDisplay = pop.codigoUnico || pop.id;
  const opName = pop.tituloPop || 'Operação Policial';
  const docTitle = buildStandardDocumentTitle('Relatorio_Efetividade_Operacao', codeDisplay, opName);

  const alvosResultados = resumo?.alvosResultados || [];
  const presosDetalhes = resumo?.presosDetalhes || [];
  const materiais = resumo?.materiaisApreendidos || [];
  const totalPresos = Math.max(Number(resumo?.totalPresos || 0), presosDetalhes.length);
  const totalPrevistos = Number(resumo?.totalAlvosPrevistos ?? alvosResultados.length);
  const totalCumpridos = Number(
    resumo?.totalAlvosCumpridos ?? alvosResultados.filter(a => a.cumprido).length
  );
  const taxaSucesso = Number(resumo?.taxaSucessoPercent ?? (totalPrevistos > 0 ? Math.round((totalCumpridos / totalPrevistos) * 1000) / 10 : 100));

  const alvosRowsHtml =
    alvosResultados.length > 0
      ? alvosResultados
          .map(
            (a, idx) => `
            <tr>
              <td class="num">${idx + 1}</td>
              <td>
                <strong>${escapeHtmlText(a.label || `Alvo #${idx + 1}`)}</strong>
                ${a.endereco ? `<div style="font-size:9.5px;color:#475569;">${escapeHtmlText(a.endereco)}${a.cidade ? ` — ${escapeHtmlText(a.cidade)}` : ''}</div>` : ''}
              </td>
              <td style="text-align:center;font-weight:800;color:${a.cumprido ? '#047857' : '#b91c1c'};">
                ${a.cumprido ? 'CUMPRIDO' : 'NÃO CUMPRIDO'}
              </td>
              <td class="num">${Number(a.presosNoAlvo || 0)}</td>
              <td>${escapeHtmlText(a.materiaisNoAlvo || '-')}</td>
              <td>${escapeHtmlText(a.observacao || '-')}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="6" style="text-align:center;color:#64748b;">Nenhum alvo cadastrado nesta operação.</td></tr>`;

  const presosRowsHtml =
    presosDetalhes.length > 0
      ? presosDetalhes
          .map(
            (p, idx) => `
            <tr>
              <td class="num">${idx + 1}</td>
              <td><strong>${escapeHtmlText(p.nome || 'Conduzido')}</strong></td>
              <td>${escapeHtmlText(p.cpf || '-')}</td>
              <td>${escapeHtmlText(PRISAO_TIPO_PRINT_LABEL[p.tipoPrisao || 'MANDADO'] || p.tipoPrisao || '-')}</td>
              <td>${escapeHtmlText(p.alvoLabel || '-')}</td>
              <td>${escapeHtmlText(p.observacao || '-')}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="6" style="text-align:center;color:#64748b;">${totalPresos > 0 ? `Total consolidado: ${totalPresos} preso(s) (sem detalhamento nominal individual).` : 'Nenhuma prisão / condução registrada.'}</td></tr>`;

  const matRowsHtml =
    materiais.length > 0
      ? materiais
          .map(
            (m, idx) => `
            <tr>
              <td class="num">${idx + 1}</td>
              <td>${escapeHtmlText(MATERIAL_CAT_PRINT_LABEL[m.categoria] || m.categoria || 'Outro')}</td>
              <td><strong>${escapeHtmlText(m.descricao || '-')}</strong></td>
              <td class="num">${Number(m.quantidade || 1)} ${escapeHtmlText(m.unidadeMedida || 'un')}</td>
              <td>${escapeHtmlText(m.alvoLabel || '-')}</td>
            </tr>`
          )
          .join('')
      : `<tr><td colspan="5" style="text-align:center;color:#64748b;">Nenhum material apreendido registrado.</td></tr>`;

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtmlText(docTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm 14mm 16mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; margin: 0; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
    .header-left { display: flex; align-items: center; gap: 10px; }
    .logo { height: 48px; width: auto; object-fit: contain; }
    .title { font-size: 15px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; }
    .sub { font-size: 10.5px; color: #334155; }
    .sinopse-box { border: 1.5px solid #0f172a; background: #f8fafc; border-radius: 6px; padding: 10px 12px; margin-bottom: 14px; }
    .section { margin-bottom: 14px; page-break-inside: avoid; }
    .section-title { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; background: #0f172a; color: #fff; padding: 5px 10px; border-radius: 4px; margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; font-size: 9.5px; text-transform: uppercase; color: #334155; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .success-banner { border: 2px solid #0f172a; border-radius: 8px; padding: 14px 16px; background: #f8fafc; display: flex; justify-content: space-between; align-items: center; margin-top: 16px; page-break-inside: avoid; }
    .success-rate { font-size: 28px; font-weight: 900; color: ${taxaSucesso >= 70 ? '#047857' : taxaSucesso >= 40 ? '#b45309' : '#b91c1c'}; font-variant-numeric: tabular-nums; }
    .footer { margin-top: 20px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 9.5px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      ${logo ? `<img src="${logo}" class="logo" alt="Brasão" />` : ''}
      <div>
        <div class="title">Relatório de Efetividade da Operação</div>
        <div class="sub"><strong>${escapeHtmlText(opName)}</strong> • POP ${escapeHtmlText(codeDisplay)}</div>
        <div class="sub">${escapeHtmlText(formatCoeLabelForReports(pop.unidadeCriadoraNome))} • Briefing: ${formatDateBr(pop.dataBriefing)} ${escapeHtmlText(pop.horaBriefing || '')}</div>
      </div>
    </div>
    <div style="text-align:right;font-size:10px;">
      <div><strong>Policiais:</strong> ${Number(resumo?.totalPoliciais || 0)} • <strong>Viaturas:</strong> ${Number(resumo?.totalViaturas || 0)}</div>
      <div><strong>Aeronaves:</strong> ${Number(resumo?.totalAeronaves || 0)} • <strong>Animais:</strong> ${Number(resumo?.totalAnimais || 0)}</div>
      <div><strong>Encerrado em:</strong> ${pop.encerradoEm ? escapeHtmlText(new Date(pop.encerradoEm).toLocaleString('pt-BR')) : '-'}</div>
    </div>
  </div>

  <div class="sinopse-box">
    <div style="font-size:9.5px;font-weight:800;text-transform:uppercase;color:#475569;margin-bottom:4px;">Sinopse de Encerramento</div>
    <div style="font-size:12px;font-weight:600;color:#0f172a;">${escapeHtmlText(pop.sinopseEncerramento || resumo?.sinopse || 'Não informada.')}</div>
  </div>

  <div class="section">
    <div class="section-title">1. Resultado por Alvo (${totalCumpridos}/${totalPrevistos} Cumpridos)</div>
    <table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Alvo / Endereço</th>
          <th style="text-align:center;">Situação</th>
          <th class="num">Presos</th>
          <th>Materiais no Alvo</th>
          <th>Observações</th>
        </tr>
      </thead>
      <tbody>${alvosRowsHtml}</tbody>
    </table>
  </div>

  <div class="section">
    <div class="section-title">2. Relação Completa de Presos / Conduzidos (${totalPresos})</div>
    <table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Nome</th>
          <th>CPF</th>
          <th>Tipo de Prisão</th>
          <th>Alvo / Município</th>
          <th>Observação</th>
        </tr>
      </thead>
      <tbody>${presosRowsHtml}</tbody>
    </table>
  </div>

  <div class="section">
    <div class="section-title">3. Relação Completa de Materiais Apreendidos (${materiais.length} item(ns))</div>
    <table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Categoria</th>
          <th>Descrição do Material</th>
          <th class="num">Quantidade</th>
          <th>Alvo / Origem</th>
        </tr>
      </thead>
      <tbody>${matRowsHtml}</tbody>
    </table>
  </div>

  <div class="success-banner">
    <div>
      <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#334155;">Taxa de Sucesso da Operação</div>
      <div style="font-size:11px;color:#475569;margin-top:3px;">
        <strong>${totalCumpridos}</strong> de <strong>${totalPrevistos}</strong> alvo(s) cumprido(s) •
        <strong>${totalPresos}</strong> preso(s) •
        <strong>${materiais.length}</strong> registro(s) de material apreendido
      </div>
    </div>
    <div class="success-rate">${taxaSucesso.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 })}%</div>
  </div>

  <div class="footer">
    <span>POP ${escapeHtmlText(codeDisplay)} • Arquivo de Operações — Relatório de Efetividade</span>
    <span>Emitido em ${escapeHtmlText(new Date().toLocaleString('pt-BR'))}</span>
  </div>
</body>
</html>`;

  printDocumentInPage(html, docTitle);
}

