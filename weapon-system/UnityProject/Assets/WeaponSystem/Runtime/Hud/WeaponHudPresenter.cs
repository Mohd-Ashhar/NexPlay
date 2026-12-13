using System;
using System.Collections.Generic;

namespace WeaponSystem
{
    /// <summary>
    /// Keeps the weapon HUD up to date. Listens to <see cref="IWeaponEvents"/>, turns the current
    /// loadout into a <see cref="WeaponHudViewModel"/>, and hands it to an <see cref="IWeaponHudView"/>.
    /// </summary>
    /// <remarks>
    /// The HUD only ever reads: it depends on the read-only events interface and receives
    /// snapshots, so it cannot change weapon state. On every relevant event it rebuilds the whole
    /// model from a fresh snapshot rather than patching individual numbers; with three slots this
    /// is trivial, and the HUD can never drift out of sync with the weapons. Dispose it when the
    /// HUD goes away (in Unity, from OnDestroy) so the weapon system does not keep it alive.
    /// </remarks>
    public sealed class WeaponHudPresenter : IDisposable
    {
        private readonly IWeaponEvents _weapons;
        private readonly IWeaponHudView _view;
        private bool _disposed;

        public WeaponHudPresenter(IWeaponEvents weapons, IWeaponHudView view)
        {
            _weapons = weapons ?? throw new ArgumentNullException(nameof(weapons));
            _view = view ?? throw new ArgumentNullException(nameof(view));

            // WeaponFired is not needed: every shot is followed by AmmoChanged.
            _weapons.WeaponEquipped += OnSlotEvent;
            _weapons.ActiveWeaponChanged += OnActiveWeaponChanged;
            _weapons.AmmoChanged += OnSlotEvent;
            _weapons.ReloadStarted += OnReloadStarted;
            _weapons.ReloadCompleted += OnSlotEvent;
            _weapons.ReloadCancelled += OnSlotEvent;

            Refresh();
        }

        /// <summary>Renders the current loadout.</summary>
        public void Refresh()
        {
            if (!_disposed) _view.Render(BuildModel(_weapons.GetSnapshot()));
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;

            _weapons.WeaponEquipped -= OnSlotEvent;
            _weapons.ActiveWeaponChanged -= OnActiveWeaponChanged;
            _weapons.AmmoChanged -= OnSlotEvent;
            _weapons.ReloadStarted -= OnReloadStarted;
            _weapons.ReloadCompleted -= OnSlotEvent;
            _weapons.ReloadCancelled -= OnSlotEvent;
        }

        /// <summary>Turns a loadout into display-ready values. Pure, so it is easy to test.</summary>
        public static WeaponHudViewModel BuildModel(LoadoutSnapshot loadout)
        {
            List<WeaponHudSlot> slots = new List<WeaponHudSlot>(WeaponSlots.All.Count);
            foreach (WeaponSlot slot in WeaponSlots.All)
            {
                WeaponSnapshot? weapon = loadout.Get(slot);
                bool isActive = loadout.ActiveSlot == slot;

                slots.Add(
                    weapon.HasValue
                        ? new WeaponHudSlot(
                            slot,
                            LabelOf(slot),
                            isEmpty: false,
                            isActive,
                            weapon.Value.Name,
                            weapon.Value.CurrentAmmo,
                            weapon.Value.ReserveAmmo,
                            weapon.Value.IsReloading,
                            $"{weapon.Value.CurrentAmmo} / {weapon.Value.TotalAmmo}")
                        : new WeaponHudSlot(
                            slot,
                            LabelOf(slot),
                            isEmpty: true,
                            isActive: false,
                            weaponName: string.Empty,
                            currentAmmo: 0,
                            reserveAmmo: 0,
                            isReloading: false,
                            ammoText: "-"));
            }

            return new WeaponHudViewModel(slots, loadout.ActiveSlot);
        }

        private static string LabelOf(WeaponSlot slot)
        {
            switch (slot)
            {
                case WeaponSlot.Primary1: return "Primary 1";
                case WeaponSlot.Primary2: return "Primary 2";
                default: return "Secondary";
            }
        }

        private void OnSlotEvent(WeaponSlotEvent _) => Refresh();

        private void OnActiveWeaponChanged(ActiveWeaponChangedEvent _) => Refresh();

        private void OnReloadStarted(ReloadStartedEvent _) => Refresh();
    }
}
