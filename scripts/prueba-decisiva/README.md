# Prueba física de «Acceso a mis equipos»

Herramienta de un solo uso. Comprueba, en el PC que se controla, qué clics y teclas llegan
de verdad a una ventana abierta como administrador.

**Estado: pendiente de revisión.** No se ejecuta hasta que el revisor apruebe el SHA-256 de
la ventana y Daniel dé su sí, delante del PC y ese mismo día.

| Archivo                     | Bytes  | SHA-256                                                            |
| --------------------------- | ------ | ------------------------------------------------------------------ |
| `ventana-prueba-entrada.cs` | 74.765 | `C7DB5FFB955F2A1F04C94361994EE1853441C33C6AA66BB1C838171BB4926B21` |

La cabecera del archivo explica qué anota, qué no, y cómo se arranca y se cierra.

Es UTF-8 con BOM y saltos LF, y el SHA-256 depende de esos bytes: el `.gitattributes` de esta
carpeta impide que git los cambie al descargarla. Para comprobarlo, en Git Bash:

```bash
git show origin/prueba-decisiva-sobremesa:scripts/prueba-decisiva/ventana-prueba-entrada.cs | sha256sum
```
