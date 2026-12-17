-- ============================================================================
-- MIGRAÇÃO SQL — UNIFICAÇÃO SEDE DO DEPARTAMENTO -> SEDE DA COORDENADORIA (COE)
-- Compatível com MySQL 8+ e MariaDB 10+ (100% idempotente)
-- ============================================================================
-- Objetivo:
-- 1. Unificar a antiga "Sede do Departamento" (TIPO_UNIDADE = 'DEPARTAMENTO' /
--    unit-coe-insp / INSPETORIA COE) e a "Sede da Coordenadoria"
--    (TIPO_UNIDADE = 'SEDE_COORDENADORIA') em um único registro canônico de
--    Sede da Coordenadoria na Coordenadoria de Operações Estratégicas (COE) e
--    em todos os departamentos com característica de Coordenação.
-- 2. Migrar 100% dos vínculos do banco de dados (usuários, viaturas, cofres,
--    armas, munições, movimentações, transferências, materiais, explosivos,
--    aeronaves, equipes, canil, relatórios, desempenho e gestão de cursos)
--    da antiga Sede do Departamento para a Sede da Coordenadoria unificada.
-- 3. Atualizar NIVEL_VINCULO_USUARIOS = 'SEDE_COORDENADORIA' para todos os
--    usuários vinculados à Sede da Coordenadoria e vincular as Coordenações
--    (COC, CORE, CAP, CAT etc.) à Sede da Coordenadoria canônica.
-- ============================================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_migrar_ref_unidade_sede$$

CREATE PROCEDURE sp_migrar_ref_unidade_sede(
  IN p_table VARCHAR(128),
  IN p_col VARCHAR(128),
  IN p_src_id VARCHAR(64),
  IN p_dst_id VARCHAR(64),
  IN p_use_ignore TINYINT(1)
)
BEGIN
  DECLARE v_db VARCHAR(128);
  DECLARE v_exists INT DEFAULT 0;
  SET v_db = DATABASE();

  SELECT COUNT(*) INTO v_exists
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = v_db
    AND TABLE_NAME = p_table
    AND COLUMN_NAME = p_col;

  IF v_exists > 0 THEN
    IF p_use_ignore = 1 THEN
      SET @sql_upd = CONCAT(
        'UPDATE IGNORE `', p_table, '` SET `', p_col, '` = ? WHERE `', p_col, '` = ?'
      );
      PREPARE stmt_u FROM @sql_upd;
      SET @v_dst = p_dst_id;
      SET @v_src = p_src_id;
      EXECUTE stmt_u USING @v_dst, @v_src;
      DEALLOCATE PREPARE stmt_u;

      SET @sql_del = CONCAT(
        'DELETE FROM `', p_table, '` WHERE `', p_col, '` = ?'
      );
      PREPARE stmt_d FROM @sql_del;
      EXECUTE stmt_d USING @v_src;
      DEALLOCATE PREPARE stmt_d;
    ELSE
      SET @sql_upd = CONCAT(
        'UPDATE `', p_table, '` SET `', p_col, '` = ? WHERE `', p_col, '` = ?'
      );
      PREPARE stmt_u FROM @sql_upd;
      SET @v_dst = p_dst_id;
      SET @v_src = p_src_id;
      EXECUTE stmt_u USING @v_dst, @v_src;
      DEALLOCATE PREPARE stmt_u;
    END IF;
  END IF;
END$$

DROP PROCEDURE IF EXISTS sp_unificar_sede_coordenadoria$$

CREATE PROCEDURE sp_unificar_sede_coordenadoria()
BEGIN
  DECLARE v_done_dept INT DEFAULT 0;
  DECLARE v_dept_id VARCHAR(64);
  DECLARE v_coe_dept_id VARCHAR(64) DEFAULT NULL;
  DECLARE v_canonical_id VARCHAR(64);
  DECLARE v_legacy_id VARCHAR(64);
  DECLARE v_is_coe TINYINT(1);
  DECLARE v_legacy_name VARCHAR(255);
  DECLARE v_done_leg INT DEFAULT 0;

  DECLARE cur_depts CURSOR FOR
    SELECT ID_DEPARTAMENTOS
    FROM DEPARTAMENTOS
    WHERE UPPER(TRIM(COALESCE(TIPO_ESTRUTURA_DEPARTAMENTOS, ''))) = 'COORDENACAO';

  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done_dept = 1;

  -- 1. Identifica e garante estrutura COORDENACAO na Coordenadoria de Operações Estratégicas (COE)
  SELECT ID_DEPARTAMENTOS INTO v_coe_dept_id
  FROM DEPARTAMENTOS
  WHERE ID_DEPARTAMENTOS = 'dept-coe'
     OR UPPER(TRIM(COALESCE(CODIGO_DEPARTAMENTOS, ''))) IN ('COE', 'DOE-COE')
     OR UPPER(NOME_DEPARTAMENTOS) LIKE '%(COE)%'
     OR UPPER(NOME_DEPARTAMENTOS) LIKE '%OPERACOES ESTRATEGICAS%'
     OR UPPER(NOME_DEPARTAMENTOS) LIKE '%OPERAÇÕES ESTRATÉGICAS%'
  ORDER BY (ID_DEPARTAMENTOS = 'dept-coe') DESC
  LIMIT 1;

  IF v_coe_dept_id IS NOT NULL THEN
    UPDATE DEPARTAMENTOS
    SET TIPO_ESTRUTURA_DEPARTAMENTOS = 'COORDENACAO',
        POSSUI_AERONAVES_DEPARTAMENTOS = 1,
        POSSUI_CANIL_DEPARTAMENTOS = 1,
        CODIGO_DEPARTAMENTOS = COALESCE(NULLIF(TRIM(CODIGO_DEPARTAMENTOS), ''), 'COE')
    WHERE ID_DEPARTAMENTOS = v_coe_dept_id;
  END IF;

  -- 2. Percorre todos os departamentos com característica de Coordenação (incluindo COE)
  OPEN cur_depts;
  dept_loop: LOOP
    FETCH cur_depts INTO v_dept_id;
    IF v_done_dept = 1 THEN
      LEAVE dept_loop;
    END IF;

    SET v_is_coe = IF(v_coe_dept_id IS NOT NULL AND v_dept_id = v_coe_dept_id, 1, 0);
    SET v_canonical_id = NULL;

    -- 2a. Verifica se já existe uma SEDE_COORDENADORIA cadastrada no departamento
    SELECT ID_UNIDADES INTO v_canonical_id
    FROM UNIDADES
    WHERE DEPARTAMENTO_ID_UNIDADES = v_dept_id
      AND UPPER(TRIM(COALESCE(TIPO_UNIDADE, ''))) = 'SEDE_COORDENADORIA'
    ORDER BY DATA_CRIACAO_UNIDADES ASC, ID_UNIDADES ASC
    LIMIT 1;

    -- 2b. Se não existir, promove a antiga Sede do Departamento (TIPO_UNIDADE = 'DEPARTAMENTO' / unit-coe-insp) in-place
    IF v_canonical_id IS NULL THEN
      SET v_legacy_name = NULL;
      SELECT ID_UNIDADES, NOME_UNIDADES INTO v_canonical_id, v_legacy_name
      FROM UNIDADES
      WHERE DEPARTAMENTO_ID_UNIDADES = v_dept_id
        AND (
          UPPER(TRIM(COALESCE(TIPO_UNIDADE, ''))) = 'DEPARTAMENTO'
          OR (
            v_is_coe = 1
            AND UPPER(TRIM(COALESCE(TIPO_UNIDADE, ''))) <> 'COORDENACAO'
            AND (
              ID_UNIDADES = 'unit-coe-insp'
              OR UPPER(TRIM(NOME_UNIDADES)) IN ('COE', 'INSPETORIA COE', 'SEDE COE', 'SEDE DO DEPARTAMENTO COE')
            )
          )
        )
      ORDER BY DATA_CRIACAO_UNIDADES ASC, ID_UNIDADES ASC
      LIMIT 1;

      IF v_canonical_id IS NOT NULL THEN
        UPDATE UNIDADES
        SET TIPO_UNIDADE = 'SEDE_COORDENADORIA',
            PARENT_UNIDADE_ID = NULL,
            NOME_UNIDADES = CASE
              WHEN v_is_coe = 1 AND UPPER(TRIM(COALESCE(NOME_UNIDADES, ''))) IN ('', 'COE', 'INSPETORIA COE', 'SEDE DO DEPARTAMENTO', 'SEDE DO DEPARTAMENTO COE')
                THEN 'Sede da Coordenadoria de Operações Estratégicas'
              ELSE NOME_UNIDADES
            END,
            SIGLA_UNIDADES = COALESCE(NULLIF(TRIM(SIGLA_UNIDADES), ''), IF(v_is_coe = 1, 'COE', SIGLA_UNIDADES))
        WHERE ID_UNIDADES = v_canonical_id;
      ELSEIF v_is_coe = 1 THEN
        SET v_canonical_id = 'unit-coe-insp';
        INSERT IGNORE INTO UNIDADES (
          ID_UNIDADES, DEPARTAMENTO_ID_UNIDADES, PARENT_UNIDADE_ID, TIPO_UNIDADE,
          NOME_UNIDADES, SIGLA_UNIDADES, POSSUI_AERONAVES_UNIDADES, POSSUI_CANIL_UNIDADES, DATA_CRIACAO_UNIDADES
        ) VALUES (
          v_canonical_id, v_dept_id, NULL, 'SEDE_COORDENADORIA',
          'Sede da Coordenadoria de Operações Estratégicas', 'COE', 0, 0, NOW()
        );
      END IF;
    END IF;

    -- 2c. Se existe Sede canônica, mescla quaisquer registros remanescentes de "Sede do Departamento"
    IF v_canonical_id IS NOT NULL THEN
      BEGIN
        DECLARE cur_legacy CURSOR FOR
          SELECT ID_UNIDADES
          FROM UNIDADES
          WHERE DEPARTAMENTO_ID_UNIDADES = v_dept_id
            AND ID_UNIDADES <> v_canonical_id
            AND (
              UPPER(TRIM(COALESCE(TIPO_UNIDADE, ''))) = 'DEPARTAMENTO'
              OR (
                v_is_coe = 1
                AND UPPER(TRIM(COALESCE(TIPO_UNIDADE, ''))) <> 'COORDENACAO'
                AND UPPER(TRIM(COALESCE(TIPO_UNIDADE, ''))) <> 'SEDE_COORDENADORIA'
                AND (
                  ID_UNIDADES = 'unit-coe-insp'
                  OR UPPER(TRIM(NOME_UNIDADES)) IN ('COE', 'INSPETORIA COE', 'SEDE COE', 'SEDE DO DEPARTAMENTO COE')
                )
              )
            );
        DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done_leg = 1;

        SET v_done_leg = 0;
        OPEN cur_legacy;
        leg_loop: LOOP
          FETCH cur_legacy INTO v_legacy_id;
          IF v_done_leg = 1 THEN
            LEAVE leg_loop;
          END IF;

          -- Preserva logo, aeronaves e canil se a Sede destino ainda não possuir
          UPDATE UNIDADES dst
          JOIN UNIDADES src ON src.ID_UNIDADES = v_legacy_id
          SET dst.LOGO_URL_UNIDADES = COALESCE(NULLIF(TRIM(dst.LOGO_URL_UNIDADES), ''), src.LOGO_URL_UNIDADES),
              dst.POSSUI_AERONAVES_UNIDADES = GREATEST(COALESCE(dst.POSSUI_AERONAVES_UNIDADES, 0), COALESCE(src.POSSUI_AERONAVES_UNIDADES, 0)),
              dst.POSSUI_CANIL_UNIDADES = GREATEST(COALESCE(dst.POSSUI_CANIL_UNIDADES, 0), COALESCE(src.POSSUI_CANIL_UNIDADES, 0))
          WHERE dst.ID_UNIDADES = v_canonical_id;

          -- Migra filhas e usuários
          UPDATE UNIDADES SET PARENT_UNIDADE_ID = v_canonical_id WHERE PARENT_UNIDADE_ID = v_legacy_id;
          UPDATE USUARIOS
          SET UNIDADE_ID_USUARIOS = v_canonical_id,
              DEPARTAMENTO_ID_USUARIOS = v_dept_id,
              NIVEL_VINCULO_USUARIOS = 'SEDE_COORDENADORIA'
          WHERE UNIDADE_ID_USUARIOS = v_legacy_id;

          -- Migra tabelas com UNIQUE composto por UNIDADE_ID
          CALL sp_migrar_ref_unidade_sede('VIATURAS_UNIDADE', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 1);
          CALL sp_migrar_ref_unidade_sede('EQUIPES_UNIDADE', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 1);
          CALL sp_migrar_ref_unidade_sede('AERONAVES_UNIDADE', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 1);

          -- Migra todas as demais tabelas vinculadas à unidade
          CALL sp_migrar_ref_unidade_sede('COFRES', 'UNIDADE_ID_COFRES', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('ARMAS', 'UNIDADE_ID_ARMAS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('ESTOQUE_MUNICOES', 'UNIDADE_ID_ESTOQUE_MUNICOES', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('MOVIMENTACOES_MUNICOES', 'UNIDADE_ID_MOVIMENTACOES_MUNICOES', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('MOVIMENTACOES_ARMAS', 'UNIDADE_ID_MOVIMENTACOES_ARMAS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TRANSFERENCIAS_ARMAS', 'ORIGEM_UNIDADE_ID_TRANSFERENCIAS_ARMAS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TRANSFERENCIAS_ARMAS', 'DESTINO_UNIDADE_ID_TRANSFERENCIAS_ARMAS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TRANSFERENCIAS_MUNICOES', 'ORIGEM_UNIDADE_ID_TRANSFERENCIAS_MUNICOES', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TRANSFERENCIAS_MUNICOES', 'DESTINO_UNIDADE_ID_TRANSFERENCIAS_MUNICOES', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('CAIXAS_ARMAS', 'UNIDADE_ID_CAIXAS_ARMAS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('CURSOS_ACADEMIA', 'UNIDADE_ID_CURSOS_ACADEMIA', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TURMAS_CURSO', 'UNIDADE_ID_TURMAS_CURSO', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('PLANOS_AULA', 'UNIDADE_ID_PLANOS_AULA', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('MATERIAIS', 'UNIDADE_ID_MATERIAIS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('CAUTELAS_MATERIAIS', 'UNIDADE_ID_CAUTELAS_MATERIAIS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TRANSFERENCIAS_MATERIAIS', 'ORIGEM_UNIDADE_ID_TRANSFERENCIAS_MATERIAIS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TRANSFERENCIAS_MATERIAIS', 'DESTINO_UNIDADE_ID_TRANSFERENCIAS_MATERIAIS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('EXPLOSIVOS', 'UNIDADE_ID_EXPLOSIVOS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('MOVIMENTACOES_EXPLOSIVOS', 'UNIDADE_ID_MOVIMENTACOES_EXPLOSIVOS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TRANSFERENCIAS_EXPLOSIVOS', 'ORIGEM_UNIDADE_ID_TRANSFERENCIAS_EXPLOSIVOS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('TRANSFERENCIAS_EXPLOSIVOS', 'DESTINO_UNIDADE_ID_TRANSFERENCIAS_EXPLOSIVOS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('ACAUTELAR_ARMAS', 'UNIDADE_ID_ACAUTELAR_ARMAS', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('ACAUTELAR_MUNICOES', 'UNIDADE_ID_ACAUTELAR_MUNICOES', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('CANIL', 'UNIDADE_ID_CANIL', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('CACHORRO', 'UNIDADE_ID_CACHORRO', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('PRODUTO_VET', 'UNIDADE_ID_PRODUTO_VET', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('MOV_VET', 'UNIDADE_ID_MOV_VET', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('EQUIPES_UNIDADE_MEMBROS', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('RELATORIOS_TREINAMENTO', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('RELATORIOS_TREINAMENTO_K9', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('RELATORIOS_OPERACOES_CANIL', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('RELATORIOS_TREINAMENTO_POLICIAL', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('RELATORIOS_OPERACOES_POLICIAL', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('RELATORIOS_OPERACOES_CAT', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('DESEMPENHO_MARCADORES', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('DESEMPENHO_ATIVIDADES', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('DESEMPENHO_GRUPOS', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('DESEMPENHO_GRUPOS_USUARIOS', 'USUARIO_UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('DESEMPENHO_RESULTADOS', 'USUARIO_UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('GESTAO_CURSOS_CAIXAS', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);
          CALL sp_migrar_ref_unidade_sede('GESTAO_CURSOS_REMESSAS', 'UNIDADE_ID', v_legacy_id, v_canonical_id, 0);

          DELETE FROM UNIDADES WHERE ID_UNIDADES = v_legacy_id;
        END LOOP;
        CLOSE cur_legacy;
      END;

      -- 2d. Garante que todos os usuários da antiga Sede do Departamento ou sem unidade no departamento fiquem vinculados à Sede da Coordenadoria
      UPDATE USUARIOS
      SET DEPARTAMENTO_ID_USUARIOS = v_dept_id,
          UNIDADE_ID_USUARIOS = v_canonical_id,
          NIVEL_VINCULO_USUARIOS = 'SEDE_COORDENADORIA'
      WHERE DEPARTAMENTO_ID_USUARIOS = v_dept_id
        AND (
          UNIDADE_ID_USUARIOS = v_canonical_id
          OR UNIDADE_ID_USUARIOS IS NULL
          OR TRIM(UNIDADE_ID_USUARIOS) = ''
          OR (
            UPPER(TRIM(COALESCE(NIVEL_VINCULO_USUARIOS, ''))) = 'DEPARTAMENTO'
            AND UNIDADE_ID_USUARIOS NOT IN (
              SELECT ID_UNIDADES FROM UNIDADES
              WHERE DEPARTAMENTO_ID_UNIDADES = v_dept_id
                AND UPPER(COALESCE(TIPO_UNIDADE, 'UNIDADE')) IN ('COORDENACAO', 'REGIONAL', 'DIVISAO', 'UNIDADE')
            )
          )
        );

      -- 2e. Vincula Coordenações sem Sede da Coordenadoria válida à Sede canônica
      UPDATE UNIDADES
      SET PARENT_UNIDADE_ID = v_canonical_id
      WHERE DEPARTAMENTO_ID_UNIDADES = v_dept_id
        AND UPPER(COALESCE(TIPO_UNIDADE, '')) = 'COORDENACAO'
        AND (
          PARENT_UNIDADE_ID IS NULL
          OR TRIM(PARENT_UNIDADE_ID) = ''
          OR PARENT_UNIDADE_ID NOT IN (
            SELECT s.ID_UNIDADES FROM (
              SELECT ID_UNIDADES FROM UNIDADES
              WHERE DEPARTAMENTO_ID_UNIDADES = v_dept_id
                AND UPPER(COALESCE(TIPO_UNIDADE, '')) = 'SEDE_COORDENADORIA'
            ) s
          )
        );
    END IF;
  END LOOP;
  CLOSE cur_depts;
END$$

DELIMITER ;

CALL sp_unificar_sede_coordenadoria();
DROP PROCEDURE IF EXISTS sp_unificar_sede_coordenadoria;
DROP PROCEDURE IF EXISTS sp_migrar_ref_unidade_sede;
