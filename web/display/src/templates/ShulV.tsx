import type { DisplayData, DisplayConfig } from "@/core/types";
import { ShulBoard } from "./ShulBoard";

export function ShulV(props: { data: DisplayData; config: DisplayConfig }) {
  return <ShulBoard {...props} vertical />;
}
