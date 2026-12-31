import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { DisplayViewport } from "./DisplayViewport";

describe("DisplayViewport", () => {
  it("renders children inside a fixed 1920x1080 stage by default", () => {
    render(
      <DisplayViewport orientation="horizontal">
        <div data-testid="content">hi</div>
      </DisplayViewport>
    );
    const stage = screen.getByTestId("display-stage");
    expect(stage).toHaveStyle({ width: "1920px", height: "1080px" });
    expect(screen.getByTestId("content")).toBeInTheDocument();
  });

  it("uses 1080x1920 stage for vertical orientation", () => {
    render(<DisplayViewport orientation="vertical"><span /></DisplayViewport>);
    const stage = screen.getByTestId("display-stage");
    expect(stage).toHaveStyle({ width: "1080px", height: "1920px" });
  });

  it("applies dir attribute", () => {
    render(<DisplayViewport orientation="horizontal" dir="rtl"><span /></DisplayViewport>);
    expect(screen.getByTestId("display-root")).toHaveAttribute("dir", "rtl");
  });
});
