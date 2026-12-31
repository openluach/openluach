export function SeasonalImageScreen() {
  // The background image is already applied by applyTheme on :root.
  // We just render an empty div so the ScreenSlot has something to mount.
  return <div className="h-full w-full" data-testid="screen-seasonal" />;
}
