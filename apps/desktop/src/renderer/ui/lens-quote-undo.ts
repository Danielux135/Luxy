/** solo se retira el bloque si el prefijo que lo identifica sigue intacto al deshacer */
export function undoLensQuote(current: string, before: string, after: string): string | null {
  if (after.length <= before.length || !after.startsWith(before) || !current.startsWith(after)) return null;
  return before + current.substring(after.length);
}
