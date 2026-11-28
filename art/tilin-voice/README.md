# Voz de Tilin (AUD-02)

- **Voz:** perfil clonado «TILIN» de Voicebox, en el PC de Jorell (API local `127.0.0.1:17493`,
  motor `qwen`, idioma español). Sin efectos: es la voz del perfil tal cual.
- **Guion:** `src/config/voices/tilin.json`. Es el mismo archivo que usa el juego: cada evento
  (golpe suave, fuerte, patada, recibir golpe, derribo, provocación, canto sónico, súper, inicio
  de round, victoria y derrota) tiene una o varias líneas que se alternan.
- **Script:** `python scripts/generate-tilin-voice.py [tomas] [archivo ...]`. Por línea pide varias
  tomas, las transcribe con el Whisper de Voicebox, se queda con la que mejor coincide con el
  texto (la más corta si empatan), recorta silencios y normaliza a −1 dBFS.
- **Salida:** `public/assets/characters/tilin/voice/<archivo>.wav`.
- **Tomas elegidas:** `takes.json` (texto, lo que entendió Whisper, puntaje, duración e id de la
  generación en Voicebox, para volver a escucharla o regenerarla).

Para cambiar una frase: editar el texto en `tilin.json` y regenerar solo ese archivo, por ejemplo
`python scripts/generate-tilin-voice.py 4 taunt-2`.
