import type { ReactNode } from "react";
import { palette } from "../theme";
import { formatVnd } from "../lib/reportFormat";
import "./dashboard.css";

export default function DashboardPaymentMix({ rows, label, center, format = formatVnd }: {
  rows: { name: string; value: number; color: string }[];
  label: string;
  /** Nội dung giữa vòng tròn (mặc định là `label`). */
  center?: ReactNode;
  format?: (value: number) => string;
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (total <= 0 || rows.some(row => row.value < 0)) return null;

  let start = 0;
  const segments = rows.map((row) => {
    const end = start + row.value / total * 100;
    const segment = `${row.color} ${start}% ${end}%`;
    start = end;
    return segment;
  });

  return (
    <div className="dashboard-payment-summary">
      <div className="dashboard-payment-ring" style={{ background: `conic-gradient(${segments.join(", ")})` }} role="img" aria-label={label}>
        <div style={{ background: palette.surface }}>{center ?? label}</div>
      </div>
      <div className="dashboard-payment-legend">
        {rows.map((row) => (
          <div className="dashboard-payment-legend-row" key={row.name}>
            <span aria-hidden style={{ width: 9, height: 9, borderRadius: 3, background: row.color, flexShrink: 0 }} />
            <span>{row.name}<br /><span style={{ color: palette.textMuted }}>{format(row.value)}</span></span>
            <b>{(row.value / total * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}
