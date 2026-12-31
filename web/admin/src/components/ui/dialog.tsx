import type { ComponentProps } from "react";
import { Content, Overlay, Portal, Root, Title } from "@radix-ui/react-dialog";

/** Fenêtre au-dessus de la page. Radix gère le clavier, le focus et les lecteurs d'écran. */
export const Dialog = Root;

export function DialogContent({ className = "", ...rest }: ComponentProps<typeof Content>) {
  return (
    <Portal>
      <Overlay className="window-backdrop" />
      <Content className={`panel window ${className}`} {...rest} />
    </Portal>
  );
}

export function DialogHeader(props: ComponentProps<"header">) {
  return <header className="mb-4 space-y-2" {...props} />;
}

export function DialogTitle(props: ComponentProps<typeof Title>) {
  return <Title className="text-lg font-bold" {...props} />;
}

export function DialogFooter(props: ComponentProps<"footer">) {
  return <footer className="mt-5 flex flex-wrap justify-end gap-2" {...props} />;
}
