-- Migração: Suporte a remanejamentos temporários de férias em PLANTAO_ESCALAS
-- Permite persistir substituições sugeridas/manuais e retorno à escala original sem plantões extras.

ALTER TABLE `PLANTAO_ESCALAS`
  ADD COLUMN `REMANEJAMENTOS_FERIAS_JSON` LONGTEXT DEFAULT NULL AFTER `NOMES_ESCALA_JSON`;
