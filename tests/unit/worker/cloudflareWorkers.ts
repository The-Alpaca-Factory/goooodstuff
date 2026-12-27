// Stands in for the runtime module 'cloudflare:workers', which Node cannot load
export class DurableObject<E = unknown> {
  constructor(
    protected ctx: unknown,
    protected env: E,
  ) {}
}
