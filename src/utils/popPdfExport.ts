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
  getSystemLogo,
  formatCoeLabelForReports
} from '../types';
import {
  printDocumentInPage,
  escapeHtmlText,
  buildStandardDocumentTitle
} from './printHelper';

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
  options?: { isAircraftView?: boolean }
): Promise<void> {
  const logo = getSystemLogo();
  const isAircraftView = Boolean(options?.isAircraftView);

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
        return { item: alvo, url: '', qr: '' };
      }
      const url = buildPopNavigationUrl(alvo.lat, alvo.lng, alvo.endereco);
      return { item: alvo, url, qr: await generatePopQrDataUrl(url) };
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
            <div><div class="field-lbl">Telefone</div><div class="field-val">${escapeHtmlText(pop.autoridadeResponsavel.telefone || '-')}</div></div>
          </div>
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
                  <div><div class="field-lbl">Telefone</div><div class="field-val">${escapeHtmlText(pop.contatoLogistica.telefone || '-')}</div></div>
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
                      )}${c.telefone ? ` • Tel.: ${escapeHtmlText(c.telefone)}` : ''}${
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
            .map(({ item: loc, url, qr }) =>
              renderQrCardHtml(
                `${loc.nome || 'Local de Encerramento'} — [${loc.tipoDescricao}]`,
                loc.endereco || `${loc.cidade || ''}${loc.uf ? `/${loc.uf}` : ''}`,
                `${
                  loc.lat != null && loc.lng != null
                    ? `<div class="qr-meta">Coordenadas: ${Number(loc.lat).toFixed(6)}, ${Number(loc.lng).toFixed(6)}</div>`
                    : ''
                }${loc.observacao ? `<div class="qr-meta">Obs.: ${escapeHtmlText(loc.observacao)}</div>` : ''}`,
                qr,
                url
              )
            )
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
                  }${alvo.guia.telefone ? ` • Tel.: ${alvo.guia.telefone}` : ''}${
                    alvo.guia.unitName ? ` — ${formatCoeLabelForReports(alvo.guia.unitName)}` : ''
                  }`
                )}</div></div>`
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
                  )}</div>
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

            return `
              <div class="alvo-sheet">
                <div class="alvo-sheet-header">
                  <div>
                    <div class="title" style="font-size:13px;">ALVO #${idx + 1} DE ${alvosQr.length}${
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
                  ${alvoExtraInfoHtml}
                  ${propPhotosHtml}
                  ${pessoasHtml}
                  ${guiaHtml}
                  ${equipesHtml}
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
  options?: { isAircraftView?: boolean }
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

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
      }${pop.autoridadeResponsavel.masp ? ` (MASP ${pop.autoridadeResponsavel.masp})` : ''} | Tel.: ${
        pop.autoridadeResponsavel.telefone || '-'
      }`
    );
  }

  if (
    (pop.contatoLogistica && (pop.contatoLogistica.name || pop.contatoLogistica.telefone)) ||
    (pop.contatosLogisticaApoio && pop.contatosLogisticaApoio.length > 0)
  ) {
    drawSectionHeader('Contatos para Logistica');
    if (pop.contatoLogistica && (pop.contatoLogistica.name || pop.contatoLogistica.telefone)) {
      drawKeyValue(
        'Logistica (Gerencia)',
        `${pop.contatoLogistica.cargo ? `${pop.contatoLogistica.cargo} — ` : ''}${pop.contatoLogistica.name || '-'} | Telefone: ${pop.contatoLogistica.telefone || '-'}`
      );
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
        `${c.cargo ? `${c.cargo} — ` : ''}${c.name || '-'}${c.telefone ? ` | Tel.: ${c.telefone}` : ''}${
          c.unitName ? ` (${formatCoeLabelForReports(c.unitName)})` : ''
        }`
      );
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
      const extra: string[] = [`Tipo: ${loc.tipoDescricao}`];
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

      drawSectionHeader(
        `Alvo #${i + 1} de ${pop.alvos.length}${options?.isAircraftView ? ' — Apoio Aéreo' : ''}`
      );

      const alvo = pop.alvos[i];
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
            alvo.guia.telefone ? ` | Tel.: ${alvo.guia.telefone}` : ''
          }${alvo.guia.unitName ? ` — ${formatCoeLabelForReports(alvo.guia.unitName)}` : ''}`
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

      for (let j = 0; j < (alvo.pessoas || []).length; j++) {
        const p = alvo.pessoas[j];
        drawKeyValue(
          `  Individuo ${i + 1}.${j + 1}`,
          `${p.nome || 'Nao identificado'} | CPF: ${p.cpf || '-'} | Risco: ${p.grauRisco} | Mandado: ${formatMandadoPessoa(p)}`
        );
      }
    }
  }

  const safeFile = `POP_${(pop.codigoUnico || pop.id).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
  doc.save(safeFile);
}
