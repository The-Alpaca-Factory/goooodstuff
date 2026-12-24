export type ScrollBlock = 'start' | 'center' | 'end';

// scrollIntoView also scrolls overflow-hidden ancestors, which moves the app shell
export function scrollWithin(
  area: HTMLElement | null,
  target: HTMLElement | null,
  block: ScrollBlock,
) {
  if (!area || !target) return;
  const rect = target.getBoundingClientRect();
  const spare = area.clientHeight - rect.height;
  const share = { start: 0, center: 0.5, end: 1 }[block];
  const top =
    rect.top -
    area.getBoundingClientRect().top +
    area.scrollTop -
    spare * share;
  area.scrollTo?.({ top, behavior: 'smooth' });
}
