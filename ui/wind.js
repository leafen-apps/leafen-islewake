// One wind for all of the picture: a breath of it goes over from the left every
// few seconds, and what it reaches bends, swings back, and comes to rest.
const EVERY = 5.4;

/** How hard it blows, -1 to 1, on what stands `across` the screen, 0 to 1. */
export function wind(seconds, across = 0) {
  const past = ((seconds - across * 1.3) % EVERY + EVERY) % EVERY;
  return past > 4 ? 0 : Math.min(1, past / .35) * Math.exp(-past * .95) * Math.cos(past * 3.4 - .9) * 1.15;
}

/** Draws a picture whose upper `part` leans by `by`, the higher the further. */
export function swayed(pen, image, wide, high, x, y, w, h, part, by) {
  const strips = 14, crown = high * part;
  pen.drawImage(image, 0, crown, wide, high - crown, x, y + h * part, w, h * (1 - part));
  for (let index = 0; index < strips; index++) {
    const from = crown * index / strips, tall = crown / strips, up = 1 - (index + .5) / strips;
    pen.drawImage(image, 0, from, wide, Math.min(high - from, tall + 1), x + by * up ** 1.5, y + from / high * h, w, (tall + 1) / high * h);
  }
}
