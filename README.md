# @linkiez/dxf-nesting

2D nesting, cut path planning, post-processing (laser and plasma), cost and risk reports, and an
interactive layout review for DXF parts.

Extracted from [DXF-Renewed](https://github.com/linkiez/DXF-Renewed) (commit `ff733d0`), which keeps
the earlier history. DXF parsing stays in `@linkiez/dxf-renew`, a dependency of this package.

## Migrating from `@linkiez/dxf-renew` 9

| Before | After |
|---|---|
| `import { nestDXF, calculateErpNesting } from '@linkiez/dxf-renew'` | `from '@linkiez/dxf-nesting'` |
| `from '@linkiez/dxf-renew/review/three'` | `from '@linkiez/dxf-nesting/review/three'` |

## CLI

```bash
yarn nest part.dxf --bin 2000,4000 --preset laser
```

## Development

Until `@linkiez/dxf-renew` 10 is published, `package.json` resolves it from a sibling checkout:
clone `DXF-Renewed` next to this folder and run `yarn build` there first.

```bash
yarn install
yarn build && yarn dist
yarn test
yarn test:integration:node
yarn playwright test
```

## Quality gate

`fallow-baselines/` records the findings inherited from DXF-Renewed, so the pre-commit gate blocks
only new ones. Delete an entry's baseline once the corresponding debt is paid.

## Before the first release

1. Publish `@linkiez/dxf-renew` 10.
2. Remove `resolutions` from `package.json`, run `yarn install` and commit `yarn.lock`.
3. Configure npm publishing for this repository and restore the `push` trigger in
   `.github/workflows/release.yml`.

CI jobs that run `yarn install --immutable` fail until step 2 is done.

## Documentation

- [Roadmap](ROADMAP-NESTING.md)
- [Specifications](specs/README.md)
- [Nesting design notes](docs/nesting/)

Source comments cite Hypertherm vendor references (EDGE Pro manual, programmer reference, cut chart
workbook). They are not redistributed here; they remain under `docs/` in DXF-Renewed.
