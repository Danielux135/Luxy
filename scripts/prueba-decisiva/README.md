# Prueba física de «Acceso a mis equipos»

Herramienta de un solo uso. Comprueba, en el PC que se controla, qué clics y teclas llegan de
verdad a una ventana abierta como administrador, y si dejan de llegar al retirar el permiso.

**Estado: sin aprobar.** Ni se abre la ventana ni se pone ningún gancho global hasta que Daniel
apruebe el SHA-256 de la ventana y dé su sí, delante del PC y ese mismo día. Los cerrojos están
al principio de `prueba-decisiva.ps1` y de `probar-muerte-gancho-ll.ps1`.

- `ventana-prueba-entrada.cs`: la ventana. Su cabecera explica qué anota, qué no y cómo se cierra.
- `prueba-decisiva.ps1`: comprueba lo previo, lanza la ventana, marca las fases y la cierra.
- `analizar-registro.ps1`: lee lo que escribió la ventana y da un veredicto por criterio.
- `antitrampas.txt`: con uno de estos procesos en marcha no se lanza.
- `ejecutar.sh`: ejecuta un guion con Windows PowerShell 5.1 desde Git Bash.
- `probar-*.ps1`: las pruebas de lo anterior, con `motor-rondas.ps1`,
  `generar-registro-sintetico.ps1` y `hijo-ganchos-locales.ps1`.
- `medir-analisis.ps1`: cuánto tarda el análisis con un registro grande.

La ventana escribe en `datos/` y las pruebas en `salidas/`. Ninguna de las dos se sube.

## Las pruebas

```bash
bash ejecutar.sh probar-rondas.ps1
```

Cada una acaba con «Correctas: N · Fallos: N», menos `probar-muerte-gancho-ll.ps1`, que dice si
los ganchos murieron. Todas salen con 0 sólo si ha ido bien. Ninguna envía entrada al escritorio
ni enseña una ventana.

Sin ganchos:

- `probar-analisis.ps1`: el análisis, con registros sintéticos.
- `probar-rondas.ps1`: el análisis, con pruebas enteras simuladas. Tarda unos minutos.
- `probar-herramienta.ps1`: `comprobar`, `fase` y `cerrar`, con una ventana que no se muestra.
- `probar-arranque.ps1`: la orden con que se lanza la ventana, sin llegar a abrirla.
- `probar-ventana.ps1` y `probar-ventana-oculta.ps1`: la ventana, función a función y construida
  sin mostrarla.
- `probar-ganchos.ps1`: lo que el gancho anota. Su parte con ganchos reales está apagada.

Con ganchos:

- `probar-muerte-gancho.ps1`: que Windows quita los ganchos de un proceso que muere. Son sólo de
  su propio hilo: no ven la entrada de nadie.
- `probar-muerte-gancho-ll.ps1`: lo mismo con los de la ventana, que son **globales**. No se
  ejecuta sin el SHA-256 aprobado y el sí de Daniel.

## El SHA-256

| Archivo                     | Bytes  | SHA-256                                                            |
| --------------------------- | ------ | ------------------------------------------------------------------ |
| `ventana-prueba-entrada.cs` | 74.765 | `C7DB5FFB955F2A1F04C94361994EE1853441C33C6AA66BB1C838171BB4926B21` |

Es UTF-8 con BOM y saltos LF, y el SHA-256 depende de esos bytes: el `.gitattributes` de esta
carpeta impide que git los cambie al descargarla. Para comprobarlo, en Git Bash:

```bash
git show origin/prueba-decisiva-sobremesa:scripts/prueba-decisiva/ventana-prueba-entrada.cs | sha256sum
```
