import type { ComponentProps } from "react";

/** La liste du téléphone lui-même : la plus simple à utiliser au doigt. */
export function NativeSelect({ className = "", ...rest }: ComponentProps<"select">) {
  return <select className={`field ${className}`} {...rest} />;
}
