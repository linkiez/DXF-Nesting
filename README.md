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

## Releases

The package is published to GitHub Packages. Set the version in `package.json`, push the tag
`v<version>` of `main` and run the "Publish to GitHub Packages" workflow with that tag.
Publishing to npmjs is not configured; it would go through `.github/workflows/release.yml`.

## Documentation

- [Roadmap](ROADMAP-NESTING.md)
- [Specifications](specs/README.md)
- [Nesting design notes](docs/nesting/)

Source comments cite Hypertherm vendor references (EDGE Pro manual, programmer reference, cut chart
workbook). They are not redistributed here; they remain under `docs/` in DXF-Renewed.
