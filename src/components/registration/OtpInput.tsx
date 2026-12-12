import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { palette } from "../../theme";

type Props = { value: string; onChange: (value: string) => void; disabled?: boolean; length?: number; invalid?: boolean; onComplete?: (value: string) => void };

/** Ô nhập mã 6 số: tự nhảy ô, Backspace lùi ô, dán được cả mã. */
export default function OtpInput({ value, onChange, disabled, length = 6, invalid, onComplete }: Props) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  const commit = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
  };
  const focus = (index: number) => refs.current[Math.max(0, Math.min(length - 1, index))]?.focus();

  const onInput = (index: number, raw: string) => {
    const typed = raw.replace(/\D/g, "");
    if (!typed) return;
    const next = (value.slice(0, index) + typed + value.slice(index + typed.length)).slice(0, length);
    commit(next);
    focus(index + typed.length);
  };
  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (digits[index]) commit(value.slice(0, index) + value.slice(index + 1));
      else { commit(value.slice(0, Math.max(0, index - 1)) + value.slice(index)); focus(index - 1); }
    } else if (event.key === "ArrowLeft") focus(index - 1);
    else if (event.key === "ArrowRight") focus(index + 1);
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    event.preventDefault();
    commit(pasted);
    focus(pasted.length);
  };

  return (
    <div role="group" aria-label="Mã xác minh 6 chữ số" style={{ display: "flex", gap: 8 }}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => { refs.current[index] = el; }}
          value={digit}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          aria-label={`Chữ số ${index + 1}`}
          aria-invalid={invalid || undefined}
          maxLength={length}
          onChange={(event) => onInput(index, event.target.value)}
          onKeyDown={(event) => onKeyDown(index, event)}
          onPaste={onPaste}
          onFocus={(event) => event.target.select()}
          style={{
            width: 44, height: 52, textAlign: "center", fontSize: 22, fontWeight: 600, borderRadius: 10,
            border: `1.5px solid ${invalid ? palette.error.text : palette.line}`, background: palette.surface, color: "var(--fnb-ink)",
          }}
        />
      ))}
    </div>
  );
}
