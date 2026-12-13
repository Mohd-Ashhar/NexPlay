using System.Collections.Generic;

namespace WeaponSystem
{
    /// <summary>Everything the HUD shows: one entry per slot, in display order.</summary>
    public sealed class WeaponHudViewModel
    {
        public WeaponHudViewModel(IReadOnlyList<WeaponHudSlot> slots, WeaponSlot? activeSlot)
        {
            Slots = slots;
            ActiveSlot = activeSlot;
        }

        public IReadOnlyList<WeaponHudSlot> Slots { get; }

        public WeaponSlot? ActiveSlot { get; }
    }

    /// <summary>One slot as the HUD displays it: ready-to-show text plus the raw numbers.</summary>
    public readonly struct WeaponHudSlot
    {
        public WeaponHudSlot(
            WeaponSlot slot,
            string slotLabel,
            bool isEmpty,
            bool isActive,
            string weaponName,
            int currentAmmo,
            int reserveAmmo,
            bool isReloading,
            string ammoText)
        {
            Slot = slot;
            SlotLabel = slotLabel;
            IsEmpty = isEmpty;
            IsActive = isActive;
            WeaponName = weaponName;
            CurrentAmmo = currentAmmo;
            ReserveAmmo = reserveAmmo;
            IsReloading = isReloading;
            AmmoText = ammoText;
        }

        public WeaponSlot Slot { get; }

        /// <summary>"Primary 1", "Primary 2" or "Secondary".</summary>
        public string SlotLabel { get; }

        public bool IsEmpty { get; }

        /// <summary>True for the weapon in hand.</summary>
        public bool IsActive { get; }

        public string WeaponName { get; }

        /// <summary>Rounds in the magazine.</summary>
        public int CurrentAmmo { get; }

        /// <summary>Spare rounds outside the magazine.</summary>
        public int ReserveAmmo { get; }

        /// <summary>Every round the weapon has: magazine plus reserve.</summary>
        public int TotalAmmo => CurrentAmmo + ReserveAmmo;

        public bool IsReloading { get; }

        /// <summary>Current and total ammunition, e.g. "30 / 120"; empty slots show "-".</summary>
        public string AmmoText { get; }
    }
}
