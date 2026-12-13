using System;

namespace WeaponSystem
{
    /// <summary>
    /// What a player carries: three slots and which one is in hand. It enforces the slot rules and
    /// nothing else; it has no timing, no events and no firing logic (that is the controller's job).
    /// </summary>
    internal sealed class WeaponInventory
    {
        private readonly Weapon[] _slots = new Weapon[WeaponSlots.All.Count];

        /// <summary>The slot in hand, or null when nothing has been equipped yet.</summary>
        public WeaponSlot? ActiveSlot { get; private set; }

        public Weapon ActiveWeapon => ActiveSlot.HasValue ? Get(ActiveSlot.Value) : null;

        public Weapon Get(WeaponSlot slot) => _slots[IndexOf(slot)];

        /// <summary>
        /// Checks the slot rules: the weapon's category must fit the slot, and one weapon instance
        /// cannot be in two places at once.
        /// </summary>
        /// <returns><see cref="EquipResult.Equipped"/> or <see cref="EquipResult.Replaced"/> if allowed.</returns>
        public EquipResult CheckEquip(WeaponSlot slot, Weapon weapon)
        {
            if (weapon.Config.Category != slot.RequiredCategory()) return EquipResult.InvalidSlotForCategory;
            if (Array.IndexOf(_slots, weapon) >= 0) return EquipResult.AlreadyEquipped;
            return Get(slot) == null ? EquipResult.Equipped : EquipResult.Replaced;
        }

        /// <summary>Puts a weapon in a slot (rules must already be checked).</summary>
        /// <returns>The weapon it replaced, or null.</returns>
        public Weapon Set(WeaponSlot slot, Weapon weapon)
        {
            int index = IndexOf(slot);
            Weapon previous = _slots[index];
            _slots[index] = weapon;
            return previous;
        }

        public void SetActive(WeaponSlot slot)
        {
            if (Get(slot) == null)
                throw new InvalidOperationException($"Cannot make the empty {slot} slot active.");
            ActiveSlot = slot;
        }

        private static int IndexOf(WeaponSlot slot)
        {
            int index = (int)slot;
            if (index < 0 || index >= WeaponSlots.All.Count)
                throw new ArgumentOutOfRangeException(nameof(slot), slot, "Unknown weapon slot.");
            return index;
        }
    }
}
