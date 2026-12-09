# SWAT: Urban Siege — asset credits and licences

Almost everything below is **CC0 (public domain), MIT or SIL OFL**. The one exception is the v2.0 vehicle pack, which is **CC BY 4.0 and requires the credit line given below**. Nothing from Sketchfab or any site that needs a login is used.


## v2.2.3 additions
No new assets: the door-card trim and the lowered seat backs are generated in code.

## v2.2.2 additions
No new assets: the seated driving / riding poses are generated in code from the existing Mixamo idle clips (`js/character.js`), and the opening doors are cut from the existing vehicle meshes (`js/vehicle.js`).

## v2.2.1 additions
The 13 vinish.dev vehicles (CC BY 4.0, credit line below) were rebuilt from the original files with proper textures for phones (`tools/v221cars.mjs`: decimated with meshoptimizer, wheels simplified with normals preserved, liveries and tyre normal maps kept, other textures baked to colour, webp re-encode). No new assets or licences.

## v2.2 additions
All v2.2 visuals are generated in code in this repository, so there is nothing new to license: night sky / moon / stars / windows / streetlights (`js/night.js`), rain, fog and sandstorm (`js/weather.js`), the police and enemy helicopter models and flight (`js/heli-model.js`, `js/heli.js`), and the base hangars, tower, runway, jets and tanks (`js/base22.js`). Rain, thunder, wind and rotor sounds are synthesised in `js/audio.js`. The install button (`js/install.js`) was added by New Bot. All earlier credits below are unchanged.

## v2.0 additions
| What | Source | Licence | Use |
|---|---|---|---|
| **Vehicles (13 models)**: Police Car, Police SUV, Ambulance, Crew Cab Pickup, Panel Van, Family SUV, Executive Sedan, Sport Sedan, Hot Hatchback, Retro City Car, Muscle Coupe, MRAP 4x4, Cargo Truck 6x6 | **vinish.dev** free 3D models (https://vinish.dev/free-3d-models/): realistic-cars, emergency-vehicles, pickups-and-suvs, vans, military-vehicles | **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/) | All parked and driveable cars. **Modified**: decimated to game LODs (about 40k tris HQ, 7-20k lite), underbody parts removed, textures resized to 512 px / dropped on the lite set, repainted in code, bodies rebuilt as per-material meshes (`tools/v20cars.mjs`). |
| PBR building textures (Bricks051, Bricks060, Bricks083, Bricks008, Bricks097, PaintedPlaster017, Plaster003, Concrete034, Concrete031, Concrete049, Facade018A) | ambientCG (https://ambientcg.com) | CC0 | Facades, roofs and interior walls of every city / desert / base building (`assets/tex/acg_*`, resized, 1K on mobile and exe) |
| Buildings (walls with real window / door reveals, frames, storefronts, cornices, roofs) | Built in code (`js/arch.js`) | — | Replaces the v1.9 Poly Haven facade modules, which are no longer shipped |

**Credit line (CC BY 4.0, vehicles):** "Police Car", "Police SUV", "Ambulance", "Crew Cab Pickup", "Panel Van", "Family SUV", "Executive Sedan", "Sport Sedan", "Hot Hatchback", "Retro City Car", "Muscle Coupe", "MRAP 4x4" and "Cargo Truck 6x6" by vinish.dev (https://vinish.dev/free-3d-models/), licensed CC BY 4.0, modified (decimated, repainted).

## v1.9 additions (the Innerscene vehicles below are superseded by the v2.0 vinish.dev pack and no longer shipped)
| What | Source | Licence | Use |
|---|---|---|---|
| Pickup truck | Innerscene 3D parts library, "Pickup truck" (https://www.innerscene.com/tools/library/3d-parts/pickup-truck-da45aa3f) | CC0 | Civilian pickups (red, blue, white, tan, olive, black variants repainted in code), driveable desert / base pickup, burnt wreck |
| SUV | Innerscene, "SUV" (…/suv-dc972cab) | CC0 | Civilian SUVs (green, silver, black, red) |
| Delivery van | Innerscene, "Delivery van" (…/delivery-van-131990b3) | CC0 | Parked vans (white, blue, grey), burnt wreck |
| Box-body ambulance | Innerscene, "Box-body ambulance" (…/box-body-ambulance-dc8d7b19) | CC0 | Parked ambulance in the city lot. Decimated; chassis internals removed |
| Police sedan / Police SUV (interior now kept) | Innerscene, "Police sedan with generic livery" / "Police SUV with generic livery" | CC0 | Driveable police cars, now with seats, dashboard and steering wheel |
| utility_box_01, utility_box_02, propane_tank, portable_generator, wooden_military_crate, modular_fort_01 (round tower), exterior_aircon_unit | Poly Haven (https://polyhaven.com/models) | CC0 | Street / roof / base dressing, desert corner towers (all re-compressed: 512 px textures, simplified; 256 px, no normal maps on the phone set) |
| Fire escapes, balconies, awnings, signs, downpipes, window frames / grilles / shutters, roof plant, hangar pipework, floodlights, tents | Built in code (`js/dress.js`) | — | Procedural geometry; shop sign text is drawn at runtime |
| Smoke / fire cloud sprites, bullet-hole, scorch, blood decals | Generated in code (`js/fx.js`) | — | |

## v2.1 sound (sfx/*.mp3) - all CC0 / public domain dedication
Trimmed, normalised and re-encoded to small mono MP3 (the originals are untouched at their sources). Freesound files are the site's public preview of the CC0 upload.
| Sounds in the game | Source | Licence |
|---|---|---|
| `rifle` (M4A1), `ak` (AKM), `ak2` (AK variant), `shotgun`, `sniper` (.50 rifle used for the SVD), `pistol` (M1911) | Freesound user **db465**, "m4carbine_fire", "ak47_fire", "ak74m_fire", "shotgun_fire", "barrett_fire", "1911_fire" (https://freesound.org/people/db465/) ids 865985, 865983, 865984, 865986, 865990, 865988 | CC0 |
| `explosion` | Freesound user **unfa**, "Grenade Explosion SFX (medium-sized, meaty, realistic)" id 609587 | CC0 |
| `chat1-3` (radio chatter) | Freesound user **Iam_calderon**, "Police radio chatter" id 435383 (three excerpts, band-limited to a radio sound) | CC0 |
| `squelch` (radio key up / down) | Freesound user **JovianSounds**, "Radio Sign Off / Squelch" id 524205 | CC0 |
| `fs_concrete1-3` | Freesound user **florianreichelt**, "Footsteps on concrete" id 459964 (three single steps cut out) | CC0 |
| `fs_sand1-3` | Freesound user **Daphne_in_Wonderland**, "Footsteps on sand" id 383490 (three steps cut out) | CC0 |
| `fs_metal1-3` | Freesound user **nate_asdfg**, "Footsteps on Metal Floor" id 463811 (three steps cut out) | CC0 |
| `fs_wood1-3`, `fs_gravel1`, `fs_stone1` | OpenGameArt, "Different steps on wood, stone, leaves, gravel and mud" by **TinyWorlds** (https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) | CC0 |
| `siren` (police siren, looped section) | OpenGameArt, "Sirens and Alarm Noise" by **aquinn** (https://opengameart.org/content/sirens-and-alarm-noise) | CC0 |
| `engine` (car engine loop) | OpenGameArt, "Car Sound Effects Pack (Low Quality)" by **GGBotNet**, car_engine_loop_1 (https://opengameart.org/content/car-sound-effects-pack-low-quality) | CC0 |
| Phone, killcam, suppressed shots, reload / bolt / pump clicks, radio stations, door and flashbang effects, bomb beeps | Synthesised in code (`js/audio.js`, `js/radio.js`) | - |
Per-map echo / reverb (street canyon, open desert, hangar) is generated in code. The build recipe is `sfx21/build.py` in the project folder.

## Earlier versions (unchanged)
- **SWAT character and animations:** supplied by the user (Mixamo).
- **Characters (v1.5):** Microsoft Rocketbox avatar library, MIT (Copyright (c) 2020 Microsoft; `assets/chars/LICENSE-Rocketbox.txt`).
- **City models:** Poly Haven, CC0: street_lamp_01/02, fire_hydrant, metal_trash_can, concrete_road_barrier(_02), covered_car, rollershutter_door, exterior_aircon_unit, trashbag, old_tyre.
- **Textures:** Poly Haven, CC0: asphalt_02, clay_plaster, concrete_floor_worn_001, corrugated_iron, dense_sand, dry_ground_01, plywood, rusty_metal_02, square_concrete_pavers.
- **HDRI:** Poly Haven, "Kloofendal 48d Partly Cloudy (Pure Sky)", CC0.
- **Armoured vehicles, sandbag trenches, broken car:** Quaternius via Poly Pizza, CC0.
- **Guns:** AKM (LonesomeDucky), pump shotgun (Lyricsz), SVD (Tabasco), M1911 (loafbrr_1), M4A1 (3DModelsCC0) — OpenGameArt, CC0.
- **Three.js** MIT, **PeerJS** MIT, **Barlow Condensed / Rajdhani / Teko** SIL OFL 1.1.
