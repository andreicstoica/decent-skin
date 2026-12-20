import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ChevronLeftIcon } from "./icons";
import "./BackButton.css";

/** Quiet back link: circular icon well paired with an unboxed label. */
export function BackButton({
  children,
  className = "",
  ...props
}: { children: ReactNode } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "style" | "type">) {
  return (
    <button type="button" className={`back ${className}`.trim()} {...props}>
      <span className="back__well" aria-hidden="true">
        <ChevronLeftIcon />
      </span>
      {children}
    </button>
  );
}
