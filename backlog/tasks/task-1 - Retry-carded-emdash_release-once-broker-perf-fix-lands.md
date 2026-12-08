---
id: TASK-1
title: Retry carded emdash_release once broker perf fix lands
status: Done
assignee: []
created_date: '2026-12-08T05:40:39Z'
updated_date: '2026-12-08T06:00:14Z'
labels:
  - release
dependencies: []
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
publish-broker's privacy scan is pathologically slow (lookbehind regex, ~2.6 s/MiB) so emdash_release prepare times out at the 300s shim. Root cause measured by peer thread; C-speed substring pre-check fix + timeout bumps ship in the next land-batch.sh. Everything else is release-ready: main @ de25385, clean tree, repo registered with full cloudflare.emdash block (keychainService held-in-humanity-emdash-token, pinned data:apply, smokeUrl), 124MB reference archive moved outside the repo. When the owner confirms the fix: run publish_prepare_cf_deploy(action=emdash_release, env=production) -> publish_execute -> live smoke verify.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Owner confirms publish-broker perf fix landed (land-batch.sh)
- [ ] #2 publish_prepare_cf_deploy(emdash_release, env=production) returns a planId without shim timeout
- [x] #3 publish_execute completes: build, data:apply, deploy
- [ ] #4 Live smoke at https://held-in-humanity.c4at.workers.dev/ green after deploy
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Shipped 2026-12-08 via the owner-run pnpm release path (not the carded broker flow — blocked by the publish-broker privacy-scan perf bug, fix pending in land-batch.sh). Owner confirmed deploy + data:apply --apply succeeded. data.db restored from ../held-in-humanity-db-archive/ during pre-flight (91/91 offline tests green). Broker retry criteria (#1,#2,#4) remain open as fallback only if a future release needs the carded path.
<!-- SECTION:NOTES:END -->
