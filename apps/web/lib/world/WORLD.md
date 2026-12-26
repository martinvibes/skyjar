# Landing-page 3D scene

An astronomical instrument carries one payment from start to settled. The white
body is the dollars: they stay on the ring, locked, until they land on the paid
mark. The amber body is the Lightning payment: it leaves, pays the invoice and
is spent. Chapter data lives in `chapters.ts`; the shared motion model is
`lib/orrery.ts`, which also draws the 2D fallback.

The scene, its camera work and its materials come from Pari, which derived them
from sidereal-hedera (see `apps/web/NOTICE`). Skyjar changed what the bodies
stand for, not how they move.

## Rules

- Amber is the Lightning payment and nothing else in this scene. It is present
  from the split and out at settlement. If a frame has nothing left to pay, the
  frame has no amber in it.
- Body travel is driven by scroll position (`tau`) only, never by elapsed time.
  The rings idle on their own clock.
- Every waypoint is a different composition. A chapter whose camera cannot be
  named does not exist.
- No downloaded assets. Every surface is generated into a canvas at runtime.

## Chapters

Ids match the `data-chapter` sections of the landing page, in document order.

| id | beat | landmark | change from previous |
| --- | --- | --- | --- |
| `start` | One payment, whole, about to leave the wallet | outer graduation ring | establishing shot, near the rim |
| `split` | It resolves into locked dollars and a Lightning payment | central gimbal | camera pushes inside the outer ring |
| `mechanism` | The invoice is paid and the receipt comes back | armature spine | camera travels along the armature; near structure crosses the frame |
| `people` | The two sides of one payment, opposed | counter-rotating ring pair | camera pulls back and orbits to the far side |
| `settled` | The Lightning payment is spent, the dollars have settled | the paid detent | camera settles, amber goes out, rings slow |

## Loading and failure

The 2D chart renders first, stays until the 3D scene has drawn a frame, and is
the permanent answer for `prefers-reduced-motion`, a missing WebGL2 context, or
a lost one. three.js is imported dynamically, so a visitor who gets the fallback
never downloads it.

## Budget

| gate | target |
| --- | --- |
| initial route JS | three.js only in the dynamically imported chunk |
| device pixel ratio | capped at 1.75 |
| per-frame allocation | none in the render loop |
| at rest | 20 frames a second, stops when the tab is hidden |
