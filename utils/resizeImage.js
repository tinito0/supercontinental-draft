// Achica una imagen en el navegador antes de subirla (escudos de equipos). Los escudos llegaban de hasta
// 12.756 × 12.756 px y 1,2 MB, y se muestran a 20–76 px: en el celular eso era descarga y memoria de sobra.
// Si el navegador no puede decodificarla o no sale más chica, devuelve el archivo original sin cambios.
export const MAX_LOGO_SIZE = 512;

/** Dimensiones finales manteniendo la proporción, sin agrandar nunca. */
export function fitWithin(width, height, max = MAX_LOGO_SIZE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function resizeImageFile(file, { max = MAX_LOGO_SIZE, quality = 0.9 } = {}) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    // Primero se lee el tamaño real y después se decodifica ya achicada: un PNG/WebP gigante decodificado
    // entero puede ocupar cientos de MB en un celular.
    const probe = await createImageBitmap(file);
    const { width, height } = fitWithin(probe.width, probe.height, max);
    probe.close?.();
    const bitmap = await createImageBitmap(file, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close?.();
    // Safari (iPhone) no sabe codificar WEBP y devuelve PNG: antes eso dejaba el original entero (un escudo HD de
    // 4096 px y más de 2 MB se rechazaba). Ahora se sube el PNG achicado, que conserva la transparencia.
    let blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
    if (blob?.type !== 'image/webp') blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob || blob.size >= file.size) return file;
    const ext = blob.type === 'image/webp' ? 'webp' : 'png';
    const name = `${file.name.replace(/\.[^.]+$/, '')}.${ext}`;
    return new File([blob], name, { type: blob.type });
  } catch {
    return file;
  }
}
