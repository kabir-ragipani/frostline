// Inline icons for markup that is built in JavaScript. The sprite lives in index.html.
export const icon = (name, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
