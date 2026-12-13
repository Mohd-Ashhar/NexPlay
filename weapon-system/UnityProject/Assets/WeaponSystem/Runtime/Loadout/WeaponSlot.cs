using System;
using System.Collections.Generic;

namespace WeaponSystem
{
    /// <summary>The three places a player can carry a weapon: two primary slots and one secondary.</summary>
    public enum WeaponSlot
    {
        Primary1 = 0,
        Primary2 = 1,
        Secondary = 2,
    }

    public static class WeaponSlots
    {
        /// <summary>Every slot, in display and cycling order.</summary>
        public static readonly IReadOnlyList<WeaponSlot> All =
            new[] { WeaponSlot.Primary1, WeaponSlot.Primary2, WeaponSlot.Secondary };

        /// <summary>The weapon category a slot accepts.</summary>
        public static WeaponCategory RequiredCategory(this WeaponSlot slot)
        {
            switch (slot)
            {
                case WeaponSlot.Primary1:
                case WeaponSlot.Primary2:
                    return WeaponCategory.Primary;
                case WeaponSlot.Secondary:
                    return WeaponCategory.Secondary;
                default:
                    throw new ArgumentOutOfRangeException(nameof(slot), slot, "Unknown weapon slot.");
            }
        }
    }
}
