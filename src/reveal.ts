/** Adds `is-in` to elements once, when they enter the viewport. */
export function revealOnEnter(selector: string, rootMargin = '0px 0px -8% 0px'): void {
  const items = document.querySelectorAll<HTMLElement>(selector);
  if (!('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-in'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      }
    },
    { rootMargin, threshold: 0.08 },
  );
  items.forEach((el) => io.observe(el));
}
