import type { ComponentProps } from "react";

export function Textarea({ className = "", ...rest }: ComponentProps<"textarea">) {
  return <textarea rows={4} className={`field ${className}`} {...rest} />;
}
