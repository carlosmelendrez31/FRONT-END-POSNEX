import qrcode from 'qrcode-generator';

/** Margen blanco que los lectores necesitan alrededor del código. */
const MARGIN = 4;

export interface QrImage { size: number; path: string; }

/** Dibuja el código aquí mismo, sin mandar el texto a ningún servicio. `path` son los cuadros negros de un SVG. */
export function qrImage(text: string): QrImage {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row++)
    for (let column = 0; column < count; column++)
      if (code.isDark(row, column)) path += `M${column + MARGIN} ${row + MARGIN}h1v1h-1z`;
  return { size: count + MARGIN * 2, path };
}
