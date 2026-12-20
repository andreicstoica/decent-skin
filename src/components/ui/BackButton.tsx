import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ChevronLeftIcon } from "./icons";

/** Quiet back link: one chevron, centered on the label, for every screen that returns. */
export function BackButton({
  children,
  className = "",
  ...props
}: { children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`btn btn--quiet back ${className}`.trim()} {...props}>
      <ChevronLeftIcon />
      {children}
    </button>
  );
}
