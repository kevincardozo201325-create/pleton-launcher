# IA Slop: qué es, cómo se reconoce y cómo se elimina

Guía de diseño de PLETON. La primera parte explica el problema, la segunda da reglas para interfaces, la tercera recoge lo que se encontró y se cambió en este launcher. La lista de control del final sirve para revisar cualquier cambio.

## 1. Qué es

Merriam-Webster eligió *slop* como palabra del año 2025 y la define como contenido digital de baja calidad, producido normalmente en cantidad mediante inteligencia artificial [1]. Antes significó barro blando, luego restos de comida y, por extensión, algo de poco valor.

En interfaces, IA Slop es una pantalla que parece terminada y no contiene decisiones. Cada elemento es razonable por separado, pero el conjunto serviría igual para un banco, una app de recetas o un launcher.

Dos aclaraciones:

- **Usar IA no convierte algo en slop.** Lo es aceptar el primer resultado sin decidir nada. Una persona con una plantilla produce lo mismo.
- **Ningún patrón está prohibido.** Un degradado, una tarjeta o una etiqueta en mayúsculas pueden ser la elección correcta. El fallo está en que aparezcan sin un motivo que se pueda decir en voz alta.

## 2. Por qué ocurre

**Convergencia hacia el centro.** Un modelo predice lo más probable según sus datos de entrenamiento, y en diseño web lo más probable es lo inofensivo. Anthropic lo llama *convergencia distribucional* [2].

**Lo vistoso puntúa bien.** Una explicación habitual, planteada como hipótesis y no como hecho probado, es que quien evalúa con prisa premia lo que aparenta esfuerzo: brillos, insignias, animaciones [3].

**Se filtra el encargo.** El modelo convierte instrucciones internas en texto visible, por ejemplo un aviso que explica que los datos se procesan en local porque alguien lo pidió en el prompt [3].

**Prohibir no basta.** Si solo se veta el morado, aparece el siguiente valor por defecto: fondo crema, serif grande y acento terracota [3]. Para salir del centro hace falta una dirección propia, no una lista negra.

## 3. Por qué importa en un launcher

Un launcher se abre para hacer una cosa: jugar. Se usa a diario, con prisa y muchas veces sin leer. El slop tiene ahí costes concretos:

- **Tapa la acción.** Si todo lleva color, borde e icono, Jugar deja de destacar.
- **Miente sobre el estado.** Una insignia verde de «Lista» en cada fila enseña a ignorar las insignias, también la que avisa de un fallo.
- **Cansa.** Una animación de entrada agrada una vez y estorba la número doscientos.
- **Resta confianza.** Este programa pide iniciar sesión con Microsoft. Parecer una plantilla no ayuda.

## 4. Catálogo de señales

Reúne patrones descritos en varias listas públicas [3][4] y los observados en este proyecto.

### Color

| Señal | Problema | En su lugar |
| --- | --- | --- |
| Degradado morado o índigo sin relación con la marca | Es el valor por defecto más reconocible | Un acento que salga del tema del producto |
| Brillos y halos detrás de iconos o puntos | Decoran sin informar | Color plano |
| Dos acentos compitiendo | No se sabe qué es pulsable | Un acento para acción y selección |
| Colores de estado usados como adorno | El rojo o el verde pierden significado | Reservarlos para error, aviso y éxito |
| Texto gris tenue sobre fondo oscuro | Se lee mal | Contraste mínimo de 4,5:1 en texto normal [5] |

### Tipografía

| Señal | Problema | En su lugar |
| --- | --- | --- |
| Inter con Space Grotesk, o similares, sin haberlo decidido | Identidad genérica | Una familia elegida por una razón ligada al tema |
| Etiqueta en mayúsculas espaciadas sobre cada título | Repite lo que ya dice el título | Quitarla, o usar mayúscula inicial |
| Tamaños sueltos: 9,5, 10,5, 11,5, 12,5 px | Jerarquía borrosa y texto diminuto | Escala corta con un mínimo legible |
| Monoespaciada para dar aire técnico | Disfraz | Solo en rutas, código y registros |

### Estructura

| Señal | Problema | En su lugar |
| --- | --- | --- |
| Todo dentro de tarjetas, y tarjetas dentro de tarjetas | Los bordes dejan de agrupar | Filas, líneas y espacio; tarjeta solo para objetos comparables |
| El mismo radio grande en todo | Un botón y un diálogo parecen iguales | Pocos radios, asignados por función |
| Icono dentro de un cuadrado de color junto a cada título | Ruido repetido | Icono solo si ayuda a reconocer o a pulsar |
| Tres ventajas con icono en una pantalla de configuración | Es una portada comercial dentro de la app | Información sobre lo que se está haciendo |
| Numerar cosas que no son una secuencia | Orden falso | Números solo en pasos reales |

### Estado y datos

| Señal | Problema | En su lugar |
| --- | --- | --- |
| Insignia de «todo bien» permanente | Nunca cambia, así que no informa | Mostrar solo la excepción |
| Punto verde que late | Finge actividad en directo | Punto fijo, y solo si algo está en marcha |
| El mismo dato dos veces en la misma tarjeta | Relleno | Una vez, en el lugar más útil |
| Cifras inventadas o mal etiquetadas | Engañan | Comprobar qué calcula cada número |

### Movimiento

| Señal | Problema | En su lugar |
| --- | --- | --- |
| Aparición con desplazamiento en cada pantalla | Retrasa el contenido | Cambio inmediato |
| Tarjetas que se levantan al pasar el ratón | Movimiento sin mensaje | Cambio de fondo o un acercamiento leve de la imagen |
| Botones magnéticos, órbitas, pulsos | Llaman la atención sobre sí mismos | Movimiento que explique qué cambió |

### Texto

| Señal | Problema | En su lugar |
| --- | --- | --- |
| «Potencia», «eleva», «sin esfuerzo» | Sirve para cualquier producto | Decir qué hace |
| Datos unidos con puntos medios: A · B · C | Obliga a descifrar | Una frase corta: «Fabric 1.21.4» |
| Flecha detrás de cada botón | No añade nada | Verbo claro; flecha solo si indica dirección |
| Icono de destellos | Signo genérico de «IA» o «magia» | Quitarlo |
| Subtítulo que repite el título | Ocupa sin aportar | Una consecuencia útil, o nada |

## 5. Principios

1. **Todo elemento responde a una pregunta del jugador.** ¿Qué juego? ¿Está listo? ¿Cuánto falta? Si no responde a ninguna, sobra.
2. **Lo normal calla, lo excepcional habla.** El estado aparece cuando requiere atención.
3. **La estructura informa.** Bordes, números y cajas representan una relación real.
4. **Un acento, una acción principal.** Por zona, un solo botón relleno.
5. **Pocos valores, repetidos.** Tamaños, radios y espacios salen de los tokens.
6. **La identidad sale del tema.** Bloques, biomas y mundos, no tendencias.
7. **La audacia va en un solo sitio.** Un detalle memorable y todo lo demás en silencio.
8. **El movimiento contesta.** Responde a lo que hizo la persona o muestra un avance real.
9. **Las palabras son interfaz.** Mismo nombre para la misma cosa en todo el recorrido, y errores que dicen cómo seguir.
10. **La accesibilidad no se negocia.** Contraste, foco visible, teclado y movimiento reducido.

## 6. Método

1. **Escribe el propósito de la pantalla en una frase.** Sin ella no hay criterio para quitar nada.
2. **Haz inventario.** Lista cada elemento y anota qué pregunta responde.
3. **Resta primero.** Elimina lo que no tenga respuesta antes de rediseñar.
4. **Comprueba los datos.** Mira en el código qué significa cada cifra y cada insignia.
5. **Fija la dirección en positivo.** Tipografía, color, forma y un gesto propio, cada uno con su porqué.
6. **Aplica con tokens.** Un valor suelto es una decisión que nadie tomó.
7. **Mira la pantalla real.** Con nombres largos, listas vacías, errores, ventana estrecha y otros temas.
8. **Audita por separado.** Revisa con la lista de control en una pasada distinta a la de creación; mezclar ambas da resultados menos estables [3].

**Prueba del cambio de logo.** Tapa el nombre y el logo. Si la pantalla podría ser de cualquier otro producto, falta una decisión.

### Cómo pedirlo a una IA

Peor: «Haz una interfaz moderna, limpia y premium para un launcher».

Mejor:

```text
Pantalla: lista de instancias de un launcher de Minecraft para escritorio.
Propósito: encontrar una instancia y abrirla en menos de tres segundos.
Datos por fila: icono, nombre, cargador y versión, última vez jugada.
Estado: visible solo si faltan archivos.
Forma: filas con línea divisoria, sin tarjetas. Radios de 4 y 6 px.
Tipografía y color: usa los tokens de global.css, no añadas valores nuevos.
Movimiento: ninguno al entrar.
Antes de terminar, enumera cada elemento y di qué pregunta responde.
```

## 7. Dirección visual de PLETON

| Decisión | Valor | Motivo |
| --- | --- | --- |
| Tipografía | DM Sans, una sola familia | Letras redondas y abiertas, legibles a 13 px y con carácter en títulos |
| Color | Grises casi neutros y el acento del tema | El color lo ponen los mundos y el contenido; el acento queda para la acción principal y lo activo |
| Radios | 8, 12, 14, 18 y 22 px | Crecen con el tamaño de la pieza: etiqueta, control, campo, tarjeta y panel |
| Profundidad | Marco oscuro, contenido elevado, tarjetas más claras | Se separa con tono, no con bordes. La sombra solo aparece en lo que flota: menú, barra abierta, botón sobre una imagen |
| Selección | Contorno del acento | Un relleno de color en cada opción activa compite con el botón principal |
| Gesto propio | Un mundo de bloques en tres dimensiones para cada instancia, a partir de su identificador | Funciona como la semilla de un mundo: siempre sale el mismo y ayuda a reconocer la instancia |

### Composición

El dueño del launcher eligió Lunar Client como referencia. De ahí se toman la distribución, la densidad y la jerarquía. No se copian su logo, sus ilustraciones ni sus textos, y tampoco las zonas para las que PLETON no tiene datos, como amigos, tienda o jugadores en línea.

- **Barra lateral:** iconos en reposo. Se abre sobre el contenido al pasar el ratón o al llegar con el teclado, sin moverlo, y se puede dejar fija.
- **Barra de título:** dónde estás, el repositorio y la cuenta. Las páginas no repiten su nombre en un título grande.
- **Inicio:** una acción dominante, Jugar, sobre el mundo de la instancia, con sus datos en el mismo bloque. Debajo, las noticias.
- **Instancias:** portadas a la izquierda y la ficha de la elegida a la derecha. Las acciones se muestran una sola vez, en la ficha.
- **Descubrir:** filas a todo el ancho, con el contenido a la izquierda y las descargas, la fecha y las acciones a la derecha.

### Movimiento

El movimiento responde a una acción de la persona o muestra un progreso real, salvo el del fondo.

- **Acercamiento:** al pasar el ratón, la imagen crece entre un 5 y un 6 % dentro de su marco, y la tarjeta un 2 % como mucho.
- **Eliminar:** `HoldButton` pide mantener pulsado dos segundos. El relleno avanza; si se suelta antes, retrocede y el botón vibra más cuanto más cerca estaba. El icono de la papelera se usa solo para eliminar.
- **Descargar:** `DownloadButton` se llena con el porcentaje que informa el gestor de descargas. Si el tamaño no se conoce, muestra movimiento sin número.
- **Fondo:** `AppBackground` es la única excepción, elegida por el equipo. Usa el componente original `ui/dithering-bugs.tsx` con sus valores; cambian la velocidad (`timeScale` 0,15 en vez de 1,563) y los colores, que van del `--bg` del tema a un tono oscuro de su `--accent`. Se dibuja a 20 cuadros por segundo y se detiene con la ventana oculta o el juego abierto.
- **Texto sobre el fondo:** el fondo tiene textura y se mueve, así que ningún texto se apoya directamente en él. Cada grupo lleva `--surface-2` o `--surface-3` (reglas `.on-pattern` en `global.css`).
- «Animaciones» en Ajustes y la preferencia de movimiento reducido quitan el acercamiento y dejan el fondo quieto.

`HoldButton` sigue el comportamiento de [Sona Hold To Delete](https://21st.dev/@sona-ui/components/sona-hold-to-delete-button), `DownloadButton` adapta [Download button](https://21st.dev/@xevrion/components/xevrion-download-button) de Yash Bavadiya (licencia MIT), `ui/dithering-bugs.tsx` es [Dithering Bugs, de Paper Shaders](https://21st.dev/@paper-design/components/dithering-bugs) (licencia Apache 2.0) y `GithubButton` se inspira en [Flow Hover Button](https://21st.dev/@vaib215/components/flow-hover-button).

El estilo Minecraft opcional conserva sus mayúsculas y relieves porque imita a propósito al launcher oficial.

## 8. Auditoría de la versión 1.0.12

| Dónde | Qué se encontró | Qué se hizo |
| --- | --- | --- |
| Toda la app | Inter y Space Grotesk por defecto | DM Sans; las demás siguen disponibles en Ajustes |
| Toda la app | Textos de 9 a 11,5 px y más de diez radios distintos | Mínimo de 12 px y una escala de radios según el tamaño de la pieza |
| Toda la app | Superficies teñidas del color del tema, bordes en todo y sombras bajo cada tarjeta | Grises neutros separados por tono; sombra solo en lo que flota |
| Toda la app | Botones magnéticos y animaciones de entrada | Eliminados; queda un acercamiento leve al pasar el ratón |
| Inicio y barra lateral | Verde fijo aunque el tema fuera otro, con dos acentos a la vez | Un acento, el del tema |
| Inicio | «Tiempo jugado» sumaba todas las instancias dentro de la ficha de una | Muestra el de la instancia seleccionada |
| Inicio | «Instancia seleccionada» y «Lista para jugar» siempre visibles | Quitados; solo aparece un aviso si faltan archivos |
| Instancias | Tarjetas con versión repetida, insignia permanente y un botón verde en cada una | Portadas propias y una ficha con las acciones; aviso solo si falta preparar |
| Detalle de instancia | Cuatro iconos de adorno, título «Gestión de instancia» y etiqueta «Carpeta aislada» | El mundo de la instancia, su nombre y tres datos |
| Inicio | Lista de instancias que repetía la barra lateral y la página Instancias | Quitada; se cambia desde el selector |
| Descubrir | Cuadrícula de tarjetas iguales con la descripción cortada | Filas comparables, con Ver e Instalar |
| Descubrir | «MODRINTH» en cada tarjeta, a veces encima del título | Se indica una vez, al pie de los resultados |
| Proyecto | Paneles dentro de paneles | La descripción es la página; solo las versiones van en panel |
| Ajustes | Cada sección con icono sobre color y texto muy pequeño | Un panel por sección, con filas |
| Eliminar | Un clic y un diálogo en cada caso, con botones distintos | Un solo botón que se mantiene pulsado; el diálogo queda donde hay que explicar qué se pierde |
| Bienvenida | Lista de ventajas y «PASO 1 DE 5» | Los cinco pasos por su nombre |
| Arranque | Dos órbitas, punto que late y lema en mayúsculas | Logo, nombre y barra de progreso |
| Estados vacíos | Caja punteada, icono y texto centrado | Texto a la izquierda y la acción siguiente |
| Textos | Errores de género («Instancia preparado»), voseo mezclado con tuteo | Corregidos |

Contraste calculado en los siete temas: el texto más tenue da al menos 5:1 sobre el panel secundario, y el texto del botón principal al menos 7:1.

## 9. Lista de control

**Propósito**

- [ ] Puedo decir en una frase para qué sirve la pantalla.
- [ ] La acción principal se encuentra de un vistazo y es la única rellena en su zona.
- [ ] Cada elemento responde a una pregunta del jugador.

**Verdad**

- [ ] Cada cifra calcula lo que dice su etiqueta.
- [ ] Las insignias aparecen solo cuando algo necesita atención.
- [ ] No hay instrucciones internas ni detalles de implementación a la vista.

**Forma**

- [ ] Solo uso tokens de tamaño, radio, espacio y color.
- [ ] No hay tarjetas dentro de tarjetas.
- [ ] No hay etiquetas en mayúsculas, puntos medios, flechas ni destellos de adorno.
- [ ] He probado más de un tema.

**Movimiento**

- [ ] Nada se anima solo por entrar en pantalla, y no hay otro movimiento continuo aparte del fondo.
- [ ] Respeta «Animaciones» en Ajustes y la preferencia de movimiento reducido.

**Texto**

- [ ] Los botones dicen qué pasa al pulsarlos.
- [ ] Los errores y los estados vacíos indican el siguiente paso.
- [ ] Español e inglés dicen lo mismo, con tuteo en español.

**Casos reales**

- [ ] Nombre muy largo, lista vacía, error y carga.
- [ ] Ventana de 960 px de ancho y pantalla de 1920 px.
- [ ] Recorrido completo con teclado y foco visible.

## 10. Fuentes

1. Merriam-Webster, [2025 Word of the Year: Slop](https://www.merriam-webster.com/wordplay/word-of-the-year-2025/slop).
2. Anthropic, [Improving frontend design through Skills](https://claude.com/blog/improving-frontend-design-through-skills).
3. Yage, [LLM UI smells: a two-step audit](https://yage.ai/share/llm-ui-smells-two-step-audit-en-20261212.html).
4. Supercharge Design, [60 signs of AI slop in UI design](https://supercharge.design/blog/60-signs-of-ai-slop-in-ui-design).
5. W3C, [Web Content Accessibility Guidelines 2.2](https://www.w3.org/TR/WCAG22/), criterio 1.4.3.
