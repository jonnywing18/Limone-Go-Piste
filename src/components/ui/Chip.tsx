import clsx from "clsx";

export function Chip({
  active,
  onClick,
  children,
  accentColor,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  accentColor?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={clsx(
        "touch-target shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors",
        active ? "border-transparent bg-snow text-base" : "border-border-strong bg-surface-raised text-snow-muted hover:text-snow"
      )}
      style={active && accentColor ? { backgroundColor: accentColor, color: "#0b0f14" } : undefined}
    >
      {children}
    </button>
  );
}
