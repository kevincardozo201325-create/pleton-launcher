# Aleta, la mascota de PLETON

Una sola forma con un mechón que sale de la aleta del logo. La cara cambia; el cuerpo no.

## Construcción
- Lienzo de 64 × 64. Cuerpo: un solo trazado, de x 7 a 58 y de y 5 a 57, inclinado −4° sobre el punto (32, 57).
- Ojos: óvalos de 8 × 13 con centro en (22, 34) y (43, 34). Brillo de radio 1,4 arriba a la derecha.
- Boca: media luna de 13 de ancho desde y 43.

## Color
| Uso | Tema oscuro | Tema claro |
| --- | --- | --- |
| Cuerpo | `#68df56` | `#1e7437` |
| Cara | `#012501` | `#ffffff` |
| Accesorios | `#f2f3f6` | `#46514c` |
| Gota de error | `#8fd0ff` | `#2b7fc4` |

Un solo color: `aleta-mono.svg` usa `currentColor` (en línea) y la cara queda calada.

## Tamaños y espacio
| Tamaño | Archivo |
| --- | --- |
| 48 px o más | `aleta.svg` y `poses/` |
| 24 a 47 px | `small/aleta-32.svg` |
| 16 a 23 px | `small/aleta-16.svg` (sin boca) |

Mínimo 16 px. Las poses con accesorios, desde 48 px. Espacio libre alrededor: un alto de ojo (13/64 del lienzo).

## Poses y pantallas
| Pose | Cuándo | Dónde |
| --- | --- | --- |
| `idle` | En reposo (dos ojos abiertos) | Bienvenida, Ajustes > Acerca de |
| `ready` (guiño) | La instancia está lista | Último paso de la bienvenida |
| `downloading` | Descarga en curso | Descargas, junto al progreso real |
| `success` | Terminó bien | Aviso de instalación completa |
| `error` | Algo falló | `.notice` y errores, junto a qué hacer |
| `empty` | Lista vacía, mira hacia el texto | `EmptyState`, a la derecha del texto |
| `playing` | Juego abierto | `GameDock` (48 px) |
| `surprised` | Hay una versión nueva | Aviso de actualización |
| `sleep` | Descarga en pausa | Descargas |
| `sad` | Sin conexión | Aviso de sin conexión |
| `cool` | Todo al día | Ajustes > Actualizaciones |
| `laugh` | Celebración puntual | Redes y comunidad |
| `thinking` | Sin resultados | Descubrir |
| `thanks` | Agradecimiento | Modal de apoyo (Ko-fi) |
| `focused` | Comprobando o reparando archivos | Detalle de instancia |

## Sí
- Una sola Aleta por pantalla, chica y al lado de un texto.
- El archivo claro en tema claro.
- Animar solo estados reales, con `aleta.css`.

## No
- No ponerla junto al botón Jugar: compite con la acción principal.
- No usar el guiño como base.
- No agregar partes de animal, cachetes, contornos, degradados ni brillos.
- No estirarla, espejarla ni cambiarle la inclinación (salvo la animación).
- No reemplaza al logo. En la pantalla de arranque va el logo: `DESIGN.md` no admite imágenes ahí.
