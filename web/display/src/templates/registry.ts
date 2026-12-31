import type { ComponentType } from "react";
import type { DisplayData, DisplayConfig } from "@/core/types";
import { ClassicH } from "./ClassicH";
import { ShulH } from "./ShulH";
import { ShulV } from "./ShulV";
import { ZmanimFocusH } from "./ZmanimFocusH";
import { ClassicV } from "./ClassicV";
import { CompactV } from "./CompactV";

export type TemplateComponent = ComponentType<{ data: DisplayData; config: DisplayConfig }>;

export const REGISTRY: Record<string, TemplateComponent> = {
  classic_h: ClassicH,
  shul_h: ShulH,
  shul_v: ShulV,
  zmanim_focus_h: ZmanimFocusH,
  classic_v: ClassicV,
  compact_v: CompactV,
};

export function pickTemplate(id: string, orientation: "horizontal" | "vertical"): TemplateComponent {
  return REGISTRY[id] ?? (orientation === "horizontal" ? ClassicH : ClassicV);
}
