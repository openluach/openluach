import { useEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  orientation: "horizontal" | "vertical";
  dir?: "ltr" | "rtl";
  children: ReactNode;
}

const SIZES = {
  horizontal: { w: 1920, h: 1080 },
  vertical:   { w: 1080, h: 1920 },
};

export function DisplayViewport({ orientation, dir = "ltr", children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ scale: 1, left: 0, top: 0 });
  const { w, h } = SIZES[orientation];

  useEffect(() => {
    const update = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scale = Math.min(vw / w, vh / h);
      setBox({ scale, left: (vw - w * scale) / 2, top: (vh - h * scale) / 2 });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [w, h]);

  return (
    <div
      ref={ref}
      data-testid="display-root"
      dir={dir}
      className="relative w-screen h-screen overflow-hidden bg-black"
    >
      <div
        data-testid="display-stage"
        data-orientation={orientation}
        className="display-stage absolute"
        style={{
          width: `${w}px`,
          height: `${h}px`,
          // Placé depuis le coin haut gauche : une TV Android n'annonce que 960 px de large.
          left: `${box.left}px`,
          top: `${box.top}px`,
          transformOrigin: "0 0",
          transform: `scale(${box.scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
