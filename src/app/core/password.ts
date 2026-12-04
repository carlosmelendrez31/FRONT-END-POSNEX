export const PASSWORD_HINT = 'Mínimo 8 caracteres, con mayúscula, minúscula, número y símbolo.';

const PASSWORD_RULES: [RegExp, string][] = [
  [/^.{8,}$/s, 'llegar a 8 caracteres'], [/[A-Z]/, 'una mayúscula'], [/[a-z]/, 'una minúscula'], [/\d/, 'un número'], [/[^A-Za-z0-9]/, 'un símbolo']
];

/** Las mismas reglas que aplica la API. Devuelve lo que falta, o un texto vacío si la contraseña es válida. */
export function passwordProblem(password: string): string {
  const missing = PASSWORD_RULES.filter(([rule]) => !rule.test(password)).map(([, name]) => name);
  return missing.length ? `A tu contraseña le falta: ${missing.join(', ')}.` : '';
}
