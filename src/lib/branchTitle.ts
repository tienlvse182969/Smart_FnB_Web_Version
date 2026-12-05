/** Tên chi nhánh luôn có chữ "Chi nhánh" ở đầu, không lặp nếu tên đã có sẵn (vd. "Quận 10" → "Chi nhánh Quận 10"). */
export const branchTitle = (name: string): string =>
  /^chi nhánh(\s+|$)/i.test(name.trim()) ? name.trim() : `Chi nhánh ${name.trim()}`;
