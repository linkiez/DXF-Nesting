# Cut-path planner

`plan.ts` validates structural inputs, sequences contours, emits machine-independent actions
including verified common-line actions, and returns one complete plan per sheet with aggregated
travel metrics and structured geometric or process problems. Structural contract violations throw;
expected validation failures remain in `CutPlanResult`.

The pierce is always at the free end of the lead-in and the rapid goes to it. With `automatic` placement the leads stay in the
scrap; when they do not fit at the first vertex, the middles of the longest sides are tried, unless `startRatio` fixes the start.
`clearance.rapidPolicy: 'warn'` turns `RAPID_OVER_PART` into a warning, for machines that lift the head.
`RAPID_OVER_CUT_PART` is always a warning: the rapid goes over a part already cut, which may have tipped up. Parts held by gaps
(`tabs.style: 'gap'`) are left out. Loose slugs of holes are not checked.
