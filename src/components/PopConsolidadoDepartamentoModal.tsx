import React from 'react';
import {
  X,
  Building2,
  Users,
  Car,
  Shield,
  Printer,
  Eye,
  Clock,
  CheckCircle2,
  AlertTriangle,
  MessageCircle,
  MapPin
} from 'lucide-react';
import { PopConsolidadoDepartamentoResponse, PopOperacional } from '../types';
import { buildPopWhatsAppUrl, PopWhatsAppViewerContext } from '../utils/whatsappHelper';

interface PopConsolidadoDepartamentoModalProps {
  data: PopConsolidadoDepartamentoResponse;
  viewerContext?: PopWhatsAppViewerContext | null;
  onClose: () => void;
  onOpenUnitPop?: (pop: PopOperacional) => void;
  onPrintConsolidated?: (data: PopConsolidadoDepartamentoResponse) => void;
}

const formatDateBr = (iso?: string | null) => {
  if (!iso) return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

export const PopConsolidadoDepartamentoModal: React.FC<PopConsolidadoDepartamentoModalProps> = ({
  data,
  viewerContext,
  onClose,
  onOpenUnitPop,
  onPrintConsolidated
}) => {
  const gerencia = data.gerenciaPop;
  const opName = gerencia.tituloPop || gerencia.codigoUnico || 'Operação Policial';

  const renderWhatsAppLink = (phone?: string | null, label?: string, cargo?: string | null) => {
    if (!phone) return null;
    const url = buildPopWhatsAppUrl(phone, viewerContext, opName, cargo);
    if (!url) {
      return <span className="text-slate-300 font-mono text-xs tabular-nums">{phone}</span>;
    }
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={`Enviar WhatsApp para ${label || phone}`}
        className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 underline decoration-emerald-500/40 font-mono text-xs tabular-nums transition"
      >
        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{phone}</span>
      </a>
    );
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-slate-900/95">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-mono font-semibold text-amber-400">
                {gerencia.codigoUnico || gerencia.id}
              </span>
              <span>·</span>
              <span className="uppercase tracking-wider font-semibold text-sky-400">
                {data.scope === 'ALL_DEPARTMENTS'
                  ? 'Visão Consolidada Geral (Todas as Unidades)'
                  : `Consolidado do Departamento · ${data.departmentName || 'Departamento'}`}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-100 truncate mt-0.5">
              {gerencia.tituloPop || 'Planejamento Consolidado de Unidades de Apoio'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {onPrintConsolidated && (
              <button
                type="button"
                onClick={() => onPrintConsolidated(data)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition"
              >
                <Printer className="w-4 h-4" />
                Imprimir Consolidado
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-6 py-3.5 bg-slate-950/60 border-b border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Briefing</p>
            <p className="text-sm font-semibold text-slate-100 mt-0.5 tabular-nums">
              {formatDateBr(gerencia.dataBriefing)} {gerencia.horaBriefing ? `às ${gerencia.horaBriefing}` : ''}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {gerencia.cidadeBriefing ? `${gerencia.cidadeBriefing}/${gerencia.estadoBriefing || 'MG'}` : 'Local a definir'}
            </p>
          </div>
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Unidades no Consolidado</p>
            <p className="text-xl font-bold text-sky-400 tabular-nums mt-0.5">
              {data.apoiosPorUnidade.length}
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {data.totalApoios} POP(s) de apoio
            </p>
          </div>
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">POPs em Aberto</p>
            <p className="text-xl font-bold text-amber-400 tabular-nums mt-0.5">
              {data.totalApoiosAbertos}
            </p>
            <p className="text-[11px] text-slate-400">Aguardando conclusão</p>
          </div>
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">POPs Encerrados</p>
            <p className="text-xl font-bold text-emerald-400 tabular-nums mt-0.5">
              {data.totalApoiosEncerrados}
            </p>
            <p className="text-[11px] text-slate-400">Finalizados com êxito</p>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Reference Management Contacts */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Shield className="w-4 h-4 text-amber-400" />
              Comando e Contatos de Referência do POP de Gerência
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-3">
                <p className="text-slate-400 text-[11px] uppercase">Unidade Criadora</p>
                <p className="font-semibold text-slate-100 mt-0.5">{gerencia.unidadeCriadoraNome}</p>
                <p className="text-slate-400">{gerencia.departamentoCriadorNome || '—'}</p>
                <p className="text-slate-400 mt-1">Resp.: {gerencia.criadorNome}</p>
              </div>
              <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-3">
                <p className="text-slate-400 text-[11px] uppercase">Delegado Chefe / Autoridade</p>
                {gerencia.autoridadeResponsavel ? (
                  <>
                    <p className="font-semibold text-slate-100 mt-0.5">
                      {gerencia.autoridadeResponsavel.name}
                    </p>
                    <p className="text-slate-400">
                      {gerencia.autoridadeResponsavel.cargo} · MASP {gerencia.autoridadeResponsavel.masp}
                    </p>
                    <div className="mt-1">
                      {renderWhatsAppLink(
                        gerencia.autoridadeResponsavel.telefone,
                        gerencia.autoridadeResponsavel.name,
                        gerencia.autoridadeResponsavel.cargo || 'Delegado'
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-slate-500 mt-1">
                    {gerencia.autoridadeSigilosa
                      ? `Sigiloso até ${gerencia.autoridadeDesbloqueioEm || 'início do briefing'}`
                      : 'Não informado'}
                  </p>
                )}
              </div>
              <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-3">
                <p className="text-slate-400 text-[11px] uppercase">Contato de Logística</p>
                {gerencia.contatoLogistica ? (
                  <>
                    <p className="font-semibold text-slate-100 mt-0.5">{gerencia.contatoLogistica.name}</p>
                    <p className="text-slate-400">{gerencia.contatoLogistica.cargo || 'Logística'}</p>
                    <div className="mt-1">
                      {renderWhatsAppLink(
                        gerencia.contatoLogistica.telefone,
                        gerencia.contatoLogistica.name,
                        gerencia.contatoLogistica.cargo
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-slate-500 mt-1">Não informado</p>
                )}
              </div>
            </div>

            {Array.isArray(gerencia.gestoresAuxiliares) && gerencia.gestoresAuxiliares.length > 0 && (
              <div className="pt-2 border-t border-slate-800/80">
                <p className="text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">
                  Gestores Auxiliares com Plenos Poderes
                </p>
                <div className="flex flex-wrap gap-3 text-xs">
                  {gerencia.gestoresAuxiliares.map((g) => (
                    <div
                      key={g.userId}
                      className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 flex items-center gap-2"
                    >
                      <span className="font-medium text-slate-100">{g.name}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400">{g.cargo}</span>
                      {g.telefone && (
                        <>
                          <span className="text-slate-500">·</span>
                          {renderWhatsAppLink(g.telefone, g.name, g.cargo)}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Per-Unit Separated Support POPs */}
          {data.apoiosPorUnidade.length === 0 ? (
            <div className="bg-slate-950/40 border border-dashed border-slate-700 rounded-2xl p-10 text-center">
              <Building2 className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-300">
                Nenhum POP de Apoio registrado ainda neste escopo.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Assim que cada unidade gerar seu próprio POP de Apoio, o planejamento consolidado aparecerá aqui separado por unidade.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {data.apoiosPorUnidade.map((group, gIdx) => {
                const totalOfficers = group.pops.reduce((acc, p) => {
                  const targetOfficers = (p.alvos || []).reduce((tAcc, a) => {
                    const allEq = [
                      ...(a.equipes || []),
                      ...((a.enderecosAdicionais || []).flatMap((ad) => ad.equipes || []))
                    ];
                    return (
                      tAcc +
                      allEq.reduce(
                        (eAcc, eq) =>
                          eAcc +
                          (Array.isArray(eq.membros) && eq.membros.length > 0
                            ? eq.membros.length
                            : Number(eq.quantidadePoliciais || 0)),
                        0
                      )
                    );
                  }, 0);
                  return acc + targetOfficers;
                }, 0);

                return (
                  <section
                    key={`${group.unitId}-${gIdx}`}
                    className="bg-slate-950/60 border border-slate-700/80 rounded-2xl overflow-hidden"
                  >
                    {/* Unit Section Header */}
                    <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
                          <Building2 className="w-4 h-4 text-sky-400" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-100 truncate">
                            {group.unitName}
                          </h3>
                          <p className="text-xs text-slate-400 tabular-nums">
                            {group.departmentName || 'Departamento'} · {group.pops.length} POP(s) de Apoio ·{' '}
                            {totalOfficers} policial(is) alocado(s)
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Unit POPs List */}
                    <div className="p-4 space-y-4">
                      {group.pops.map((ap) => {
                        const allTargets = ap.alvos || [];
                        const unitVtrs = ap.viaturas || [];
                        return (
                          <div
                            key={ap.id}
                            className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-semibold text-slate-200">{ap.id}</span>
                                <span className="text-slate-600">·</span>
                                {ap.status === 'ENCERRADO' ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Encerrado
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Em Aberto
                                  </span>
                                )}
                                <span className="text-slate-600">·</span>
                                <span className="text-slate-400">
                                  Criado por: <strong className="text-slate-200">{ap.criadorNome}</strong>
                                </span>
                                {(ap.dataSaidaUnidade || ap.horaSaidaUnidade) && (
                                  <>
                                    <span className="text-slate-600">·</span>
                                    <span className="inline-flex items-center gap-1 text-slate-300 tabular-nums">
                                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                                      Saída: {formatDateBr(ap.dataSaidaUnidade)} {ap.horaSaidaUnidade || ''}
                                    </span>
                                  </>
                                )}
                              </div>
                              {onOpenUnitPop && (
                                <button
                                  type="button"
                                  onClick={() => onOpenUnitPop(ap)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Abrir POP da Unidade
                                </button>
                              )}
                            </div>

                            {/* Support Logistics Contacts */}
                            {Array.isArray(ap.contatosLogisticaApoio) && ap.contatosLogisticaApoio.length > 0 && (
                              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                                <span className="text-slate-400 uppercase text-[11px] font-semibold">
                                  Apoio / Logística:
                                </span>
                                {ap.contatosLogisticaApoio.map((c, cIdx) => (
                                  <span key={`${c.name}-${cIdx}`} className="inline-flex items-center gap-1.5">
                                    <span className="font-medium text-slate-200">{c.name}</span>
                                    {renderWhatsAppLink(c.telefone, c.name, c.cargo)}
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Targets & Teams for this Unit */}
                            {allTargets.length > 0 && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {allTargets.map((alvo, aIdx) => {
                                  const allSlots = [
                                    ...(alvo.equipes || []).map((eq) => ({
                                      eq,
                                      addrLabel: alvo.sigiloso
                                        ? 'Endereço sigiloso'
                                        : alvo.endereco || `Endereço Principal`
                                    })),
                                    ...((alvo.enderecosAdicionais || []).flatMap((ad, adIdx) =>
                                      (ad.equipes || []).map((eq) => ({
                                        eq,
                                        addrLabel: ad.sigiloso
                                          ? `Endereço Adicional #${adIdx + 2} (Sigiloso)`
                                          : ad.endereco || `Endereço Adicional #${adIdx + 2}`
                                      }))
                                    ))
                                  ];
                                  return (
                                    <div
                                      key={alvo.id || aIdx}
                                      className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="font-mono font-semibold text-amber-400">
                                          ALVO #{String(aIdx + 1).padStart(2, '0')} ·{' '}
                                          {alvo.prioridadeAlvo === 'PESSOA' ? 'PESSOA' : 'IMÓVEL'}
                                        </span>
                                        <span className="text-slate-400 tabular-nums">
                                          {alvo.pessoas?.length || alvo.quantidadeAlvosNoEndereco || 1} alvo(s)
                                        </span>
                                      </div>
                                      <p className="text-xs text-slate-300 flex items-start gap-1.5">
                                        <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                                        <span>
                                          {alvo.sigiloso
                                            ? 'Endereço sigiloso'
                                            : `${alvo.endereco || '—'}${alvo.cidade ? ` — ${alvo.cidade}/${alvo.uf || 'MG'}` : ''}`}
                                        </span>
                                      </p>
                                      {alvo.guia && !alvo.sigiloso && (
                                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-1.5">
                                          <span>Guia:</span>
                                          <strong className="text-slate-200">{alvo.guia.name}</strong>
                                          {renderWhatsAppLink(alvo.guia.telefone, alvo.guia.name, alvo.guia.cargo)}
                                        </div>
                                      )}
                                      {allSlots.length > 0 ? (
                                        <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                                          {allSlots.map(({ eq, addrLabel }, sIdx) => (
                                            <div key={`${eq.id}-${sIdx}`} className="text-xs space-y-1">
                                              <div className="flex items-center justify-between text-slate-200">
                                                <span className="font-medium flex items-center gap-1.5">
                                                  <Users className="w-3.5 h-3.5 text-sky-400" />
                                                  {eq.equipeNome || eq.unitName || 'Equipe'}
                                                </span>
                                                <span className="text-slate-400 tabular-nums">
                                                  {eq.membros && eq.membros.length > 0
                                                    ? `${eq.membros.length} policial(is)`
                                                    : eq.quantidadePoliciais
                                                    ? `${eq.quantidadePoliciais} vaga(s) pendente(s)`
                                                    : 'Alocado'}
                                                </span>
                                              </div>
                                              {(alvo.enderecosAdicionais?.length || 0) > 0 && (
                                                <p className="text-[11px] text-slate-500 pl-5 truncate">
                                                  Local: {addrLabel}
                                                </p>
                                              )}
                                              {eq.membros && eq.membros.length > 0 && (
                                                <p className="text-[11px] text-slate-400 pl-5">
                                                  {eq.membros
                                                    .map((m) => `${m.name}${m.masp ? ` (${m.masp})` : ''}`)
                                                    .join(', ')}
                                                </p>
                                              )}
                                              {eq.viaturas && eq.viaturas.length > 0 && (
                                                <p className="text-[11px] text-slate-400 pl-5 flex items-center gap-1">
                                                  <Car className="w-3 h-3 text-slate-500" />
                                                  {eq.viaturas
                                                    .map((v) => `${v.placa}${v.descricao ? ` - ${v.descricao}` : ''}`)
                                                    .join(', ')}
                                                </p>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <p className="text-[11px] text-slate-500 italic">
                                          Nenhuma equipe alocada neste alvo.
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Top-level vehicles if any */}
                            {unitVtrs.length > 0 && (
                              <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                                <Car className="w-3.5 h-3.5 text-slate-500" />
                                <span className="font-semibold text-slate-300">Viaturas registradas:</span>
                                <span className="font-mono text-slate-300">
                                  {unitVtrs
                                    .map((v) => `${v.placa}${v.descricao ? ` (${v.descricao})` : ''}`)
                                    .join(' · ')}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
