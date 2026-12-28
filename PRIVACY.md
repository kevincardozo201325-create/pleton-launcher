# Política de privacidad de PLETON

Última actualización: 22 de diciembre de 2026

Esta política explica qué datos usa PLETON, dónde se guardan y qué servicios externos contacta. PLETON es un launcher de Minecraft para Windows, independiente y sin afiliación con Mojang Studios, Microsoft, Modrinth ni CurseForge.

## Resumen

- PLETON **no tiene servidores propios** y **no recopila datos personales** para el desarrollador.
- PLETON **no incluye telemetría, analítica ni publicidad**.
- Los ajustes, las cuentas, las instancias, los mods y los registros se guardan **solo en tu equipo**.
- PLETON se conecta a servicios de terceros únicamente para las funciones que usas: iniciar sesión, descargar el juego y contenido, buscar noticias o comprobar actualizaciones.

## Datos que se guardan en tu equipo

PLETON guarda los siguientes datos de forma local:

- **Ajustes:** preferencias de idioma, tema, tipografía, memoria, Java, descargas, actualizaciones y cuenta activa.
- **Cuentas:** nombre, identificador (UUID), tipo de cuenta (Microsoft o sin conexión), fecha de alta y última vez que se usó. La contraseña de Microsoft nunca pasa por PLETON.
- **Tokens de sesión de Microsoft:** se guardan cifrados con el sistema operativo (DPAPI mediante `safeStorage` en Windows). Si el cifrado seguro no está disponible, la sesión se mantiene solo en memoria.
- **Clave de API de CurseForge (opcional):** se guarda cifrada con `safeStorage`. Si no existe cifrado seguro, se mantiene solo en memoria.
- **Instancias, mods, modpacks y contenido descargado:** archivos del juego y metadatos asociados.
- **Registros de diagnóstico:** errores y eventos de la aplicación para resolver problemas.

Rutas habituales en Windows:

- Datos e instancias: `%APPDATA%\PLETON\data`
- Ajustes, cuentas, secretos cifrados y caché de autenticación: `%APPDATA%\pleton`
- Registros: `%APPDATA%\pleton\logs\pleton.log`

La carpeta de datos se puede cambiar desde **Ajustes → Almacenamiento**. Algunos archivos pueden estar en `%LOCALAPPDATA%\Programs\PLETON` si usaste el instalador.

## Seguridad de los datos locales

- Las cuentas, los tokens y la clave de CurseForge se guardan en la carpeta de configuración de PLETON.
- La carpeta de configuración se restringe al usuario actual y a las cuentas administrativas del sistema mediante permisos de Windows.
- Al cerrar sesión de Microsoft se eliminan los tokens y la cuenta de Microsoft. Al iniciar con una cuenta sin conexión se limpia cualquier caché de Microsoft huérfana.
- Minecraft Java recibe un token de acceso temporal en sus argumentos de inicio. Es un requisito del juego y no es la contraseña de Microsoft.
- Ningún método local protege frente a un proceso malicioso que ya se ejecute con tu misma cuenta de Windows.

## Cuándo PLETON se conecta a internet y con quién

PLETON solo se conecta cuando una función lo necesita. En esas conexiones se comparte información técnica básica, como tu dirección IP, la versión de PLETON y los datos de la solicitud. Cada servicio externo aplica su propia política de privacidad.

| Servicio | Cuándo se usa | Qué se envía |
| --- | --- | --- |
| **Microsoft / Xbox Live** | Inicio de sesión con cuenta de Microsoft y renovación de la sesión | Código de dispositivo, tokens OAuth y datos de perfil necesarios para iniciar sesión. El inicio de sesión ocurre en el sitio de Microsoft. |
| **Mojang Studios** (`piston-meta.mojang.com`, `launchercontent.mojang.com`, `resources.download.minecraft.net`, `libraries.minecraft.net` y sitios de loaders) | Descargar versiones, bibliotecas, recursos, noticias y metadatos del juego | Versión solicitada y datos técnicos estándar de la petición |
| **Modrinth** (`api.modrinth.com`) | Buscar e instalar mods, modpacks y otro contenido | Términos de búsqueda, identificadores de proyectos, hashes SHA-1 de archivos importados (y de los mods y packs de una instancia cuando creas un código para amigos) y datos estándar de la petición |
| **CurseForge** (`api.curseforge.com`) | Buscar e instalar contenido si configuras tu clave de API | Términos de búsqueda, identificadores de proyectos y tu clave de API en la cabecera de la petición |
| **Adoptium** (`api.adoptium.net`) | Descargar un runtime de Java si no tienes uno compatible | Versión y arquitectura solicitadas |
| **Servidor de actualizaciones configurado** | Comprobar actualizaciones si las activas y defines una URL | Versión actual de PLETON y datos estándar de la petición |
| **Fabric, Quilt, Forge y NeoForge** | Descargar metadatos y archivos del cargador de mods que elijas | Versión de Minecraft y del cargador solicitada |

PLETON también abre enlaces externos en tu navegador cuando pulsas enlaces a Microsoft, Modrinth, CurseForge, noticias de Minecraft o sitios relacionados. Esos sitios tienen sus propias políticas.

## Contenido de terceros

Los mods, modpacks, resource packs, shader packs, data packs y mundos que muestra **Descubrir** son creados y publicados por sus autores en Modrinth o CurseForge. PLETON solo muestra sus datos públicos y descarga los archivos que el usuario elige instalar. PLETON no crea, revisa ni garantiza ese contenido. Los archivos descargados se guardan en tu equipo y se ejecutan dentro de Minecraft bajo tu responsabilidad. Si un mod o paquete contiene código dañino, el responsable es su autor; repórtalo en Modrinth o CurseForge, según la plataforma de origen.

## Qué no hace PLETON

- No vende, alquila ni comparte datos personales con terceros con fines comerciales.
- No crea perfiles de usuario ni usa cookies de seguimiento.
- No recopila datos de uso ni informes de fallos de forma remota.
- No accede a tu contraseña de Microsoft.
- No sube tus mods, mundos, capturas ni registros a ningún servidor del proyecto.

## Conservación y eliminación

Los datos se conservan en tu equipo hasta que los borras:

- Para eliminar todos los datos locales, cierra PLETON y borra las carpetas indicadas arriba.
- Para cerrar sesión y eliminar los tokens de Microsoft, usa la opción de cerrar sesión en PLETON.
- Para eliminar la clave de CurseForge, bórrala desde Ajustes.
- Al desinstalar PLETON, Windows elimina el programa. Los datos de `%APPDATA%` pueden permanecer hasta que los borres manualmente.

Los datos enviados a los servicios externos de la tabla se rigen por sus propias políticas y plazos de conservación.

## Menores de edad

PLETON no está dirigido a menores de edad sin supervisión. Si un menor usa una cuenta de Microsoft, debe hacerlo con la autorización y supervisión de su padre, madre o tutor.

## Tus derechos

Como PLETON no recibe datos personales en servidores propios, el desarrollador no puede acceder a ellos ni entregarlos, corregirlos o eliminarlos. Tú controlas tus datos locales y puedes borrarlos directamente en tu equipo. Para ejercer derechos frente a Microsoft, Mojang, Modrinth, CurseForge, Adoptium u otro tercero, contacta con ese servicio.

## Cambios en esta política

Esta política puede cambiar si PLETON añade funciones o cambia sus servicios. La versión vigente se publica siempre en este archivo (`PRIVACY.md`) del repositorio, con la fecha de actualización arriba.

## Contacto

Para dudas o solicitudes sobre privacidad, abre un issue en el repositorio de GitHub del proyecto. No publiques tokens, claves de API, datos de cuenta ni información personal en un issue público.
