import { Router } from 'express';
import { pool } from '../db.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { authenticateToken, authorizeRoles } from '../middleware/auth.js';

const router = Router();
const maxAmount = 9999999999.99;
const managementRoles = ['admin', 'manager'];

function isValidRecordDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function readAmount(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= maxAmount ? amount : null;
}

function mapRecord(row) {
  return {
    id: String(row.id),
    recordDate: row.record_date instanceof Date
      ? row.record_date.toISOString().slice(0, 10)
      : String(row.record_date).slice(0, 10),
    purchases: Number(row.purchases),
    sales: Number(row.sales),
    stockPurchase: Number(row.stock_purchase),
    stockSales: Number(row.stock_sales),
    expenses: row.expenses,
    notes: row.notes,
    userId: String(row.user_id),
    createdByName: row.created_by_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.use(authenticateToken);

router.get('/', asyncHandler(async (request, response) => {
  const canReadAll = managementRoles.includes(request.user.role);
  const result = await pool.query(
    `SELECT daily_records.*, users.name AS created_by_name
     FROM daily_records
     JOIN users ON users.id = daily_records.user_id
     WHERE $1::boolean OR daily_records.user_id = $2
     ORDER BY daily_records.record_date DESC`,
    [canReadAll, request.user.sub],
  );
  return response.json({ records: result.rows.map(mapRecord) });
}));

router.get('/categories', asyncHandler(async (_request, response) => {
  const result = await pool.query(
    'SELECT name FROM expense_categories ORDER BY name',
  );
  return response.json({ categories: result.rows.map((row) => row.name) });
}));

router.post('/categories', authorizeRoles(...managementRoles), asyncHandler(async (request, response) => {
  const name = typeof request.body?.name === 'string' ? request.body.name.trim() : '';
  if (!name || name.length > 80) {
    return response.status(400).json({ error: 'O nome da categoria deve ter entre 1 e 80 caracteres.' });
  }

  try {
    const result = await pool.query(
      'INSERT INTO expense_categories (name) VALUES ($1) RETURNING name',
      [name],
    );
    return response.status(201).json({ category: result.rows[0].name });
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({ error: 'Já existe uma categoria com esse nome.' });
    }
    throw error;
  }
}));

router.put('/:recordDate', asyncHandler(async (request, response) => {
  const { recordDate } = request.params;
  const body = request.body ?? {};
  if (!isValidRecordDate(recordDate)) {
    return response.status(400).json({ error: 'Indique uma data válida no formato AAAA-MM-DD.' });
  }
  if (recordDate > new Date().toISOString().slice(0, 10)) {
    return response.status(400).json({ error: 'Não é possível registar uma data futura.' });
  }
  if (!['global', 'stocks', 'expenses'].includes(body.section)) {
    return response.status(400).json({ error: 'Indique uma secção válida do registo diário.' });
  }

  const values = {
    purchases: 0,
    sales: 0,
    stockPurchase: 0,
    stockSales: 0,
    expenses: Object.create(null),
    notes: '',
  };

  if (body.section === 'global') {
    values.purchases = readAmount(body.purchases);
    values.sales = readAmount(body.sales);
    if (values.purchases === null || values.sales === null) {
      return response.status(400).json({ error: 'Compras e vendas devem ser valores válidos e não negativos.' });
    }
    if (typeof body.notes !== 'string' || body.notes.length > 2000) {
      return response.status(400).json({ error: 'A observação deve ter no máximo 2000 caracteres.' });
    }
    values.notes = body.notes;
  } else if (body.section === 'stocks') {
    values.stockPurchase = readAmount(body.stockPurchase);
    values.stockSales = readAmount(body.stockSales);
    if (values.stockPurchase === null || values.stockSales === null) {
      return response.status(400).json({ error: 'Os valores de stock devem ser válidos e não negativos.' });
    }
  } else {
    if (!body.expenses || typeof body.expenses !== 'object' || Array.isArray(body.expenses)) {
      return response.status(400).json({ error: 'Indique despesas válidas agrupadas por categoria.' });
    }

    const requestedCategories = Object.keys(body.expenses);
    const categoryResult = await pool.query(
      `SELECT name, LOWER(name) AS normalized_name
       FROM expense_categories
       WHERE LOWER(name) = ANY($1::text[])`,
      [requestedCategories.map((name) => name.toLowerCase())],
    );
    const categoryNames = new Map(
      categoryResult.rows.map((row) => [row.normalized_name, row.name]),
    );

    for (const [requestedName, rawAmount] of Object.entries(body.expenses)) {
      const name = categoryNames.get(requestedName.toLowerCase());
      const amount = readAmount(rawAmount);
      if (!name || amount === null) {
        return response.status(400).json({ error: 'As despesas devem usar categorias existentes e valores válidos.' });
      }
      const total = (values.expenses[name] ?? 0) + amount;
      if (total > maxAmount) {
        return response.status(400).json({ error: 'O total de uma categoria excede o valor permitido.' });
      }
      values.expenses[name] = total;
    }
  }

  const userId = String(request.user.sub);
  const canManage = managementRoles.includes(request.user.role);
  const result = await pool.query(
    `WITH saved AS (
       INSERT INTO daily_records (
         record_date, purchases, sales, stock_purchase, stock_sales,
         expenses, notes, user_id
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
       ON CONFLICT (record_date) DO UPDATE SET
         purchases = CASE WHEN $9 = 'global' THEN EXCLUDED.purchases ELSE daily_records.purchases END,
         sales = CASE WHEN $9 = 'global' THEN EXCLUDED.sales ELSE daily_records.sales END,
         notes = CASE WHEN $9 = 'global' THEN EXCLUDED.notes ELSE daily_records.notes END,
         stock_purchase = CASE WHEN $9 = 'stocks' THEN EXCLUDED.stock_purchase ELSE daily_records.stock_purchase END,
         stock_sales = CASE WHEN $9 = 'stocks' THEN EXCLUDED.stock_sales ELSE daily_records.stock_sales END,
         expenses = CASE WHEN $9 = 'expenses' THEN EXCLUDED.expenses ELSE daily_records.expenses END,
         updated_at = NOW()
       WHERE daily_records.user_id = $10 OR $11::boolean
       RETURNING *
     )
     SELECT saved.*, users.name AS created_by_name
     FROM saved
     JOIN users ON users.id = saved.user_id`,
    [
      recordDate,
      values.purchases,
      values.sales,
      values.stockPurchase,
      values.stockSales,
      JSON.stringify(values.expenses),
      values.notes,
      userId,
      body.section,
      userId,
      canManage,
    ],
  );

  if (!result.rows.length) {
    return response.status(403).json({ error: 'Não pode alterar o registo criado por outro funcionário.' });
  }
  return response.json({ record: mapRecord(result.rows[0]) });
}));

router.delete('/:recordDate', authorizeRoles(...managementRoles), asyncHandler(async (request, response) => {
  const { recordDate } = request.params;
  if (!isValidRecordDate(recordDate)) {
    return response.status(400).json({ error: 'Indique uma data válida no formato AAAA-MM-DD.' });
  }

  const result = await pool.query(
    'DELETE FROM daily_records WHERE record_date = $1 RETURNING id',
    [recordDate],
  );
  if (!result.rowCount) {
    return response.status(404).json({ error: 'Não existe um registo para essa data.' });
  }
  return response.status(204).end();
}));

export default router;
