-- ============================================================================
-- MIGRAÇÃO SQL — RELATÓRIO DE OPERAÇÕES: "EQUIPE OU INTEGRANTE"
-- Banco de Dados: MySQL 5.7+ / 8.0+ / MariaDB 10.4+ (InnoDB / utf8mb4)
-- 100% IDEMPOTENTE: pode ser executado com segurança em bancos novos ou já
-- existentes (via phpMyAdmin, MySQL Workbench, DBeaver ou CLI).
-- ============================================================================
-- Alterações contempladas:
--   1. Garante a existência da coluna `EQUIPES_EMPREGADAS_JSON` (LONGTEXT) em
--      `RELATORIOS_OPERACOES_POLICIAL`, agora suportando também os integrantes
--      ajustados por equipe apenas para a operação (retirados, substituídos e
--      incluídos).
--   2. Adiciona a coluna `INTEGRANTES_EMPREGADOS_JSON` (LONGTEXT) em
--      `RELATORIOS_OPERACOES_POLICIAL` para armazenar os integrantes avulsos
--      da unidade selecionados individualmente ou combinados com equipes
--      (ex.: "Equipe 1, Equipe 2 e Integrante Fulano, Integrante Beltrano").
-- ============================================================================

SET @db_name := DATABASE();

-- 1. Garantir EQUIPES_EMPREGADAS_JSON em RELATORIOS_OPERACOES_POLICIAL
SET @sql := (
  SELECT IF(
    EXISTS(
      SELECT 1
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = @db_name
        AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
    )
    AND NOT EXISTS(
      SELECT 1
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = @db_name
        AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
        AND COLUMN_NAME = 'EQUIPES_EMPREGADAS_JSON'
    ),
    'ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL` ADD COLUMN `EQUIPES_EMPREGADAS_JSON` LONGTEXT DEFAULT NULL AFTER `REDS`',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. Adicionar INTEGRANTES_EMPREGADOS_JSON em RELATORIOS_OPERACOES_POLICIAL
SET @sql := (
  SELECT IF(
    EXISTS(
      SELECT 1
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = @db_name
        AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
    )
    AND NOT EXISTS(
      SELECT 1
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = @db_name
        AND TABLE_NAME = 'RELATORIOS_OPERACOES_POLICIAL'
        AND COLUMN_NAME = 'INTEGRANTES_EMPREGADOS_JSON'
    ),
    'ALTER TABLE `RELATORIOS_OPERACOES_POLICIAL` ADD COLUMN `INTEGRANTES_EMPREGADOS_JSON` LONGTEXT DEFAULT NULL AFTER `EQUIPES_EMPREGADAS_JSON`',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
