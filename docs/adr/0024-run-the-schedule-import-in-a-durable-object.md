---
status: accepted
---

# Run the schedule import in a Durable Object

Workers Free allows 10 ms of CPU per request, and the project stays on that plan. A schedule import needs about 17 ms for a text and 25 to 43 ms for a picture on a new isolate (medians, #882). Cloudflare allows this at first, then stops the Worker: in our test a plain Worker began to end with `exceededCpu` after about 100 requests over the limit. So the Worker keeps only the flag, sign-in and rate limit checks and passes the unread request to a Durable Object, which reads the schedule and settles the AI Credit. On our Free account a Durable Object ran 40 requests in a row at about 2,400 ms of CPU, and none was stopped. It keeps nothing in storage, so the rule that nothing from a schedule is stored still holds.

## Considered options

- **Only make the route cheaper**: header-only picture checks, binary upload and fewer libraries. Not enough alone. A 1 MB picture that is read twice still took about 12 ms warm and 24 to 26 ms cold.
- **A queue consumer**: it was stopped at 50 ms, not 10 ms, so an import can fit. Not chosen, because a message holds 128 KB, so the picture and the result would need storage, and the screen would need a way to fetch the result and to cancel.
- **Workers Paid** (from $5 a month): the simplest fix, but the project stays on the free plan.

## Consequences

- Cloudflare's docs conflict: the limits page gives a Durable Object 30 seconds, and its FAQ says that the Workers limits apply. We rely on what we measured on 27 Dec 2026, and Cloudflare can change it. Watch for `exceededCpu` on `/api/schedule-import`.
- The free allowance is 13,000 GB-s a day at 128 MB, which is about 104,000 seconds, or about 1,000 imports of 100 seconds. The Neuron budget (ADR 0019) runs out first. Past the allowance, calls fail and are not billed.
- `wrangler rollback` cannot go back past the deploy that adds the class. So the class ships unused in its own pull request (#884), and the route moves in the next one (#885). No production release is needed between them.
- The class is named `TaskRunner`, because later work that needs more CPU than a request allows can use it too. All its tasks share the free allowance above.
