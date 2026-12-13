# Weapon System: Design

A shooter weapon system written as plain C# classes inside a Unity project
(`weapon-system/UnityProject/Assets/WeaponSystem`). There is no scene or UI work: the classes model
the weapons, their state and how the rest of a game is told about changes, and a HUD presenter
prepares everything a HUD needs to show.

The runtime assembly is declared with `noEngineReferences: true`, so Unity's compiler itself
rejects any `UnityEngine` dependency. The code is engine-free by construction, not by convention.

## 1. Requirements

| Requirement | Where it is met |
|---|---|
| Two primary guns and one secondary | `WeaponSlot` (`Primary1`, `Primary2`, `Secondary`) and the slot rules in `WeaponInventory` |
| The player can fire | `Player.Fire()` → `WeaponController.TryFire()` → `Weapon.TryFire()` |
| Weapon attributes (candidate's choice) | `WeaponConfig`: magazine size, reserve ammo, fire rate, reload time, type and category |
| HUD shows the equipped weapons | `WeaponHudPresenter` builds a `WeaponHudViewModel` with one entry per slot |
| HUD shows current and total ammo | Each entry has `CurrentAmmo`, `ReserveAmmo`, `TotalAmmo` and ready-made text such as `"30 / 120"` |
| Architecture, state management, communication | Sections 2 to 6 below |

## 2. Classes

```mermaid
classDiagram
  direction TB

  class Player {
    +string Id
    +string DisplayName
    +WeaponController Weapons
    +Equip(slot, weapon) EquipResult
    +SwitchWeapon(slot) SwitchResult
    +Fire() FireResult
    +Reload() ReloadResult
    +Tick(deltaTime)
  }

  class IWeaponEvents {
    <<interface>>
    +WeaponEquipped
    +ActiveWeaponChanged
    +WeaponFired
    +AmmoChanged
    +ReloadStarted
    +ReloadCompleted
    +ReloadCancelled
    +GetSnapshot() LoadoutSnapshot
  }

  class WeaponController {
    +ActiveSlot
    +ActiveWeapon
    +Equip(slot, weapon, out replaced) EquipResult
    +TrySwitchTo(slot) SwitchResult
    +TryFire() FireResult
    +TryReload() ReloadResult
    +Tick(deltaTime)
  }

  class WeaponInventory {
    <<internal>>
    -Weapon[] slots
    +ActiveSlot
    +CheckEquip(slot, weapon) EquipResult
    +Set(slot, weapon) Weapon
    +SetActive(slot)
  }

  class Weapon {
    +WeaponConfig Config
    +int CurrentAmmo
    +int ReserveAmmo
    +int TotalAmmo
    +bool IsReloading
    +ToSnapshot() WeaponSnapshot
    ~TryFire() FireResult
    ~TryStartReload() ReloadResult
    ~CancelReload() bool
    ~Tick(deltaTime) bool
  }

  class AmmoContainer {
    <<internal>>
    +int Magazine
    +int Reserve
    +int Total
    +TryConsumeRound() bool
    +ReloadFromReserve() int
  }

  class WeaponConfig {
    <<immutable>>
    +string Id
    +string DisplayName
    +WeaponType Type
    +WeaponCategory Category
    +int MagazineSize
    +int MaxReserveAmmo
    +int StartingReserveAmmo
    +float RoundsPerMinute
    +float ReloadDurationSeconds
    +float SecondsBetweenShots
  }

  class WeaponHudPresenter {
    +Refresh()
    +Dispose()
    +BuildModel(loadout)$ WeaponHudViewModel
  }

  class IWeaponHudView {
    <<interface>>
    +Render(model)
  }

  class WeaponHudViewModel {
    +Slots
    +ActiveSlot
  }

  WeaponHudPresenter --> IWeaponEvents : listens to
  WeaponHudPresenter --> IWeaponHudView : renders to
  WeaponHudPresenter ..> WeaponHudViewModel : builds
  Player *-- WeaponController
  WeaponController ..|> IWeaponEvents
  WeaponController *-- WeaponInventory
  WeaponInventory o-- "0..3" Weapon
  Weapon *-- AmmoContainer
  Weapon --> WeaponConfig : shared, read-only
```

`~` marks `internal` members: only `WeaponController` (and the test assembly, through
`InternalsVisibleTo`) can change a weapon's state.

| Class | Responsibility | Does not |
|---|---|---|
| `WeaponConfig` | Immutable definition of a gun model, validated in its constructor; derives `SecondsBetweenShots = 60 / RoundsPerMinute`. One instance is shared by every copy of that gun | Hold any runtime state |
| `AmmoContainer` (internal) | Magazine and reserve arithmetic with fixed invariants: `0 ≤ magazine ≤ capacity`, `0 ≤ reserve ≤ max` | Know about time |
| `Weapon` | One physical gun: config plus changing state (ammo, fire-rate cooldown, reload timer). Advances only through `Tick` | Raise events or decide policy |
| `WeaponInventory` (internal) | Three slots, the slot rules, and which slot is in hand | Fire, time or notify |
| `WeaponController` | The only write path and the only event source. Coordinates equip, switch, fire, reload and time; owns player-level policy (auto-reload, cancel on switch) | Store weapon state itself |
| `IWeaponEvents` | Read-only view for observers: events plus `GetSnapshot()` | Allow any mutation |
| `WeaponHudPresenter` | Turns the loadout into display-ready values and hands them to a view | Draw anything |
| `IWeaponHudView` | Whatever draws the HUD; in Unity, a `MonoBehaviour` | Contain logic |
| `Player` | The entity the brief names; each action is a one-line delegation | Contain weapon logic |
| `WeaponSnapshot`, `LoadoutSnapshot` | Immutable `readonly struct` copies of state for events and the HUD | Expose live objects |
| `FireResult`, `ReloadResult`, `SwitchResult`, `EquipResult` | Expected outcomes as values | |

## 3. State

**Where state lives.** Configuration is immutable and shared. Runtime state (magazine, reserve,
cooldown, reload time left) exists only inside `Weapon`; the active slot only inside
`WeaponInventory`. Everything outside the controller sees snapshots, never live objects.

**Time.** Nothing reads a clock. Time moves only when `Tick(deltaTime)` is called: from `Update`
with `Time.deltaTime` in Unity, with exact values in tests, or from a fixed server tick in a
networked game. Behaviour is deterministic and testable without Unity.

```mermaid
stateDiagram-v2
  [*] --> Ready
  Ready --> CoolingDown: fire (a round is used)
  CoolingDown --> Ready: Tick, 60 / RPM seconds elapsed
  Ready --> Reloading: reload, or trigger pulled on an empty magazine
  CoolingDown --> Reloading: reload
  Reloading --> Ready: Tick, reload time elapsed (ammo moves now)
  Reloading --> Ready: switched away or replaced (no ammo moves)
```

The fire-rate cooldown keeps running during a reload and while a weapon is holstered.

## 4. Rules

**Equipping**
- A primary fits either primary slot; a secondary fits only the secondary slot. Anything else
  returns `InvalidSlotForCategory`.
- The same weapon instance cannot be in two slots (`AlreadyEquipped`).
- Equipping into an occupied slot returns `Replaced` and hands back the old weapon through an
  `out` parameter, so the caller can drop it in the world.
- The first weapon equipped goes in hand. Replacing the weapon in hand cancels its reload and puts
  the new weapon in hand. Equipping into another slot does not change what is in hand.

**Firing** (checks in this order)
1. Nothing in hand → `NoActiveWeapon`
2. Reloading → `Reloading` (a trigger pull never interrupts a reload)
3. Within `60 / RPM` seconds of the last shot → `CoolingDown`
4. Empty magazine → `MagazineEmpty`, and **a reload starts automatically** if there is reserve ammo
5. Otherwise one round is used → `Fired`

One call fires at most one round. Semi-automatic, burst or full-auto behaviour belongs to the input
layer: full-auto is calling `Fire()` every frame while the trigger is held.

**Reloading**
- Refused when already reloading, when the magazine is full, or when there is no reserve.
- Timed: ammunition moves only when the reload completes.
- Rounds left in the magazine are kept (a "tactical" reload). If the reserve is short, the
  magazine is filled as far as it allows.

**Switching**
- Instant. `SlotEmpty` for an empty slot, `AlreadyActive` for the slot in hand.
- A reload in progress on the weapon being put away is cancelled, and no ammunition moves.

**Ammunition**
- *Current* ammo is the rounds in the magazine. *Total* ammo is magazine plus reserve. Reserve is
  also exposed.
- Each weapon carries its own reserve; there is no shared pool by calibre.

**Errors.** Expected gameplay outcomes are returned as enum values: an empty trigger pull happens
many times a second and is not exceptional. Exceptions are reserved for programming errors: a null
weapon, an invalid config, a negative or NaN `deltaTime`.

## 5. Communication

All seven events are raised by `WeaponController`, always **after** state is consistent, with
`readonly struct` payloads that carry snapshots, so raising an event allocates nothing.

| Event | Payload | Raised when |
|---|---|---|
| `WeaponEquipped` | slot, weapon snapshot | A weapon is put in a slot |
| `ActiveWeaponChanged` | previous slot (nullable), current slot | A switch, the first equip, or a replacement in the slot in hand |
| `WeaponFired` | slot, weapon snapshot | A round is fired |
| `AmmoChanged` | slot, weapon snapshot | After a shot and after a completed reload |
| `ReloadStarted` | slot, weapon snapshot, duration | A reload begins (manual or automatic) |
| `ReloadCompleted` | slot, weapon snapshot | A reload finishes during `Tick` |
| `ReloadCancelled` | slot, weapon snapshot | Switching away from, or replacing, a reloading weapon |

**Order is part of the contract** (and asserted in tests):

| Action | Events, in order |
|---|---|
| Fire | `WeaponFired` → `AmmoChanged` |
| Trigger on an empty magazine with reserve | `ReloadStarted` |
| Reload completes | `ReloadCompleted` → `AmmoChanged` |
| Switch away mid-reload | `ReloadCancelled` → `ActiveWeaponChanged` |
| First equip | `WeaponEquipped` → `ActiveWeaponChanged` |
| Replace the weapon in hand mid-reload | `ReloadCancelled` → `WeaponEquipped` → `ActiveWeaponChanged` |

Handlers run synchronously and must not call back into the controller. Observers (HUD, audio,
muzzle flash, hit detection) depend on `IWeaponEvents` only, so they can watch weapons but never
change them, and each can be tested against a fake.

```mermaid
sequenceDiagram
  participant Input as Input layer
  participant P as Player
  participant C as WeaponController
  participant W as Weapon
  participant H as WeaponHudPresenter
  participant V as IWeaponHudView

  Input->>P: Fire()
  P->>C: TryFire()
  C->>W: TryFire()
  W-->>C: Fired
  Note over C: raises WeaponFired, then AmmoChanged
  C-)H: AmmoChanged
  H->>C: GetSnapshot()
  H->>V: Render(model)
  C-->>P: Fired
```

## 6. HUD

`WeaponHudPresenter` follows Model-View-Presenter. It subscribes to every event except
`WeaponFired` (a shot is always followed by `AmmoChanged`) and, on each one, **rebuilds the whole
view model from a fresh snapshot** rather than patching single numbers. With three slots that is
trivial work, and the HUD can never drift from the weapons. `Dispose()` unsubscribes, so a
destroyed HUD is not kept alive by the weapon system.

After equipping a rifle, an SMG and a pistol, firing the rifle twice, switching to the pistol and
firing once (the scenario in `PlayerTests`), the view receives:

| Slot | Weapon | `AmmoText` (current / total) | In hand |
|---|---|---|---|
| Primary 1 | Assault Rifle | `28 / 118` | |
| Primary 2 | SMG | `25 / 125` | |
| Secondary | Pistol | `11 / 47` | Yes |

Empty slots show `-`. Each entry also carries the raw numbers and `IsReloading`, so a view can
show a reload indicator or format ammo differently.

**Sample weapons** (from `TestWeapons.cs`; any values can be used):

| Weapon | Category | Magazine | Reserve (start / max) | Fire rate | Reload |
|---|---|---|---|---|---|
| Assault Rifle | Primary | 30 | 90 / 120 | 480 rpm | 2 s |
| SMG | Primary | 25 | 100 / 150 | 960 rpm | 1.5 s |
| Pistol | Secondary | 12 | 36 / 48 | 240 rpm | 1 s |

## 7. Using it in Unity

Not part of the submission (the brief excludes scene and UI work); shown to make the integration
concrete. A `ScriptableObject` lets designers author configs as assets:

```csharp
using UnityEngine;
using WeaponSystem;

[CreateAssetMenu(menuName = "Weapons/Weapon Definition")]
public sealed class WeaponDefinition : ScriptableObject
{
    [SerializeField] private string id = "rifle";
    [SerializeField] private string displayName = "Assault Rifle";
    [SerializeField] private WeaponType type = WeaponType.AssaultRifle;
    [SerializeField] private WeaponCategory category = WeaponCategory.Primary;
    [SerializeField, Min(1)] private int magazineSize = 30;
    [SerializeField, Min(0)] private int maxReserveAmmo = 120;
    [SerializeField, Min(0)] private int startingReserveAmmo = 90;
    [SerializeField, Min(1)] private float roundsPerMinute = 480f;
    [SerializeField, Min(0.1f)] private float reloadDurationSeconds = 2f;

    private WeaponConfig _config;

    // One shared, immutable config per asset.
    public WeaponConfig Config => _config ??= new WeaponConfig(
        id, displayName, type, category, magazineSize,
        maxReserveAmmo, startingReserveAmmo, roundsPerMinute, reloadDurationSeconds);
}
```

A component owns the `Player`, drives time, and receives input:

```csharp
public sealed class PlayerWeapons : MonoBehaviour
{
    [SerializeField] private WeaponDefinition primary1, primary2, secondary;

    public Player Player { get; private set; }

    private void Awake()
    {
        Player = new Player(id: "local", displayName: "Player One");
        Player.Equip(WeaponSlot.Primary1, new Weapon(primary1.Config));
        Player.Equip(WeaponSlot.Primary2, new Weapon(primary2.Config));
        Player.Equip(WeaponSlot.Secondary, new Weapon(secondary.Config));
    }

    private void Update() => Player.Tick(Time.deltaTime);

    // Called by the input layer (Input System actions, UI buttons, an AI controller...).
    public void Fire() => Player.Fire();
    public void Reload() => Player.Reload();
    public void SelectSlot(int index) => Player.SwitchWeapon(WeaponSlots.All[index]);
}
```

The HUD view only copies prepared values into UI elements:

```csharp
using TMPro;
using UnityEngine;
using WeaponSystem;

public sealed class WeaponHudView : MonoBehaviour, IWeaponHudView
{
    [SerializeField] private PlayerWeapons player;
    [SerializeField] private TMP_Text[] names = new TMP_Text[3];
    [SerializeField] private TMP_Text[] ammo = new TMP_Text[3];
    [SerializeField] private GameObject[] inHandMarkers = new GameObject[3];

    private WeaponHudPresenter _presenter;

    private void Start() => _presenter = new WeaponHudPresenter(player.Player.Weapons, this);

    private void OnDestroy() => _presenter?.Dispose();

    public void Render(WeaponHudViewModel model)
    {
        for (int i = 0; i < model.Slots.Count; i++)
        {
            WeaponHudSlot slot = model.Slots[i];
            names[i].text = slot.IsEmpty ? slot.SlotLabel : slot.WeaponName;
            ammo[i].text = slot.IsReloading ? "Reloading" : slot.AmmoText;
            inHandMarkers[i].SetActive(slot.IsActive);
        }
    }
}
```

## 8. Extending it

| Change | Where it goes |
|---|---|
| Damage, hit detection, recoil, sound, muzzle flash | New listeners on `WeaponFired`. The weapon system decides *whether* a shot happens, not what it hits |
| Burst fire, shotgun pellets, spread | A fire-pattern strategy referenced from `WeaponConfig`; `Weapon.TryFire` asks it how many rounds to use |
| Shared ammunition by calibre | Replace the per-weapon reserve in `AmmoContainer` with an injected ammo pool |
| Weapon draw time | A `Switching` state with its own timer in the controller, plus a `SwitchCompleted` event |
| Pickups and drops | Already supported: `new Weapon(config, magazineAmmo, reserveAmmo)` and `Equip(..., out replaced)` |
| Multiplayer | `Tick` is deterministic and every action is an intent method, so a server can run this code as the authority and clients send fire and switch intents. This is the same model as the Tic Tac Toe server |

## 9. Testing

73 NUnit tests in `Assets/WeaponSystem/Tests/EditMode`:

| Test class | Tests | Covers |
|---|---|---|
| `WeaponConfigTests` | 13 | Validation of every attribute, derived shot interval |
| `AmmoContainerTests` | 7 | Consumption, full, tactical and partial reloads, invariants |
| `WeaponTests` | 13 | Fire rate, empty magazine, reload timing and refusals, cancel, negative time |
| `WeaponInventoryTests` | 9 | Slot and category rules, duplicates, replacement |
| `WeaponControllerTests` | 19 | Equip, switch, fire, auto-reload, cancel on switch or replace, event order and payloads |
| `WeaponHudPresenterTests` | 9 | First render, re-render on each event, text, empty and active slots, no render after `Dispose` |
| `PlayerTests` | 3 | The brief's scenario end to end: two primaries, a secondary, firing and the HUD |

Timings in tests are exact binary fractions (0.125 s, 0.25 s), so no assertion depends on
floating-point rounding.

The same sources run in two places:

- **Unity Test Runner** (Window > General > Test Runner > EditMode).
- **Without Unity**, through `weapon-system/run-tests.sh`. A .NET harness compiles the Unity
  project's files as `netstandard2.1` (the API surface Unity exposes) with C# 9 (the newest language
  version Unity accepts) and warnings as errors, then runs the tests. It uses a local .NET SDK if
  present, otherwise the official SDK Docker image. Using a C# 10 feature or an API Unity lacks
  fails to compile here as it would in Unity.

## 10. Decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| One data-driven `Weapon` class plus an immutable `WeaponConfig` | Guns differ in numbers, not behaviour; avoids a subclass per gun; maps onto a `ScriptableObject` | New *behaviours* need a strategy, not just data |
| Time only through `Tick(deltaTime)` | Deterministic, testable without Unity, usable on a server | At most one shot per tick. The cooldown does not carry leftover time into the next shot, so at very low frame rates the effective fire rate falls slightly below the configured RPM |
| Controller is the only write path and event source | Every change is announced exactly once; no per-weapon subscriptions to manage when weapons are swapped | Tests reach weapon internals through `InternalsVisibleTo` |
| Snapshots in events and the HUD | Observers cannot mutate state or hold live references | A small copy per event |
| MVP HUD over a read-only interface | The presenter is fully testable; the UI technology can change freely | One more class than a HUD that reads weapons directly |
| Result enums for gameplay outcomes | No exception cost on hot paths; outcomes are explicit at the call site | Four small enums |
| `noEngineReferences` plus the .NET harness | The compiler proves the code is plain C#; reviewers can run the tests without Unity | A small harness project to maintain |
