import { Frame, Loaded } from "@/components/Frame";
import { useLoad } from "@/hooks/useLoad";
import { useTranslation, type Translate } from "@/hooks/useTranslation";
import { loadEntries } from "@/lib/api";
import { formatShort, formatTime } from "@/lib/format";
import {
  ACTION_LINE_HOURS,
  alertLineStart,
  alertsFor,
  currentLabour,
  lcgPoints,
  type LcgPoint,
} from "@/lib/lcg";
import type { PluginPatientWidgetProps } from "@/types/host";

type Row = {
  key: string;
  fields: (keyof LcgPoint)[];
  show: (p: LcgPoint) => string | undefined;
};

const ROWS: Row[] = [
  { key: "row_fhr", fields: ["fhr"], show: (p) => p.fhr?.toString() },
  {
    key: "row_deceleration",
    fields: ["deceleration"],
    show: (p) => p.deceleration,
  },
  { key: "row_fluid", fields: ["fluid"], show: (p) => p.fluid },
  {
    key: "row_contractions",
    fields: ["contractions"],
    show: (p) => p.contractions?.toString(),
  },
  {
    key: "row_cervix",
    fields: ["cervix"],
    show: (p) => (p.cervix === undefined ? undefined : `${p.cervix} cm`),
  },
  { key: "row_descent", fields: ["descent"], show: (p) => p.descent },
  { key: "row_pulse", fields: ["pulse"], show: (p) => p.pulse?.toString() },
  {
    key: "row_bp",
    fields: ["sbp", "dbp"],
    show: (p) => (p.sbp === undefined ? undefined : `${p.sbp}/${p.dbp ?? "?"}`),
  },
  {
    key: "row_temperature",
    fields: ["temperature"],
    show: (p) => p.temperature?.toFixed(1),
  },
  { key: "row_assessment", fields: ["assessment"], show: (p) => p.assessment },
];

/** Cervical dilatation over the hours of labour, with the alert and action lines. */
function Cervicograph({ points, t }: { points: LcgPoint[]; t: Translate }) {
  const withCx = points.filter((p) => p.cervix !== undefined);
  if (withCx.length < 2) return null;
  const start = withCx[0].time;
  const active = alertLineStart(withCx);
  // Wide enough for the last entry and, once labour is active, the action line.
  const hours = Math.max(
    8,
    Math.ceil((withCx[withCx.length - 1].time - start) / 3_600_000) + 1,
    active
      ? Math.ceil(
          (active.time - start) / 3_600_000 +
            10 -
            active.cervix! +
            ACTION_LINE_HOURS,
        )
      : 0,
  );
  const W = 320,
    H = 150,
    L = 28,
    B = 22,
    T = 8,
    R = 8;
  const x = (time: number) =>
    L + ((time - start) / 3_600_000 / hours) * (W - L - R);
  const y = (cm: number) => T + ((10 - cm) / 6) * (H - T - B);
  const path = withCx
    .map(
      (p, i) =>
        `${i ? "L" : "M"}${x(p.time).toFixed(1)},${y(p.cervix!).toFixed(1)}`,
    )
    .join(" ");
  return (
    <figure className="cm-figure">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={t("cervicograph")}
        className="cm-svg"
      >
        {[4, 5, 6, 7, 8, 9, 10].map((cm) => (
          <g key={cm}>
            <line x1={L} x2={W - R} y1={y(cm)} y2={y(cm)} className="cm-grid" />
            <text x={L - 6} y={y(cm) + 3} textAnchor="end" className="cm-tick">
              {cm}
            </text>
          </g>
        ))}
        {Array.from({ length: hours + 1 }, (_, h) => (
          <text
            key={h}
            x={L + (h / hours) * (W - L - R)}
            y={H - 6}
            textAnchor="middle"
            className="cm-tick"
          >
            {h}h
          </text>
        ))}
        {active && (
          <>
            <line
              x1={x(active.time)}
              y1={y(active.cervix!)}
              x2={x(active.time + (10 - active.cervix!) * 3_600_000)}
              y2={y(10)}
              className="cm-alert-line"
            />
            <line
              x1={x(active.time + ACTION_LINE_HOURS * 3_600_000)}
              y1={y(active.cervix!)}
              x2={x(
                active.time +
                  (10 - active.cervix! + ACTION_LINE_HOURS) * 3_600_000,
              )}
              y2={y(10)}
              className="cm-action-line"
            />
          </>
        )}
        <path d={path} className="cm-line" />
        {withCx.map((p) => (
          <circle
            key={p.time}
            cx={x(p.time)}
            cy={y(p.cervix!)}
            r={3.5}
            className={
              alertsFor(
                p,
                points.filter((q) => q.time < p.time),
              ).length
                ? "cm-point cm-point-alert"
                : "cm-point"
            }
          />
        ))}
      </svg>
      <figcaption className="cm-hint">{t("cervicograph_hint")}</figcaption>
    </figure>
  );
}

/** The partograph for the current labour, with its alert and action lines. */
export default function LabourCareGuideWidget({
  patientId,
  title,
}: PluginPatientWidgetProps) {
  const { t } = useTranslation();
  const [load] = useLoad(
    (signal) => loadEntries(patientId, ["mch-labour-care-guide"], signal),
    [patientId],
  );
  return (
    <Frame title={title || t("lcg_title")}>
      <Loaded load={load}>
        {(entries) => {
          const points = currentLabour(lcgPoints(entries));
          if (!points.length)
            return <p className="cm-muted">{t("lcg_none")}</p>;
          const alerts = points.map((p, i) => alertsFor(p, points.slice(0, i)));
          const latest = alerts[alerts.length - 1];
          return (
            <div className="cm-stack">
              {latest.length > 0 ? (
                <div className="cm-banner cm-banner-danger" role="alert">
                  <strong>{t("lcg_alert_now")}</strong>
                  <ul>
                    {latest.map((a) => (
                      <li key={a.message}>{a.message}</li>
                    ))}
                  </ul>
                  {points[points.length - 1].plan && (
                    <p>
                      {t("plan")}: {points[points.length - 1].plan}
                    </p>
                  )}
                </div>
              ) : (
                <div className="cm-banner cm-banner-ok">{t("lcg_ok")}</div>
              )}
              <div className="cm-scroll">
                <table className="cm-grid-table">
                  <thead>
                    <tr>
                      <th scope="col">{formatShort(points[0].time)}</th>
                      {points.map((p) => (
                        <th scope="col" key={p.time}>
                          {formatTime(p.time)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ROWS.map((row) => (
                      <tr key={row.key}>
                        <th scope="row">{t(row.key)}</th>
                        {points.map((p, i) => {
                          const hit = alerts[i].find((a) =>
                            row.fields.includes(a.field),
                          );
                          return (
                            <td
                              key={p.time}
                              className={hit ? "cm-alert-cell" : undefined}
                              title={hit?.message}
                            >
                              {row.show(p) ?? "·"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Cervicograph points={points} t={t} />
            </div>
          );
        }}
      </Loaded>
    </Frame>
  );
}
