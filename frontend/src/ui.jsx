import React from 'react';

const paths = {
  box: 'M12 3 3 8l9 5 9-5-9-5ZM3 8v8l9 5 9-5V8M12 13v8M7.5 5.5l9 5',
  dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  warehouse: 'M3 21h18V8l-9-5-9 5v13Zm4 0v-9h10v9M7 16h10',
  movement: 'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',
  alert: 'M12 3 2 20h20L12 3Zm0 6v4m0 3h.01',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  up: 'M12 19V5m-5 5 5-5 5 5',
  down: 'M12 5v14m-5-5 5 5 5-5',
  check: 'm5 12 4 4L19 6',
  edit: 'm14 6 4 4M4 20l4-.8L20 7l-4-4L4.8 15 4 20Z',
  chart: 'M4 4v16h16M9 16v-4m5 4V8m5 8V5',
};

export function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

const numberFormat = new Intl.NumberFormat();
export const formatNumber = (value) => numberFormat.format(value);

export function PageTitle({ title, description, children }) {
  return <header className="page-title"><div><h1>{title}</h1><p>{description}</p></div>{children}</header>;
}

export function Panel({ title, description, action, children, className = '' }) {
  return <section className={`panel ${className}`}>
    <div className="panel-header"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
    {children}
  </section>;
}

export function EmptyState({ icon = 'box', title, children }) {
  return <div className="empty-state"><span className="icon-tile"><Icon name={icon} /></span><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

export function Stat({ icon, label, value, note, tone = '' }) {
  return <div className={`stat ${tone}`}>
    <div className="stat-top"><span className="stat-label">{label}</span><span className="icon-tile"><Icon name={icon} /></span></div>
    <strong>{formatNumber(value)}</strong><span className="stat-note">{note}</span>
  </div>;
}
