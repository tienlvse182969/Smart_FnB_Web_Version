import { useCallback, type ReactNode } from "react"
import { Button, Col, Row } from "antd"
import { Link } from "react-router-dom"
import { Clock3, KeyRound, UserCheck } from "lucide-react"
import { useReportSection } from "../../components/useReportSection"
import { StatCard } from "../../components/bits"
import { platformStaffApi } from "../../api/platformStaff"
import { request } from "../../api/http/client"
import { modeOf } from "../../api/flags"
import { formatCount } from "../../lib/reportFormat"

export default function WorkQueue({
  select,
}: {
  select: (status: "PENDING" | "APPROVED") => void
}) {
  const pending = useReportSection(
    useCallback(
      async () =>
        (
          await platformStaffApi.listRegistrations({
            status: "PENDING",
            limit: 1,
          })
        ).pagination.total,
      [],
    ),
  )
  const approved = useReportSection(
    useCallback(
      async () =>
        (await platformStaffApi.listAwaitingActivation({ limit: 1 })).pagination
          .total,
      [],
    ),
  )
  const resets = useReportSection(
    useCallback(
      async () =>
        modeOf("auth") === "mock"
          ? 0
          : (await request<{ count: number }>("/password-reset-requests/count"))
              .count,
      [],
    ),
  )

  const valueOf = (state: typeof pending) =>
    state.error ? (
      <Button
        size="small"
        onClick={(event) => {
          // Không để nút "Thử lại" kích hoạt bộ lọc của cả thẻ.
          event.preventDefault()
          event.stopPropagation()
          state.reload()
        }}
      >
        Thử lại
      </Button>
    ) : state.data === undefined ? (
      "…"
    ) : (
      formatCount(state.data)
    )

  // Thẻ bấm được để lọc danh sách bên dưới, cùng kiểu thẻ ở Tổng quan của các vai trò khác.
  const clickable = (onClick: () => void, card: ReactNode) => (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onClick()
        }
      }}
      style={{ height: "100%", cursor: "pointer" }}
    >
      {card}
    </div>
  )

  return (
    <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
      <Col xs={24} md={8}>
        {clickable(
          () => select("PENDING"),
          <StatCard
            large
            emphasis
            label="Hồ sơ chờ duyệt"
            value={valueOf(pending)}
            hint="bấm để xem hồ sơ cần duyệt"
            icon={<Clock3 size={18} />}
          />,
        )}
      </Col>
      <Col xs={24} md={8}>
        {clickable(
          () => select("APPROVED"),
          <StatCard
            large
            label="Chờ kích hoạt"
            value={valueOf(approved)}
            hint="đã duyệt, chờ chủ quán kích hoạt"
            icon={<UserCheck size={18} />}
          />,
        )}
      </Col>
      <Col xs={24} md={8}>
        <Link
          to="/platform-staff/password-reset-requests?status=PENDING"
          style={{ display: "block", height: "100%" }}
        >
          <StatCard
            large
            label="Yêu cầu mật khẩu đang chờ"
            value={valueOf(resets)}
            hint="xem yêu cầu đặt lại mật khẩu →"
            icon={<KeyRound size={18} />}
          />
        </Link>
      </Col>
    </Row>
  )
}
