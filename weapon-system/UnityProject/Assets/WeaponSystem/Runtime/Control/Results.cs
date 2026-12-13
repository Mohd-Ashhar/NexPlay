namespace WeaponSystem
{
    // Expected gameplay outcomes are returned as values, not thrown: pulling the trigger on an
    // empty gun is a normal answer, not an exceptional one, and it happens many times a second.
    // Exceptions are reserved for programming errors (null arguments, invalid configuration).

    /// <summary>Outcome of a request to fire.</summary>
    public enum FireResult
    {
        /// <summary>A round was fired.</summary>
        Fired,

        /// <summary>No weapon is equipped.</summary>
        NoActiveWeapon,

        /// <summary>The weapon is mid-reload and cannot fire until it finishes.</summary>
        Reloading,

        /// <summary>Too soon after the previous shot (fire-rate limit).</summary>
        CoolingDown,

        /// <summary>The magazine is empty (a reload starts automatically if there is reserve ammo).</summary>
        MagazineEmpty,
    }

    /// <summary>Outcome of a request to reload.</summary>
    public enum ReloadResult
    {
        Started,
        NoActiveWeapon,
        AlreadyReloading,
        MagazineFull,
        NoReserveAmmo,
    }

    /// <summary>Outcome of a request to switch the weapon in hand.</summary>
    public enum SwitchResult
    {
        Switched,
        SlotEmpty,
        AlreadyActive,
    }

    /// <summary>Outcome of a request to put a weapon in a slot.</summary>
    public enum EquipResult
    {
        /// <summary>The slot was empty and now holds the weapon.</summary>
        Equipped,

        /// <summary>The slot held another weapon, which was replaced (and returned to the caller).</summary>
        Replaced,

        /// <summary>The weapon's category does not fit the slot (e.g. a pistol in a primary slot).</summary>
        InvalidSlotForCategory,

        /// <summary>This exact weapon instance is already in a slot.</summary>
        AlreadyEquipped,
    }
}
