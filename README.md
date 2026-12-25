# Conexiones

Versión en español del juego de palabras _Connections_: agrupa 16 palabras o imágenes en 4 grupos de 4. Cada día se abren rompecabezas nuevos a la medianoche y los dos jugadores reciben los mismos, así que pueden comparar resultados con el botón **Compartir**.

Juega en <https://ernestor.github.io/conexiones/>.

## Cómo se juega

- Toca cuatro fichas y pulsa **Enviar**. Si forman un grupo, se agrupan en una barra de color.
- Tienes cuatro errores. Si tres de las cuatro son correctas verás **¡Casi!**.
- Si te atoras, pulsa **Pista**. Hay tres por partida y cada una dice más: una idea, dos fichas que van juntas y el nombre de un grupo. No cuentan como errores; al final y al compartir se ve cuántas usaste.
- Los colores indican la dificultad: amarillo (fácil), verde, azul y morado (difícil).
- Un día puede tener varios rompecabezas: fácil, media, difícil y de pictogramas. Arriba del tablero se cambia de uno a otro.
- En **Archivo** hay un calendario con tus resultados de cada día, la lista de los rompecabezas que ya se abrieron y un botón **Aleatorio**. Los de días que no han llegado están bloqueados hasta la medianoche.
- La racha cuenta días: basta con ganar uno de los rompecabezas del día.
- Al ganar se oye estallar un cañón de confeti y después una melodía corta. El botón del altavoz, junto a **¿Cómo se juega?** y en la pantalla final, apaga o enciende el sonido.
- Algunos rompecabezas son especiales de **pictogramas**: las 16 fichas son dibujos en lugar de palabras. Los grupos se arman por lo que muestran o por sus nombres en español, que aparecen al terminar.
- La carita junto al título abre la sección para **niños**, con un rompecabezas más fácil cada día, de palabras o de dibujos, y un calendario para jugar los de otros días. No cuenta para las estadísticas ni para la racha. El título regresa al juego de siempre.
- En fechas especiales, como **Navidad**, los rompecabezas del día son temáticos: llevan el ícono de su tema y se distinguen en el archivo y en el calendario.

## Instalar en el teléfono

Conexiones se puede instalar como app: se abre en pantalla completa y, después de abrirla una vez con internet, funciona sin conexión.

- **iPhone:** en Safari, toca **Compartir** (puede estar en el menú de la página) y luego **Agregar a Inicio**. La app empieza sin el progreso de Safari, porque iOS guarda sus datos aparte.
- **Android:** en Chrome, abre el menú **⋮**, toca **Instalar y crear acceso directo** o **Agregar a la pantalla principal** y luego **Instalar**. El progreso de Chrome se conserva.

Con internet, cada vez que se abre busca primero la versión más reciente. [Aquí se explica cómo y por qué](./docs/adr/0009-offline-play-asks-for-the-newest-deploy-first.md).

## Desarrollo

Requiere Node 24 y pnpm.

```sh
pnpm install
pnpm dev              # http://localhost:3000/conexiones/
pnpm check            # typecheck + lint + tests + validación de rompecabezas
pnpm build            # sitio estático en dist/client
pnpm preview          # sirve el build de producción
pnpm smoke            # prueba de extremo a extremo con Playwright (requiere `pnpm exec playwright install chromium-headless-shell`)
```

Los rompecabezas viven en `puzzles/NNN.json`, un archivo por rompecabezas. Cada uno lleva en `date` el día en que se abre, y un día tiene como máximo uno de cada tipo. `pnpm schedule:puzzles` muestra el calendario y lo que falta, y [también pone las fechas](./tools/puzzle-pipeline/README.md#dates). Los temas están en `src/data/themes.json`; [aquí se explica cómo crear uno](./tools/puzzle-pipeline/README.md#themed-puzzles). El formato y las reglas de calidad están en [CLAUDE.md](./CLAUDE.md).

## Despliegue

Los cambios llegan a `main` solo por pull request, también los del dueño. Al fusionar uno, GitHub construye el sitio, lo prueba completo y lo publica en GitHub Pages con el flujo de trabajo en `.github/workflows/deploy.yml`. Si una prueba falla, no se publica y el sitio sigue como estaba. Si fusionas otro mientras se construye o se prueba, ese despliegue se cancela y solo sigue el nuevo; si ya se estaba publicando, termina y el nuevo va después.

Para publicar aunque falle una prueba: en GitHub, **Actions → Deploy to GitHub Pages → Run workflow**, marca **Publish without the full tests** y confirma. Ninguna fusión lo cancela. Si hay otro despliegue en curso, espera a que acabe; si tienes prisa, cancela ese, pero solo mientras se construye o se prueba. Si ya va en `deploy`, deja que termine (cerca de un minuto). No fusiones nada hasta que termine: publicaría también ese cambio sin probarlo. Para reintentar un despliegue fallido, usa **Re-run all jobs**.

## Licencias

Los pictogramas se dibujan con la fuente [Noto Emoji](https://fonts.google.com/noto/specimen/Noto+Emoji) de Google, bajo la [SIL Open Font License 1.1](./licenses/noto-emoji-OFL-1.1.txt); el sitio sirve solo el subconjunto de glifos que usan los rompecabezas publicados. El ícono que distingue a los rompecabezas de pictogramas (😛) es el contorno de esa misma fuente, incluido como SVG en `src/components/PictogramIcon.tsx`; los íconos de los temas también, en `src/data/theme-icons.json`.
