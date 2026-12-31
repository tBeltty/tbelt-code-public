-- Read how the two full-text tables were created, to compare them with the packaged schema.
SELECT name, sql FROM sqlite_master WHERE name IN ('docs_fts', 'cjk_fts') ORDER BY name;
