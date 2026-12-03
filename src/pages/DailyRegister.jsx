import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { requestApi } from '../lib/api.js';

const today = () => new Date().toISOString().slice(0, 10);
const currency = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const dateFormatter = new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' });

function totalExpenses(record) {
  return Object.values(record.expenses || {}).reduce((total, amount) => total + Number(amount || 0), 0);
}

function makeExpenseId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function DailyRegister({ token, user, section }) {
  const [records, setRecords] = useState([]);
  const [categories, setCategories] = useState([]);
  const [recordDate, setRecordDate] = useState(today);
  const [expenseEntries, setExpenseEntries] = useState([]);
  const [expenseCategory, setExpenseCategory] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadKey, setLoadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const currentRecord = useMemo(
    () => records.find((record) => record.recordDate === recordDate),
    [recordDate, records],
  );
  const canManage = ['admin', 'manager'].includes(user.role);
  const sectionName = { global: 'Global', stocks: 'Stocks', expenses: 'Despesas' }[section];

  useEffect(() => {
    let active = true;
    setRecords([]);
    setCategories([]);
    setLoading(true);
    setLoadError('');

    Promise.all([
      requestApi('/api/daily-records', { token }),
      requestApi('/api/daily-records/categories', { token }),
    ])
      .then(([recordData, categoryData]) => {
        if (!active) return;
        setRecords(recordData.records);
        setCategories(categoryData.categories);
      })
      .catch((requestError) => {
        if (active) setLoadError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadKey, token]);

  useEffect(() => {
    setExpenseEntries(
      Object.entries(currentRecord?.expenses || {})
        .filter(([, amount]) => Number(amount) > 0)
        .map(([category, amount]) => ({ id: makeExpenseId(), category, amount: Number(amount) })),
    );
  }, [currentRecord?.id, currentRecord?.updatedAt, recordDate, section]);

  useEffect(() => {
      setError('');
      setMessage('');
      setExpenseAmount('');
  }, [recordDate, section]);

  useEffect(() => {
    if (!categories.includes(expenseCategory)) setExpenseCategory(categories[0] || '');
  }, [categories, expenseCategory]);

  async function saveRecord(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);

    try {
      const formData = new FormData(event.currentTarget);
      let body;
      if (section === 'global') {
        body = {
          section,
          purchases: formData.get('purchases'),
          sales: formData.get('sales'),
          notes: formData.get('notes'),
        };
      } else if (section === 'stocks') {
        body = {
          section,
          stockPurchase: formData.get('stockPurchase'),
          stockSales: formData.get('stockSales'),
        };
      } else {
        if (expenseAmount.trim()) {
          throw new Error('Adiciona a despesa à lista antes de guardar.');
        }
        body = {
          section,
          expenses: expenseEntries.reduce((totals, entry) => {
            totals[entry.category] = (totals[entry.category] || 0) + entry.amount;
            return totals;
          }, Object.create(null)),
        };
      }

      const result = await requestApi(`/api/daily-records/${recordDate}`, {
        method: 'PUT',
        token,
        body,
      });
      setRecords((previous) => {
        const existing = previous.find((record) => record.recordDate === recordDate);
        const saved = {
          ...result.record,
          createdByName: result.record.createdByName || existing?.createdByName || user.name,
        };
        return [saved, ...previous.filter((record) => record.recordDate !== recordDate)]
          .sort((left, right) => right.recordDate.localeCompare(left.recordDate));
      });
      setMessage({
        global: 'Valores globais guardados.',
        stocks: 'Valores de stock guardados.',
        expenses: 'Despesas guardadas.',
      }[section]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function addExpense() {
    const amount = Number(expenseAmount);
    if (!expenseCategory) {
      setError('Não existem categorias de despesas disponíveis.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Indica um valor de despesa superior a zero.');
      return;
    }
    setError('');
    setExpenseEntries((previous) => [...previous, {
      id: makeExpenseId(),
      category: expenseCategory,
      amount,
    }]);
    setExpenseAmount('');
  }

  async function addCategory() {
    setError('');
    setMessage('');
    try {
      const result = await requestApi('/api/daily-records/categories', {
        method: 'POST',
        token,
        body: { name: newCategory },
      });
      setCategories((previous) => [...previous, result.category].sort((left, right) => left.localeCompare(right, 'pt-PT')));
      setExpenseCategory(result.category);
      setNewCategory('');
      setMessage(`Categoria "${result.category}" criada.`);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteRecord(date) {
    if (!window.confirm(`Eliminar o registo de ${dateFormatter.format(new Date(`${date}T12:00:00`))}?`)) return;
    setError('');
    setMessage('');
    try {
      await requestApi(`/api/daily-records/${date}`, { method: 'DELETE', token });
      setRecords((previous) => previous.filter((record) => record.recordDate !== date));
      setMessage('Registo diário eliminado.');
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  if (loading) {
    return <section className="daily-page"><p className="daily-status">A carregar registos diários...</p></section>;
  }

  if (loadError) {
    return (
      <section className="daily-page">
        <p className="form-error daily-message" role="alert">Não foi possível carregar os registos: {loadError}</p>
        <button className="secondary-button" type="button" onClick={() => setLoadKey((previous) => previous + 1)}>Tentar novamente</button>
      </section>
    );
  }

  return (
    <section className="daily-page">
      <div className="welcome-row">
        <div>
          <p className="eyebrow">REGISTO DIÁRIO</p>
          <h1>{sectionName}</h1>
          <p className="welcome-subtitle">Regista os valores desta secção sem alterar os restantes dados do dia.</p>
        </div>
      </div>

      {error && <p className="form-error daily-message" role="alert">{error}</p>}
      {message && <p className="form-success daily-message" role="status">{message}</p>}

      <form
        key={`${section}:${recordDate}:${currentRecord?.updatedAt || 'new'}`}
        className="surface daily-record-form"
        onSubmit={saveRecord}
      >
        <div className="panel-heading daily-form-heading">
          <div>
            <h2>Valores do dia</h2>
            <p>{currentRecord ? `Registo criado por ${currentRecord.createdByName || 'utilizador'}.` : 'Ainda não existe um registo para esta data.'}</p>
          </div>
          <label className="daily-date-field">
            <span>Data</span>
            <input
              type="date"
              name="recordDate"
              value={recordDate}
              max={today()}
              onChange={(event) => {
                setRecordDate(event.target.value);
                setError('');
                setMessage('');
              }}
              required
            />
          </label>
        </div>

        {section === 'global' && (
          <div className="daily-fields">
            <label>
              Total global de compras (€)
              <input name="purchases" type="number" min="0" max="9999999999.99" step="0.01" defaultValue={currentRecord?.purchases ?? ''} required />
            </label>
            <label>
              Total global de vendas (€)
              <input name="sales" type="number" min="0" max="9999999999.99" step="0.01" defaultValue={currentRecord?.sales ?? ''} required />
            </label>
            <label className="daily-field-wide">
              Observação
              <textarea name="notes" maxLength="2000" defaultValue={currentRecord?.notes || ''} placeholder="Notas opcionais sobre o dia." />
            </label>
          </div>
        )}

        {section === 'stocks' && (
          <div className="daily-fields">
            <label>
              Stock a preço de compra (€)
              <input name="stockPurchase" type="number" min="0" max="9999999999.99" step="0.01" defaultValue={currentRecord?.stockPurchase ?? ''} required />
            </label>
            <label>
              Stock a preço de venda (€)
              <input name="stockSales" type="number" min="0" max="9999999999.99" step="0.01" defaultValue={currentRecord?.stockSales ?? ''} required />
            </label>
          </div>
        )}

        {section === 'expenses' && (
          <div className="daily-expenses">
            <h2>Despesas por categoria</h2>
            {canManage && (
              <div className="daily-category-form">
                <label>
                  Nova categoria
                  <input value={newCategory} onChange={(event) => setNewCategory(event.target.value)} maxLength="80" placeholder="Ex.: Seguros" />
                </label>
                <button className="secondary-button" type="button" onClick={addCategory}>Criar categoria</button>
              </div>
            )}
            <div className="daily-expense-entry-form">
              <label>
                Categoria
                <select value={expenseCategory} onChange={(event) => setExpenseCategory(event.target.value)} disabled={!categories.length}>
                  {categories.length
                    ? categories.map((category) => <option key={category} value={category}>{category}</option>)
                    : <option value="">Sem categorias</option>}
                </select>
              </label>
              <label>
                Valor (€)
                <input type="number" min="0.01" max="9999999999.99" step="0.01" value={expenseAmount} onChange={(event) => setExpenseAmount(event.target.value)} />
              </label>
              <button className="secondary-button expense-add-button" type="button" onClick={addExpense}><Plus size={15} /> Adicionar despesa</button>
            </div>
            <div className="daily-expense-list">
              {expenseEntries.length ? expenseEntries.map((entry) => (
                <div className="daily-expense-row" key={entry.id}>
                  <span>{entry.category}</span>
                  <strong>{currency.format(entry.amount)}</strong>
                  <button
                    className="icon-button daily-remove-expense"
                    type="button"
                    aria-label={`Remover despesa de ${entry.category}`}
                    onClick={() => setExpenseEntries((previous) => previous.filter((item) => item.id !== entry.id))}
                  ><Trash2 size={15} /></button>
                </div>
              )) : <p className="daily-empty">Ainda não foram adicionadas despesas.</p>}
            </div>
          </div>
        )}

        <div className="daily-form-actions">
          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? 'A guardar...' : `Guardar ${sectionName.toLowerCase()}`}
          </button>
        </div>
      </form>

      {canManage && (
        <article className="surface daily-history">
          <div className="panel-heading">
            <div><h2>Histórico diário</h2><p>{records.length} registos guardados</p></div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>DATA</th><th>RESPONSÁVEL</th><th>COMPRAS</th><th>VENDAS</th><th>DESPESAS</th><th>RESULTADO</th><th>STOCK</th><th aria-label="Ações" /></tr>
              </thead>
              <tbody>
                {records.length ? records.map((record) => {
                  const expenses = totalExpenses(record);
                  const result = record.sales - record.purchases - expenses;
                  return (
                    <tr key={record.id}>
                      <td><button className="daily-date-link" type="button" onClick={() => setRecordDate(record.recordDate)}>{dateFormatter.format(new Date(`${record.recordDate}T12:00:00`))}</button></td>
                      <td>{record.createdByName || '—'}</td>
                      <td>{currency.format(record.purchases)}</td>
                      <td>{currency.format(record.sales)}</td>
                      <td>{currency.format(expenses)}</td>
                      <td className={result >= 0 ? 'amount-positive' : 'negative'}>{currency.format(result)}</td>
                      <td>{currency.format(record.stockPurchase)} / {currency.format(record.stockSales)}</td>
                      <td><button className="row-more" type="button" aria-label={`Eliminar registo de ${record.recordDate}`} onClick={() => deleteRecord(record.recordDate)}><Trash2 size={15} /></button></td>
                    </tr>
                  );
                }) : <tr><td colSpan="8"><p className="daily-empty">Ainda não existem dias registados.</p></td></tr>}
              </tbody>
            </table>
          </div>
        </article>
      )}
    </section>
  );
}
