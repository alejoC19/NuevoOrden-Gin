// CUIT/CUIL: 11 dígitos con dígito verificador (módulo 11).
export const soloDigitos = (s: string) => s.replace(/\D/g, "");

export function cuitValido(valor: string): boolean {
  const c = soloDigitos(valor);
  if (c.length !== 11) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, p, i) => acc + p * Number(c[i]), 0);
  let dv = 11 - (suma % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) return false;
  return dv === Number(c[10]);
}
