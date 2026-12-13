<img src="assets/icon.svg" width="54" height="56" alt="">

# Pipe Dream · MIDI orchestra

[**Play on measurement.works**](https://measurement.works/pipedream/) · [Offline player](https://github.com/DigiBugCat/pipedream-midi/releases/latest/download/Pipe-Dream.html) · [Download the assets](https://github.com/DigiBugCat/pipedream-midi/releases/latest/download/pipedream-assets.zip)

An independent browser interpretation of the kinetic orchestra in Animusic’s _Pipe Dream_. Drop a MIDI file onto the stage or play the instruments yourself. The room, bearings and mechanisms run in WebGL. Your files stay on your device.

![Clockwork Overture in the WebGL player](assets/player.webp)

## Play

- Press **Play** to start _Clockwork Overture_, an 85-second original MIDI piece composed with AI for the seven machines. Click the title for the six-part _Pipe Dream_ MIDI reconstruction or to save the example score.
- The [release downloads](https://github.com/DigiBugCat/pipedream-midi/releases/latest) include a single offline HTML player, the static web build and an asset pack. For the offline player, save **Pipe-Dream.html** and open it in a recent Chrome browser.
- **Options → MIDI sound bank** switches between **Workshop** and **General MIDI**. Workshop is the default. It gives the vibraphone, marimba, rail, chimes and standard kit their own resonances. General MIDI plays the plain notes through GeneralUser GS. The sound bank applies to MIDI playback, live playing and movie exports. The original film and its soundtrack are not included.
- Use **Open MIDI** or drop files on the room. For a ZIP collection you can search the list and choose which tracks to load. Supported inputs include Standard MIDI formats 0, 1 and 2, karaoke MIDI and RIFF MIDI. A file needs at least one playable note. Type 2 patterns play sequentially.
- **Mix** changes the sound, physical machine, level, mute and solo state of each MIDI channel. Choosing another machine does not transpose the audio. A MIDI bank can be loaded from Options as SF2, SF3 or DLS.
- **Play live** turns the computer keys A W S E D F T G Y H U J K into a chromatic octave. Choose an instrument, tap the on-screen piano, or click a part of the machine. The Connect MIDI button requests access to external inputs only when pressed.
- **Auto camera** follows the performance. Drag to orbit, use Shift and drag to pan, and scroll or pinch to zoom. Use 1–8 for fixed views and C to resume direction.
- **Options → Export video** renders the current camera and sound to a 16:9 MP4 or WebM at 540p, 720p, 1080p, 1440p or 2160p. Select 24, 30 or 60 fps and an optional range in seconds. The file is rendered at normal speed regardless of preview speed. Motion blur samples five positions per frame and takes longer. The player uses browser codecs and reports an error if the selected output is unavailable.

Space toggles playback, the arrows seek ten seconds, R restarts, L repeats, M mutes, F enters fullscreen, H toggles controls, and **?** opens the shortcut list.

## What drives the animation

The six-part MIDI interpretation of the 203.04-second animation reconstructs 2,364 launches. Each triple bearing plucks two strings and hits a small drum, giving 3,862 modeled contacts across the room. **Save MIDI cues** writes one note per bearing at its first contact. Select **Mix** to change the instruments. Pitches, dynamics and the camera positions are estimates, especially where several instruments play together.

SpessaSynth plays the selected sound bank. The renderer matches MIDI programs and drum notes to the two triples, drum kit, marimba, chimes, monorail and an added pipe organ. The center wheel uses metal bars for vibraphone parts, wooden bars for marimba parts and ivory and ebony keys for piano parts. A score mixing those parts on a single wheel gives the keyboard priority, then metal bars. The visual keys cover a finite register, so some pitches share stations or octaves. The audio retains the requested pitches, timing, controllers, bends and program changes. A 450 ms warm-up on seeks approximates the envelope of a note that started well before the new position.

Workshop synthesizes the bar, chime and triple voices from individually tuned oscillations, with no recorded samples from the movie. The high ping of a gold bar rises just three semitones per octave. A softer stroke excites less of that bright attack. The short wooden rail resonance fades much faster. In the built-in remix, the second pluck and the pad strike sound 399 and 592 ms after each triple's first contact. The mixer applies those responses only to the original triple voices. Imported files, including reimported cue sheets, play the notes in the file.

The spinning stand carries two cymbals, a cowbell and two woodblocks. It turns before a scored hit and reacts after an unpredictable live hit. On the rail, moving carriers are spaced to meet upcoming notes. A passage too dense to fit on the belt uses fixed bars. A manual camera or a seek always reconstructs the current motion directly from the playhead.

For files, ballistic paths are solved relative to future contacts. A short lead-in lets the first bearing launch before the first note. Live input starts at impact to avoid delaying a musician. Scrubbing reconstructs the machine state at the requested score time. The original edit has 18 takes. The remix follows that edit unless the mix moves or silences a part. For an imported score, the camera follows phrasing, activity and tempo. The remix uses four seconds of audio history on seeks so long chime tails survive a change of source.

## Develop

Use a current version of Node.js compatible with Vite 8 and npm. Chrome with WebGL 2 is recommended. Web MIDI and live AudioWorklet support depend on the browser and its security settings. Localhost or HTTPS is recommended for hardware input. The keyboard works independently of a device.

```sh
npm ci
npm run dev
```

For local comparison only, you can supply your own matching 3:23 recording with FFmpeg before running `npm run dev`. Press **B** to switch between that recording and the MIDI reconstruction. The web and portable builds exclude the recording, even when it is present locally.

```sh
npm run soundtrack -- "/path/to/Pipe Dream.webm"
```

### Build and test

```sh
npm run check
npm run portable
npm run test:site
npm run test:browser
npm run check:geometry -- 960
npm run cues
python3 scripts/package.py
```

### Assets

The [asset pack](https://github.com/DigiBugCat/pipedream-midi/releases/latest/download/pipedream-assets.zip) contains the complete GeneralUser GS and Workshop sound banks, material textures, instrument and camera images, the MIDI demo, the reconstructed cue sheet and notices. The 3D models are generated from [the scene code](src/scene). The [demo MIDI](public/Clockwork-Overture.mid) and [Workshop bank](src/assets/Foundry.sf2) are also in the repository.

For static hosting, the production build splits the larger bank into 16 MiB pieces, then joins them in order at playback. The packaging step checks that the reassembled bytes match the original. It writes the downloads to `dist/release/`.

The site is written to `dist/site/`. Run `npm run preview` to serve that build. The portable version is `dist/portable/Pipe Dream.html` and can be opened without a server. The browser smoke test uses local Google Chrome through Playwright. It checks playback, MIDI and live audio samples, seeking, a real short movie download, camera selection, and phone layout. The synthesis tests include six GeneralUser MIDI fixtures plus checks on specific partials, decay times, stereo placement, kit selection and the live processor. The optional geometry scan checks the exposed paths against the moving meshes of the three bundled performances. It defaults to 240 samples per second. Pass 960 for a finer check. Unusual MIDI files can exceed the physical capacity of the modeled machines.

`npm run compose` regenerates the example MIDI. `npm run cues` writes the six-track cue sheet to `dist/performances/`.

Use `npm run voices` to regenerate the Workshop SoundFont. With FFmpeg installed, `npm run listen` writes a 20-second comparison to `dist/performances/` in WAV, AAC and self-contained HTML. Each instrument plays the same six-note phrase at −17 LUFS. The order is the previous General MIDI marimba, gold vibraphone, rosewood marimba, rail xylophone and tubular bells.

The texture generator in `scripts/surfaces.py` uses NumPy, SciPy and Pillow. To measure the distance between recorded attacks and modeled contact times, run `python3 scripts/transcription/check.py` with FFmpeg, NumPy and SciPy available.

### Render from the shell

Build the portable version first. The renderer runs the same browser player and encoder in local headless Chrome. Use `--midi -` for standard input. Omit `--midi` to render the default performance.

```sh
npm run render -- --midi public/Clockwork-Overture.mid --out overture.mp4 --height 540 --fps 60
npm run render -- --remix --out remix.mp4 --height 540 --fps 60
npm run render -- --remix --bank general --out plain.mp4 --start 68 --end 78 --camera vibraphone
npm run render -- --help
```

## Credits

Original music and animation by Wayne Lytle and Animusic, © 2001 Animusic. The two web references were [Pipe Dream Port](https://pipedream-port.pages.dev/) and [RCWeb](https://rcweb.live/pipedream/). The player uses Three.js, SpessaSynth, GeneralUser GS by S. Christian Collins and Mediabunny. See [third-party notices](public/NOTICES.txt). The original animation and recording remain the property of their respective rights holders. This project is unaffiliated with Animusic.
