-- ============================================================================
-- MIGRAÇÃO DE BANCO DE DADOS — PERMISSÃO "GERENCIAR EQUIPES DE PLANTÃO E ESCALA DE PLANTÃO"
-- Compatível com MySQL 5.7+, MySQL 8.0+ e MariaDB 10.2+ (100% idempotente)
-- ============================================================================
-- Esta migração adiciona a coluna `GERENCIAR_PLANTAO_ESCALA` na tabela `USUARIOS`
-- para permitir que um usuário autorizado:
--   1. Acesse o módulo Usuários visualizando exclusivamente as equipes/setores
--      da sua unidade que concorrem à escala de plantão e seus respectivos integrantes;
--   2. Edite dados cadastrais/operacionais dos integrantes dessas equipes/setores;
--   3. Acesse a Gerência de Plantões (criação/edição de escalas e substituições);
--   4. Visualize o Relatório de Plantão de todas as equipes da sua unidade.
-- ============================================================================

SET @db_name := DATABASE();

SET @sql := (
  SELECT IF(
    EXISTS(
      SELECT 1
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = @db_name
        AND TABLE_NAME = 'USUARIOS'
    )
    AND NOT EXISTS(
      SELECT 1
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = @db_name
        AND TABLE_NAME = 'USUARIOS'
        AND COLUMN_NAME = 'GERENCIAR_PLANTAO_ESCALA'
    ),
    'ALTER TABLE `USUARIOS` ADD COLUMN `GERENCIAR_PLANTAO_ESCALA` TINYINT(1) NOT NULL DEFAULT 0 AFTER `GERENCIAR_POPS`',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Garante que registros existentes nunca fiquem nulos
SET @sql := (
  SELECT IF(
    EXISTS(
      SELECT 1
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = @db_name
        AND TABLE_NAME = 'USUARIOS'
        AND COLUMN_NAME = 'GERENCIAR_PLANTAO_ESCALA'
    ),
    'UPDATE `USUARIOS` SET `GERENCIAR_PLANTAO_ESCALA` = 0 WHERE `GERENCIAR_PLANTAO_ESCALA` IS NULL',
    'SELECT 1'
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
