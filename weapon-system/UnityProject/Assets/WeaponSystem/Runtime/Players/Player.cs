using System;

namespace WeaponSystem
{
    /// <summary>
    /// A player in the match. Owns their weapons and exposes the actions the assignment names
    /// (equip, switch, fire, reload) without containing any weapon logic itself: each action is a
    /// one-line delegation to <see cref="WeaponController"/>.
    /// </summary>
    /// <remarks>
    /// In Unity, a MonoBehaviour would hold a Player, call <see cref="Tick"/> from Update with
    /// Time.deltaTime, map input to these methods, and pass <see cref="Weapons"/> (as
    /// <see cref="IWeaponEvents"/>) to the HUD.
    /// </remarks>
    public sealed class Player
    {
        public Player(string id, string displayName)
        {
            if (string.IsNullOrWhiteSpace(id))
                throw new ArgumentException("A player needs an id.", nameof(id));
            if (string.IsNullOrWhiteSpace(displayName))
                throw new ArgumentException("A player needs a display name.", nameof(displayName));

            Id = id;
            DisplayName = displayName;
            Weapons = new WeaponController();
        }

        public string Id { get; }

        public string DisplayName { get; }

        /// <summary>This player's weapons; observers subscribe through <see cref="IWeaponEvents"/>.</summary>
        public WeaponController Weapons { get; }

        public EquipResult Equip(WeaponSlot slot, Weapon weapon) => Weapons.Equip(slot, weapon);

        public EquipResult Equip(WeaponSlot slot, Weapon weapon, out Weapon replaced) =>
            Weapons.Equip(slot, weapon, out replaced);

        public SwitchResult SwitchWeapon(WeaponSlot slot) => Weapons.TrySwitchTo(slot);

        public FireResult Fire() => Weapons.TryFire();

        public ReloadResult Reload() => Weapons.TryReload();

        public void Tick(float deltaTime) => Weapons.Tick(deltaTime);
    }
}
