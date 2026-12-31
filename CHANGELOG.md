# Changelog

## 1.2.11 - 2026-12-30

- Nueva pantalla de carga: un mundo se genera desde el centro con el avance real, dibuja el logo y se abre en bloques sobre Inicio. Un clic o una tecla la salta.

## 1.2.10 - 2026-12-29

- El fondo ya no se pone blanco cuando Windows reinicia la placa de video.

## 1.2.9 - 2026-12-29

- Lo que la instancia ya tiene (mods, texturas, shaders y datapacks) aparece como «Instalado» y no se puede instalar otra vez. Tampoco se duplican las dependencias.

## 1.2.8 - 2026-12-29

- La memoria de cada instancia se asigna sola según el equipo, la versión y los mods. En «Editar instancia» puedes fijar un valor.

## 1.2.7 - 2026-12-29

- Aleta ya no se queda con ojos de más después de pasarle el ratón por encima.

## 1.2.6 - 2026-12-29

- Los botones de eliminar, incluida la barra de «mantener para borrar», y los errores vuelven a estar en rojo en los dos temas.

## 1.2.5 - 2026-12-29

- Las imágenes de las instancias y del juego vuelven a sus colores originales. La interfaz, el logo y Aleta siguen en blanco y negro.

## 1.2.4 - 2026-12-29

- Blanco y negro: el tema oscuro es blanco sobre negro y el claro es el inverso. Cambian también el logo, el icono de la app, Aleta y los mundos dibujados.

## 1.2.3 - 2026-12-29

- Nuevo aspecto con los mismos colores: paneles de cristal, datos ordenados en Inicio y barra lateral flotante de iconos.
- Barra de juego abajo para elegir la instancia y jugar desde casi cualquier pantalla; muestra el juego abierto y la descarga en curso.
- Aleta tiene sitios fijos y ya no se arrastra. Sigue el ratón con los ojos y responde al pasar por encima y al pulsarla.

## 1.2.2 - 2026-12-28

- Mascota opcional: se activa en Ajustes → Apariencia. Reacciona a las descargas y al juego, y puedes arrastrarla a donde quieras.

## 1.2.1 - 2026-12-28

- Vuelve el fondo animado.
- Los mensajes y errores salen en el idioma elegido (español o inglés).
- Las incompatibilidades entre mods tienen en cuenta las versiones afectadas, así que ya no aparecen avisos falsos.

## 1.2.0 - 2026-12-28

- Compartir tu instancia a un amigo (en Instancias): un botón copia el mensaje (versión, loader, mods, texturas y shaders). Quien la copia y pulsa Ctrl+V en PLETON ve qué incluye y la instala.
- Cuando Minecraft se cierra solo, PLETON dice por qué (memoria, mod que falta, Java, gráficos, mods repetidos o incompatibles) y ofrece arreglarlo.
- «Más FPS» instala Sodium, Lithium, FerriteCore, Entity Culling e ImmediatelyFast en instancias Fabric, Quilt y NeoForge.
- Inicio muestra tus instancias a un lado; Instancias es una lista con todas las acciones a la vista; la barra lateral tiene los nombres siempre visibles.
- El primer arranque pasa de cinco pasos a dos, con acceso a usar un código o importar desde otro launcher.

## 0.17.0 - 2026-12-23

- Los packs de Bedrock se leen y se instalan en la carpeta que usan las versiones 1.21.120 y posteriores. Antes iban a la carpeta antigua, que el juego ya no lee.
- La lista de mundos de Bedrock incluye los de todos los jugadores del equipo.
- Al importar un mundo en esas versiones, el launcher se lo pasa a Minecraft, que lo guarda en el jugador con la sesión iniciada.

## 0.16.0 - 2026-12-22

- Corrige el inicio de Minecraft Bedrock, que abría la carpeta Documentos con las versiones 1.21.120 y posteriores. El launcher lee ahora de Windows el identificador del juego instalado.
- Jugar a Bedrock pide una cuenta de Microsoft: si no hay ninguna, avisa y abre la ventana de cuentas.

## 0.15.0 - 2026-12-22

- Cambia `extract-zip`, que tiene una vulnerabilidad alta sin corregir, por un extractor propio en `src/main/util/archive.ts`. Rechaza los ZIP con enlaces simbólicos, rutas que salen de la carpeta de destino o tamaños falsos.
- Elimina `@xmcl/installer`, que no se usaba y arrastraba nueve avisos de `npm audit`.
- Fija versiones corregidas de dependencias indirectas con `overrides`: `minimatch`, `plist`, `semver`, `tar` y `uuid`.
- Añade `npm test`, con pruebas del extractor frente a archivos maliciosos.

## 0.14.0 - 2026-12-22

- Añade `docs/IA-SLOP.md`, la guía de diseño contra la IA Slop, y la aplica a toda la interfaz.
- Renueva el estilo: superficies neutras, esquinas redondeadas, DM Sans como tipografía predeterminada y un panel de contenido elevado sobre el marco. Cada tema conserva su acento.
- Cada instancia tiene un mundo de bloques propio en tres dimensiones, generado a partir de su identificador, con seis biomas. Se dibuja una vez y se guarda.
- Añade el fondo animado «Dithering Bugs» detrás de las páginas, en tonos oscuros del tema elegido y con movimiento muy lento. Se detiene con la ventana oculta, con el juego abierto o al desactivar las animaciones.
- Los textos y controles van sobre superficies sólidas para leerse bien encima del fondo.
- La barra lateral se abre al pasar el ratón o al llegar con el teclado, muestra los nombres y se puede dejar fija.
- Instancias, resultados, noticias y carpetas se acercan un poco al pasar el ratón.
- Todas las eliminaciones usan un botón que hay que mantener pulsado dos segundos; si se suelta antes, no pasa nada.
- Los botones de instalar muestran el progreso real de la descarga y permiten cancelarla cuando es posible.
- La barra de título muestra en qué sección estás, la cuenta y un acceso al repositorio en GitHub.
- Inicio reúne la instancia, sus datos y el botón Jugar sobre su mundo, con las noticias debajo.
- Instancias pasa a una cuadrícula de portadas con búsqueda, orden y una ficha con las acciones de la elegida; importar un modpack está ahora dentro de Importar.
- Descubrir muestra los resultados en filas, con descargas, fecha y los botones Ver e Instalar.
- El onboarding muestra los cinco pasos por su nombre en lugar de una lista de funciones.
- Elimina botones magnéticos, órbitas, desenfoques, etiquetas en mayúsculas e iconos decorativos.
- El acento del tema se aplica también en Inicio y en la barra lateral.
- Corrige el tiempo jugado de Inicio, que sumaba todas las instancias, y varios textos en español.
- Corrige `npm ci`, que fallaba por un conflicto entre `overrides` y `@xmcl/unzip`.

## 0.11.0 - 2026-12-22

- Invierte la jerarquía de superficies de Home y el shell: el marco exterior (barra de título y barra lateral) usa el tono más oscuro, el área de contenido un tono intermedio y los paneles y tarjetas interiores el tono más claro.

## 0.10.0 - 2026-12-22

- Rediseña la pantalla Home con un estilo de escritorio más sobrio: hero compacto en una sola franja, metadatos del perfil en una línea y sin escena voxel.
- Unifica la barra lateral con el acento verde de Home, estado activo sutil con barra de acento y acceso rápido solo cuando hay dos o más instancias.
- Limpia las secciones de noticias y modpacks: noticias sin tarjetas con borde y columnas exactas, y modpacks de igual altura, descripción de dos líneas y fuente indicada una sola vez.

## 0.9.0 - 2026-12-22

- Deja el fondo de la aplicación en un color plano, sin el patrón de cuadrados.
- Escala la interfaz automáticamente en monitores grandes y ultrawide para mejorar el tamaño de textos, controles y márgenes.

## 0.8.0 - 2026-12-22

- Rediseña los iconos de la barra lateral con trazos redondeados y un acabado duotono suave, manteniendo el significado de cada sección.
- Ajusta ligeramente el tamaño y la presencia de los iconos de navegación.

## 0.7.0 - 2026-12-21

- Ajusta el tema Aurora a una paleta verde inspirada en el logo de PLETON.
- Fija el icono del tema al crear la ventana y actualiza todos los accesos directos para que la barra de tareas de Windows muestre el logo correcto.

## 0.6.0 - 2026-12-21

- Rediseña el logo de PLETON con las variantes de color ligadas al tema activo y actualiza los iconos de la aplicación y los accesos directos.

## 0.1.0 - 2026-12-11

- Aumenta la visibilidad del patrón de puntos del fondo sin hacer transparentes los paneles ni las tarjetas.
- Unifica el patrón de fondo del onboarding con el resto de la aplicación.
- Corrige el diseño de la fila del planificador de encantamientos: nombre flexible, selector de nivel de 84 px y botón de eliminar de 30 px.
- Mantiene la interfaz y los datos del launcher sin cambios funcionales.
