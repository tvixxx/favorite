ALTER TABLE "actors"
  ADD COLUMN "original_name" TEXT,
  ADD COLUMN "name_aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Одинаковая нормализация при поиске и проверке ручного ввода.
CREATE FUNCTION actor_name_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT btrim(regexp_replace(
    translate(lower(normalize(value, NFKC)), 'ё’‘`''', 'е'),
    '[[:space:]‐‑–—-]+', ' ', 'g'
  ));
$$;

-- Только для ранжирования и поиска. Похожее написание не подтверждает личность.
CREATE FUNCTION actor_latin_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT translate(
    replace(replace(replace(replace(replace(replace(replace(replace(
      regexp_replace(value, 'c(?=[aou])', 'k', 'g'),
      'щ','shch'), 'ш','sh'), 'ч','ch'), 'ж','zh'), 'ц','ts'), 'ю','yu'), 'я','ya'), 'х','kh'),
    'абвгдезийклмнопрстуфыэьъ', 'abvgdeziyklmnoprstufye'
  );
$$;
