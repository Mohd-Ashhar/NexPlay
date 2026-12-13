using System;

namespace WeaponSystem
{
    /// <summary>
    /// Everything a player can do with their weapons (equip, switch, fire, reload) and the single
    /// source of weapon events.
    /// </summary>
    /// <remarks>
    /// <para>
    /// Responsibilities are split so each class has one reason to change:
    /// <see cref="WeaponConfig"/> holds what a gun is, <see cref="Weapon"/> its changing state,
    /// <see cref="WeaponInventory"/> the slot rules, and this class coordinates them and tells
    /// the rest of the game what happened.
    /// </para>
    /// <para>
    /// Every state change goes through here and raises an event after the state is consistent, so
    /// a listener (like the HUD) can never see a change that was not announced, nor an
    /// announcement that does not match the state. Listeners depend on <see cref="IWeaponEvents"/>
    /// only. Policies that belong to the player rather than to a gun live here: an empty trigger
    /// pull starts a reload, and putting a weapon away cancels its reload.
    /// </para>
    /// </remarks>
    public sealed class WeaponController : IWeaponEvents
    {
        private readonly WeaponInventory _inventory = new WeaponInventory();

        public event Action<WeaponSlotEvent> WeaponEquipped;

        public event Action<ActiveWeaponChangedEvent> ActiveWeaponChanged;

        public event Action<WeaponSlotEvent> WeaponFired;

        public event Action<WeaponSlotEvent> AmmoChanged;

        public event Action<ReloadStartedEvent> ReloadStarted;

        public event Action<WeaponSlotEvent> ReloadCompleted;

        public event Action<WeaponSlotEvent> ReloadCancelled;

        /// <summary>The slot in hand, or null when nothing has been equipped yet.</summary>
        public WeaponSlot? ActiveSlot => _inventory.ActiveSlot;

        /// <summary>The weapon in hand, or null.</summary>
        public Weapon ActiveWeapon => _inventory.ActiveWeapon;

        /// <summary>The weapon in a slot, or null if it is empty.</summary>
        public Weapon GetWeapon(WeaponSlot slot) => _inventory.Get(slot);

        public LoadoutSnapshot GetSnapshot() =>
            new LoadoutSnapshot(
                _inventory.ActiveSlot,
                _inventory.Get(WeaponSlot.Primary1)?.ToSnapshot(),
                _inventory.Get(WeaponSlot.Primary2)?.ToSnapshot(),
                _inventory.Get(WeaponSlot.Secondary)?.ToSnapshot());

        public EquipResult Equip(WeaponSlot slot, Weapon weapon) => Equip(slot, weapon, out _);

        /// <summary>
        /// Puts a weapon in a slot. A primary may go in either primary slot, a secondary only in
        /// the secondary slot. An occupied slot is replaced and the old weapon handed back (e.g. to
        /// drop it on the ground). The first weapon equipped is taken in hand; replacing the weapon
        /// in hand puts the new one in hand.
        /// </summary>
        public EquipResult Equip(WeaponSlot slot, Weapon weapon, out Weapon replaced)
        {
            if (weapon == null) throw new ArgumentNullException(nameof(weapon));

            replaced = null;
            EquipResult result = _inventory.CheckEquip(slot, weapon);
            if (result != EquipResult.Equipped && result != EquipResult.Replaced) return result;

            bool replacingWeaponInHand = _inventory.ActiveSlot == slot;
            if (replacingWeaponInHand) CancelReload(slot, _inventory.Get(slot));

            replaced = _inventory.Set(slot, weapon);
            Raise(WeaponEquipped, new WeaponSlotEvent(slot, weapon.ToSnapshot()));

            if (!_inventory.ActiveSlot.HasValue)
            {
                _inventory.SetActive(slot);
                Raise(ActiveWeaponChanged, new ActiveWeaponChangedEvent(null, slot));
            }
            else if (replacingWeaponInHand)
            {
                Raise(ActiveWeaponChanged, new ActiveWeaponChangedEvent(slot, slot));
            }

            return result;
        }

        /// <summary>
        /// Takes the weapon in another slot in hand. Switching is instant; a reload in progress on
        /// the weapon being put away is cancelled (no ammunition moves).
        /// </summary>
        public SwitchResult TrySwitchTo(WeaponSlot slot)
        {
            if (_inventory.Get(slot) == null) return SwitchResult.SlotEmpty;

            WeaponSlot? previous = _inventory.ActiveSlot;
            if (previous == slot) return SwitchResult.AlreadyActive;

            if (previous.HasValue) CancelReload(previous.Value, _inventory.Get(previous.Value));
            _inventory.SetActive(slot);
            Raise(ActiveWeaponChanged, new ActiveWeaponChangedEvent(previous, slot));
            return SwitchResult.Switched;
        }

        /// <summary>
        /// Fires the weapon in hand, subject to the fire rate. Pulling the trigger on an empty
        /// magazine starts a reload automatically when there is reserve ammunition.
        /// </summary>
        public FireResult TryFire()
        {
            WeaponSlot? slot = _inventory.ActiveSlot;
            if (!slot.HasValue) return FireResult.NoActiveWeapon;

            Weapon weapon = _inventory.Get(slot.Value);
            FireResult result = weapon.TryFire();

            if (result == FireResult.Fired)
            {
                WeaponSlotEvent fired = new WeaponSlotEvent(slot.Value, weapon.ToSnapshot());
                Raise(WeaponFired, fired);
                Raise(AmmoChanged, fired);
            }
            else if (result == FireResult.MagazineEmpty)
            {
                StartReload(slot.Value, weapon);
            }

            return result;
        }

        /// <summary>Starts reloading the weapon in hand.</summary>
        public ReloadResult TryReload()
        {
            WeaponSlot? slot = _inventory.ActiveSlot;
            return slot.HasValue ? StartReload(slot.Value, _inventory.Get(slot.Value)) : ReloadResult.NoActiveWeapon;
        }

        /// <summary>
        /// Advances time for every carried weapon (fire-rate cooldowns keep running while holstered;
        /// only the weapon in hand can be reloading). Call once per frame, or per server tick.
        /// </summary>
        public void Tick(float deltaTime)
        {
            if (deltaTime < 0f || float.IsNaN(deltaTime))
                throw new ArgumentOutOfRangeException(nameof(deltaTime), deltaTime, "Time cannot go backwards.");

            foreach (WeaponSlot slot in WeaponSlots.All)
            {
                Weapon weapon = _inventory.Get(slot);
                if (weapon == null || !weapon.Tick(deltaTime)) continue;

                WeaponSlotEvent reloaded = new WeaponSlotEvent(slot, weapon.ToSnapshot());
                Raise(ReloadCompleted, reloaded);
                Raise(AmmoChanged, reloaded);
            }
        }

        private ReloadResult StartReload(WeaponSlot slot, Weapon weapon)
        {
            ReloadResult result = weapon.TryStartReload();
            if (result == ReloadResult.Started)
            {
                Raise(
                    ReloadStarted,
                    new ReloadStartedEvent(slot, weapon.ToSnapshot(), weapon.Config.ReloadDurationSeconds));
            }

            return result;
        }

        private void CancelReload(WeaponSlot slot, Weapon weapon)
        {
            if (weapon != null && weapon.CancelReload())
                Raise(ReloadCancelled, new WeaponSlotEvent(slot, weapon.ToSnapshot()));
        }

        private static void Raise<T>(Action<T> handler, T args) => handler?.Invoke(args);
    }
}
