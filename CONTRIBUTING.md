# Contributing · Participer

Issues and pull requests are welcome in English, French or Hebrew.

## Before you start

- Open an issue first for anything larger than a small fix.
- **Only submit code, images and text that you made yourself.** Do not copy from other products, websites or repositories. Libraries go through the package files, with a licence compatible with AGPL-3.0.
- Use invented names and data in tests and screenshots, never those of a real community.
- For a wrong time or date, give the city, the date, the expected value and where it comes from.

By contributing, you agree that your work is published under this project's licence.

## Tests

```bash
cd android && ./gradlew :board:test :board:devClasspath && cd ..
pnpm --filter @openluach/admin lint && pnpm --filter @openluach/admin test
pnpm --filter @openluach/display lint && pnpm --filter @openluach/display test
pnpm --filter @openluach/display build && pnpm --filter @openluach/admin build
pnpm --filter @openluach/e2e test
```

After changing `api/openapi.yaml`: `pnpm --filter @openluach/shared gen`. After changing a dependency: `node tools/licences.mjs`.
