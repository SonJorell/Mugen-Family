# Íconos de la app instalable (MOB-06)

No se generó arte nuevo. `scripts/generate-pwa-icons.py` compone los íconos a partir de dos
ilustraciones que el juego ya usa:

- Fondo: recorte cuadrado de `public/assets/menu/arica-coast.webp` (atardecer en la costanera).
- Figura: busto de `public/assets/menu/tilin-3d.webp` (recorte con transparencia).

Salida en `public/icons/`: `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (figura más
angosta para el recorte circular de Android) y `apple-touch-icon.png` (180 px).

```sh
python scripts/generate-pwa-icons.py   # requiere Pillow
```
