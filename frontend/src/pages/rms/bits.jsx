import { useState } from "react";
import { Link } from "react-router-dom";
import Block from "../../components/Block/Block";
import { formatNumber } from "../../data/rmsData";

export function WorkingBadge({ state }) {
  return <span className={`rms-pill rms-pill-${state.key}`}>{state.label}</span>;
}

export function DeviceBadge({ status }) {
  if (!status) return <span className="rms-pill rms-pill-none">Not linked</span>;
  if (status === "pending") return <span className="rms-pill rms-pill-none">Not read</span>;
  return <span className={`rms-pill rms-pill-${status === "online" ? "generating" : "offline"}`}>{status}</span>;
}

export function EnteredNote({ summary }) {
  if (summary?.manual_energy_kwh == null) return null;
  return <span className="d-block" style={{ color: "#8b90a8", fontSize: 12 }}>Entered {formatNumber(summary.manual_energy_kwh, 2)}</span>;
}

export function usePaged(items, size = 25) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(size);
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;
  return {
    page: current,
    pages,
    pageSize,
    total,
    from: total ? start + 1 : 0,
    to: Math.min(start + pageSize, total),
    rows: items.slice(start, start + pageSize),
    setPage: (next) => setPage(Math.min(Math.max(1, next), pages)),
    setPageSize: (next) => {
      setPageSize(Number(next));
      setPage(1);
    },
  };
}

export function TablePager({ pager }) {
  if (!pager.total) return null;
  const start = Math.max(1, Math.min(pager.page - 2, pager.pages - 4));
  const marks = [];
  for (let number = start; number <= Math.min(pager.pages, start + 4); number += 1) marks.push(number);
  return (
    <div className="rms-pager">
      <span>{pager.from}–{pager.to} of {pager.total}</span>
      <div className="rms-pager-controls">
        <button type="button" disabled={pager.page <= 1} onClick={() => pager.setPage(pager.page - 1)}>Previous</button>
        {marks.map((number) => (
          <button key={number} type="button" className={number === pager.page ? "is-on" : ""} onClick={() => pager.setPage(number)}>{number}</button>
        ))}
        <button type="button" disabled={pager.page >= pager.pages} onClick={() => pager.setPage(pager.page + 1)}>Next</button>
        <select value={pager.pageSize} onChange={(event) => pager.setPageSize(event.target.value)} aria-label="Rows per page">
          {[...new Set([pager.pageSize, 25, 50, 100])].sort((a, b) => a - b).map((size) => <option key={size} value={size}>{size} / page</option>)}
        </select>
      </div>
    </div>
  );
}

export function StatStrip({ items }) {
  return (
    <div className="rms-report-stats">
      {items.map((item) => (
        <div key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  );
}

export function PageHead({ title, lead, trail = [], children }) {
  return (
    <Block.Head page>
      <div className="rms-page-head">
        <div className="rms-page-copy">
          <nav>
            <ol className="breadcrumb breadcrumb-arrow mb-2">
              <li className="breadcrumb-item"><Link to="/">Dashboard</Link></li>
              {trail.map((item) => (
                <li key={item.label} className={`breadcrumb-item${item.to ? "" : " active"}`} aria-current={item.to ? undefined : "page"}>
                  {item.to ? <Link to={item.to}>{item.label}</Link> : item.label}
                </li>
              ))}
            </ol>
          </nav>
          <Block.Title tag="h2">{title}</Block.Title>
          {lead && <p className="rms-page-lead">{lead}</p>}
        </div>
        {children && <div className="rms-page-actions">{children}</div>}
      </div>
    </Block.Head>
  );
}
