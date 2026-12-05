import { useState, type ReactNode } from "react";
import { Avatar, Badge, Button, Dropdown, Grid, Input, Layout } from "antd";
import { Bell, CalendarDays, LogOut, Menu as MenuIcon, Search, Store, User } from "lucide-react";
import BrandMark from "../components/brand/BrandMark";
import { roleMeta } from "../data";
import { useAppStore } from "../store";
import type { RoleKey } from "../types";
import ChangePasswordModal from "../auth/ChangePasswordModal";
import ReadOnlyBanner from "../plan/ReadOnlyBanner";
import ExpiringBanner from "../plan/ExpiringBanner";
import SidebarNav, { type NavItem } from "./SidebarNav";
import { useBrand, palette, inkAlpha } from "../theme";

const { Sider, Header, Content } = Layout;

export type { NavItem };

// Đủ thứ, ngày, tháng, năm: "Thứ Bảy, 05/12/2026".
const today = new Date().toLocaleDateString("vi-VN", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

// Tạm ẩn chuông thông báo ở mọi vai trò web; đổi thành true khi có tính năng thông báo.
const SHOW_NOTIFICATION_BELL = false;

/** Hai chữ cái đầu (họ + tên) cho avatar; thiếu tên thì lấy chữ đầu của vai trò. */
function initialsOf(name: string | undefined, fallback: string) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return fallback.slice(0, 1).toUpperCase();
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export default function RoleShell({
  role,
  nav,
  section,
  onSection,
  onLogout,
  searchPlaceholder = "Tìm kiếm…",
  branchChip,
  footer,
  children,
}: {
  role: RoleKey;
  nav: NavItem[];
  section: string;
  onSection: (key: string) => void;
  onLogout: () => void;
  searchPlaceholder?: string;
  branchChip?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const meta = roleMeta[role];
  const [profileOpen, setProfileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const currentUser = useAppStore((s) => s.currentUser);
  const brand = useBrand();
  // Điện thoại (7.9): dưới 768px thanh bên thu thành ngăn kéo, mở bằng nút ở đầu trang.
  const narrow = Grid.useBreakpoint().md === false;
  const [navOpen, setNavOpen] = useState(false);

  // "Chi nhánh X" (không lặp chữ nếu tên đã bắt đầu bằng "Chi nhánh").
  const branchLabel = branchChip ? (/^chi nhánh/i.test(branchChip) ? branchChip : `Chi nhánh ${branchChip}`) : undefined;
  const branchPill = branchLabel ? (
    <span
      data-testid="branch-chip"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        background: palette.brandPrimary,
        color: palette.onBrand,
        padding: "2px 10px",
        lineHeight: 1.4,
        minWidth: 0,
        maxWidth: narrow ? "58vw" : 260,
        overflow: "hidden",
        textOverflow: "ellipsis",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      <Store size={13} style={{ flexShrink: 0 }} />
      {branchLabel}
    </span>
  ) : null;

  // Nhận diện đã được giải quyết ở một chỗ (theme/resolveBrand): Admin và doanh nghiệp không
  // có/không được dùng nhận diện riêng nhận nhận diện nền tảng (BR-41, BR-44).
  const showTenantBrand = brand.custom;
  const brandName = brand.displayName;
  // Brand Manager chưa đổi logo (hoặc logo tải lỗi) → dùng logo gốc của nền tảng, như app thu ngân/pha chế.
  const brandLogo = brand.logo;

  // Chữ trên thanh bên là ink của nền thương hiệu (đạt 4.5:1), đặc, không dùng độ mờ.
  const siderFg = palette.onBrand;

  return (
    <Layout style={{ height: "100vh", overflow: "hidden" }}>
      {narrow && navOpen && (
        <div
          data-testid="nav-backdrop"
          onClick={() => setNavOpen(false)}
          style={{ position: "fixed", inset: 0, zIndex: 999, background: `color-mix(in srgb, ${palette.ink} 45%, transparent)` }}
        />
      )}
      <Sider
        width={244}
        collapsedWidth={0}
        collapsed={narrow && !navOpen}
        trigger={null}
        // antd bọc nội dung trong div .ant-layout-sider-children: flex cột phải đặt ở div đó
        // thì vùng menu (flex:1, overflow:auto) mới bị giới hạn chiều cao và cuộn được.
        styles={{ body: { display: "flex", flexDirection: "column", minHeight: 0 } }}
        style={{
          height: "100vh",
          ...(narrow
            ? { position: "fixed" as const, left: 0, top: 0, zIndex: 1000, visibility: navOpen ? ("visible" as const) : ("hidden" as const) }
            : { flex: "0 0 244px" }),
          ["--sider-fg" as string]: siderFg,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "22px 20px 18px",
            color: "var(--sider-fg)",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              background: palette.surface,
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              overflow: "hidden",
            }}
          >
            <BrandMark logo={brandLogo} style={{ width: "86%", height: "86%", objectFit: "contain" }} />
          </div>
          <div style={{ lineHeight: 1.15, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {brandName}
            </div>
            <div style={{ fontSize: 11, color: "var(--sider-fg)" }}>
              {showTenantBrand ? "Smart F&B Chain Platform" : "Chain Platform"}
            </div>
          </div>
        </div>

        <div style={{ flex: 1, overflow: "auto", minHeight: 0 }}>
          <div style={{ padding: "0 12px" }}>
            <SidebarNav
              scope={role}
              nav={nav}
              section={section}
              onSelect={(key) => {
                onSection(key);
                setNavOpen(false);
              }}
            />
          </div>
        </div>

        {footer && <div style={{ flexShrink: 0 }}>{footer}</div>}
      </Sider>

      <Layout style={{ height: "100vh" }}>
        <Header
          style={{
            height: 68,
            padding: narrow ? "0 12px" : "0 24px",
            display: "flex",
            alignItems: "center",
            gap: 16,
            borderBottom: "1px solid var(--ant-color-border)",
            flexShrink: 0,
          }}
        >
          {narrow && (
            <Button
              type="text"
              aria-label="Mở menu"
              data-testid="nav-toggle"
              icon={<MenuIcon size={20} />}
              onClick={() => setNavOpen(true)}
            />
          )}
          <div style={{ lineHeight: 1.2, minWidth: 0, whiteSpace: "nowrap", display: narrow && branchPill ? "none" : undefined }}>
            <div style={{ fontWeight: 700, fontSize: 17 }}>{meta.label}</div>
            {/* Chỉ một tên vai trò, không có dòng mô tả; Store Manager có thêm dòng chi nhánh bên dưới. */}
            {!narrow && branchPill && <div style={{ marginTop: 3 }}>{branchPill}</div>}
          </div>
          {/* Màn hẹp: ẩn tên vai trò, chỉ còn dòng chi nhánh. */}
          {narrow && branchPill}

          {/* type="search" + name trung tính: Chrome không tự điền email/tên đăng nhập vào ô này. */}
          <Input
            type="search"
            name="fnb-quick-search"
            autoComplete="off"
            aria-label={searchPlaceholder}
            prefix={<Search size={16} color={palette.textSubtle} />}
            placeholder={searchPlaceholder}
            variant="filled"
            style={{ maxWidth: 340, marginLeft: 24, display: narrow ? "none" : undefined }}
          />

          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                fontSize: 13,
                color: palette.textStrong,
                textTransform: "capitalize",
              }}
            >
              {!narrow && <CalendarDays size={16} color={palette.textSubtle} />}
              {!narrow && today}
            </div>
            {SHOW_NOTIFICATION_BELL && (
              <Badge dot color={palette.brandAccent}>
                <Bell size={19} color={palette.textStrong} />
              </Badge>
            )}
            <Dropdown
              trigger={["click"]}
              open={menuOpen}
              onOpenChange={setMenuOpen}
              placement="bottomRight"
              popupRender={() => (
                <div
                  data-testid="account-popup"
                  style={{
                    width: 288,
                    maxWidth: "calc(100vw - 24px)",
                    padding: 20,
                    background: palette.surface,
                    borderRadius: 14,
                    boxShadow: `0 6px 24px ${inkAlpha(14)}`,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    textAlign: "center",
                  }}
                >
                  <Avatar size={64} style={{ background: palette.brandPrimary, color: palette.onBrand, fontWeight: 700, fontSize: 22 }}>
                    {initialsOf(currentUser?.name, meta.label)}
                  </Avatar>
                  <div
                    data-testid="account-popup-name"
                    style={{ marginTop: 12, fontWeight: 700, fontSize: 17, color: palette.ink, maxWidth: "100%", overflowWrap: "anywhere" }}
                  >
                    {currentUser?.name || meta.label}
                  </div>
                  {currentUser?.email && (
                    <div
                      data-testid="account-popup-email"
                      style={{ marginTop: 2, fontSize: 13.5, color: palette.textMuted, maxWidth: "100%", overflowWrap: "anywhere" }}
                    >
                      {currentUser.email}
                    </div>
                  )}
                  <div style={{ marginTop: 4, fontSize: 12.5, color: palette.textSubtle }}>
                    {[meta.label, branchLabel ?? meta.scope].filter(Boolean).join(" · ")}
                  </div>
                  <div style={{ marginTop: 16, display: "grid", gap: 8, width: "100%" }}>
                    <Button
                      block
                      icon={<User size={15} />}
                      onClick={() => {
                        setMenuOpen(false);
                        setProfileOpen(true);
                      }}
                    >
                      Hồ sơ cá nhân
                    </Button>
                    <Button
                      block
                      icon={<LogOut size={15} />}
                      onClick={() => {
                        setMenuOpen(false);
                        onLogout();
                      }}
                    >
                      Đăng xuất
                    </Button>
                  </div>
                </div>
              )}
            >
              <div
                role="button"
                tabIndex={0}
                aria-label="Menu tài khoản"
                data-testid="account-trigger"
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setMenuOpen((o) => !o);
                  }
                }}
                style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", minWidth: 0 }}
              >
                {!narrow && (
                  <span
                    data-testid="account-trigger-name"
                    style={{
                      maxWidth: 180,
                      fontSize: 14,
                      fontWeight: 600,
                      color: palette.ink,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {currentUser?.name || meta.label}
                  </span>
                )}
                <Avatar style={{ background: palette.brandPrimary, fontWeight: 600 }} size={36}>
                  {initialsOf(currentUser?.name, meta.label)}
                </Avatar>
              </div>
            </Dropdown>
          </div>
        </Header>

        <ChangePasswordModal open={profileOpen} onClose={() => setProfileOpen(false)} />

        <ReadOnlyBanner />
        {(role === "owner" || role === "manager") && <ExpiringBanner />}

        <Content
          style={{
            flex: 1,
            minHeight: 0,
            overflow: "auto",
            background: "var(--ant-layout-body-bg)",
          }}
        >
          {children}
        </Content>
      </Layout>
    </Layout>
  );
}
