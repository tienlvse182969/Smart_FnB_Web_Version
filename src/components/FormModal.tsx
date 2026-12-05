import { Button, Modal } from "antd";
import type { ReactNode } from "react";

/**
 * Hộp thoại ở giữa màn hình thay cho ngăn kéo bên cạnh: tiêu đề và chân luôn cố định, chỉ phần thân cuộn nên
 * nút hành động không bị cuộn theo nội dung. `footer` là nút chính (Lưu, Tạo…); nút Huỷ được thêm sẵn.
 * Bỏ `footer` cho hộp chỉ để xem: không có chân, đóng bằng nút × hoặc phím Esc.
 */
export default function FormModal({
  open,
  onClose,
  title,
  width = 520,
  footer,
  cancelText = "Huỷ",
  closable,
  maskClosable,
  destroyOnHidden,
  testId,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  width?: number | string;
  /** Nút chính; cạnh phải của chân, đứng sau nút Huỷ. */
  footer?: ReactNode;
  cancelText?: string;
  closable?: boolean;
  maskClosable?: boolean;
  destroyOnHidden?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={title}
      centered
      width={`min(${typeof width === "number" ? `${width}px` : width}, calc(100vw - 32px))`}
      closable={closable}
      maskClosable={maskClosable}
      destroyOnHidden={destroyOnHidden}
      data-testid={testId}
      styles={{ body: { maxHeight: "calc(100vh - 220px)", overflowY: "auto", paddingTop: 8, paddingRight: 4 } }}
      footer={
        footer ? (
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button onClick={onClose}>{cancelText}</Button>
            {footer}
          </div>
        ) : null
      }
    >
      {children}
    </Modal>
  );
}
