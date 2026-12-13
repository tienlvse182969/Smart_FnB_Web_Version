import type { ReactNode } from "react";
import { Card, Popover, Skeleton } from "antd";
import { Info } from "lucide-react";
import { palette } from "../../theme";
import type { Comparison } from "./dashboardText";

/** Một thẻ số của Tổng quan: số lớn, dòng phụ, so với kỳ trước bằng chữ và mũi tên, nút "i" giải thích cách tính. */
export function KpiCard({
  testId, label, value, sub, comparison, explanation, icon, emphasis,
}: {
  testId: string;
  label: string;
  value: string;
  sub?: ReactNode;
  comparison: Comparison;
  explanation: string;
  icon?: ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div data-testid={testId} style={{ height: "100%" }}>
      <Card className="dashboard-kpi" style={{ borderTop: emphasis ? `3px solid ${palette.brandPrimary}` : undefined }}>
        <div className="dashboard-kpi-label" style={{ color: palette.textMuted }}>
          <span className="dashboard-kpi-title">
            {label}
            <Popover
              trigger="click"
              title="Cách tính"
              content={<div data-testid={`${testId}-formula`} style={{ maxWidth: 280, fontSize: 13, lineHeight: 1.55 }}>{explanation}</div>}
            >
              <button type="button" className="dashboard-info-button" aria-label={`Cách tính ${label}`}>
                <Info size={14} aria-hidden />
              </button>
            </Popover>
          </span>
          <span style={{ color: emphasis ? palette.brandPrimary : palette.textSubtle }}>{icon}</span>
        </div>
        <div className="dashboard-kpi-value" style={{ color: emphasis ? palette.brandPrimary : undefined }}>{value}</div>
        {sub && <div className="dashboard-kpi-hint" style={{ color: palette.textMuted }}>{sub}</div>}
        <div className="dashboard-kpi-comparison" data-testid={`${testId}-compare`} data-direction={comparison.direction} style={{ color: palette.textSubtle }}>
          {comparison.text}
        </div>
      </Card>
    </div>
  );
}

/** Khung chờ khi tải lần đầu hoặc đổi khoảng ngày, giữ đúng bố cục các khối. */
export function DashboardSkeleton() {
  return (
    <div data-testid="report-skeleton" aria-busy="true">
      <div className="dashboard-kpi-grid">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="dashboard-kpi"><Skeleton active paragraph={{ rows: 2 }} /></Card>
        ))}
      </div>
      {[0, 1].map((row) => (
        <div className="dashboard-chart-grid" key={row}>
          <Card style={{ borderRadius: 14 }}><Skeleton active paragraph={{ rows: 6 }} /></Card>
          <Card style={{ borderRadius: 14 }}><Skeleton active paragraph={{ rows: 6 }} /></Card>
        </div>
      ))}
    </div>
  );
}
