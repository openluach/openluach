/** L'écran de la synagogue en petit. Il se met lui-même à l'échelle de sa fenêtre. */
export function DisplayPreview({ orientation }: { orientation: "horizontal" | "vertical" }) {
  const horizontal = orientation === "horizontal";
  return (
    <iframe
      src={horizontal ? "/display/h" : "/display/v"}
      title={`preview-${orientation}`}
      data-testid={`preview-${orientation}`}
      tabIndex={-1}
      className={`w-full border rounded-md pointer-events-none ${horizontal ? "aspect-video max-w-[640px]" : "aspect-[9/16] max-w-[360px]"}`}
    />
  );
}
