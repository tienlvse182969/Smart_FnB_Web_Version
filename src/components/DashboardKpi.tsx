import type { ReactNode } from "react";
import { Card, Tooltip } from "antd";
import { DeltaBadge, type StatDelta } from "./bits";
import { palette } from "../theme";
import "./dashboard.css";

export default function DashboardKpi({
  label, value, hint, icon, emphasis, delta, explanation,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  emphasis?: boolean;
  delta?: StatDelta;
  explanation?: string;
}) {
  const hasComparison = delta && (
    delta.ratio !== null ||
    (typeof delta.current === "number" && Number.isFinite(delta.current) &&
      typeof delta.previous === "number" && Number.isFinite(delta.previous) && delta.format)
  );

  return (
    <Card className="dashboard-kpi" style={{ borderTop: emphasis ? `3px solid ${palette.brandPrimary}` : undefined }}>
      <div className="dashboard-kpi-label" style={{ color: palette.textMuted }}>
        <Tooltip title={explanation}>{label}</Tooltip>
        <span style={{ color: emphasis ? palette.brandPrimary : palette.textSubtle }}>{icon}</span>
      </div>
      <div className="dashboard-kpi-value" style={{ color: emphasis ? palette.brandPrimary : undefined }}>
        {value}
      </div>
      {hint && <div className="dashboard-kpi-hint" style={{ color: palette.textMuted }}>{hint}</div>}
      <div className="dashboard-kpi-comparison" style={{ color: palette.textSubtle }}>
        {hasComparison ? <DeltaBadge delta={delta} /> : "Chưa có dữ liệu so sánh"}
      </div>
    </Card>
  );
}
