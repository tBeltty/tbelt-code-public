-- Find a full-text page size that this package never sets. FTS5 reads the key without regard to case.
SELECT v AS size FROM docs_fts_config WHERE k = 'pgsz' COLLATE NOCASE UNION ALL SELECT v FROM cjk_fts_config WHERE k = 'pgsz' COLLATE NOCASE;
