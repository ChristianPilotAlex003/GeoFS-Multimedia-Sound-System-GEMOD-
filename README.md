# GeoFS Multimedia Sound System (GEMOD)

An FMOD-style userscript that replaces GeoFS's built-in aircraft audio with layered, per-aircraft sound banks, plus ambience, cabin audio, GPWS callouts, ATC static and more.

**Current version:** `1.5-A330X`

---

## Features

- **Layered engine sound** - separate idle, N1 and TOGA layers that crossfade and change pitch with throttle, with proper startup and shutdown sequences.
- **Per-aircraft sound banks** - each supported aircraft has its own sounds and mixing, selected automatically by aircraft ID.
- **View-aware mixing** - the sound changes between exterior, cockpit, jumpseat, wing and engine camera views.
- **Cockpit and cabin audio** - flap sounds and flap wind, spoiler click, tire noise, rain, cockpit rattle and creak, takeoff configuration warning, seatbelt chime, cabin safety announcements and air conditioning.
- **GPWS callouts and spatial audio** - optional GPWS voice callouts and spatial placement of alarms.
- **APU** - APU sound with an optional "APU required for engine start" interlock.
- **Ambience and environment** - airport ambience, proximity effect for nearby aircraft, and an acoustic chain for realistic filtering.
- **ATC static** - radio static start, loop and stop sounds, plus an in-game ATC panel.
- **In-game settings panel** - engine volume and toggles for the features above, with a configurable hide-panel key.

## Supported aircraft

| Bank | Aircraft |
| --- | --- |
| A320 CEO family | A320 CEO |
| A320neo | A320neo |
| A330 | A330 |
| A330-900neo | A339 |
| A380 | A380 |
| A340 | A340 |
| A350 | A350 |
| B737 NG | Boeing 737 NG |
| B737 MAX | Boeing 737 MAX |
| B777 | Boeing 777 |
| B747-8i | Boeing 747-8i |
| B747-400 | Boeing 747-400 |
| A330-200 GE CF6 | A330-200 (ID `6098`), see below |

Banks are matched by GeoFS aircraft ID, so only the aircraft listed in the script are affected. Other aircraft keep the default GeoFS sound.

### A330-200 (ID 6098) and the A330 Expansion Add-on

Version 1.5-A330X adds two banks for the A330-200 (ID `6098`) that use GE CF6 engine sounds:

- **Standalone** - used when the A330 Expansion Add-on is **not** running. It behaves like the regular GEMOD A330, with the CF6 engine layers, the takeoff config warning, GPWS callouts and spatial audio, and Premium Economy and Business Class cabin cameras treated as wing/engine views.
- **Hybrid (with the A330 Expansion Add-on)** - used when GEMOD detects the Expansion (Full or Standard edition). GEMOD follows the Expansion's engine, battery and cabin-power state for start-up and shutdown, and the add-on's own flight procedures drive the sound.
  - The GPWS Callouts and GPWS/Alarm Spatial Audio options are hidden and disabled while the Expansion is detected, since the Expansion provides its own.
  - They return automatically when the Expansion isn't present.

Useful console commands for troubleshooting this setup:

```js
_GE_a330xEngInfo()      // engine state GEMOD is reading from the Expansion
_GE_a330xEdition()      // detected Expansion edition, if it reports one
_GE_a330xAmbDebug()     // cabin ambience and power gates (hybrid bank)
```

## Installation

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Create a new userscript and paste in the contents of the GEMOD script (or open the raw script file in the repository and let your userscript manager install it).
3. Save, then load or refresh GeoFS.

The script runs on:

- `https://www.geo-fs.com/geofs.php*`
- `https://beta.geo-fs.com/geofs.php`
- `https://play.geofs.com/*`
- other `geofs.php` pages

It runs at `document-start` and needs no special permissions (`@grant none`).

> Sound files are streamed from GitHub-hosted repositories, so an internet connection is required. Browsers also only start audio after you interact with the page (for example a click), so click inside GeoFS once after loading.

## Controls

| Key | Action |
| --- | --- |
| `S` | Mute / unmute GEMOD |
| `P` | Pause / resume GEMOD audio |

The hide-panel key and the feature toggles are set from the in-game settings panel.

## Customising

Each aircraft bank is a configuration object inside the script. Sound file URLs, mixing levels, engine curves (`n1Start`, `n1Full`, `n1RateK` and so on) and the camera views that count as cockpit, exterior, wing or engine live there.

For the A330-200 CF6 banks, the engine layer URLs and the N1 starting pitch are set together in the `buildA330XHybridBank` section:

```js
const A330X_FILES = {
  layers: { idle: '...', n1: '...', toga: '...' },
  // startupExt, startupInt, shutdown, flapHum
};
const A330X_N1_START_PITCH = 0.9;   // 1 = original pitch, lower = deeper start
```

## Credits

- Original sound packs: **Christian Pilot Alex 003**
- Combined build: **GGamerGGuy**
- Cabin Safety Audio: originally by **SirJackie**

## License

By installing or downloading this addon, you are agreeing to the fact that this code may not be modified and passed on as one's own, nor copied and passed on as one's own. 
All credit is predicated to CPA003 studios or Christian Pilot Alex 003.
