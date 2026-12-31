import type { ComponentProps, ReactNode } from "react";

/** Cadre avec un titre, pour une page qui ne montre qu'une chose. */
export function Card({ title, children, className = "", ...rest }: Omit<ComponentProps<"section">, "title"> & { title: ReactNode }) {
  return (
    <section className={`panel ${className}`} {...rest}>
      <h1 className="mb-5 text-xl font-bold">{title}</h1>
      {children}
    </section>
  );
}
