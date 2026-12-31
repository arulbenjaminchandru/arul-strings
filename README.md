# Arul Strings

An air instrument. Pinch the air to draw a string of light, then pluck it. Runs in the browser with a webcam. Plain JavaScript, no build step, no server code.

**Play it: https://arulbenjaminchandru.github.io/arul-strings/**

## Run it on your computer

The camera needs `https://` or `localhost`, so opening `index.html` by double-click will not work.

    git clone https://github.com/arulbenjaminchandru/arul-strings.git
    cd arul-strings
    python -m http.server 8000

Open http://localhost:8000 and press **Start camera**.

## Hosting

It is a folder of static files with no build step. GitHub Pages serves the `main` branch as it is, so every push goes live. Any other HTTPS host works too. On an HTTPS host it can also be installed as an app from the browser menu, and it works offline after the first full load.

## How it is built

| Step | File | What happens |
|---|---|---|
| See | `js/hands.js`, `tracker.js` | Camera frames go to a Web Worker. MediaPipe Hand Landmarker returns 21 points per hand. Frames are dropped, never queued, so it does not lag behind. |
| Understand | `js/hands.js` (`Gestures`) | A pinch needs thumb, index and middle finger to start, and any two to hold. A gap of up to 0.28 s keeps the string held. |
| Play | `js/app.js` (`sweep`) | If a fingertip's path crosses a string, it plucks. Speed across the string sets loudness. The finger must leave the string before it can pluck again. |
| Pitch | `js/music.js` | `note = 84 - 12 * log2(length / 0.1)`: twice the length is one octave lower. It then snaps to the chosen raga. |
| Sound | `js/audio.js` | 42 piano recordings (21 notes, 2 loudness layers). Veena and tambura use a plucked-string model. Santoor and glass add up partials. |
| Draw | `js/app.js` (`frame`) | One canvas holds camera, strings and sparks, so a recording captures exactly what you see. |

## Change things

- Add a raga: one line in `SCALES` in `js/music.js`.
- Pinch tightness: the numbers `.4`, `.48` and `.52` in `Gestures.hand`.
- Pluck threshold and loudness curve: `sweep` in `js/app.js`.
- After changing a file on a live site, change `V` in `sw.js`.

## Privacy

Camera frames are processed on the device and never uploaded.

## Credits

- Hand tracking: Google MediaPipe Tasks Vision 0.10.21 and the Hand Landmarker model, Apache 2.0 (`vendor/LICENSE`).
- Piano: Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0, trimmed and converted to mono. Keep this credit if you publish the app.
- The idea follows "Air String" by @alapanxart, which credits @yurii17k. The code here is original.
