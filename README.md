# Pléiade

Pléiade es un motor gráfico propio. Este repositorio conserva el visor WebGL 2, su paquete Android y la fuente C++ recuperada de la base PC.

## Instaladores de prueba

La APK y el instalador EXE x64 de Windows incluyen el visor WebGL y sus recursos para usarlo sin conexión. Android requiere la versión 7 o posterior y un WebView con WebGL 2. Windows requiere Microsoft Edge WebView2 Runtime. [Descargas en GitHub Releases](https://github.com/DoomsGarden/Pleiade/releases)

La demo nativa de C++ se distribuyó en un paquete x64 con SDL2, materiales y los tres recorridos de prueba. [Paquete nativo .018](https://github.com/DoomsGarden/Pleiade/releases/tag/v0.000.00.018)

- **Orilla** permite explorar una cuenca de 104 m de lado en modo lago, río o cascada. En **Ajustes → Mirar bajo el agua** se puede inspeccionar el fondo. En **Río** y **Cascada**, elige **Pasarela de madera**, **Puente romano** o **Puente gótico** para ver el cruce aguas arriba, con apoyos adaptados a la semilla. **Ver cruce** encuadra el tablero de la pasarela o el arco de piedra junto a los dos accesos, también en pantalla vertical.
- **Edificación** permite alternar entre la cabaña, la casa de teja, el refugio de piedra, el pabellón abierto y los almacenes de entramado de dos, tres y cuatro crujías con rampa y entrada abierta. **Biomas** abre cinco paisajes que se regeneran con la semilla del mundo.
- En **Ajustes → Estación y clima** se puede seleccionar la estación, el tipo de precipitación y la cobertura de nubes. Elegir lluvia o nieve con el cielo despejado propone una cobertura del 70 %. La precipitación empieza sobre el 40 % de cobertura y gana intensidad hasta el 95 %. Puedes mantener el reloj celeste detenido mientras cambian las nubes. En **Materiales**, el mismo panel permite desprender una rama de prueba y restaurarla.
- **Ajustes → Cielo y mundo → Exportar mundo** guarda la semilla, el reloj, los astros y el clima en un archivo JSON. **Importar mundo** recupera esos valores en otro equipo. El visor también restaura el clima al reabrir el mundo activo en el mismo navegador.
- En **Cielo y mundo**, cambia el **Periodo orbital del satélite** para acelerar o ralentizar su órbita. El valor se mide en días del mundo y se guarda al confirmarlo. Al ajustar el periodo, el satélite conserva su posición y recorre la órbita a la nueva velocidad conforme avanza el reloj.
- En **Cielo y mundo**, **Radio planetario (m)** activa el horizonte curvo con un valor entre 100.000 y 100.000.000 m. Al ascender, el horizonte baja y deja ver parte del cielo bajo la horizontal local. Con el radio activo, las dos capas de nubes siguen la curvatura y conservan sus alturas y espesores. La luz, la niebla de las superficies y los reflejos muestrean esas capas. El ajuste se guarda con el mundo. Si vacías el campo, el visor recupera el horizonte y las capas planas.

Las sombras suavizadas atenúan el borde de cobertura y estabilizan la corrección en superficies rasantes. En C++, la cámara estratégica concentra la resolución cerca del jugador y las muestras de contacto cubren dos distancias.

### Sala de pruebas

Pulsa **Sala** en la barra inferior de la APK, del visor Windows o del visor web para abrir el banco de pruebas. La sala mide 34 × 54 m y deja un área central libre de 22 × 40 m. Los vanos laterales dejan pasar la luz del cielo. Las lámparas de pie y de techo aportan luz local regulable desde el banco de pruebas.

En **Banco de pruebas**, elige una animación y pulsa **Reproducir**, **Pausar** o **Reiniciar**. Puedes girar y trasladar la figura mientras la cámara se mantiene independiente. **Enfocar modelo** acerca la cámara. **Sobre el modelo** ancla un pulso a la figura. **En el suelo** deja el pulso en el punto de activación aunque muevas la figura después. El reloj celeste, las sombras y la cámara siguen disponibles en Ajustes.

La figura de ensayo usa las piezas redondeadas y la paleta del explorador nativo. La rugosidad diferencia la ropa, la piel y el cuero con la iluminación de la Sala. El banco incluye dos objetos de referencia. Los controles de posición detienen la figura al llegar a un objeto. Puedes ocultar los objetos para moverla libremente. Si los vuelves a mostrar mientras la figura ocupa su espacio, esta se desplaza hasta quedar libre, y los indicadores de posición se actualizan. Quedan pendientes la carga de modelos propios y las colisiones con el resto del mobiliario. El sol proyecta sombras a través de los vanos. Las luces locales aportan iluminación y conservan sus fuentes visibles.

Las pruebas de rendimiento en la tablet quedan pendientes. Los instaladores comparten la versión del visor publicada en GitHub.

## Archivos del proyecto

| Ruta | Contenido |
| --- | --- |
| `dist/` | Visor WebGL 2 y recursos listos para servir. |
| `android/` | Contenedor Android y script para compilar y firmar. |
| `windows/` | [Contenedor WebView2 e instalador x64](windows/README.md). |
| `assets/blender/` | Biblioteca editable de materiales y escena de muestras. |
| `tools/desktop-source/` | Renderer y generación procedural C++ de la base PC `0.003.0.17`, con los cambios recuperados. |
| `tools/` | Exportador de escenas y preparación de materiales y shaders. |
| `tests/` | Pruebas y resultados de render de las revisiones recuperadas. |
| `AGENTS.md` | Instrucciones del proyecto para Codex. |
| `ROADMAP.md` | [Frentes de desarrollo y revisión por parche](ROADMAP.md). |
| `CHANGELOG.md` | [Historial de cambios y pruebas](CHANGELOG.md). |

## Visor y pruebas

Sirve `dist/` por HTTP y abre `http://localhost:8000` en un navegador con WebGL 2.

```sh
python3 -m http.server 8000 --directory dist
```

Para las pruebas, instala las dependencias de Python en tu entorno y ejecuta los comandos desde la raíz. El segundo comando de Node comprueba la integración del visor con Android mediante una simulación.

```sh
python3 -m pip install -r requirements.txt
npm test
PLEIADE_ANDROID_MOCK=1 node tests/runtime_check.mjs
```

### Vuelo atmosférico y vista orbital

En **Ajustes → Cielo y mundo → Volar por la escena**, la cámara toma la posición y dirección actuales. Mantén **WASD** para desplazarte y **E/Q** para subir o bajar. Arrastra para mirar. En pantalla táctil se pueden mantener pulsados los controles de movimiento y arrastrar la vista con otro dedo. **Salir del vuelo** o Esc recupera la cámara anterior.

Con radio planetario activo, **Altura de inspección** y el vuelo alcanzan hasta 120.000 m sobre la parcela. El cielo se oscurece gradualmente por encima de 6.000 m y deja entrever el catálogo estelar. Los controles de ascenso y descenso ganan velocidad a gran altura. El vuelo conserva el límite horizontal de la escena y **Sala** conserva su techo interior. Un ancla próxima al último sector admite sólo la altura que cabe en sus coordenadas. Al borrar el radio, la inspección exterior vuelve a admitir hasta 6.000 m.

Para ver el disco completo, fija un radio de **100.000 m**, sube a **120.000 m** y mira hacia abajo. Cambia **Hora del mundo** de las 06:00 a las 18:00. El lado iluminado cambia con la posición de la estrella ficticia y el patrón de color de la superficie se conserva. La superficie distante se funde con el horizonte del visor entre 6 y 100 km.

**Vista orbital** empieza a 120 km de la superficie. Desde la parcela o un vuelo a menor altura, la cámara mira al centro del planeta. Si ya has llegado al techo de vuelo de 120 km, conserva la posición y el encuadre del vuelo y activa **Mirar**. Arrastra o usa las flechas para cambiar de hemisferio. La lente se ajusta con la rueda, la pinza táctil o +/−. Pulsa **Esc** o **Volver a la parcela** para recuperar la vista local. Si entras en órbita durante un vuelo, **Esc** o **Volver al vuelo** restaura la posición, la orientación y el zoom previos. Pulsa **Esc** otra vez para salir del vuelo. Cambiar de escena o importar otro mundo descarta el vuelo suspendido. Abre **Ajustes → Cielo y mundo → Altitud orbital** para alejar la cámara hasta treinta radios planetarios sobre la superficie. Puedes encuadrar el disco completo y alejarlo hasta unos 3 millones de kilómetros de la superficie con el radio máximo. El visor conserva la lente y el rumbo al cambiar la distancia. Pulsa **Mirar** junto a los controles de zoom para orientar la cámara desde el punto actual con un dedo, el ratón o las flechas. Al hacer una pinza se ajusta la lente sin desviar la mirada. Pulsa **Mirar** otra vez para volver a apuntar al centro del planeta. **Centrar** recupera la orientación y la posición sobre la parcela en órbita. En **Ajustes → Cielo y mundo**, **Enfocar estrella** y **Enfocar satélite** orientan la cámara hacia la posición actual del astro y activan **Mirar**. Puedes seguir girando a mano. El planeta puede ocultar el astro desde tu posición orbital. Marca **Seguir al enfocar** antes de elegir el astro para mantenerlo en el centro al avanzar el reloj. El zoom y la altitud siguen disponibles. Si giras a mano, el seguimiento termina. Cuando **Mirar** está activo, pulsa **Mover** para cambiar de posición orbital con el arrastre o las flechas. La cámara mantiene la dirección elegida o sigue el astro seleccionado. Pulsa **Mover** otra vez para volver a girar la vista. La pinza, la rueda y +/− siguen ajustando solo la lente en este modo. Mantén **E/Q** o **Subir/Bajar** para cambiar la distancia en órbita mientras observas el planeta. El desplazamiento se acelera a medida que te alejas y se detiene en los límites del control de altitud.

Con **Mirar → Mover**, cada pulsación de flecha recorre el mismo arco a cualquier latitud. Puedes atravesar un polo y seguir moviéndote en la misma dirección, incluso al seguir un astro.

Desde `0.000.00.054`, el archivo de mundo v1 admite un ancla de vuelo opcional. Para colocar la escena en otro sector, añade este campo al JSON exportado y vuelve a importarlo.

```json
{ "flightAnchor": { "sector": ["5507000000000", "0", "0"], "local": [2147483647.984375, 0, 0] } }
```

Las tres coordenadas de sector se escriben como cadenas decimales que representan enteros de 64 bits con signo. Cada sector abarca 2³² m por eje. Los desplazamientos están en metros, desde −2³¹ inclusive hasta 2³¹ exclusivo. Los extremos de la cuadrícula reservan margen para la zona de vuelo. **Guardar informe** incluye `flight.sector`, `flight.local` y el ojo en metros relativos a la escena mientras estás volando. Los mundos anteriores usan el origen. El ancla ubica la escena en la cuadrícula y el vuelo se mantiene en su parcela y atmósfera local.

La cámara mantiene margen sobre el terreno y el agua. Puedes despegar desde las escenas locales y sobrepasar las dos capas de nubes. El recorrido conserva los límites horizontales de las escenas de prueba.

En vista orbital, **Ajustes → Guardar informe** guarda el ojo relativo a la parcela en `orbit.eye` y su posición en la cuadrícula en `orbit.position.sector` y `orbit.position.local`. Si el ojo rebasa el rango de sectores, `orbit.position` vale `null` y `orbit.eye` conserva la posición local.

En **Ajustes → Cielo y mundo**, fija la **Distancia orbital del satélite** entre 64 y 256 radios planetarios desde el centro del planeta. En órbita, el tamaño y la dirección aparente cambian al desplazarte y **Enfocar satélite** apunta al disco que se está renderizando. El radio aparente configurado corresponde a la vista desde el centro del planeta. Deja la distancia vacía para recuperar la vista anterior. El mundo exportado guarda el valor si se ha fijado.

Con esa distancia activa en órbita, el relieve del satélite gira en sincronía con su órbita y conserva la cara orientada hacia el planeta. Al moverte ves distintas zonas de la superficie. La misma estrella ilumina el relieve y determina qué parte del disco queda en sombra.

En **Cielo y mundo**, **Inclinación orbital** admite de 0° a 30°. Déjala vacía para usar los 8,59° de los mundos anteriores. Con una distancia orbital fijada, una órbita alineada permite ver eclipses lunares desde un punto de vista lateral. El planeta oscurece únicamente la luz directa en el satélite según qué parte de la estrella tapa en cada zona del disco. El ajuste se guarda con el mundo.

Con un satélite a distancia finita, la **Vista orbital** también muestra su sombra sobre el planeta cuando el satélite pasa frente a la estrella. La penumbra cambia con la distancia y los tamaños aparentes de ambos astros. La sombra atenúa la luz directa del disco planetario y conserva su luz ambiental. Esta etapa aplica el eclipse al planeta visto desde órbita.

Si has fijado la distancia del satélite, en **Altitud orbital** puedes activar **Órbita exterior**. El techo se amplía hasta el 90 % de la distancia del satélite medida desde el centro del planeta. Usa el deslizador, **E/Q** o **Subir/Bajar** para acercarte. Si desactivas el modo o reduces su techo, la cámara desciende hasta el límite cuando hace falta y conserva el rumbo y la lente. Cada entrada en órbita empieza con el límite habitual de treinta radios de altitud.

En **Ajustes → Cielo y mundo**, pulsa **Enfocar planeta** para apuntar al centro del planeta desde tu posición actual. El zoom, la altitud y **Mover** conservan sus ajustes. Si marcas **Seguir al enfocar**, podrás desplazarte alrededor del planeta y cruzar los polos con el disco centrado. Al quitar el seguimiento conservarás el encuadre para seguir a mano.

Al seguir un satélite a distancia finita, la cámara conserva la orientación de la imagen mientras cambia su dirección aparente. Funciona también al pasar por encima o por debajo del polo celeste en órbita exterior. Al quitar el seguimiento, el encuadre se mantiene disponible para el control manual.

En **Estación y clima**, eleva **Cobertura de nubes**. En **Cielo y mundo**, fija la altura de inspección en **2.200 m** y pulsa **Volar por la escena**. Arrastra para mirar hacia el lago a través de la capa inferior. Repite a **350 m** para ver la orilla desde debajo de la capa. El visor arranca con cielo despejado. Desde `0.000.00.023`, las nubes que quedan delante de una ventana también atenúan su reflejo.

Desde `0.000.00.029`, fija **Altura de inspección** en **6.000 m** y **Campo de visión** en **8°**. Arrastra hacia arriba o usa la flecha abajo con el lienzo enfocado para mirar verticalmente al suelo. Puedes girar ese encuadre y desplazarlo con dos dedos. **Volar por la escena** toma el mismo rumbo e inclinación.

En la inspección elevada, separa o junta los dedos, usa la rueda o pulsa **+** y **−** para ajustar el campo de visión. Desliza ambos dedos juntos para mover la vista.

En **Río** o **Cascada**, pulsa **Ver cruce** y elige una altura de inspección superior al puente. Al volar y bajar con **Q** o **Bajar**, la cámara se detiene sobre el tablero central y los accesos. Los vanos romano y gótico siguen abiertos al vuelo a baja altura.

Bajo el puente romano o gótico, **E** o **Subir** detiene el ascenso antes de tocar la cara interior del arco. Puedes avanzar por el vano a baja altura.

Con los materiales activos puedes acercarte para comparar la madera y la piedra. La veta sigue las vigas, los postes y las tablas de cada tramo. Las juntas de los muros siguen hiladas y las dovelas se orientan con el arco. El romano tiene un arco rebajado de un solo centro y sillares más anchos. El gótico tiene un arco apuntado rebajado de dos centros, hiladas más bajas y tajamares que sobresalen de los estribos. Ambos ajustan el vano a la anchura del cauce y aprovechan el relieve para acortar los accesos.

## Regenerar materiales y escenas

Blender genera los mapas de color, opacidad, normales tangentes y rugosidad del atlas. El exportador C++ actualiza las mallas y las escenas de referencia del visor desde el renderer.

```sh
blender -b -t 2 -P tools/blender/bake_surfaces.py -- dist/assets assets/blender/pleiade-surfaces.blend
python3 tools/prepare_shaders.py
python3 tools/prepare_desktop_demo.py build/materials
./build/pleiade-export-preview build/materials dist/assets
```
## GitHub Pages

En **Actions → Visor en GitHub Pages**, selecciona `main` e introduce la etiqueta de una versión ya publicada en GitHub Releases. La ejecución prepara y valida `dist/` de esa versión. El artefacto de la ejecución permite revisar el contenido antes de publicar.

Para publicar, el propietario debe elegir **GitHub Actions** como fuente en **Settings → Pages**. Después puede iniciar la misma ejecución con **Publicar el visor en GitHub Pages** activado. El sitio sirve el JavaScript, los estilos y los recursos de `dist/` de la versión seleccionada. En esta cuenta personal, ese contenido será público si se activa Pages. [Configuración de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Compilar Android

El script se ejecuta en Linux o WSL con un JDK, la plataforma Android 35, Android SDK Build Tools 35 y un almacén de claves propio. Usa `PLEIADE_ANDROID_KEY_ALIAS` si tu clave tiene un alias distinto de `pleiade-test`. `apksigner` solicita la contraseña durante la firma.

```sh
android/build-apk.sh RUTA_ANDROID_JAR RUTA_BUILD_TOOLS RUTA_KEYSTORE build/pleiade.apk
```

Para actualizar una instalación existente se necesita el mismo certificado que firmó esa instalación.

## Compilar la base C++

Instala CMake 3.20 o posterior, un compilador C++17 y el paquete de desarrollo de SDL2 con su configuración de CMake. El renderer necesita OpenGL 4.3. Para una prueba de escritorio, el script empaqueta los materiales del visor de 512 px en el formato del ejecutable.

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
ctest --test-dir build -C Release --output-on-failure
python3 tools/prepare_desktop_demo.py build/materials
./build/pleiade --water-demo --materials --asset-dir build/materials
```

La base C++ incluye tres recorridos de prueba. Los controles del patio siguen el teclado y el ratón. En la vista estratégica, el botón derecho gira la cámara y la rueda ajusta el zoom.

| Recorrido | Inicio y controles |
| --- | --- |
| Primera persona | `./build/pleiade --walk-demo`. WASD para caminar, Mayús para correr, Espacio para saltar, botón derecho para mirar y Tab para alternar la cámara. Desde la entrada, avanza con W hasta el dintel bajo. El vano deja pasar al jugador a pie y el dintel frena un salto desde debajo. Combina `--water-demo --walk-demo` para caminar por Orilla y rodear sus rocas, bloques y troncos. |
| Estrategia | `./build/pleiade --fow-demo`. En el candidato `0.000.00.020`, haz clic en un explorador y usa Mayús+clic para añadir otros. Haz clic sobre terreno accesible para ordenar el desplazamiento. El minimapa distingue los exploradores seleccionados. Pulsa X para detenerlos y haz clic en el terreno para darles una nueva orden. |
| Cinemática | `./build/pleiade --water-demo --asset-dir build/materials --cinematic --no-hud`. La secuencia reproduce dos tomas en el renderer. Con `--cinematic-time 6.8` puedes saltar al corte. Al usar `--frames`, el tiempo avanza a pasos fijos de 1/60 s. La cámara y las animaciones de escena comparten ese reloj. |

En Windows, un generador como Visual Studio deja el ejecutable en `build/Release/pleiade.exe`. SDL2 debe estar disponible al ejecutar. La versión de prueba se compiló de forma cruzada para Windows x64. Queda pendiente ejecutarla en un equipo Windows. La distribución original de PC y sus texturas de 1024 px quedan pendientes de recuperar.

Al cerrar el motor nativo se guardan `summary.json`, `frames.csv` y `spikes.csv` en `results/` o en el directorio de `--output`. Desde el esquema 8, cada fila de los CSV identifica la resolución real del dibujo, el modo de cámara, el FOV vertical en grados y los ajustes activos en ese fotograma. Las columnas nuevas van al final. Los interruptores se registran como `0` o `1`. Las columnas de sombras y materiales indican sus ajustes, y el contador de llamadas de sombra indica cuándo se redibujó su mapa. El agua desactivada registra también SSR inactivo. El resumen indica el modo de la última cámara renderizada. Para medir el envío por etapa en una sesión de diagnóstico, arranca con `--trace-render`.

Consulta el [historial](CHANGELOG.md) y el [manifiesto de materiales](dist/assets/manifest.json) para ver procedencia, créditos y límites conocidos.
