import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EmptyState, formatNumber, Icon, PageTitle, Panel, Stat } from './ui.jsx';
import './styles.css';

const pages = { dashboard: 'Dashboard', products: 'Products', warehouses: 'Warehouses', movements: 'Stock Movements' };
const pageIcons = { dashboard: 'dashboard', products: 'box', warehouses: 'warehouse', movements: 'movement' };
const stockKey = (row) => `${row.product_id}/${row.warehouse_id}`;
const movementDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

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
  if (error) return <div className="feedback error" role="alert"><Icon name="alert" /><span>{error}</span>{retry && <button className="secondary compact" onClick={retry}>Retry</button>}</div>;
  return loading ? <p className="feedback loading" role="status">Loading…</p> : null;
}

function Table({ headings, children }) {
  return <div className="table-wrap"><table><thead><tr>{headings.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}

function MovementTable({ rows }) {
  if (!rows.length) return <EmptyState icon="movement" title="No movements yet">Recorded stock movements will appear here.</EmptyState>;
  return <Table headings={['Product', 'Warehouse', 'Movement', 'Quantity', 'Balance after', 'Recorded']}>
    {rows.map((row) => {
      const inbound = row.direction === 'in';
      return <tr key={row.id}>
        <td><strong>{row.product_name}</strong><small>{row.sku}</small></td><td>{row.warehouse_name}</td>
        <td><span className={`badge ${inbound ? 'positive' : 'neutral'}`}><Icon name={inbound ? 'down' : 'up'} size={13} />{inbound ? 'Stock in' : 'Stock out'}</span></td>
        <td className={`number ${inbound ? 'inbound' : ''}`}>{inbound ? '+' : '−'}{formatNumber(row.quantity)}</td>
        <td className="number">{formatNumber(row.balance_after)}</td>
        <td className="date-cell"><time dateTime={row.created_at}>{movementDate.format(new Date(row.created_at))}</time></td>
      </tr>;
    })}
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
  </form> : <div className="inline"><span className="number">{formatNumber(row.reorder_level)}</span> <button className="secondary icon-button" onClick={() => setEditing(true)} aria-label={`Edit low-stock limit for ${row.product_name} at ${row.warehouse_name}`} title="Edit low-stock limit"><Icon name="edit" size={15} /></button></div>;
}

function StockChart({ stock, alertKeys }) {
  const rows = [...stock.filter((row) => alertKeys.has(stockKey(row))),
    ...stock.filter((row) => !alertKeys.has(stockKey(row)))].slice(0, 5);
  const scale = Math.max(1, ...rows.flatMap((row) => [row.quantity, row.reorder_level]));
  return <Panel title="Stock vs. low-stock limit" description={stock.length > 5 ? 'Showing 5 stock records, with low-stock items first.' : 'Current units compared with the limit for each item.'}
    action={<span className="icon-tile chart-icon"><Icon name="chart" /></span>}>
    <ul className="chart">
      {rows.map((row) => <li key={stockKey(row)}>
        <div className="chart-label"><span><strong>{row.product_name}</strong><small>{row.warehouse_name}</small></span>
          <span className="chart-value"><strong>{formatNumber(row.quantity)}</strong><small>Limit {formatNumber(row.reorder_level)}</small></span></div>
        <div className="chart-track" aria-hidden="true">
          <div className={`chart-fill ${alertKeys.has(stockKey(row)) ? 'is-low' : ''}`} style={{ width: `${row.quantity / scale * 100}%` }} />
          <span className="chart-marker" style={{ left: `${row.reorder_level / scale * 100}%` }} />
        </div>
      </li>)}
    </ul>
    <div className="chart-legend"><span><i /> In stock</span><span><i /> At or below limit</span><span><i /> Low-stock limit</span></div>
  </Panel>;
}

function Dashboard() {
  const load = useCallback(() => api('dashboard'), []);
  const { data, error, reload } = useData(load, 5000);
  const alertKeys = new Set(data?.alerts.map(stockKey));
  return <>
    <PageTitle title="Dashboard" description="See what’s in stock and what needs restocking.">
      <a className="button" href="#movements"><Icon name="plus" /> Record movement</a>
    </PageTitle>
    <Feedback error={error} retry={reload} loading={!data} />
    {data && <>
      <div className="summary">
        <Stat icon="box" label="Stock records" value={data.stock.length} note="Product–warehouse pairs" />
        <Stat icon="warehouse" label="Warehouses tracked" value={new Set(data.stock.map((row) => row.warehouse_id)).size} note="Locations with a stock record" />
        <Stat icon="alert" label="Low-stock alerts" value={data.alerts.length} note="At or below their limit" tone={data.alerts.length ? 'stat-warning' : ''} />
      </div>
      {data.stock.length > 0 && <StockChart stock={data.stock} alertKeys={alertKeys} />}
      <Panel title="Stock by warehouse" description="Current balances and reorder limits by location."
        action={<span className={`sync ${error ? 'sync-stale' : ''}`}><i />{error ? 'Showing last loaded data' : 'Refreshes every 5s'}</span>} className="table-panel">
        {data.stock.length ? <Table headings={['Product', 'Warehouse', 'In stock', 'Low-stock limit', 'Status']}>
          {data.stock.map((row) => <tr key={stockKey(row)}><td><strong>{row.product_name}</strong><small>{row.sku}</small></td>
            <td>{row.warehouse_name}</td><td className="number">{formatNumber(row.quantity)}</td><td><ThresholdEditor row={row} saved={reload} /></td>
            <td>{alertKeys.has(stockKey(row)) ? <span className="badge warning"><Icon name="alert" size={14} />Low stock</span> : <span className="badge positive"><Icon name="check" size={14} />In stock</span>}</td></tr>)}
        </Table> : <EmptyState title="No stock records yet"><a href="#movements">Record a stock-in movement</a> to get started.</EmptyState>}
      </Panel>
      <Panel title="Recent movements" description="The five most recently recorded stock movements."
        action={<a className="text-action" href="#movements">View history <Icon name="arrow" size={16} /></a>} className="table-panel">
        <MovementTable rows={data.recent_movements} />
      </Panel>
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
  return <><PageTitle title={title} description={hasSku ? 'Manage the products you track in inventory.' : 'Manage the locations where you store stock.'} />
    <Panel title={editing ? `Edit ${singular}` : `Add ${singular}`}
      description={hasSku ? 'Give each product a name and a unique SKU.' : 'Give each warehouse a unique name.'}>
      <form key={formKey} className="fields" onSubmit={submit}>
        <label>Name<input name="name" required maxLength="120" placeholder={hasSku ? 'e.g. USB-C Cable' : 'e.g. North Depot'} defaultValue={editing?.name} /></label>
        {hasSku && <label>SKU<input name="sku" required maxLength="120" placeholder="e.g. USB-C-01" defaultValue={editing?.sku} /></label>}
        <button disabled={busy}><Icon name={editing ? 'check' : 'plus'} size={16} />{busy ? 'Saving…' : editing ? 'Save changes' : `Add ${singular}`}</button>
        {editing && <button className="secondary" disabled={busy} type="button" onClick={() => select(null)}>Cancel</button>}
      </form><Feedback error={formError} />
    </Panel>
    <Panel title={`All ${path}`} action={data && <span className="count-pill">{formatNumber(data.length)} total</span>} className="table-panel">
      <Feedback error={error} retry={reload} loading={!data} />
      {data && (data.length ? <Table headings={hasSku ? ['Name', 'SKU', 'Actions'] : ['Name', 'Actions']}>
        {data.map((row) => <tr key={row.id}><td><strong>{row.name}</strong></td>{hasSku && <td><span className="sku">{row.sku}</span></td>}<td><button className="secondary compact" disabled={busy} onClick={() => select(row)} aria-label={`Edit ${row.name}`}><Icon name="edit" size={14} />Edit</button></td></tr>)}
      </Table> : <EmptyState icon={hasSku ? 'box' : 'warehouse'} title={`No ${path} yet`}>Use the form above to add your first {singular}.</EmptyState>)}
    </Panel>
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
  return <><PageTitle title="Stock Movements" description="Record stock coming in or going out and review the movement history." />
    <Feedback error={error} retry={reload} loading={!data} />
    {data && <><Panel title="Record movement" description="Choose a product and location, then enter how many units moved.">
      {products.length && warehouses.length ? <form className="fields" onSubmit={submit}>
        <div className="field"><label htmlFor="movement-product">Product</label><select id="movement-product" name="product_id" defaultValue="" required><option value="" disabled>Select product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}</select></div>
        <div className="field"><label htmlFor="movement-warehouse">Warehouse</label><select id="movement-warehouse" name="warehouse_id" defaultValue="" required><option value="" disabled>Select warehouse</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
        <div className="field"><label htmlFor="movement-direction">Movement</label><select id="movement-direction" name="direction"><option value="in">Stock in</option><option value="out">Stock out</option></select></div>
        <label>Quantity<input name="quantity" type="number" min="1" max="2147483647" placeholder="Units" required /></label>
        <button disabled={busy}><Icon name="plus" size={16} />{busy ? 'Recording…' : 'Record movement'}</button>
      </form> : <EmptyState icon="movement" title="Set up your inventory first">Add a <a href="#products">product</a> and a <a href="#warehouses">warehouse</a> before recording a movement.</EmptyState>}
      <Feedback error={formError} />{message && <p className="feedback success" role="status"><Icon name="check" />{message}</p>}
    </Panel>
    <Panel title="Movement history" description="Up to 100 of the latest stock movements." className="table-panel"><MovementTable rows={movements} /></Panel></>}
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
  return <div className="layout"><aside className="sidebar">
    <a href="#dashboard" className="brand"><span className="brand-mark"><Icon name="box" size={23} /></span><span>Smart Inventory<small>Inventory management</small></span></a>
    <nav aria-label="Main navigation">
      <span className="nav-label">Workspace</span>
      {Object.entries(pages).map(([key, title]) => <a key={key} href={`#${key}`} aria-current={page === key ? 'page' : undefined}><Icon name={pageIcons[key]} />{title}</a>)}
    </nav>
  </aside>
  <main className="content">
    {page === 'dashboard' && <Dashboard />}
    {page === 'products' && <Catalog key="products" path="products" title="Products" singular="product" hasSku />}
    {page === 'warehouses' && <Catalog key="warehouses" path="warehouses" title="Warehouses" singular="warehouse" />}
    {page === 'movements' && <Movements />}
  </main></div>;
}

createRoot(document.getElementById('root')).render(<App />);
