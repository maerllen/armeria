-- Migração POP v7: Briefing na própria unidade, Grupos de Hospedagem (2 etapas),
-- Sinopse de Encerramento (máx. 200 caracteres) e Consolidação Sistêmica de Encerramento (Logística/Finanças + Efetividade).
-- Idempotente — segura para executar múltiplas vezes em MySQL 8+.

ALTER TABLE `POPS_OPERACIONAIS`
  ADD COLUMN IF NOT EXISTS `BRIEFING_NA_PROPRIA_UNIDADE` TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `GRUPOS_HOSPEDAGEM_JSON` LONGTEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `SINOPSE_ENCERRAMENTO` VARCHAR(200) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `RESUMO_ENCERRAMENTO_JSON` LONGTEXT DEFAULT NULL;
