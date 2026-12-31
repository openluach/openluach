import type { DisplayData, DisplayConfig } from "@/core/types";
import { ShulBoard } from "./ShulBoard";

export function ShulH(props: { data: DisplayData; config: DisplayConfig }) {
  return <ShulBoard {...props} vertical={false} />;
}
