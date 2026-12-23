export interface MessageMatch<Key extends string> {
  key: Key;
  values: Record<string, string>;
}

function toPattern(template: string): RegExp {
  const escaped = template.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped.replace(/\{\{(\w+)\}\}/g, '(?<$1>.+?)')}$`);
}

const literalLength = (template: string) =>
  template.replace(/\{\{\w+\}\}/g, '').length;

// Finds which English message a code, the database or a service gave, so it can be shown in another language
export function matchMessage<Key extends string>(
  message: string,
  english: Record<Key, string>,
): MessageMatch<Key> | null {
  // Most literal text first: "Paid {{paid}}, …" would also match a more specific message
  const entries = (Object.entries(english) as [Key, string][]).sort(
    (a, b) => literalLength(b[1]) - literalLength(a[1]),
  );
  for (const [key, template] of entries) {
    const found = toPattern(template).exec(message);
    if (found) return { key, values: { ...found.groups } };
  }
  return null;
}
