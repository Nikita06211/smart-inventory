import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const pages = { dashboard: 'Dashboard', products: 'Products', warehouses: 'Warehouses', movements: 'Stock Movements' };
const stockKey = (row) => `${row.product_id}/${row.warehouse_id}`;

async function api(path, method = 'GET', body) {
  const response = await fetch(`/api/${path}`, {
    method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new Error(typeof data?.detail === 'string' ? data.detail : `Request failed (${response.status}). Check your input or try again.`);
  }
  return data;
}

function useData(load, poll = 0) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((value) => value + 1);
  useEffect(() => {
    let active = true;
    let timer;
    async function refresh() {
      try {
        const result = await load();
        if (active) { setData(result); setError(''); }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active && poll) timer = setTimeout(refresh, poll);
      }
    }
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [load, poll, version]);
  return { data, error, reload };
}

function Feedback({ error, retry, loading }) {
  if (error) return <p className="error" role="alert">{error} {retry && <button className="secondary" onClick={retry}>Retry</button>}</p>;
  return loading ? <p role="status">Loading…</p> : null;
}

function Table({ headings, children }) {
  return <div className="table-wrap"><table><thead><tr>{headings.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}

function MovementTable({ rows }) {
  if (!rows.length) return <p className="muted">No movements recorded yet.</p>;
  return <Table headings={['Product', 'Warehouse', 'Movement', 'Quantity', 'Balance after', 'Recorded']}>
    {rows.map((row) => <tr key={row.id}>
      <td>{row.product_name} <small>{row.sku}</small></td><td>{row.warehouse_name}</td>
      <td>{row.direction === 'in' ? 'Stock in' : 'Stock out'}</td><td>{row.quantity}</td>
      <td>{row.balance_after}</td><td>{new Date(row.created_at).toLocaleString()}</td>
    </tr>)}
  </Table>;
}

function ThresholdEditor({ row, saved }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const reorder_level = Number(new FormData(event.currentTarget).get('limit'));
    setBusy(true);
    setError('');
    try {
      await api(`stock/${stockKey(row)}/reorder-level`, 'PUT', { reorder_level });
      setEditing(false);
      saved();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return editing ? <form className="inline" onSubmit={submit}>
    <input name="limit" type="number" min="0" max="2147483647" required defaultValue={row.reorder_level} aria-label={`Low-stock limit for ${row.product_name} at ${row.warehouse_name}`} />
    <button disabled={busy}>Save</button><button className="secondary" type="button" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
    <Feedback error={error} />
  </form> : <div className="inline">{row.reorder_level} <button className="secondary" onClick={() => setEditing(true)} aria-label={`Edit low-stock limit for ${row.product_name} at ${row.warehouse_name}`}>Edit</button></div>;
}

function Dashboard() {
  const load = useCallback(() => api('dashboard'), []);
  const { data, error, reload } = useData(load, 5000);
  const alertKeys = new Set(data?.alerts.map(stockKey));
  return <><header className="page-title"><h1>Dashboard</h1><p>Stock balances and alerts refresh every five seconds.</p></header>
    <Feedback error={error} retry={reload} loading={!data} />
    {data && <>
      <div className="summary"><div className="panel"><strong>{data.stock.length}</strong><span>Stock records</span></div><div className="panel"><strong>{data.alerts.length}</strong><span>Low-stock alerts</span></div></div>
      <section className="panel"><h2>Stock by warehouse</h2>
        {data.stock.length ? <Table headings={['Product', 'Warehouse', 'In stock', 'Low-stock limit', 'Status']}>
          {data.stock.map((row) => <tr key={stockKey(row)}><td>{row.product_name} <small>{row.sku}</small></td>
            <td>{row.warehouse_name}</td><td>{row.quantity}</td><td><ThresholdEditor row={row} saved={reload} /></td>
            <td>{alertKeys.has(stockKey(row)) ? <span className="badge warning">Low stock</span> : <span className="badge">In stock</span>}</td></tr>)}
        </Table> : <p className="muted">No stock yet. <a href="#movements">Record a stock-in movement</a> to get started.</p>}
      </section>
      <section className="panel"><h2>Recent movements</h2><MovementTable rows={data.recent_movements} /></section>
    </>}
  </>;
}

function Catalog({ path, title, singular, hasSku = false }) {
  const load = useCallback(() => api(path), [path]);
  const { data, error, reload } = useData(load);
  const [editing, setEditing] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);
  function select(row) { setEditing(row); setFormError(''); setFormKey((key) => key + 1); }
  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setFormError('');
    try {
      await (editing ? api(`${path}/${editing.id}`, 'PUT', body) : api(path, 'POST', body));
      select(null);
      reload();
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }
  return <><header className="page-title"><h1>{title}</h1><p>Add or edit the {path} used for stock movements.</p></header>
    <section className="panel"><h2>{editing ? `Edit ${singular}` : `Add ${singular}`}</h2>
      <form key={formKey} className="fields" onSubmit={submit}>
        <label>Name<input name="name" required maxLength="120" defaultValue={editing?.name} /></label>
        {hasSku && <label>SKU<input name="sku" required maxLength="120" defaultValue={editing?.sku} /></label>}
        <button disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : `Add ${singular}`}</button>
        {editing && <button className="secondary" disabled={busy} type="button" onClick={() => select(null)}>Cancel</button>}
      </form><Feedback error={formError} />
    </section>
    <section className="panel"><h2>All {path}</h2>
      <Feedback error={error} retry={reload} loading={!data} />
      {data && (data.length ? <Table headings={hasSku ? ['Name', 'SKU', 'Actions'] : ['Name', 'Actions']}>
        {data.map((row) => <tr key={row.id}><td>{row.name}</td>{hasSku && <td>{row.sku}</td>}<td><button className="secondary" disabled={busy} onClick={() => select(row)} aria-label={`Edit ${row.name}`}>Edit</button></td></tr>)}
      </Table> : <p className="muted">No {path} yet.</p>)}
    </section>
  </>;
}

function Movements() {
  const load = useCallback(() => Promise.all(['products', 'warehouses', 'movements'].map((path) => api(path))), []);
  const { data, error, reload } = useData(load);
  const [products, warehouses, movements] = data ?? [[], [], []];
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { product_id, warehouse_id, direction, quantity } = Object.fromEntries(new FormData(form));
    setBusy(true);
    setFormError('');
    setMessage('');
    try {
      const movement = await api('movements', 'POST', { product_id: Number(product_id), warehouse_id: Number(warehouse_id), direction, quantity: Number(quantity) });
      setMessage(`Movement saved. New balance: ${movement.balance_after} units.`);
      form.elements.quantity.value = '';
      reload();
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }
  return <><header className="page-title"><h1>Stock Movements</h1><p>Record stock coming in or going out of a warehouse.</p></header>
    <Feedback error={error} retry={reload} loading={!data} />
    {data && <><section className="panel"><h2>Record movement</h2>
      {products.length && warehouses.length ? <form className="fields" onSubmit={submit}>
        <div className="field"><label htmlFor="movement-product">Product</label><select id="movement-product" name="product_id" defaultValue="" required><option value="" disabled>Select product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}</select></div>
        <div className="field"><label htmlFor="movement-warehouse">Warehouse</label><select id="movement-warehouse" name="warehouse_id" defaultValue="" required><option value="" disabled>Select warehouse</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
        <div className="field"><label htmlFor="movement-direction">Movement</label><select id="movement-direction" name="direction"><option value="in">Stock in</option><option value="out">Stock out</option></select></div>
        <label>Quantity<input name="quantity" type="number" min="1" max="2147483647" required /></label>
        <button disabled={busy}>{busy ? 'Recording…' : 'Record movement'}</button>
      </form> : <p className="muted">Add a <a href="#products">product</a> and a <a href="#warehouses">warehouse</a> first.</p>}
      <Feedback error={formError} />{message && <p className="success" role="status">{message}</p>}
    </section>
    <section className="panel"><h2>Movement history</h2><MovementTable rows={movements} /></section></>}
  </>;
}

function currentPage() {
  const hash = window.location.hash.slice(1);
  return Object.hasOwn(pages, hash) ? hash : 'dashboard';
}

function App() {
  const [page, setPage] = useState(currentPage);
  useEffect(() => {
    const onHashChange = () => setPage(currentPage());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return <><div className="topbar"><div className="shell"><a href="#dashboard" className="brand">Smart Inventory</a><nav aria-label="Main navigation">
    {Object.entries(pages).map(([key, title]) => <a key={key} href={`#${key}`} aria-current={page === key ? 'page' : undefined}>{title}</a>)}
  </nav></div></div>
  <main className="shell">
    {page === 'dashboard' && <Dashboard />}
    {page === 'products' && <Catalog key="products" path="products" title="Products" singular="product" hasSku />}
    {page === 'warehouses' && <Catalog key="warehouses" path="warehouses" title="Warehouses" singular="warehouse" />}
    {page === 'movements' && <Movements />}
  </main></>;
}

createRoot(document.getElementById('root')).render(<App />);
