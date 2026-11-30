import { GoogleGenAI, Type } from '@google/genai';

export interface AiExtractedExercise {
  exercicio: string;
  valorBruto: string;
  tipoValor: 'NUMERICO' | 'TEMPO' | 'APTO_INAPTO' | 'ILEGIVEL' | 'VAZIO';
  colunaOrigem: string;
  origemPontuacaoOuReferencia: boolean;
  observacao?: string;
}

export interface AiExtractedOfficerRecord {
  policialNome: string;
  masp: string;
  pagina: number;
  bateriaOuUnidade?: string;
  resultados: AiExtractedExercise[];
}

export interface AiTafExtractionResult {
  records: AiExtractedOfficerRecord[];
  pagesDetected: number;
  modelUsed: string;
}

const MAX_PDF_BASE64_LENGTH = 35 * 1024 * 1024; // ~25MB binary PDF

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err: any = new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Configure a chave no painel Settings > Secrets ou utilize a opção de Leitura Local (PDF Digital).'
    );
    err.statusCode = 503;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

function validatePdfBase64(rawBase64: string): string {
  const cleaned = String(rawBase64 || '')
    .replace(/^data:application\/pdf;base64,/i, '')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned) {
    const err: any = new Error('Conteúdo do arquivo PDF está vazio.');
    err.statusCode = 400;
    throw err;
  }

  if (cleaned.length > MAX_PDF_BASE64_LENGTH) {
    const err: any = new Error('O arquivo PDF excede o limite máximo de 25 MB para análise por IA.');
    err.statusCode = 413;
    throw err;
  }

  const headBuf = Buffer.from(cleaned.slice(0, 32), 'base64');
  const headText = headBuf.toString('latin1');
  if (!headText.startsWith('%PDF-')) {
    const err: any = new Error('O arquivo enviado não possui assinatura válida de documento PDF.');
    err.statusCode = 400;
    throw err;
  }

  return cleaned;
}

function buildSystemInstruction(): string {
  return [
    'Você é um especialista em auditoria e extração de dados de relatórios oficiais de Teste de Aptidão Física (TAF) policial em PDF.',
    'Sua tarefa é ler INTEGRALMENTE todas as páginas do documento PDF e extrair, com precisão absoluta, os resultados individuais de cada policial avaliado.',
    '',
    'REGRAS OBRIGATÓRIAS DE EXTRAÇÃO:',
    '1. IGNORE completamente:',
    '   - Capas e textos introdutórios;',
    '   - Tabelas gerais de referência ("ÍNDICES E PONTUAÇÕES - CAP, CAT e COC", "ÍNDICES E PONTUAÇÕES - CORE") que não possuem nome de policial;',
    '   - Tabelas de resumo/ranking ("CLASSIFICAÇÃO POR PONTUAÇÃO TOTAL") que listam apenas posição e pontuação total;',
    '   - A coluna "PONTUAÇÃO TOTAL" de cada policial (NUNCA use a pontuação total como resultado de nenhum exercício!).',
    '2. Para CADA linha/bloco de policial nas tabelas de avaliação do TAF, extraia:',
    '   - policialNome: nome completo do policial (junte corretamente palavras quebradas em múltiplas linhas, por exemplo "Alexandr / e Soares / de / Almeida" => "Alexandre Soares de Almeida", "WILDES ALVES / VASCONCELO / S" => "WILDES ALVES VASCONCELOS").',
    '   - masp: código MASP exatamente como exibido na coluna MASP (ou "" se ausente).',
    '   - pagina: número da página do PDF (iniciando em 1).',
    '   - bateriaOuUnidade: título da tabela/unidade se visível (ex: CAP, CAT, COC, CORE, COE).',
    '3. Para CADA coluna de exercício na linha daquele policial, extraia EXCLUSIVAMENTE o valor individual efetivamente preenchido entre parênteses "( )":',
    '   - TESTE BARRA FIXA: capture o número de repetições dentro dos parênteses na subcoluna "Quantidade de repetições", ex.: "1 a 6 (4)" => valorBruto="4", tipoValor="NUMERICO"; "15 ou mais (18)" => valorBruto="18", tipoValor="NUMERICO". Se o policial fez sustentação livre, ex.: "30\'\'sust. Livre (30\'\')" => valorBruto="30\'\'", tipoValor="TEMPO". IGNORE "(X)" da coluna Pontuação e IGNORE faixas de referência como "1 a 6", "7 a 11", "15 ou mais".',
    '   - TESTE ABDOMINAL: capture o número dentro dos parênteses na subcoluna "Quantidade de repetições", ex.: "21 a 41 (41)" => valorBruto="41", tipoValor="NUMERICO"; "57 ou mais (60)" => valorBruto="60". IGNORE "20", "21 a 41", "6 pontos", "(X)".',
    '   - TESTE FLEXÃO DE BRAÇO: capture o número dentro dos parênteses na subcoluna "Quantidade de repetições", ex.: "15 (15)" => valorBruto="15", tipoValor="NUMERICO"; "31 a 40 (38)" => valorBruto="38". Se constar "(0)", extraia valorBruto="0". IGNORE "(X)" e faixas de referência.',
    '   - TESTE DE COOPER: atenção especial! Na tabela de Cooper, a subcoluna "Distância percorrida" contém apenas faixas de referência ("1200", "1201 a 1799", "1800 a 2199", "2200 a 2500", "2501 ou mais") SEM parênteses, enquanto a distância real percorrida pelo policial está preenchida ENTRE PARÊNTESES ao lado dos pontos, ex.: "7 pontos (1290)" => valorBruto="1290", tipoValor="NUMERICO"; "8 pontos (1870)" => valorBruto="1870"; "Mínimo (1290)" => valorBruto="1290". NUNCA extraia o número de pontos (6, 7, 8, 9, 10) nem a faixa de referência!',
    '   - TESTE CORRIDA (5km): atenção especial! A subcoluna "5 km Tempo" contém as faixas de referência ("De 26\'58\\" a 25\'00\\""), e o tempo real do policial está ENTRE PARÊNTESES na linha marcada, ex.: "9 pontos (25\'43\'\')" => valorBruto="25\'43\'\'", tipoValor="TEMPO"; "10 pontos (23\'03\'\')" => valorBruto="23\'03\'\'"; "7 pontos (28\'38)" => valorBruto="28\'38", tipoValor="TEMPO". NUNCA extraia o número de pontos!',
    '   - TESTE DE NATAÇÃO (50m + Flutuação 5\'): se houver colunas/subcolunas "50 metros Livres" e "Flutuação 5\'\'", emita DOIS registros separados quando presentes:',
    '     a) exercicio="Natação 50 metros", valorBruto="APTO" (se Apto (X)) ou "INAPTO" (se Inapto (X)), tipoValor="APTO_INAPTO";',
    '     b) exercicio="Flutuação 5 minutos", valorBruto="APTO" (se Apto (X)) ou "INAPTO" (se Inapto (X)), tipoValor="APTO_INAPTO".',
    '4. NÃO calcule, NÃO altere e NÃO invente nenhum valor. Se um campo de resultado estiver vazio "( )" em todas as faixas daquele exercício, NÃO invente número; se estiver ilegível, marque tipoValor="ILEGIVEL" e explique em observacao.',
    '5. Defina origemPontuacaoOuReferencia=false para resultados individuais válidos extraídos entre parênteses (incluindo distância do Cooper e tempo da Corrida 5km preenchidos entre parênteses), e true SOMENTE se o único valor encontrado parecer ser uma nota/pontuação/referência e não um resultado individual.',
    '6. Retorne TODOS os policiais de TODAS as páginas de tabelas individuais de TAF do PDF.'
  ].join('\n');
}

export async function extractTafResultsWithGemini(
  pdfBase64: string,
  options?: {
    targetParticipantNames?: string[];
    groupMarkerNames?: string[];
  }
): Promise<AiTafExtractionResult> {
  const cleanBase64 = validatePdfBase64(pdfBase64);
  const ai = getGeminiClient();
  const modelUsed = 'gemini-4-hydrogen';

  const contextHints: string[] = [
    'Analise integralmente o PDF de relatório de TAF anexo e extraia todos os policiais avaliados e seus resultados individuais entre parênteses.'
  ];
  if (options?.groupMarkerNames && options.groupMarkerNames.length > 0) {
    contextHints.push(
      `Índices cadastrados no grupo de destino (apenas como referência semântica, extraia todos os exercícios reais presentes no PDF): ${options.groupMarkerNames.join(', ')}.`
    );
  }
  if (options?.targetParticipantNames && options.targetParticipantNames.length > 0) {
    contextHints.push(
      `Atenção especial para garantir que nenhum destes policiais do grupo seja omitido caso conste no PDF (extraia ainda assim todos os policiais presentes nas tabelas de TAF): ${options.targetParticipantNames.slice(0, 60).join(', ')}.`
    );
  }

  let response;
  try {
    response = await ai.models.generateContent({
      model: modelUsed,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: cleanBase64
            }
          },
          {
            text: contextHints.join('\n')
          }
        ]
      },
      config: {
        systemInstruction: buildSystemInstruction(),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            pagesDetected: {
              type: Type.INTEGER,
              description: 'Total aproximado de páginas analisadas no PDF.'
            },
            records: {
              type: Type.ARRAY,
              description: 'Lista de todos os policiais com resultados individuais extraídos das tabelas de TAF.',
              items: {
                type: Type.OBJECT,
                properties: {
                  policialNome: {
                    type: Type.STRING,
                    description: 'Nome completo do policial conforme o PDF, com quebras de linha reunidas.'
                  },
                  masp: {
                    type: Type.STRING,
                    description: 'MASP do policial conforme o PDF, ou string vazia se ausente.'
                  },
                  pagina: {
                    type: Type.INTEGER,
                    description: 'Número da página (1-indexado) onde este policial aparece.'
                  },
                  bateriaOuUnidade: {
                    type: Type.STRING,
                    description: 'Unidade/bateria da tabela (ex.: CAP, CAT, COC, CORE, COE), se visível.'
                  },
                  resultados: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        exercicio: {
                          type: Type.STRING,
                          description:
                            'Nome do exercício identificado (ex.: Barra Fixa, Teste Abdominal, Flexão de Braço, Teste de Cooper, Corrida 5 km, Natação 50 metros, Flutuação 5 minutos).'
                        },
                        valorBruto: {
                          type: Type.STRING,
                          description:
                            'Valor exato extraído de dentro dos parênteses (ex.: "10", "45", "32", "2200", "25\'43\'\'", "30\'\'", "APTO", "INAPTO").'
                        },
                        tipoValor: {
                          type: Type.STRING,
                          description: 'Um de: NUMERICO, TEMPO, APTO_INAPTO, ILEGIVEL, VAZIO.'
                        },
                        colunaOrigem: {
                          type: Type.STRING,
                          description: 'Texto do cabeçalho da coluna de origem no PDF.'
                        },
                        origemPontuacaoOuReferencia: {
                          type: Type.BOOLEAN,
                          description:
                            'true apenas se o valor parecer vir de uma coluna de pontuação total ou faixa de referência em vez de resultado individual.'
                        },
                        observacao: {
                          type: Type.STRING,
                          description: 'Observação opcional caso o valor esteja ilegível ou ambíguo.'
                        }
                      },
                      required: [
                        'exercicio',
                        'valorBruto',
                        'tipoValor',
                        'colunaOrigem',
                        'origemPontuacaoOuReferencia'
                      ]
                    }
                  }
                },
                required: ['policialNome', 'masp', 'pagina', 'resultados']
              }
            }
          },
          required: ['pagesDetected', 'records']
        }
      }
    });
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode || 0);
    const rawMsg = String(err?.message || 'Erro desconhecido na API de IA.');
    if (status === 403 || status === 400 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
      const wrapped: any = new Error(
        'Não foi possível autenticar a chave da API Gemini. Verifique a chave configurada em Settings > Secrets ou utilize a Leitura Local (PDF Digital).'
      );
      wrapped.statusCode = status || 403;
      throw wrapped;
    }
    if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMsg)) {
      const wrapped: any = new Error(
        'Limite de requisições da API Gemini atingido no momento. Aguarde alguns instantes ou utilize a Leitura Local (PDF Digital).'
      );
      wrapped.statusCode = 429;
      throw wrapped;
    }
    const wrapped: any = new Error(`Falha na leitura do PDF por IA: ${rawMsg}`);
    wrapped.statusCode = status >= 400 && status < 600 ? status : 502;
    throw wrapped;
  }

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    const err: any = new Error('A IA retornou uma resposta vazia ao analisar o PDF.');
    err.statusCode = 502;
    throw err;
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err: any = new Error('A resposta estruturada da IA não pôde ser interpretada como JSON válido.');
    err.statusCode = 502;
    throw err;
  }

  const rawRecords = Array.isArray(parsed?.records) ? parsed.records : [];
  const validTipoSet = new Set(['NUMERICO', 'TEMPO', 'APTO_INAPTO', 'ILEGIVEL', 'VAZIO']);

  const records: AiExtractedOfficerRecord[] = rawRecords
    .map((rec: any) => {
      const policialNome = String(rec?.policialNome || '').replace(/\s+/g, ' ').trim();
      const masp = String(rec?.masp || '').replace(/\s+/g, ' ').trim();
      const pagina = Number.isFinite(Number(rec?.pagina)) ? Math.max(1, Math.round(Number(rec.pagina))) : 1;
      const bateriaOuUnidade = rec?.bateriaOuUnidade ? String(rec.bateriaOuUnidade).trim() : undefined;
      const rawResultados = Array.isArray(rec?.resultados) ? rec.resultados : [];
      const resultados: AiExtractedExercise[] = rawResultados
        .map((r: any) => {
          const tipoUpper = String(r?.tipoValor || 'NUMERICO').trim().toUpperCase();
          const tipoValor = (validTipoSet.has(tipoUpper) ? tipoUpper : 'NUMERICO') as AiExtractedExercise['tipoValor'];
          return {
            exercicio: String(r?.exercicio || '').replace(/\s+/g, ' ').trim(),
            valorBruto: String(r?.valorBruto || '').trim(),
            tipoValor,
            colunaOrigem: String(r?.colunaOrigem || r?.exercicio || '').replace(/\s+/g, ' ').trim(),
            origemPontuacaoOuReferencia: Boolean(r?.origemPontuacaoOuReferencia),
            observacao: r?.observacao ? String(r.observacao).trim() : undefined
          };
        })
        .filter((r: AiExtractedExercise) => Boolean(r.exercicio));

      return {
        policialNome,
        masp,
        pagina,
        bateriaOuUnidade,
        resultados
      };
    })
    .filter((rec: AiExtractedOfficerRecord) => Boolean(rec.policialNome || rec.masp));

  return {
    records,
    pagesDetected: Number.isFinite(Number(parsed?.pagesDetected))
      ? Math.max(1, Math.round(Number(parsed.pagesDetected)))
      : records.reduce((max, r) => Math.max(max, r.pagina), 1),
    modelUsed
  };
}
