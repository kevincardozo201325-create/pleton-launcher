# PLETON

Launcher no oficial de Minecraft Java y Bedrock para Windows, construido con Electron, React y TypeScript.

> **NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**
>
> PLETON no es un producto oficial de Minecraft. No está aprobado por Mojang ni asociado con Mojang o Microsoft.

## Descarga

Los instaladores se publican en la sección **Releases** de este repositorio. El archivo para Windows es `PLETON-Setup-<versión>.exe`.

- Instalación por usuario en `%LOCALAPPDATA%\Programs\PLETON`.
- Crea accesos directos en el escritorio y en el menú Inicio.
- No requiere permisos de administrador para la instalación normal.

El instalador no está firmado digitalmente. Windows SmartScreen puede mostrar una advertencia hasta que el proyecto cuente con un certificado de code signing.

## Funciones

- Minecraft Java Edition y Bedrock Edition.
- Comparte una instancia con un código para jugar con amigos.
- Explica por qué se cerró el juego y cómo arreglarlo.
- Instala mods de rendimiento con un botón.
- Instancias independientes con versión, cargador, memoria, argumentos JVM y resolución propios.
- Creación, duplicado, importación, edición y eliminación de instancias.
- Mods, modpacks, resource packs, shader packs, datapacks y mundos por instancia.
- Importación de instancias de otros launchers compatibles.
- Modrinth disponible sin configuración.
- CurseForge con una API key personal gratuita; PLETON la guarda cifrada con `safeStorage`.
- Cuentas de Microsoft mediante el flujo oficial de código de dispositivo y perfiles sin conexión.
- Gestión de runtimes de Java y detección del Java instalado en el sistema.
- Descargas con pausa, reanudación y cancelación.
- Actualizaciones configurables mediante un canal genérico con `latest.yml`.
- Interfaz en Español e Inglés.

Bedrock requiere una copia instalada desde Microsoft Store. La disponibilidad de contenido de Bedrock depende de CurseForge y de la API key configurada.

## Datos y privacidad

Consulta la [Política de privacidad](PRIVACY.md) para conocer los datos que usa PLETON, cómo los protege y con qué servicios externos se conecta.

PLETON guarda los datos del launcher en el equipo del usuario:

- Datos e instancias: `%APPDATA%\PLETON\data`
- Ajustes: `%APPDATA%\pleton\settings.json`
- Registros: `%APPDATA%\pleton\logs\pleton.log`

La carpeta de datos se puede cambiar desde **Ajustes → Almacenamiento**.

Este repositorio no incluye cuentas, tokens, API keys, capturas, registros ni datos locales de ningún usuario. Las claves de CurseForge y las sesiones de Microsoft se almacenan cifradas en el equipo y nunca forman parte del código fuente ni de los archivos publicados.

### Seguridad de las cuentas

- La contraseña de Microsoft nunca pasa por PLETON: el inicio de sesión ocurre en el navegador, en el sitio de Microsoft.
- PLETON solo guarda tokens de sesión OAuth. En Windows se cifran con DPAPI mediante `safeStorage`; si el cifrado seguro del sistema no está disponible, la sesión se mantiene únicamente en memoria.
- Al cerrar sesión se eliminan los tokens, y al iniciar con una cuenta sin conexión se limpia cualquier caché de Microsoft huérfana.
- La carpeta de configuración se restringe al usuario actual y a las cuentas administrativas del sistema. Esto protege frente a otras cuentas locales, pero no frente a un proceso malicioso que ya se ejecute con la misma cuenta de Windows.
- Minecraft Java recibe un token de acceso temporal en sus argumentos de inicio; es un requisito del juego y no es la contraseña de Microsoft.

## Desarrollo

Requisitos: Windows 10/11 x64, Node.js 22.13 o superior y npm.

```powershell
npm ci
npm run dev
npm run typecheck
npm test
npm run build
npm run dist:win
```

`npm run dist:win` genera el instalador NSIS y los metadatos de actualización en `dist/`. Esa carpeta y los binarios no se versionan en Git; se adjuntan a una release.

### Estructura

- `src/main`: proceso principal de Electron, servicios y acceso al sistema.
- `src/preload`: puente de IPC seguro.
- `src/renderer`: interfaz React.
- `src/shared`: contratos y tipos compartidos.
- `build`: iconos y recursos del instalador.

### Publicar una versión

1. Actualiza la versión en `package.json`.
2. Ejecuta `npm run dist:win`.
3. Crea una release de GitHub con la etiqueta `v<versión>`.
4. Adjunta `dist/PLETON-Setup-<versión>.exe`, `dist/latest.yml` y el archivo `.blockmap` correspondiente.
5. No subas datos locales, capturas con información personal ni archivos de configuración del equipo.

## Contenido de terceros

Los mods, modpacks, resource packs, shader packs, data packs y mundos que aparecen en **Descubrir** son creados y publicados por sus autores en Modrinth o CurseForge. PLETON no los crea, no los revisa y no garantiza su funcionamiento ni su seguridad. Instálalos bajo tu responsabilidad. Si encuentras contenido dañino o ilegal, repórtalo en la plataforma de origen (Modrinth o CurseForge).

## Aviso legal

**NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**

PLETON es un proyecto independiente y no está afiliado, aprobado ni asociado con Mojang Studios ni Microsoft. Minecraft es una marca de Mojang Studios. PLETON no distribuye archivos del juego: los descarga desde los servidores oficiales de Mojang cuando el usuario juega. Cada usuario debe disponer de una copia legítima del juego y respetar los términos de los servicios que utilice. PLETON tampoco está afiliado a Modrinth ni CurseForge.

## Licencia

MIT. Consulta [LICENSE](LICENSE).

## English

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.

PLETON is an unofficial Windows launcher for Minecraft Java and Bedrock built with Electron, React and TypeScript. Windows installers are available under **Releases**. The project does not include user accounts, API keys, local data, logs or personal screenshots. Mods, modpacks, packs and worlds shown in Discover are third-party content from Modrinth and CurseForge; PLETON does not create or review them. See the [Privacy Policy](PRIVACY.md) (in Spanish) for details about data handling, local storage and third-party services. See the sections above for build instructions, data locations and license details.

## Apoyar el proyecto

PLETON es gratis y sin anuncios. Si te sirve, puedes dejar una donación por Ko-fi:

https://ko-fi.com/pletonlauncher/goal?g=0

Las personas que donan y dan permiso para figurar aparecen en la lista de "Quienes más donaron" dentro del launcher.
