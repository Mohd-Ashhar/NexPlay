namespace WeaponSystem
{
    // Event payloads are readonly structs carrying snapshots: listeners get the facts they need
    // without a reference to the live weapon, and raising an event allocates nothing (events fire
    // with every shot).

    /// <summary>Something happened to the weapon in a slot (equipped, fired, ammo changed, reload done or cancelled).</summary>
    public readonly struct WeaponSlotEvent
    {
        public WeaponSlotEvent(WeaponSlot slot, WeaponSnapshot weapon)
        {
            Slot = slot;
            Weapon = weapon;
        }

        public WeaponSlot Slot { get; }

        public WeaponSnapshot Weapon { get; }
    }

    /// <summary>A reload began; listeners can show progress over <see cref="DurationSeconds"/>.</summary>
    public readonly struct ReloadStartedEvent
    {
        public ReloadStartedEvent(WeaponSlot slot, WeaponSnapshot weapon, float durationSeconds)
        {
            Slot = slot;
            Weapon = weapon;
            DurationSeconds = durationSeconds;
        }

        public WeaponSlot Slot { get; }

        public WeaponSnapshot Weapon { get; }

        public float DurationSeconds { get; }
    }

    /// <summary>The weapon in hand changed: a switch, the first equip, or a replacement in the active slot.</summary>
    public readonly struct ActiveWeaponChangedEvent
    {
        public ActiveWeaponChangedEvent(WeaponSlot? previous, WeaponSlot current)
        {
            Previous = previous;
            Current = current;
        }

        /// <summary>The slot that was in hand before, or null if nothing was.</summary>
        public WeaponSlot? Previous { get; }

        public WeaponSlot Current { get; }
    }
}
