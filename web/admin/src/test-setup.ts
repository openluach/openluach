import { configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});

// Le premier affichage de l'application prend plus d'une seconde sur un ordinateur très occupé.
configure({ asyncUtilTimeout: 5_000 });
