-- Migração: Tipo de Nome em Equipes de Setor + Escala Especial em Relatórios de Plantão
-- Execute caso queira aplicar manualmente em bancos MySQL já existentes (também aplicado automaticamente no boot do servidor).

ALTER TABLE `EQUIPES_UNIDADE`
  ADD COLUMN IF NOT EXISTS `TIPO_NOME` VARCHAR(30) DEFAULT NULL AFTER `TIPO_CADASTRO`;

ALTER TABLE `RELATORIOS_PLANTAO`
  ADD COLUMN IF NOT EXISTS `ESCALA_ESPECIAL_JSON` LONGTEXT DEFAULT NULL AFTER `INTEGRANTES_JSON`;
