/** Mức dùng so với hạn mức: "x/y" khi gói có hạn mức, chỉ "x" khi không giới hạn. Dùng chung cho các bảng doanh nghiệp. */
export function usageLabel(used: number, limit: number | undefined | null): string {
  return limit ? `${used}/${limit}` : String(used);
}
