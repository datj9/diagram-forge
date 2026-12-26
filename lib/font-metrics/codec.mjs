const RADIX = 36;

// "start:width,width*repeat;start:..." with every number in base 36; a run covers consecutive code points.
export function encodeAdvances(advances) {
  const runs = [];
  for (const [codePoint, advance] of [...advances].sort(([first], [second]) => first - second)) {
    const run = runs.at(-1);
    if (run && run.start + run.widths.length === codePoint) run.widths.push(advance);
    else runs.push({ start: codePoint, widths: [advance] });
  }
  return runs.map(({ start, widths }) => `${start.toString(RADIX)}:${encodeWidths(widths)}`).join(';');
}

function encodeWidths(widths) {
  const repeats = [];
  for (const width of widths) {
    if (repeats.at(-1)?.width === width) repeats.at(-1).count += 1;
    else repeats.push({ width, count: 1 });
  }
  return repeats.map(({ width, count }) => width.toString(RADIX) + (count > 1 ? `*${count.toString(RADIX)}` : '')).join(',');
}

export function decodeAdvances(encoded) {
  const advances = new Map();
  for (const run of encoded.split(';')) {
    const [start, widths] = run.split(':');
    let codePoint = parseInt(start, RADIX);
    for (const entry of widths.split(',')) {
      const [width, count = '1'] = entry.split('*');
      for (let repeat = parseInt(count, RADIX); repeat > 0; repeat--) advances.set(codePoint++, parseInt(width, RADIX));
    }
  }
  return advances;
}
