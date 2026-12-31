import type { ComponentProps } from "react";

export function Label({ className = "", ...rest }: ComponentProps<"label">) {
  return <label className={`text-sm font-semibold ${className}`} {...rest} />;
}
