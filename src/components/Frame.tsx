import "../style/mch.css";

import type { ReactNode } from "react";

import { ApiError } from "@/lib/api";
import type { Load } from "@/hooks/useLoad";
import { useTranslation } from "@/hooks/useTranslation";

/** The plugin's scoped root and a titled card. */
export function Frame({
  title,
  children,
  actions,
}: {
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="care-mch-fe cm-frame">
      {(title || actions) && (
        <header className="cm-head">
          {title && <h3 className="cm-title">{title}</h3>}
          {actions && <div className="cm-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** Loading and error states for a {@link Load}; children render when ready. */
export function Loaded<T>({
  load,
  children,
}: {
  load: Load<T>;
  children: (data: T) => ReactNode;
}) {
  const { t } = useTranslation();
  if (load.state === "loading")
    return <p className="cm-muted">{t("loading")}</p>;
  if (load.state === "error") {
    const forbidden =
      load.error instanceof ApiError && load.error.status === 403;
    return (
      <p className="cm-error" role="alert">
        {forbidden ? t("error_forbidden") : t("error_loading")}
      </p>
    );
  }
  return <>{children(load.data)}</>;
}
