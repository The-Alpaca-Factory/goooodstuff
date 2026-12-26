// Node has no HTMLRewriter; this stand-in covers the selectors the Worker uses.
type Edit = (html: string) => string;

const OPEN_TAG: Record<string, RegExp> = {
  html: /<html[^>]*>/,
  'head > title': /<title>[^<]*<\/title>/,
  'head > meta[name="description"]': /<meta name="description"[^>]*>/,
  'script[data-early-listings]': /<script data-early-listings>.*?<\/script>/,
};

export class FakeHTMLRewriter {
  private edits: Edit[] = [];

  on(selector: string, handler: { element(el: unknown): void }) {
    const edit = (change: Edit) => void this.edits.push(change);
    const tag = OPEN_TAG[selector];
    handler.element({
      remove: () => edit((html) => html.replace(tag, '')),
      replace: (content: string) =>
        edit((html) => html.replace(tag, () => content)),
      setAttribute: (name: string, value: string) =>
        edit((html) =>
          html.replace(
            tag,
            (open) =>
              `${open.replace(new RegExp(` ${name}="[^"]*"`), '').slice(0, -1)} ${name}="${value}">`,
          ),
        ),
      append: (content: string) =>
        edit((html) => html.replace('</head>', () => `${content}</head>`)),
      setInnerContent: (content: string) =>
        edit((html) =>
          html.replace(
            '<div id="root"></div>',
            () => `<div id="root">${content}</div>`,
          ),
        ),
      after: (content: string) =>
        edit((html) =>
          html.replace(
            /<\/div>(?=(<script type="module"[^>]*><\/script>)?<\/body>)/,
            () => `</div>${content}`,
          ),
        ),
    });
    return this;
  }

  transform(res: Response): Response {
    const edits = this.edits;
    return new Response(
      new ReadableStream({
        async start(controller) {
          const text = edits.reduce(
            (html, change) => change(html),
            await res.text(),
          );
          controller.enqueue(new TextEncoder().encode(text));
          controller.close();
        },
      }),
      { status: res.status, headers: res.headers },
    );
  }
}
