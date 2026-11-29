interface ChangedFile {
  path: string;
  lines: number | null;
  binary: string | null;
}

/** git escala los signos de su gráfico por pantalla. Solo el número previo cuenta líneas. */
export function filesInStat(stat: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  for (const line of stat.split(/\r?\n/)) {
    const separator = line.lastIndexOf(' | ');
    if (separator < 1) continue;
    const path = line.substring(0, separator).trim();
    const entry = line.substring(separator + 3).trim();
    if (!path) continue;
    if (/^Bin \d+ -> \d+ bytes$/.test(entry)) {
      files.push({ path, lines: null, binary: entry.substring(4).replace(' -> ', ' → ') });
      continue;
    }
    const match = /^(\d+)(?:\s+[+-]+)?$/.exec(entry);
    if (match && Number.isSafeInteger(Number(match[1]))) {
      files.push({ path, lines: Number(match[1]), binary: null });
    }
  }
  return files.sort((a, b) => (b.lines ?? -1) - (a.lines ?? -1));
}

export function recordedCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
