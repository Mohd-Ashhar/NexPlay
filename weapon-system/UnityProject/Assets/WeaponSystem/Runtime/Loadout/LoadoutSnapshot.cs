namespace WeaponSystem
{
    /// <summary>
    /// A read-only copy of everything a player carries and which slot is in hand. This is what the
    /// HUD renders from, so it never needs a reference to the live weapons.
    /// </summary>
    public readonly struct LoadoutSnapshot
    {
        private readonly WeaponSnapshot? _primary1;
        private readonly WeaponSnapshot? _primary2;
        private readonly WeaponSnapshot? _secondary;

        public LoadoutSnapshot(
            WeaponSlot? activeSlot,
            WeaponSnapshot? primary1,
            WeaponSnapshot? primary2,
            WeaponSnapshot? secondary)
        {
            ActiveSlot = activeSlot;
            _primary1 = primary1;
            _primary2 = primary2;
            _secondary = secondary;
        }

        /// <summary>The slot in hand, or null when nothing is equipped.</summary>
        public WeaponSlot? ActiveSlot { get; }

        /// <summary>The weapon in a slot, or null if the slot is empty.</summary>
        public WeaponSnapshot? Get(WeaponSlot slot)
        {
            switch (slot)
            {
                case WeaponSlot.Primary1: return _primary1;
                case WeaponSlot.Primary2: return _primary2;
                default: return _secondary;
            }
        }
    }
}
