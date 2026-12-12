import { useId, type ReactNode } from "react";

/** Keep actions and their live feedback inside one settings row. */
export function UpdateRow({ title, description, actions, children }: {
  title: string; description?: string; actions: ReactNode; children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="field update-row" role="group" aria-labelledby={id}>
      <div className="field__label">
        <span className="row__title" id={id}>{title}</span>
        {description && <span className="row__sub">{description}</span>}
      </div>
      <div className="update-row__actions">{actions}</div>
      <div className="update-row__status" role="status" aria-live="polite" aria-atomic="true">{children}</div>
    </div>
  );
}
