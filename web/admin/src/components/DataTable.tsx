import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

export interface Column<T> {
  header: ReactNode;
  cell: (row: T) => ReactNode;
  key: string;
  className?: string;
}

interface Props<T extends { id: number }> {
  items: T[];
  columns: Column<T>[];
  onEdit?: (row: T) => void;
  onDelete?: (id: number) => void;
  /** Boutons de plus, avant Modifier. */
  actions?: (row: T) => ReactNode;
  emptyLabel: string;
  emptyTestId?: string;
  testIdPrefix: string;
}

/** Un tableau sur grand écran ; sur téléphone, une fiche par ligne avec le nom de chaque colonne. */
export function DataTable<T extends { id: number }>({ items, columns, onEdit, onDelete, actions, emptyLabel, emptyTestId, testIdPrefix }: Props<T>) {
  const { t } = useTranslation();
  if (items.length === 0) {
    return <p className="text-muted-foreground" data-testid={emptyTestId ?? `${testIdPrefix}-empty`}>{emptyLabel}</p>;
  }
  const hasActions = Boolean(onEdit || onDelete || actions);
  return (
    <div className="md:overflow-x-auto">
    <table className="block md:table w-full text-sm md:border md:rounded-md" data-testid={`${testIdPrefix}-table`}>
      <thead className="hidden md:table-header-group bg-muted">
        <tr>
          {columns.map((c) => (<th key={c.key} className={`text-start px-3 py-2 ${c.className ?? ""}`}>{c.header}</th>))}
          {hasActions && <th className="px-3 py-2"></th>}
        </tr>
      </thead>
      <tbody className="block md:table-row-group space-y-3 md:space-y-0">
        {items.map((row) => (
          <tr key={row.id} className="block md:table-row border rounded-md md:rounded-none md:border-0 md:border-t py-2 md:py-0" data-testid={`${testIdPrefix}-row-${row.id}`}>
            {columns.map((c, i) => (
              <td key={c.key} className={`flex justify-between gap-4 md:table-cell px-3 py-1 md:py-2 ${i === 0 ? "font-medium md:font-normal" : ""} ${c.className ?? ""}`}>
                {i > 0 && <span className="md:hidden shrink-0 text-muted-foreground">{c.header}</span>}
                <span className={`min-w-0 [overflow-wrap:anywhere] md:[overflow-wrap:break-word] ${i > 0 ? "text-end md:text-start" : ""}`}><bdi>{c.cell(row)}</bdi></span>
              </td>
            ))}
            {hasActions && (
              <td className="block md:table-cell px-3 py-2">
                <div className="flex flex-wrap md:flex-nowrap justify-end gap-2">
                  {actions?.(row)}
                  {onEdit && (
                    <Button variant="outline" size="sm" onClick={() => onEdit(row)} data-testid={`${testIdPrefix}-edit-${row.id}`}>{t("common.edit")}</Button>
                  )}
                  {onDelete && (
                    <Button variant="outline" size="sm" className="text-destructive" onClick={() => onDelete(row.id)} data-testid={`${testIdPrefix}-delete-${row.id}`}>{t("common.delete")}</Button>
                  )}
                </div>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}
