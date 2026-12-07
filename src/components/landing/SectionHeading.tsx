type SectionHeadingProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "left" | "center";
  /** Chữ sáng, dùng khi đặt trên nền tối. */
  inverted?: boolean;
};

export default function SectionHeading({ eyebrow, title, description, align = "left", inverted = false }: SectionHeadingProps) {
  return (
    <div data-reveal className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      {eyebrow && (
        <span className={`text-xs font-semibold uppercase tracking-widest ${inverted ? "text-white/60" : "text-zinc-400"}`}>
          {eyebrow}
        </span>
      )}
      <h2
        className={`mt-2 text-2xl font-bold md:text-3xl ${inverted ? "text-white" : ""}`}
        style={{ color: inverted ? undefined : "var(--fnb-ink)", letterSpacing: "-0.01em" }}
      >
        {title}
      </h2>
      {description && (
        <p className={`mt-3 text-sm md:text-base ${inverted ? "text-white/75" : "text-zinc-600"}`}>{description}</p>
      )}
    </div>
  );
}
