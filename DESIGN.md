# PLETON — guía de diseño

Este archivo explica cómo se ve y cómo se comporta la interfaz de PLETON. Léelo antes de tocar cualquier pantalla, componente o texto. Si una regla de aquí choca con una idea nueva, cambia la regla en este archivo en el mismo commit y explica el motivo.

Complementos:

- `AGENTS.md`: versión, compilación y actualización de la app de escritorio.
- `docs/IA-SLOP.md`: qué es el slop, catálogo de señales y lista de control. Esta guía resume sus decisiones; la lista de control completa está allí.
- `DESIGN-REVIEW.md`: última revisión visual conocida.

## 1. Qué es PLETON

Un launcher de Minecraft para escritorio (Electron, React, TypeScript) con Java y Bedrock. Se abre para jugar. El jugador quiere entrar, ver que su instancia está lista y pulsar Jugar en menos de tres segundos.

Identidad: un launcher de bloques, no una plantilla web. El color lo ponen el mundo de la instancia, el verde de la marca y el contenido de Minecraft. Los grises son casi neutros y el acento es uno solo.

Referencia de composición: Lunar Client (distribución, densidad, jerarquía). No se copian su logo, ilustraciones ni textos.

Acabado de la 1.2.3, pedido por el dueño sin cambiar los colores: cristal (paneles translúcidos y desenfocados con borde fino), orden de panel de trabajo (datos alineados en tarjetas sobrias) y un tono premium (un brillo de 1 px en el borde superior y sombra solo en las piezas flotantes). De sus referencias se toman el estilo y la distribución, nunca colores, nombres, logos, ilustraciones ni mascotas.

## 2. Principios

1. **Todo responde a una pregunta del jugador:** ¿qué juego?, ¿está listo?, ¿cuánto falta? Lo demás sobra.
2. **Lo normal calla, lo excepcional habla.** Una insignia aparece solo si requiere atención.
3. **Un acento, una acción.** El acento (verde) es para la acción principal, lo activo y el foco. Nada más compite con él.
4. **La estructura informa.** Filas, líneas y espacio agrupan; la tarjeta se usa solo para objetos comparables.
5. **Pocos valores, repetidos.** Tamaños, radios, espacios y colores salen de tokens de `global.css`. No inventes valores sueltos.
6. **La identidad sale del tema.** Bloques, biomas y mundos, no brillos ni degradados decorativos.
7. **La audacia va en un solo sitio.** El mundo de la instancia es el detalle memorable; el resto queda en silencio.
8. **El movimiento contesta:** responde a la persona o muestra progreso real. Nada se anima solo al entrar.
9. **Las palabras son interfaz.** Mismo nombre para la misma cosa en todo el recorrido. El error dice cómo seguir.
10. **La accesibilidad no se negocia.** Contraste mínimo 4,5:1 en texto normal, foco visible, teclado, movimiento reducido.
11. **Prueba del logo:** tapa el logo y el nombre. Si la pantalla sirve igual para otro launcher, falta una decisión propia.

## 3. Tokens

Todo está en `src/renderer/src/styles/global.css`. Usa `var(--token)`, nunca el valor literal.

### Color (modo oscuro, por defecto)

| Token | Valor | Uso |
| --- | --- | --- |
| `--bg` | `#0d0e11` | Fondo de la ventana y de la pantalla de arranque |
| `--bg-soft` | `#16171b` | Superficie de la página (`--surface-2`) |
| `--panel` | `#1f2025` | Paneles y tarjetas (`--surface-3`) |
| `--panel-2` | `#282a2f` | Fila o control en reposo dentro de un panel, ítem activo |
| `--panel-3` | `#33353b` | Hover de un control, riel de pestañas |
| `--border` / `--border-strong` | blanco 7 % / 13 % | Líneas divisorias y bordes de campo |
| `--text` | `#f2f3f6` | Texto principal |
| `--muted` | `#b5b7be` | Texto secundario |
| `--faint` | `#9598a0` | Metadatos y pistas (mínimo 5:1 sobre panel) |
| `--accent` | `#68df56` | Verde PLETON: acción principal, activo, enlace, foco |
| `--accent-contrast` | `#062008` | Texto sobre el acento |
| `--accent-soft` | verde 14 % | Fondo suave de acento |
| `--danger` / `--danger-ink` | `#ff6b6b` / `#ff9292` | Error y acciones destructivas |
| `--success` | `#63e6a5` | Éxito y juego en marcha |
| `--warning` | `#ffc46b` | Avisos (solo si algo requiere atención) |
| `--badge-java-ink` / `--badge-bedrock-ink` | `#ffb27a` / `#8fd0ff` | Edición Java / Bedrock |

### Color (modo claro, `:root:not(.dark)`)

Mismo orden y mismo significado: `--bg` `#f2f4f2`, `--bg-soft` `#fafbfa`, `--panel` `#ffffff`, `--panel-2` `#edf0ee`, `--panel-3` `#dfe4e1`, `--text` `#141a17`, `--muted` `#46514c`, `--faint` `#5c6862`, `--accent` `#1e7437`, `--accent-2` `#369452`, `--accent-contrast` `#ffffff`, `--danger` `#c0392b`, `--success` `#16794f`, `--warning` `#a05a06`.

`--glass`, `--glass-line`, `--glass-shine` y `--glass-blur` hacen el cristal a partir de `--panel`.

El acento claro es más oscuro a propósito: el verde de marca sobre blanco no llega a 4,5:1.

### Marca

`--logo-bg-*`, `--logo-aro-*`, `--logo-cupula-*`, `--logo-aleta-*` son los degradados del logo (`PletonMark`). Se pintan desde tokens para que el logo cambie de tono con el tema.

### Espacio, radios y tamaños

- Espacio: `--space-1` 4, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 24, `--space-6` 32 px.
- Radios: `--radius-small` 8, `--radius-control` 12, `--radius-field` 14, `--radius-panel` 18, `--radius-large` 22 px. Crece con el tamaño de la pieza. Excepciones con motivo: botón Jugar (20), pastillas de mantener pulsado y descarga (21-22), interruptor (12), insignias (12). No uses `border-radius: 50%` salvo para puntos y el pulgar del interruptor.
- Texto: `--font-size-xs` 12, `sm` 14, `md` 16, `lg` 20, `xl` 28 px. Mínimo 12 px. No agregues 9,5 / 10,5 / 11,5 / 12,5 px.
- Profundidad: marco oscuro (ventana), contenido elevado (`bg-soft`), tarjetas más claras (`panel`). Se separa con tono, no con bordes. La sombra solo aparece en lo que flota: menú desplegable, popover, barra lateral abierta, modal, botón Jugar sobre el mundo.
- Altura de barra de título: `--titlebar-h` 54 px.
- Ventana: 1440×900 por defecto, mínimo 1100×700.

### Tipografía

- Una sola familia por defecto: **DM Sans** (`--font-body` y `--font-display`). Letras redondas y abiertas, legibles a 13-14 px.
- Títulos de sección y botones: peso 600. Título de página (`--font-size-xl`): 650. Texto de cuerpo: 400.
- Cifras que cambian (porcentajes, tiempos, tamaños): `font-variant-numeric: tabular-nums`.
- La monoespaciada solo se usa en rutas, código, registros y la tecla del código de dispositivo. No se usa para "dar aire técnico".
- El jugador puede elegir otra tipografía en Ajustes (`data-font` en `<html>`): `inter`, `segoe`, `mono`, `space-grotesk`, `manrope`, `outfit`, `jetbrains-mono`, `roboto-slab`, `custom` (importada por el jugador). Ninguna pantalla se rompe con ellas: no fijes una familia concreta fuera de los tokens.

## 4. Estructura de la app

```
#root
└─ .app (fondo animado detrás de toda la ventana)
   ├─ TitleBar (54 px, transparente)
   └─ .app-body
      ├─ Sidebar (.rail flotante, 64 px, iconos)
      └─ .app-column
         ├─ .main-stage → .main-scroll → .page
         └─ PlayBar (instancia, estado, Jugar o Detener)
```

- **Barra lateral:** flotante, solo iconos. El nombre sale al pasar el ratón o al llegar con el teclado, y está en `aria-label`.
- **Barra de juego:** en todas las pantallas menos Instancias y detalle de instancia, que ya tienen su Jugar; ahí aparece solo con el juego abierto. Es el único Jugar de Inicio.
- **Fondo y cristal:** el fondo animado ocupa la ventana. Ningún texto se apoya directamente en él. El desenfoque va en `::before` (`glass.css`) para no romper los menús `position: fixed`.
- **Inicio:** el mundo con el nombre de la instancia y Aleta, las tarjetas de datos (cada una abre la instancia o su memoria), las acciones y, al lado, la lista de instancias.
- **Instancias:** lista de filas, con todas las acciones en la fila.
- **Primer arranque:** dos pasos (cuenta e instancia).

## 5. Componentes

### Botones (`.btn`)

- Alturas: `btn-sm` 32, normal 42, `btn-lg` 48, `btn-xl` 56. Icono: `btn-icon` 34, `btn-sm` 30. Ancho completo: `btn-block`.
- Variantes: `btn-primary` (único relleno en acento en su zona), `btn-secondary` (`--panel-2`), `btn-ghost` (sin fondo, solo texto y hover), `btn-glass` (sobre imagen), `btn-danger` (fondo suave rojo, texto rojo; nunca relleno rojo).
- Al pulsar: `scale(0.97)`. Deshabilitado: opacidad 0.45.
- El texto dice qué pasa al pulsarlo ("Jugar", "Instalar", "Reintentar"). No uses flechas decorativas; `ChevronRight` solo indica dirección real.

### Botones especiales

- **`HoldButton`** (`components/HoldButton.tsx`): para eliminar o cualquier acción irreversible. Hay que mantener pulsado 2 s; el relleno avanza con `clip-path`; si se suelta antes, retrocede y el botón vibra más cuanto más cerca estaba. Tamaño `icon` empieza redondo y se abre al pasar el ratón sin mover a sus vecinos. Usa la papelera solo para eliminar.
- **`DownloadButton`** (`components/DownloadButton.tsx`): se llena con el porcentaje real que informa el gestor de descargas. Si el tamaño no se conoce, muestra movimiento sin número. Al terminar mantiene "Listo" 1,8 s.
- **`GithubButton`**: enlace al repositorio. Una onda clara sube desde abajo y el texto cambia de color al pasar el ratón.

### Campos

- `.input`, `.select`, `.textarea`: altura 44, radio `--radius-control`, fondo `--field` (blanco 6,5 % en oscuro), sin borde en reposo; borde y halo de acento al enfocar. Versión chica: `input-sm` / `select-sm` 34 px.
- Desplegables: `Select` propio (`.custom-select`, `select.css`), no el `<select>` del sistema. Menú flotante con borde, radio 12, sombra y aparición de 0,12 s.
- Interruptor (`.switch`, 42×24, verde cuando está encendido), casilla (`.checkbox`, 18×18, marca de acento), rango (`.range`, `accent-color`).
- Etiqueta (`.label`) arriba del campo: 12 px, peso 600, `--muted`. Pista (`.hint`): 12 px, `--faint`. Error (`.error-text`): 12 px, `--danger-ink`.

### Superficies y listas

- `.panel`: sin borde, radio 22, fondo `--panel`, padding 20. Es el contenedor de una sección; nunca pongas un panel dentro de otro panel.
- Filas (`.content-row`, `.mod-row`, `.version-item`): objetos comparables en filas con línea divisoria y hover `--panel-2`; no tarjetas repetidas con sombra.
- Tarjetas (`.content-card`, `.instance-card`): solo para portada o mundo + pie; hover con acercamiento leve (máx. 2 % la tarjeta, 5-6 % la imagen).
- `.badge` (24 px, pastilla) y `.tag` (24 px, radio 8). Los hechos (versión, loader, tamaño) son texto o `.tag`, no insignias de color. La insignia queda para estados que piden reacción. No existe la insignia permanente de "todo bien".
- `.dot` (6×6): punto de estado. No late.

### Avisos, modales y notificaciones

- `.notice` (con variantes `danger`, `warning`): bloque dentro de la página para un problema que afecta a esa zona. Dice qué pasa y cómo seguir.
- `Modal` / `DialogLayer`: fondo oscurecido sin desenfoque (`rgba(0,0,0,.62)`), panel centrado que flota, cierre con Escape, foco atrapado.
- `Toasts`: aviso breve después de una acción (error, éxito, información). Título corto y, si hace falta, un mensaje con el siguiente paso.
- `EmptyState`: texto a la izquierda con la acción siguiente. Nada de cajas punteadas con icono gigante.
- `UpdateAlert` y `GameDock` están fuera del flujo: el dock aparece abajo mientras el juego corre.
- Cargas: `ContentSkeleton` y esqueletos con la misma forma que el contenido que reemplazan; pulso de 1,8 s que se apaga con «Animaciones» o movimiento reducido. El mundo de cada instancia muestra su lugar (`--panel-2`) hasta que la imagen está lista.

### Pestañas y filtros

- `SlidingTabs` con una pastilla que se desliza (0,22 s ease-out) detrás de la pestaña activa. En el detalle de instancia la pastilla usa `--panel-3`.
- Los filtros usan la misma pastilla (`news-filter-pill`). La pestaña o filtro activo no usa relleno de acento, para no competir con Jugar.

### Mascota (`Mascot`)

Aleta es opcional (Ajustes → Apariencia → Mascota). No se mueve de su sitio: sobre el mundo en Inicio (`stage`), en el centro de los estados vacíos (`empty`), en la barra de filtros de Instancias y la cabecera de la instancia (`header`) y, en el resto, pequeña en la barra de juego (`bar`). Solo se ve una: la de la página oculta la de la barra. Sigue el ratón con los ojos, guiña al pasar por encima, se ríe al pulsarla y, con cuatro pulsaciones seguidas, pone corazones. Su cara responde a estados reales (juego, descargas, errores, sin conexión, actualización). Con «Animaciones» apagado no sigue el ratón. Sí lo sigue con las animaciones de Windows apagadas, porque solo responde al puntero de la persona. Construcción y expresiones en `branding/mascot/MASCOT.md`.

## 6. Pantallas

- **Inicio:** el mundo de la instancia seleccionada llena un bloque alto (`min-height: clamp(360px, 52vh, 560px)`, radio 22) con el botón **Jugar** grande en el centro (acento, 252 px mínimo, texto 26 px) y, abajo, nombre de la instancia y sus datos sobre un degradado oscuro que asegura la lectura del texto blanco. Debajo, noticias de Minecraft (desplegable) y packs destacados. La imagen del héroe cambia según la hora del día (mañana 6-12, tarde 12-18, atardecer 18-21, noche 21-6), mediante `worldTimeForHour` en `lib/world.ts` y cuatro imágenes fijas en `assets/world/` (`sunrise`, `day`, `sunset`, `night`) elegidas con `worldImageForTime` en `lib/worldImages.ts`; se recalcula cada 60 s. Solo Inicio usa hora; las portadas de tarjetas y el detalle no.
- **Mundos de instancia (`InstanceWorld` / `lib/world.ts`):** escena de bloques en tres dimensiones generada a partir del identificador de la instancia. La misma instancia siempre produce el mismo mundo. Se dibuja una vez y se guarda por `vista:hora:id` en IndexedDB (`worlds-v2`). Es el gesto propio del launcher.
- **Descubrir:** filas a todo el ancho; contenido a la izquierda, descargas, fecha y acciones a la derecha. "Modrinth" se indica una vez al pie de los resultados, no en cada tarjeta.
- **Proyecto:** la descripción es la página (sin panel); solo la lista de versiones va en panel. `project-layout` es grilla `minmax(0,1fr) 380px`.
- **Instancias:** portadas a la izquierda y ficha de la elegida a la derecha. Las acciones aparecen una sola vez, en la ficha. Cada tarjeta muestra portada propia y un aviso solo si falta preparar la instancia.
- **Detalle de instancia:** mundo de la instancia, nombre y tres datos. Acciones en la cabecera del héroe. Pestañas deslizantes para contenido, biblioteca, mundo y registro. El título de la página no se repite.
- **Skins:** editor a la izquierda (380 px, fijo al hacer scroll en ventanas altas) con vista 3D o plana; catálogo y edición de partes a la derecha. Elegir una skin del catálogo en la pestaña de partes lleva al editor; el cuerpo se previsualiza en vivo al elegir partes y "Añadir partes" las aplica directamente.
- **Descargas:** una fila por descarga con progreso real (`DownloadButton`), pausa, reanudar, cancelar y reintentar.
- **Ajustes:** un panel por sección y filas dentro; navegación lateral con `.settings-nav`. Incluye apariencia (tema claro/oscuro, tipografía, animaciones), cuenta, Java, Bedrock, carpeta de datos y actualizaciones.
- **Encantamientos:** planificador en dos columnas: entrada y lista a la izquierda; plan, pasos numerados y coste total a la derecha. Los números solo se usan porque hay una secuencia real de pasos.
- **Bienvenida (`OnboardingPage`):** cinco pasos por su nombre (idioma, ediciones, cuenta, perfil, listo), con el logo arriba. Sin listas de ventajas ni etiquetas "PASO 1 DE 5" en mayúsculas decorativas; el indicador de paso es una lista ordenada real.

### Pantalla de arranque

Lo que se ve mientras PLETON inicia (`BootScreen` en `App.tsx`):

- Fondo `--bg` y la barra de título arriba.
- En el centro: el logo de PLETON (`PletonMark` de 72 px), la etapa real en curso (`app.bootStages.*`) y una barra que avanza cuando termina cada etapa. No hay porcentajes ni barra indeterminada ni imágenes.
- Etapas reales, en `store/app.ts`: ajustes y cuentas (`boot.core`), instancias (`profiles.list`), y en paralelo Java, Bedrock y proveedores. Cada etapa opcional tiene tiempo límite (8 s Java y Bedrock, 5 s proveedores).
- Si una etapa opcional falla o se cuelga: la escena queda quieta, un mensaje breve dice qué falló y aparecen "Reintentar" (relleno de acento) y "Continuar sin conexión". Si falla una etapa necesaria (ajustes o instancias), solo se ofrece "Reintentar".
- La pantalla se cierra apenas el arranque termina. Inicio entra con un fundido de 0,22 s (`app-ready`).
- Movimiento: solo avanza la barra cuando termina una etapa. Con «Animaciones» apagado o movimiento reducido, Inicio no se funde al entrar.
- El tema (`pleton.theme` y `pleton.animations` en `localStorage`) se aplica antes del primer pintado con `public/theme-boot.js`, que es un archivo externo porque la CSP empaquetada no permite scripts en línea. El fondo de la ventana también sigue el tema (`#0d0e11` oscuro, `#f2f4f2` claro), igual que `--bg`.

## 7. Temas

- Dos temas: `dark` (por defecto) y `light`. Se controlan con la clase `dark` en `<html>` y el ajuste `settings.theme`. No hay tema "sistema" ni selector de acentos: el acento es el verde de PLETON.
- El cambio se hace desde la barra de título (`ThemeToggle`) y desde Ajustes. Al cambiarlo se guarda en `localStorage` para el próximo arranque.
- Todos los colores nuevos deben funcionar en los dos temas. Comprueba contraste (mín. 4,5:1) en ambos; en claro, los textos tenues son `--muted` / `--faint` (ya calculados), no inventes grises.
- `--logo-*` también cambia con el tema; el logo nunca lleva color fijo.

## 8. Movimiento

- Se apaga con «Animaciones» en Ajustes (`<html data-animations="off">`) y con `prefers-reduced-motion: reduce`. Ambos casos ya tienen reglas globales en `global.css`; cualquier animación nueva debe respetarlas.
- Duración y curva: 0,15 s para color/fondo, 0,22-0,28 s con `--ease-out` para deslizamientos y aperturas, 0,35-0,65 s solo en los gestos propios (onda de GitHub, botón de descarga).
- Se permite: el balanceo de la mascota mientras descarga y sus reacciones de una sola vez, acercamiento leve al pasar el ratón, llenado real de progreso, pastillas que se deslizan al cambiar de pestaña, esqueletos mientras carga y el fondo animado.
- No se permite: animación de entrada en cada pantalla, tarjetas que se levantan con sombra, puntos que laten, órbitas, botones magnéticos, halos, brillos decorativos, desplazamientos al hacer scroll.
- Texto que cambia de estado (HoldButton, DownloadButton): las palabras se apilan en la misma celda y hacen fundido con desenfoque corto; nunca saltan de ancho ni mueven a los vecinos.

## 9. Voz y textos

- Español e inglés, ambos en `src/renderer/src/lib/i18n.ts`. Toda cadena visible pasa por `t('clave')`; nunca escribas texto fijo en un componente.
- Español con tuteo ("Puedes", "Elige", "Vuelve a intentarlo"), no voseo ni usted. Inglés equivalente directo.
- Los dos idiomas dicen lo mismo. Si cambias una cadena en español, cambia la inglesa en el mismo commit.
- Botones: verbo de la acción. Errores: qué pasó y qué hacer después. Nada de instrucciones internas ni detalles de implementación a la vista.
- Prohibido en la interfaz: etiquetas en mayúsculas decorativas, eslóganes ("Potencia", "Sin esfuerzo"), datos unidos con puntos medios (A · B · C), flechas de adorno, iconos de destellos, subtítulos que repiten el título.
- Los nombres de funciones y clases de Minecraft se escriben como en el juego (Fabric, NeoForge, Forge, Modrinth, CurseForge).

## 10. Accesibilidad

- Foco visible: `outline: 2px solid color-mix(in srgb, var(--accent) 65%, transparent)` con 2 px de separación. Siempre con `:focus-visible`.
- Todo control se usa con teclado (Enter/Espacio en botones; flechas/Escape en menús y modales). Los controles de mantener pulsado también responden a Enter y Espacio.
- Iconos decorativos: `aria-hidden="true"` o vacíos; botones solo con icono: `aria-label`. Los estados usan `role="progressbar"`, `aria-pressed`, `aria-current`, `aria-expanded` según corresponda.
- Texto normal con contraste ≥ 4,5:1; el texto sobre el acento usa `--accent-contrast`.
- Respeta los textos largos: `min-width: 0`, `overflow: hidden; text-overflow: ellipsis` en filas y `overflow-wrap: anywhere` en títulos.

## 11. Mapa de archivos

| Quiero cambiar… | Archivo |
| --- | --- |
| Tokens, estilos base, botones, campos, fondos, layout | `src/renderer/src/styles/global.css` |
| Ajustes finos de superficies y reacciones | `src/renderer/src/styles/launcher-polish.css` |
| Desplegable propio | `src/renderer/src/styles/select.css` |
| Utilidades Tailwind y tokens shadcn | `src/renderer/src/styles/tailwind.css` |
| Barra de título, barra lateral, fondo | `components/TitleBar.tsx`, `Sidebar.tsx`, `AppBackground.tsx`, `LauncherIcon.tsx` |
| Logo | `components/PletonMark.tsx`, `src/shared/pleton-mark.json` |
| Mundos de instancia | `components/InstanceArt.tsx`, `lib/world.ts` |
| Héroes de Inicio y detalle | `pages/HomePage.tsx`, `components/InstanceArt.tsx` |
| Botones especiales | `components/HoldButton.tsx`, `DownloadButton.tsx`, `GithubButton.tsx` |
| Textos | `lib/i18n.ts` |
| Pantallas | `pages/*.tsx` |
| Arranque y estructura de la app | `src/renderer/src/App.tsx`, `store/app.ts` |
| Tema antes del primer pintado | `src/renderer/public/theme-boot.js` |

Los componentes de `components/ui/` (`dithering-bugs.tsx`, `theme-toggle.tsx`, `alert-version-update.tsx`, `button.tsx`) vienen de shadcn/21st.dev con licencia propia y adaptados a PLETON; anota la fuente y la licencia si los modificas.

## 12. Cómo lo pide una IA

Mal: «Haz una interfaz moderna y premium para esta pantalla».

Bien:

```text
Pantalla: lista de instancias de PLETON (launcher de Minecraft, escritorio).
Propósito: encontrar una instancia y abrirla en menos de tres segundos.
Datos por fila: portada, nombre, cargador y versión, última vez jugada.
Estado: visible solo si faltan archivos.
Forma: filas con línea divisoria, sin tarjetas. Radios de 12 y 18 px.
Color y tipografía: tokens de global.css. Acento solo para la acción principal.
Movimiento: ninguno al entrar; solo hover y progreso real.
Antes de terminar: enumera cada elemento y di qué pregunta responde.
```

## 13. Lista de control antes de terminar

- [ ] Puedo decir en una frase para qué sirve la pantalla.
- [ ] Hay una sola acción rellena de acento en su zona.
- [ ] Cada elemento responde a una pregunta del jugador.
- [ ] Cada cifra calcula lo que dice su etiqueta y no hay datos inventados.
- [ ] Uso solo tokens; no hay valores de color, radio o tamaño sueltos.
- [ ] No hay paneles dentro de paneles ni tarjetas de tarjetas.
- [ ] No hay etiquetas en mayúsculas, puntos medios, flechas ni destellos de adorno.
- [ ] Funciona en modo oscuro y claro, con contraste suficiente.
- [ ] El texto sobre el fondo animado lleva superficie (`--surface-*`).
- [ ] Nada se anima solo al entrar; se respetan «Animaciones» y el movimiento reducido.
- [ ] Los textos están en los dos idiomas, con tuteo, y los errores dicen qué hacer después.
- [ ] Probé nombre largo, lista vacía, carga y error, con ventana en 1100×700 y en 1920 px.
- [ ] Recorrido completo con teclado y foco visible.
- [ ] La app compila, la versión sube y la app instalada muestra la misma versión (`AGENTS.md`).
