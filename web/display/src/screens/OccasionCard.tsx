import type { DayOccasion } from "@/core/types";

/** Fiche illustrée du jour : Hanouka, Pourim, Roch Hodech… */
export function OccasionCard({ occasion }: { occasion: DayOccasion }) {
  return (
    <div className="occasion" data-occasion={occasion.id} data-testid="occasion">
      <div>
        {occasion.greeting && <div className="occasion-greeting display">{occasion.greeting}</div>}
        <div className={occasion.greeting ? "occasion-title" : "occasion-greeting display"}>{occasion.title}</div>
      </div>
    </div>
  );
}
