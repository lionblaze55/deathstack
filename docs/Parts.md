# Parts and body slots

## The four places

| Slot | What goes there |
|---|---|
| Head | Scopes, scanners, sensors and hacking decks |
| Torso | Power, cooling, storage and most plating. Your core is here |
| Arms | Weapons, and the gear that helps you use them |
| Legs | Drives, and gear for dodging and moving quietly |

Each frame starts with a different number of slots in each place, and you add two more on every level you climb. A part
only fits its own place.

## How a hit lands

A hit first picks a place on the body, then something in that place. These are the odds when a robot has something
everywhere:

| | Head | Torso | Arms | Legs |
|---|---|---|---|---|
| Hits on you | 13% | 33% | 29% | 24% |
| Hits on them | 8% | 60% | 16% | 16% |

- An empty head, pair of arms or pair of legs can't be hit, so those shots land somewhere else. Often that's your torso.
- Inside one place, bulkier parts take more of the hits. That's what plating is for, and it only covers the place it's
  on. Your core shares the torso, so torso plating is what protects it.
- The rig screen shows the share of hits for each place, with what you're wearing now.

This works the other way too. Call a shot with **AIM** to go for something: a Bloodhound without the sniffer on its head
can't track you, a robot without legs can't chase you, and one without arms can only ram.

## Kinds of part

- **Power** makes and stores energy, and runs hot. Always torso.
- **Drives** carry your weight and set your speed. Only your strongest type runs at once. Always legs.
- **Weapons** need energy, scrap or both. Always arms.
- **Gear** is everything else. Each piece is made for one place on the body.

## Prefixes

Some parts are better or worse than the plain version, and say so in their name: *Tuned*, *Hardened*, *Light*, *Worn*,
*Faulty* and so on. A fabricator can add one more prefix to a part, once.

## Every part

Tier is roughly how high in the tower it turns up. This table is made from the game's data by `tools/wiki_tables.js`.

<!-- parts -->

### Head

| Part | Kind | Tier | What it does | Mass | Integrity |
| --- | --- | --- | --- | --- | --- |
| Pawnshop Scope | Gear | 1 | +5 accuracy | 1 | 18 |
| Signal Sniffer | Gear | 1 | +10 scan range, uses 1 energy | 1 | 18 |
| Cracked Deck | Gear | 1 | +10 hacking | 1 | 15 |
| Riot Visor | Gear | 2 | plating | 1 | 60 |
| Targeting Chip | Gear | 2 | +9 accuracy, uses 1 energy | 1 | 24 |
| Survey Lidar | Gear | 2 | +2 sight, uses 1 energy | 1 | 21 |
| Chop Scanner | Gear | 2 | +20% salvage | 1 | 21 |
| Weak-Point Index | Gear | 3 | +35% core hits | 1 | 24 |
| Deep Sniffer | Gear | 3 | +18 scan range, uses 2 energy | 1 | 24 |
| Spoofed Badge | Gear | 3 | +20 hacking | 1 | 21 |
| Quiet Firmware | Gear | 3 | +2 quiet, uses 1 energy | 1 | 24 |
| Predictive Model | Gear | 4 | +15 accuracy, uses 2 energy | 1 | 33 |
| Blast Helm | Gear | 5 | plating, 25% Electromagnetic resistance | 2 | 165 |
| Cartographer Array | Gear | 5 | +14 scan range, +4 sight, uses 3 energy | 2 | 36 |
| Daemon Swarm | Gear | 5 | +32 hacking, uses 2 energy | 1 | 30 |
| Certainty Engine | Gear | 6 | +22 accuracy, uses 3 energy | 2 | 45 |
| Null Entry | Gear | 6 | +4 quiet, uses 2 energy | 1 | 33 |
| Ghostwriter | Gear | 7 | +46 hacking, uses 3 energy | 1 | 39 |

### Torso

| Part | Kind | Tier | What it does | Mass | Integrity |
| --- | --- | --- | --- | --- | --- |
| Dumpster Cell | Power | 1 | +5 energy a turn, stores 20, 1 heat | 1 | 33 |
| Bootleg Battery | Power | 1 | +2 energy a turn, stores 60, 0 heat | 2 | 39 |
| Lease-Grade Generator | Power | 2 | +8 energy a turn, stores 25, 2 heat | 3 | 51 |
| Twin-Stack Cell | Power | 2 | +6 energy a turn, stores 45, 1 heat | 2 | 45 |
| Fission Drum | Power | 3 | +13 energy a turn, stores 30, 5 heat | 5 | 63 |
| Capacitor Bank | Power | 3 | +4 energy a turn, stores 110, 1 heat | 3 | 45 |
| Ion Block | Power | 4 | +16 energy a turn, stores 50, 3 heat | 4 | 75 |
| Care-Bot Battery | Power | 4 | +11 energy a turn, stores 90, 1 heat | 3 | 66 |
| Fusion Lattice | Power | 5 | +22 energy a turn, stores 60, 6 heat | 6 | 90 |
| Tower Reactor | Power | 6 | +28 energy a turn, stores 80, 7 heat | 7 | 113 |
| Antimatter Escrow | Power | 7 | +36 energy a turn, stores 110, 9 heat | 7 | 120 |
| Founder's Reactor | Power | 8 | +46 energy a turn, stores 150, 8 heat | 8 | 150 |
| Sheet Metal | Gear | 1 | plating | 2 | 51 |
| Vent Fins | Gear | 1 | +6 cooling | 1 | 24 |
| Parcel Rack | Gear | 1 | +3 bag slots | 1 | 30 |
| Scrap Hopper | Gear | 1 | +80 scrap storage | 1 | 30 |
| Vending Armor | Gear | 2 | plating | 3 | 90 |
| Heat Sink | Gear | 2 | +11 cooling | 2 | 33 |
| Pocket Capacitor | Gear | 2 | +40 energy storage | 1 | 24 |
| Composite Plate | Gear | 3 | plating, 15% Kinetic resistance | 3 | 120 |
| Chrome Foil | Gear | 3 | plating, 45% Thermal resistance | 2 | 66 |
| Faraday Mesh | Gear | 3 | plating, 55% Electromagnetic resistance | 2 | 66 |
| Coolant Loop | Gear | 3 | +18 cooling, uses 1 energy | 2 | 39 |
| Lockbox Array | Gear | 3 | +6 bag slots | 2 | 45 |
| Reactive Plate | Gear | 4 | plating, 50% Explosive resistance | 4 | 105 |
| Scrap Silo | Gear | 4 | +200 scrap storage | 3 | 60 |
| Nanite Pump | Gear | 4 | +3 part repair, uses 2 energy | 2 | 33 |
| Merc Drone Bay | Gear | 4 | carries a drone | 3 | 45 |
| Vault Door Slab | Gear | 5 | plating, 20% Kinetic resistance, 20% Explosive resistance | 6 | 255 |
| Cryo Exchanger | Gear | 5 | +30 cooling, uses 3 energy | 3 | 51 |
| Core Stitcher | Gear | 5 | +1 core repair, uses 3 energy | 2 | 36 |
| Micro-Forge | Gear | 5 | +20% kitbash chance, uses 2 energy | 2 | 39 |
| Boardroom Ablative | Gear | 6 | plating, 20% Kinetic resistance, 20% Thermal resistance, 20% Electromagnetic resistance | 5 | 270 |
| Executive Ward | Gear | 6 | +45% damage absorbed, uses 5 energy | 2 | 51 |
| Corporate Aegis | Gear | 7 | plating, 30% Kinetic resistance, 30% Thermal resistance, 30% Electromagnetic resistance, 30% Explosive resistance | 6 | 360 |
| Void Radiator | Gear | 7 | +48 cooling, uses 4 energy | 3 | 60 |

### Arms

| Part | Kind | Tier | What it does | Mass | Integrity |
| --- | --- | --- | --- | --- | --- |
| Shutter Bracer | Gear | 2 | plating | 2 | 75 |
| Field Welder | Gear | 2 | +1 part repair, uses 1 energy | 1 | 24 |
| Recoil Damper | Gear | 2 | -3 recoil | 1 | 24 |
| Hydraulic Servos | Gear | 2 | +30% melee damage | 2 | 36 |
| Tinker Kit | Gear | 2 | +10% kitbash chance | 1 | 21 |
| Deflector Field | Gear | 3 | +25% damage absorbed, uses 3 energy | 2 | 36 |
| Autoloader | Gear | 3 | -25 ticks a volley | 2 | 30 |
| Riot Shield | Gear | 4 | plating, 15% Kinetic resistance | 4 | 165 |
| Fire Control Bus | Gear | 4 | +15% ranged damage, uses 2 energy | 2 | 36 |
| Rivet Gun | Weapon | 1 | 5-10 Kinetic, range 7, 1 energy, 1 scrap, 2 heat | 2 | 30 |
| Nail Driver | Weapon | 1 | 2-5 x2 Kinetic, range 6, 1 energy, 1 scrap, 2 heat | 1 | 21 |
| Cutting Laser | Weapon | 1 | 4-9 Thermal, range 8, 3 energy, 4 heat | 2 | 24 |
| Claw Hammer | Weapon | 1 | 7-13 Impact, melee, 1 energy, 1 heat | 2 | 36 |
| Box Cutter | Weapon | 1 | 5-10 Slashing, melee, 1 energy, 1 heat | 1 | 21 |
| Repo Carbine | Weapon | 2 | 7-14 Kinetic, range 9, 2 energy, 1 scrap, 3 heat | 2 | 39 |
| Scrap Shotgun | Weapon | 2 | 2-5 x5 Kinetic, range 5, 1 energy, 2 scrap, 3 heat | 2 | 36 |
| Beam Emitter | Weapon | 2 | 7-13 Thermal, range 9, 5 energy, 6 heat | 2 | 30 |
| Arc Pistol | Weapon | 2 | 4-10 Electromagnetic, range 6, 5 energy, 3 heat | 1 | 24 |
| Grenade Tube | Weapon | 2 | 7-13 Explosive, range 6, 1 energy, 3 scrap, 6 heat | 3 | 36 |
| Rebar Spike | Weapon | 2 | 6-13 Piercing, melee, 1 energy, 1 heat | 1 | 27 |
| Slug Thrower | Weapon | 3 | 13-25 Kinetic, range 9, 3 energy, 2 scrap, 5 heat | 3 | 51 |
| Street Repeater | Weapon | 3 | 4-8 x4 Kinetic, range 8, 2 energy, 2 scrap, 5 heat | 3 | 45 |
| Plasma Carbine | Weapon | 3 | 11-20 Thermal, range 8, 7 energy, 9 heat | 2 | 39 |
| Pulse Arc | Weapon | 3 | 8-15 Electromagnetic, range 8, 7 energy, 5 heat | 2 | 36 |
| Data Incinerator | Weapon | 3 | 5-10 x3 Thermal, range 4, 5 energy, 8 heat | 2 | 42 |
| Rocket Pod | Weapon | 3 | 11-21 Explosive, range 9, 2 energy, 4 scrap, 9 heat | 4 | 45 |
| Chain Shears | Weapon | 3 | 13-24 Slashing, melee, 2 energy, 3 heat | 3 | 51 |
| Repo Hook | Weapon | 3 | 4-9 Slashing, melee, 2 energy, 2 heat | 2 | 51 |
| Rail Spike | Weapon | 4 | 21-35 Kinetic, range 14, 9 energy, 2 scrap, 11 heat | 4 | 51 |
| Chain Repeater | Weapon | 4 | 6-12 x5 Kinetic, range 9, 4 energy, 3 scrap, 8 heat | 5 | 60 |
| Plasma Rifle | Weapon | 4 | 16-30 Thermal, range 10, 9 energy, 13 heat | 3 | 51 |
| Lockout Beam | Weapon | 4 | 13-22 Electromagnetic, range 10, 10 energy, 7 heat | 3 | 45 |
| Demolition Launcher | Weapon | 4 | 15-28 Explosive, range 9, 3 energy, 6 scrap, 12 heat | 5 | 54 |
| Hydraulic Ram | Weapon | 4 | 20-36 Impact, melee, 3 energy, 4 heat | 5 | 75 |
| Mono Stiletto | Weapon | 4 | 16-28 Piercing, melee, 2 energy, 2 heat | 1 | 36 |
| Heavy Mass Driver | Weapon | 5 | 33-52 Kinetic, range 12, 11 energy, 4 scrap, 14 heat | 6 | 75 |
| Particle Lance | Weapon | 5 | 26-42 Thermal, range 12, 14 energy, 18 heat | 4 | 60 |
| Thermobaric Tube | Weapon | 5 | 22-38 Explosive, range 8, 4 energy, 7 scrap, 18 heat | 5 | 60 |
| Mono Blade | Weapon | 5 | 26-44 Slashing, melee, 3 energy, 5 heat | 4 | 75 |
| Gauss Foreclosure | Weapon | 6 | 46-72 Kinetic, range 16, 16 energy, 4 scrap, 20 heat | 7 | 90 |
| Phase Lance | Weapon | 6 | 36-56 Thermal, range 14, 18 energy, 24 heat | 4 | 69 |
| Cease-and-Desist Array | Weapon | 6 | 12-22 x3 Electromagnetic, range 9, 16 energy, 14 heat | 4 | 66 |
| Demolition Maul | Weapon | 6 | 44-74 Impact, melee, 5 energy, 8 heat | 8 | 120 |
| Tectonic Charge | Weapon | 7 | 38-62 Explosive, range 10, 6 energy, 10 scrap, 26 heat | 7 | 90 |
| Root Array | Weapon | 7 | 18-30 x2 Electromagnetic, range 13, 8 energy, 8 heat | 3 | 135 |
| Eviction Notice | Weapon | 8 | 70-110 Thermal, range 16, 26 energy, 34 heat | 6 | 120 |

### Legs

| Part | Kind | Tier | What it does | Mass | Integrity |
| --- | --- | --- | --- | --- | --- |
| Scrap Treads | Drive | 1 | 150 ticks a step, supports 9 | 3 | 60 |
| Service Legs | Drive | 1 | 115 ticks a step, supports 5 | 2 | 39 |
| Delivery Wheels | Drive | 1 | 85 ticks a step, supports 3 | 1 | 24 |
| Hauler Treads | Drive | 2 | 145 ticks a step, supports 14 | 5 | 90 |
| Repo Legs | Drive | 2 | 105 ticks a step, supports 7 | 3 | 54 |
| Hound Wheels | Drive | 2 | 75 ticks a step, supports 4 | 2 | 33 |
| Lift Skirt | Drive | 3 | 70 ticks a step, supports 4 | 2 | 33 |
| Flood Legs | Drive | 3 | 95 ticks a step, supports 9 | 4 | 66 |
| Vault Crawler | Drive | 4 | 130 ticks a step, supports 22 | 7 | 135 |
| Mag-Lev Skirt | Drive | 4 | 62 ticks a step, supports 6 | 2 | 45 |
| Courier Rotor | Drive | 4 | 48 ticks a step, supports 2 | 1 | 24 |
| Compliance Legs | Drive | 5 | 88 ticks a step, supports 13 | 5 | 87 |
| Executive Glide | Drive | 6 | 56 ticks a step, supports 9 | 3 | 66 |
| Vector Vanes | Drive | 6 | 40 ticks a step, supports 3 | 2 | 36 |
| Foreclosure Tracks | Drive | 7 | 120 ticks a step, supports 34 | 9 | 195 |
| Ghost Wing | Drive | 8 | 34 ticks a step, supports 4 | 2 | 51 |
| Shin Plates | Gear | 1 | plating | 1 | 54 |
| Baffle Muffler | Gear | 1 | +1 quiet | 1 | 21 |
| Gyro Dodger | Gear | 2 | +7 evasion | 1 | 21 |
| Armored Skirt | Gear | 4 | plating, 25% Explosive resistance | 3 | 150 |
| Phase Coil | Gear | 5 | +15 evasion, uses 3 energy | 1 | 30 |

<!-- /parts -->
