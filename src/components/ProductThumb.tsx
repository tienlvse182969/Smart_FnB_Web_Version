import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { palette } from "../theme";

/** Ảnh vuông nhỏ của món/combo trong bảng; chưa có ảnh hoặc ảnh lỗi thì hiện biểu tượng thay thế. */
export default function ProductThumb({ url, size = 36 }: { url: string | null | undefined; size?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const show = !!url && !failed;
  return (
    <div
      data-testid={show ? "product-thumb-image" : "product-thumb-fallback"}
      style={{ width: size, height: size, borderRadius: 8, background: palette.paper, display: "grid", placeItems: "center", overflow: "hidden", flexShrink: 0 }}
    >
      {show ? (
        <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={() => setFailed(true)} />
      ) : (
        <ImageOff size={Math.round(size / 2.4)} color={palette.textSubtle} />
      )}
    </div>
  );
}
