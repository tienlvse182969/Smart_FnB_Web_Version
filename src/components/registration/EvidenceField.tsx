import { useEffect, useRef, useState } from "react";
import { FileText, ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import { palette } from "../../theme";
import { ACCEPTED_TYPES, evidenceFileError, formatFileSize } from "./registrationRules";

type Props = {
  id: string;
  label: string;
  hint: string;
  file: File | undefined;
  onChange: (file: File | undefined) => void;
  maxBytes: number;
  disabled?: boolean;
  /** Lỗi từ bên ngoài (ví dụ: BE từ chối tệp). */
  externalError?: string;
};

/** Một ô tải minh chứng: kiểm tệp ở client, xem trước ảnh bằng object URL (thu hồi khi bỏ, thay hoặc rời màn). */
export default function EvidenceField({ id, label, hint, file, onChange, maxBytes, disabled, externalError }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string>();
  const isImage = file?.type.startsWith("image/");

  useEffect(() => {
    if (!file || !isImage) { setPreviewUrl(undefined); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file, isImage]);

  const pick = (picked: File | undefined) => {
    if (!picked) return;
    const problem = evidenceFileError(picked, maxBytes);
    setError(problem);
    if (!problem) onChange(picked);
    if (input.current) input.current.value = "";
  };
  const shownError = error || externalError;

  return (
    <div className="flex h-full flex-col">
      {/* Chừa chỗ đủ hai dòng ở màn rộng để ba ô thẳng hàng dù nhãn dài ngắn khác nhau. */}
      <div className="md:min-h-[2.75rem]" style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35, color: "var(--fnb-ink)" }}>{label}</div>
      <p className="md:min-h-[2.6rem]" style={{ margin: "2px 0 8px", fontSize: 12.5, lineHeight: 1.4, color: palette.textMuted }}>{hint}</p>
      <input ref={input} id={id} type="file" hidden accept={ACCEPTED_TYPES.join(",")} disabled={disabled} onChange={(event) => pick(event.target.files?.[0])} />
      {file ? (
        <div style={{ display: "flex", flex: 1, minHeight: 104, gap: 12, alignItems: "center", padding: 10, borderRadius: 12, border: `1px solid ${palette.line}`, background: palette.surface }}>
          <div style={{ width: 72, height: 72, borderRadius: 8, overflow: "hidden", flexShrink: 0, display: "grid", placeItems: "center", background: palette.paperSubtle }}>
            {previewUrl ? <img src={previewUrl} alt={`Xem trước ${label}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <FileText size={28} aria-hidden="true" />}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={file.name}>{file.name}</div>
            <div style={{ fontSize: 12, color: palette.textMuted }}>{file.type === "application/pdf" ? "PDF" : "Ảnh"} · {formatFileSize(file.size)}</div>
          </div>
          <button type="button" disabled={disabled} onClick={() => input.current?.click()} aria-label={`Thay ${label}`} title="Thay tệp" style={iconButton}><RefreshCw size={16} /></button>
          <button type="button" disabled={disabled} onClick={() => { onChange(undefined); setError(""); }} aria-label={`Xoá ${label}`} title="Xoá tệp" style={iconButton}><Trash2 size={16} /></button>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          style={{ width: "100%", flex: 1, minHeight: 104, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: "18px 12px", textAlign: "center", borderRadius: 12, border: `1.5px dashed ${shownError ? palette.error.text : palette.line}`, background: palette.paperSubtle, color: palette.textMuted, cursor: "pointer", fontSize: 13.5 }}
        >
          <ImagePlus size={22} aria-hidden="true" />
          <span>Chọn ảnh hoặc PDF<br />(tối đa {Math.round(maxBytes / 1024 / 1024)}MB)</span>
        </button>
      )}
      {shownError && <p role="alert" style={{ margin: "6px 0 0", fontSize: 12.5, color: palette.error.text }}>{shownError}</p>}
    </div>
  );
}

const iconButton = { border: `1px solid ${palette.line}`, background: "transparent", borderRadius: 8, width: 34, height: 34, display: "grid", placeItems: "center", cursor: "pointer", color: "inherit" } as const;
