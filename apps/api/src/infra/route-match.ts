/** Grupo de captura de uma rota ja casada; um grupo ausente indica rota mal escrita. */
export function matchGroup(match: RegExpMatchArray, index: number): string {
  const value = match[index];
  if (value === undefined) {
    throw new Error(`Grupo ${index} ausente na rota casada.`);
  }
  return value;
}
