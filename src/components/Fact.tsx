export function Fact({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="cm-fact">
      <span className="cm-fact-label">{label}</span>
      <span className={strong ? "cm-fact-value cm-strong" : "cm-fact-value"}>
        {value}
      </span>
    </div>
  );
}
