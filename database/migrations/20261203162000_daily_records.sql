CREATE TABLE daily_records (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  record_date DATE NOT NULL UNIQUE,
  purchases NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (purchases >= 0),
  sales NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (sales >= 0),
  stock_purchase NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (stock_purchase >= 0),
  stock_sales NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (stock_sales >= 0),
  expenses JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(expenses) = 'object'),
  notes TEXT NOT NULL DEFAULT '',
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX daily_records_user_id_idx ON daily_records (user_id);

CREATE TABLE expense_categories (
  name VARCHAR(80) PRIMARY KEY CHECK (length(trim(name)) BETWEEN 1 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX expense_categories_name_ci_idx
  ON expense_categories (LOWER(name));

INSERT INTO expense_categories (name) VALUES
  ('Funcionários'),
  ('Rendas'),
  ('Energia'),
  ('Transportes'),
  ('Outros')
ON CONFLICT DO NOTHING;
