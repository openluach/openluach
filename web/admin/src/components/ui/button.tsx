import type { ComponentProps } from "react";

type Look = "main" | "outline" | "ghost" | "destructive";
type Size = "normal" | "sm" | "icon";

/** Bouton de l'administration ; son aspect est décrit par « .action » dans styles.css. */
export function Button({ variant = "main", size = "normal", className = "", ...rest }: ComponentProps<"button"> & { variant?: Look; size?: Size }) {
  return <button data-look={variant} data-size={size} className={`action ${className}`} {...rest} />;
}
