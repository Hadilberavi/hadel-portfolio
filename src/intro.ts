/** Scene 0: types the line of code, one character at a time. */
export function typeIntro(): void {
  const code = document.querySelector<HTMLElement>('[data-typed]');
  if (!code) return;
  const tokens = Array.from(code.querySelectorAll<HTMLElement>('.tok'));
  const texts = tokens.map((t) => t.textContent ?? '');
  const total = texts.reduce((n, t) => n + t.length, 0);
  tokens.forEach((t) => (t.textContent = ''));

  let typed = 0;
  const step = () => {
    typed += 1;
    let left = typed;
    tokens.forEach((token, i) => {
      const take = Math.max(0, Math.min(texts[i].length, left));
      token.textContent = texts[i].slice(0, take);
      left -= take;
    });
    if (typed < total) {
      // Uneven rhythm, with a longer pause after a space, like real typing.
      const pause = texts.join('')[typed - 1] === ' ' ? 110 : 38 + Math.random() * 62;
      window.setTimeout(step, pause);
    }
  };
  window.setTimeout(step, 450);
}

/** The line under the code: loading progress first, then the scroll hint. */
export function introStatus() {
  const status = document.querySelector<HTMLElement>('[data-status]');
  const percent = document.querySelector<HTMLElement>('[data-percent]');
  const readyText = document.querySelector<HTMLElement>('[data-ready-text]');
  return {
    progress(share: number) {
      if (percent) percent.textContent = `${Math.round(share * 100)}%`;
    },
    ready() {
      status?.classList.add('is-ready');
      if (readyText) readyText.textContent = readyText.dataset.text ?? '';
    },
  };
}
