// Only preset neighborhoods have a translation; a name a Host or Guest typed shows as written.
export function neighborhoodLabel(
  name: string,
  presets: Readonly<Record<string, string>>,
): string {
  return Object.hasOwn(presets, name) ? presets[name] : name;
}
