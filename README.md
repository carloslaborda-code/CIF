# CIF · Contextual Isolation Forest

Aplicación web (Angular 21) que aplica el método del artículo *Contextual Isolation Forests: Contextual anomaly detection in water distribution networks using semantic partitioning* (Saavedra, Arnau, Berna y Calatayud) a CSV de sensores. Funciona entera en el navegador, sin servidor: **los datos no salen del ordenador**.

![Mapa RI–II con los resultados de una red de agua](docs/capturas/06-mapa.png)

## Índice

- [Qué hace](#qué-hace)
- [Instalación y puesta en marcha](#instalación-y-puesta-en-marcha)
- [Guía de uso paso a paso](#guía-de-uso-paso-a-paso)
- [Analizar otros datos con un modelo ya entrenado](#analizar-otros-datos-con-un-modelo-ya-entrenado)
- [CSV de entrada](#csv-de-entrada)
- [Parámetros](#parámetros)
- [Preparación de datos](#preparación-de-datos)
- [Rango de registros](#rango-de-registros)
- [Normalización z-score](#normalización-z-score)
- [CSV y JSON de salida](#csv-y-json-de-salida)
- [Estructura del código](#estructura-del-código)
- [Qué no está en el repositorio](#qué-no-está-en-el-repositorio)
- [Créditos y licencia](#créditos-y-licencia)

## Qué hace

Un Isolation Forest normal dice *si* un momento es raro. El CIF dice además *dónde* y *con qué fuerza*: los sensores se agrupan en **contextos** (formas de mirar la instalación, por ejemplo por magnitud) y cada grupo, o **partición**, tiene su propio Isolation Forest.

Para cada momento (cada fila del CSV) calcula:

- **Score:** lo raro que es mirando todos los sensores a la vez (Isolation Forest global). Es anomalía global si supera el umbral.
- **RI (recurrencia):** en qué parte de los grupos de sensores aparece la anomalía, de 0 (en ninguno) a 1 (en todos).
- **II (intensidad):** lo fuerte que es en esos grupos: la media de los scores de las particiones donde es anomalía. Nunca vale 0; si no es anomalía en ninguna partición, va en blanco.
- **Anomalía CIF:** RI e II por encima de dos cortes (por defecto, los del artículo).

RI e II se calculan para todos los registros: uno que no es anomalía global puede serlo en alguna partición.

## Instalación y puesta en marcha

Requisitos: [Node.js](https://nodejs.org/) 20.19+, 22.12+ o 24+ (los que admite Angular 21).

```bash
git clone https://github.com/carloslaborda-code/CIF.git
cd CIF
npm install
npm start
```

Abre http://localhost:4200.

Para generar la versión para publicar:

```bash
npm run build
```

Deja la aplicación en `dist/cif/browser/`. Son ficheros estáticos (HTML, JS y CSS): se pueden servir desde cualquier servidor web, porque no hace falta backend.

## Guía de uso paso a paso

La aplicación es un asistente de cinco pasos. La barra de arriba enseña en qué paso estás y un resumen de cada uno, y deja volver a los anteriores. Las capturas son de una red de agua con 9460 registros y 44 sensores, agrupados en un contexto «Por magnitud» con 5 particiones.

Con **Cargar configuración** y **Guardar configuración** (arriba a la derecha) se guarda todo lo elegido en un JSON. Cargado con el mismo CSV, da exactamente el mismo resultado.

### Paso 1 · Datos

![Paso 1: elegir el formato y el fichero](docs/capturas/01-datos.png)

Elige cómo vienen los datos y los ficheros (se pueden arrastrar):

- **Una fila por lectura (formato largo):** uno o varios CSV con el momento, el sensor y el valor en cada fila. Se pivotan y se fusionan por tipo. En «Nombres de las columnas del CSV» se cambian los nombres de las columnas si no son los de la Universidad.
- **Una tabla ya hecha (ya pivotado):** un solo CSV con una fila por momento y una columna por sensor (por ejemplo, el `dataset.csv` que se guarda en el paso 2). Puede no tener columna de fecha: entonces se marca «El CSV no tiene columna de fecha» y cada fila se identifica por su número de registro.

Pulsa **Leer los datos y continuar**. Si falta algún dato, la tabla no se hace y se dice en qué registros (ver [Datos que faltan](#datos-que-faltan)).

### Paso 2 · Preparar

![Paso 2: rango, procesado, tabla y z-score](docs/capturas/02-preparar.png)

Nada de esto vuelve a leer el CSV:

- **Rango de registros:** con qué registros se entrena y, si se quiere, otro rango que se analiza con esos mismos árboles (ver [Rango de registros](#rango-de-registros)).
- **Procesado de características:** operaciones para crear, juntar o quitar columnas (ver [Preparación de datos](#preparación-de-datos)).
- **La tabla que se va a analizar:** cuántas filas y columnas tiene. Se puede ver y descargar.
- **Normalización z-score:** opcional (ver [Normalización z-score](#normalización-z-score)).
- **Filtro** (solo en formato largo): por tipo de medida (`name`), aulario (`alias`) o sensor (`uid`).

### Paso 3 · Contextos

![Paso 3: contextos y particiones](docs/capturas/03-contextos.png)

Un **contexto** es una forma de mirar la instalación (por tipo de medida, por edificio, por zona…) y sus **particiones** son los grupos de sensores que salen al mirarla así. Cada partición tiene un nombre, un peso y sus columnas.

Se pueden crear a mano («Contexto vacío» y «+ Partición») o con «Contexto automático», que agrupa las columnas por tipo de medida (formato largo) o por el prefijo de su nombre (tabla ya hecha). Se puede tener más de un contexto. Sin contextos solo se calcula el IF global, sin RI ni II.

### Paso 4 · Ajustes

![Paso 4: parámetros del Isolation Forest](docs/capturas/04-ajustes.png)

Parámetros del Isolation Forest: número de árboles, umbral, tamaño de muestra y semilla. Vienen puestos los del artículo (ver [Parámetros](#parámetros)). Marcando «Usar siempre esta semilla», cada ejecución da el mismo resultado.

Pulsa **Ejecutar el CIF y ver los resultados**.

### Paso 5 · Resultados

Arriba, el resumen: registros analizados, anomalías globales y anomalías CIF. Debajo, seis pestañas. Cada fila se identifica por su número de registro.

Al pasar el ratón por un gráfico se ven los valores exactos de ese punto. Con el teclado, las flechas pasan de un punto a otro y Escape cierra el recuadro. Todos los gráficos tienen además una tabla con los mismos datos («Ver los datos en una tabla»).

#### Tabla

![Tabla CIF](docs/capturas/05-tabla.png)

La tabla CIF, como la Tabla 5 del artículo, entera: todas las filas (por páginas) y todas las columnas del CSV de resultados. Por defecto se ordena por score del IF global; también se puede ordenar por número de registro, II o RI, filtrar (todos, anomalía en alguna partición, solo anomalías CIF o solo anomalías globales) e ir directamente a un registro. Solo se colorean las anomalías: cuanto más rojo, más score.

#### Mapa RI–II

![Mapa RI–II](docs/capturas/06-mapa.png)

Como la Fig. 9 del artículo: un círculo por cada registro que es anomalía en alguna partición, según su II (horizontal) y su RI (vertical); el tamaño es el score global. Se fijan un corte de RI y otro de II: los que quedan por encima de los dos son **anomalías CIF** (rojos) y el resto no (verdes). No tienen por qué coincidir con las anomalías globales.

#### En el tiempo

![Score a lo largo del tiempo](docs/capturas/07-tiempo.png)

El score de cada registro, en orden, con la línea del umbral. Los puntos rojos marcan los registros que lo superan. En el desplegable se elige el score del IF global o el de una partición.

#### Histograma

![Histograma de scores de una partición](docs/capturas/08-histograma.png)

Cuántos registros tienen cada score, en barras de 0,01 que van del score más bajo al más alto. El umbral va marcado con una línea y los registros que lo superan salen en rojo. El desplegable es el mismo que el de «En el tiempo»: al cambiarlo en una pestaña cambia también en la otra.

#### Contextos

![Comparación de contextos y particiones](docs/capturas/09-contextos.png)

Qué ve cada contexto (filas con alguna anomalía y cuántas anomalías globales detecta) y, para cada partición, sus columnas, anomalías, score medio y máximo y su semilla.

#### Descargas

![Descargas](docs/capturas/10-descargas.png)

La tabla CIF, el resumen por partición y la configuración con el modelo (ver [CSV y JSON de salida](#csv-y-json-de-salida)). Desde aquí también se usan estos árboles con otros datos (siguiente apartado).

## Analizar otros datos con un modelo ya entrenado

Se entrena con unos datos que se dan por buenos (por ejemplo, enero) y se analizan otros (por ejemplo, febrero) con **los mismos árboles**, sin volver a construirlos. Así se mide cuánto se aparta febrero de lo visto en enero. Hay tres formas:

1. **En el mismo CSV:** en el paso 2, el rango de entrenamiento es enero; se marca «Analizar otro rango con los árboles del entrenamiento» y se elige febrero como rango de ejecución.
2. **Con otro CSV, en la misma sesión:** en «Descargas», «Usar estos árboles con otros datos». Se vuelve al paso 1 para cargar los datos nuevos (o se elige otro rango en el paso 2) y en el paso 4 se pulsa «Analizar con el modelo y ver los resultados».
3. **Con otro CSV, otro día:** se descarga «Configuración y modelo» (el JSON lleva los árboles) y, más tarde, se carga con «Cargar configuración» antes de leer los datos nuevos.

Con un modelo fijado, los parámetros, el umbral y los contextos son los del modelo: lo que se ponga en los pasos 3 y 4 no cuenta. Si el modelo se entrenó con z-score, los datos nuevos se normalizan con la media y la desviación del entrenamiento; las columnas de más que traigan se ignoran. En el paso 4, «Quitar el modelo y entrenar de nuevo» vuelve a entrenar.

## CSV de entrada

Los datos de prueba no están en el repositorio (ver [Qué no está en el repositorio](#qué-no-está-en-el-repositorio)): hay que usar unos propios con uno de estos dos formatos.

### Formato largo

Con cabecera. Por ejemplo:

```
"timestamp","name","uid","value","alias",...
"2026-10-01T00:00:00.000Z","electricityfacility","6339567","1","Aulario I",...
```

Las columnas `description`, `nombre_interno` y `names` se ignoran. `alias` solo se usa para filtrar por aulario y para `columnas.csv`.

### Ya pivotado

La primera columna es el timestamp y el resto son columnas de datos. Si se marca «El CSV no tiene columna de fecha», todas las columnas son datos. El separador (`;` o `,`) se detecta solo y los números pueden llevar coma decimal (`12,5`, `1,72E-02`), pero no separador de miles. Las filas se usan en el orden del fichero.

```
Caudal1 (m³/h);Caudal2 (m³/h);Presión red (mca);...
12,5;8,1;41,2;...
```

No puede faltar ningún dato: si hay celdas vacías (también la fecha) o filas más cortas que la cabecera, no se carga (ver «Datos que faltan»). Las filas vacías del final, que a veces deja Excel, no cuentan. También da error si hay columnas o timestamps repetidos o si una fila tiene más celdas que la cabecera. Un `2_fusionado.csv` ya viene preparado: si se vuelve a cargar con el procesado por defecto, da error porque ya tiene la columna `DD`.

**Desde Excel:** «Guardar como» → «CSV UTF-8 (delimitado por comas)». Con el CSV normal se estropean caracteres como `³` o `µ` en los nombres de columna. El CSV tiene que empezar por la cabecera. Con el formato «General», Excel guarda como mucho 11 caracteres por número; para conservar todas las cifras, pon antes formato de número con 15 decimales.

### Datos que faltan

El Isolation Forest no puede ejecutarse si faltan datos, y los nulos se tratan **antes** de cargar el CSV: la herramienta no rellena nada. Si falta algún dato, dice cuántos registros y celdas faltan y en cuáles, con sus columnas:

```
datos.csv: faltan datos en 3 registros (5 celdas vacías). Isolation Forest no puede ejecutarse si faltan datos: trata los nulos antes de cargar el CSV.
En el registro 42589 faltan datos (columna "Caudal2 (m³/h)").
…
```

- **Ya pivotado:** el CSV no se carga.
- **Formato largo:** los huecos aparecen al pivotar, cuando un sensor no tiene lectura en un momento. Se avisa con el registro y el momento («En el registro 5 (2026-10-01T00:20:00.000Z) faltan datos…») y se puede ir al paso 2 para cambiar el filtro o elegir un rango de registros sin huecos.

Si el procesado de características deja celdas vacías (por ejemplo, sacar el día de una columna que no es una fecha), también es un error, que apunta a las operaciones.

Todas las columnas tienen que ser numéricas, porque el Isolation Forest solo trabaja con números. Si alguna tiene un valor que no es un número, la tabla no se hace y se dice qué columnas son.

## Parámetros

Todos los valores por defecto son los del artículo.

**Datos (pasos 1 y 2)**

| Parámetro | Por defecto | Significado |
|---|---|---|
| Columna timestamp | `timestamp` | Momento de la medida |
| Columna id | `uid` | Identificador del sensor |
| Columna valor | `value` | Valor medido |
| Columna tipo | `name` | Tipo de dato |
| El CSV no tiene columna de fecha | no | Solo con «Una tabla ya hecha». Todas las columnas son datos y cada fila es su número de registro |
| Rango de entrenamiento | toda la tabla | Con qué registros se construyen los árboles (incluidos los dos extremos) |
| Rango de ejecución | ninguno | Opcional: otros registros que se analizan con los árboles del entrenamiento. Sin él, se analiza el rango de entrenamiento |
| Procesado de características | DD, MM, HH y MIN | Operaciones que se aplican en orden. Por defecto, las del experimento del artículo: día, mes, hora y minuto de la fecha. Sin columna de fecha, ninguna |
| Z-score | no | Normaliza todas las columnas con la media y la desviación del entrenamiento o con unas guardadas |

**Isolation Forest (paso 4)**

| Parámetro | Por defecto | Significado |
|---|---|---|
| Número de árboles | `10` | Árboles del bosque |
| Umbral | `0.70` | Una fila es anomalía si su score es **mayor** que el umbral |
| Tamaño de muestra | `256` | Filas al azar con las que se entrena cada árbol (si hay menos, se usan todas) |
| Semilla | al azar | Marcando «Usar siempre esta semilla», cada ejecución da el mismo resultado. La partición *k* usa semilla + *k* |
| Quitar columnas constantes | sí | Un sensor que vale siempre lo mismo acerca todos los scores a 0,5 en el IF de Emilia, y las anomalías no llegan al umbral |

**Anomalía CIF (paso 5, pestaña «Mapa RI–II»)**

| Parámetro | Por defecto | Significado |
|---|---|---|
| Corte de RI | `0.25` | Es anomalía CIF si RI es mayor que este valor… (el del artículo) |
| Corte de II | el umbral del IF (`0.70`) | …e II es mayor que este. II es la media de scores que superan el umbral, así que siempre es mayor que él: un corte más bajo no separaría nada |

Los cortes cambian el mapa, la columna «Anomalía CIF» de la tabla y el CSV, y se guardan en el JSON de configuración.

## Preparación de datos

Es la preparación de datos del artículo (`core/logica/preparar.ts` y `fusionar.ts`). Sus fases se aplican en el orden de la Fig. 1: procesado de características, valores nulos y contextos. Antes se aplica el rango de registros y se comprueba que no falta ningún dato. Al final, todas las columnas tienen que ser numéricas.

1. **Procesado de características.** Una lista de operaciones que se aplican una detrás de otra:
   - **Extraer:** saca de una fecha el día, el mes, el año, la hora, el minuto o el día de la semana (1 = lunes … 7 = domingo), o un trozo de un texto.
   - **Combinar:** junta dos columnas en una nueva (`zona1` y `bomba` → `zona1_bomba`).
   - **Eliminar:** quita una columna.
   - **Añadir:** crea una columna con el mismo valor en todas las filas.

   Por defecto se hace lo mismo que el artículo en su experimento: sacar DD, MM, HH y MIN del timestamp. Las columnas nuevas van al final de la tabla y se pueden usar en los contextos. El timestamp nunca es una característica: solo identifica la fila.
2. **Valores nulos.** Se tratan antes de cargar el CSV, no en la herramienta (ver «Datos que faltan»).

Lo que el artículo no concreta y se ha decidido aquí:

- **Combinación:** une los dos valores como texto con `_`. El resultado no es un número, así que la tabla da error si esa columna se queda.
- **Fechas:** se leen tal como están escritas en el CSV (ISO o `DD/MM/YYYY HH:MM:SS`), sin cambiar de zona horaria.

## Rango de registros

`core/logica/rango.ts`. Un registro es una fila de datos del CSV, numerada desde 1 (en el formato largo, una fila de la tabla alineada después del filtro). En el paso 2 se eligen, con los dos extremos incluidos:

- **Entrenamiento:** los registros con los que se construyen los árboles y se calculan la media y la desviación del z-score. Tienen que ser datos que se dan por buenos y sin huecos. Si no hay rango de ejecución, son también los que se analizan.
- **Ejecución** (opcional, «Analizar otro rango con los árboles del entrenamiento»): los registros que se analizan con esos árboles. Pueden solaparse con los de entrenamiento.

Además:

- **Se conserva la numeración:** si el rango empieza en el 8929, la primera fila es el registro 8929 en los avisos, la tabla, los gráficos y el CSV de resultados.
- **Se aplica antes de buscar huecos:** en el formato largo, lo que falte fuera del rango no impide analizar lo de dentro. Con un CSV ya pivotado no sirve para eso, porque un CSV con huecos no se carga.
- Al guardar el dataset en columnas con un rango, solo van esas filas; en el fichero, la primera vuelve a ser el registro 1.

## Normalización z-score

`core/logica/normalizar.ts`. Opcional, en el paso 2. Cambia cada valor por (valor − media) / desviación de su columna, para usar el mismo dataset, con los mismos números, en otros algoritmos que necesitan los datos normalizados. Al Isolation Forest no le cambia las anomalías (corta cada columna entre su mínimo y su máximo).

- **Todas las columnas** de la tabla que recibe el IF, después del procesado.
- **Desviación poblacional (÷N)**, como `StandardScaler` de scikit-learn. Una columna constante (desviación 0) queda a 0.
- **Parámetros:** la media y la desviación pueden ser las del rango de entrenamiento o unas guardadas («Cargar parámetros…»). Así, febrero se normaliza con los parámetros de enero y todo tiene la misma forma estadística. Si a los parámetros les falta una columna de la tabla, es un error; si traen columnas de más, se avisa. Los parámetros cargados se mantienen al cambiar de CSV.
- **Ficheros:** `parametros_zscore.csv` (`columna;media;desviacion`, con todas las cifras) y `dataset_normalizado.csv`. Este último se puede volver a cargar como «Una tabla ya hecha» sin normalizar otra vez.

## CSV y JSON de salida

| Fichero | Dónde | Contenido |
|---|---|---|
| `dataset.csv` | Paso 2 (solo con CSV largo) | El dataset en columnas para volver a cargarlo como «Una tabla ya hecha» sin pivotar otra vez: columnas `tipo_uid`, con el filtro y el rango aplicados, sin procesado. Solo se guarda si no le faltan datos. Al cargarlo da lo mismo que el CSV largo |
| `1_pivotado.csv` | Paso 2 | Una fila por momento y una columna por sensor, sin separar por tipo |
| `2_fusionado.csv` | Paso 2 | La tabla preparada: columnas `tipo_uid` (p. ej. `electricityfacility_6339567`) más las del procesado. Sin z-score. Se puede cargar directamente en el visualizador de Emilia |
| `columnas.csv` | Paso 2 | Qué sensor y qué aulario hay detrás de cada columna |
| `parametros_zscore.csv` | Paso 2 (con z-score) | Media y desviación de cada columna (`columna;media;desviacion`). Se puede volver a cargar para normalizar otros datos igual |
| `dataset_normalizado.csv` | Paso 2 (con z-score) | La tabla que recibe el IF, normalizada, con todas las cifras y punto decimal |
| `4_cif_semilla-N.csv` | Paso 5 | Tabla CIF: `registro`, `timestamp` (solo si hay fecha), `anomalia` (global), `anomalia_cif`, `score`, `ii`, `ri` y el valor de cada partición. II y las particiones donde no es anomalía van en blanco |
| `4_cif_particiones_semilla-N.csv` | Paso 5 | Resumen por partición. El score medio es el de sus anomalías (en blanco si no tiene ninguna) |
| `configuracion_semilla-N.json` | Arriba o paso 5 | Columnas, si el CSV tiene fecha, filtro, rangos de entrenamiento y de ejecución, procesado de características, z-score con sus parámetros, parámetros del IF, semilla, contextos y cortes de RI e II. Descargado desde el paso 5 lleva también el **modelo** (los árboles), y ocupa unos MB. Los JSON antiguos siguen funcionando: si no traen procesado, no se procesa nada, para repetir el resultado de entonces; si traen relleno, se ignora |

`dataset.csv`, `1_pivotado.csv`, `2_fusionado.csv` y `dataset_normalizado.csv` usan el formato del visualizador de Emilia: separador `;` y fecha `DD/MM/YYYY HH:MM:SS`, con la hora tal cual viene en el CSV de entrada. Sin columna de fecha, la primera columna es `registro`. Los CSV de datos no llevan metadatos para no romper ese formato; la semilla va en el nombre del fichero y en el JSON.

## Estructura del código

```
src/app/
├── core/
│   ├── lib/isolation-forest/            librería de Emilia Rouanet (sin modificar)
│   └── logica/                          funciones puras, sin Angular
│       ├── leer-csv.ts                  lectura de los CSV con PapaParse y aviso de celdas vacías
│       ├── pivotar.ts                   pivotado y exportación a CSV
│       ├── fusionar.ts                  fusión por tipo y orden de la preparación de datos (Fig. 1)
│       ├── rango.ts                     rangos de entrenamiento y de ejecución
│       ├── preparar.ts                  procesado de características
│       ├── normalizar.ts                z-score y sus parámetros
│       ├── filtrar.ts                   filtro por tipo, sensor y aulario; columnas.csv
│       ├── contextos.ts                 contextos, particiones y su validación
│       ├── semilla.ts                   generador con semilla y sustitución de Math.random
│       ├── cortes.ts                    cortes de RI e II y anomalía CIF
│       ├── histograma.ts                barras del histograma de scores
│       ├── aplicar-isolation-forest.ts  parámetros y llamada al IF de Emilia
│       ├── modelo.ts                    guardar y volver a montar un bosque entrenado
│       ├── cif.ts                       IF global, IF por partición, RI, II y exportación
│       └── configuracion.ts             JSON de configuración y modelo (guardar y cargar)
├── pagina-principal/                    el asistente de cinco pasos
├── ui/                                  barra de pasos y pestañas
├── vista-previa/                        primeras filas de una tabla
├── panel-preparacion/                   procesado de características (paso 2)
├── panel-filtros/                       filtro de lecturas (paso 2)
├── panel-rango/                         rango de registros (paso 2)
├── editor-contextos/                    contextos y particiones (paso 3)
├── resultados/                          resumen y pestañas (paso 5)
├── tabla-cif/                           tabla CIF
├── comparacion-particiones/             comparación de contextos y particiones
└── graficos/                            gráficos en SVG hechos a mano (líneas, burbujas e histograma)
```

El Isolation Forest es la librería de Emilia Rouanet Feliu, copiada **sin cambios** de su proyecto *Isolation Forest Visualizer*. La semilla se consigue sustituyendo `Math.random` solo mientras se ejecuta su código (`core/logica/semilla.ts`), y el modelo se guarda leyendo los campos públicos de su bosque (`core/logica/modelo.ts`), sin tocar la librería.

Los gráficos no usan librería a propósito:

- **Fidelidad al artículo:** reproducen la Fig. 9 tal cual, algo difícil de conseguir ajustando el estilo de una librería.
- **Accesibilidad:** son SVG, que se pueden recorrer con teclado, y cada uno tiene su tabla alternativa. Las librerías habituales (Chart.js, ECharts) dibujan en un `<canvas>`, que un lector de pantalla no puede leer.
- **Sin dependencias nuevas:** la aplicación pesa menos y no depende de que una librería siga siendo compatible con Angular.

## Qué no está en el repositorio

- **Los datos** (`datasets/`): los CSV de sensores de la Universidad de Alicante ocupan más de 1 GB y GitHub no admite ficheros de más de 100 MB. Para probar la aplicación hay que usar un CSV propio con uno de los formatos de [CSV de entrada](#csv-de-entrada).
- **Las pruebas automáticas** (`pruebas/`): por eso `npm test` y `npm run comparar` no funcionan en una copia clonada.

## Créditos y licencia

- **Método:** *Contextual Isolation Forests: Contextual anomaly detection in water distribution networks using semantic partitioning*, de Saavedra, Arnau, Berna y Calatayud.
- **Isolation Forest:** librería de Emilia Rouanet Feliu, de su proyecto *Isolation Forest Visualizer*.
- **Aplicación:** Carlos Laborda Martínez.

El código de este proyecto se distribuye bajo la licencia MIT. Consulta el archivo [LICENSE](LICENSE) para más detalles.

**Excepción:** la carpeta `src/app/core/lib/isolation-forest/` es la librería de Emilia Rouanet Feliu. Se incluye sin cambios y con permiso de su autora, que solo pide que se la mencione. No está cubierta por la licencia MIT de este proyecto: si reutilizas esa carpeta, menciona a Emilia Rouanet Feliu como autora.
