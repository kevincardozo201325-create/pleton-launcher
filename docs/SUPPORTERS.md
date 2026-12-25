# Lista de apoyo

El botón **Apoyar** de PLETON abre un panel con el enlace de PayPal y la lista de personas que más donaron. La app lee esa lista desde `docs/supporters.json` en la rama `main` de GitHub. No hace falta publicar una versión nueva para actualizarla.

PayPal.Me no entrega la lista de donantes de forma pública. Por eso la lista se edita a mano cuando llega una donación.

## Formato

`docs/supporters.json` es una lista JSON:

```json
[
  { "name": "Ana", "amount": 25, "currency": "EUR" },
  { "name": "Carlos", "amount": 10, "currency": "USD" },
  { "name": "Anónimo", "amount": 5 }
]
```

- `name`: nombre que se muestra. Usa "Anónimo" si la persona no quiere aparecer con su nombre.
- `amount`: cantidad donada. La app ordena de mayor a menor.
- `currency`: código de la moneda (`USD`, `EUR`, `ARS`, `MXN`, etc.). Si falta, se usa `USD`.

Pide permiso antes de agregar a alguien a la lista. Para ocultar un nombre de la lista, quita su fila del archivo y haz commit a `main`.
