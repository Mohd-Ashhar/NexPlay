namespace WeaponSystem
{
    /// <summary>
    /// An immutable, read-only copy of a weapon's state at one moment. Event payloads and the HUD
    /// receive these instead of the live <see cref="Weapon"/>, so nothing outside the controller
    /// can change weapon state. A readonly struct: raising events allocates nothing.
    /// </summary>
    public readonly struct WeaponSnapshot
    {
        public WeaponSnapshot(
            string name,
            WeaponType type,
            WeaponCategory category,
            int currentAmmo,
            int magazineSize,
            int reserveAmmo,
            bool isReloading)
        {
            Name = name;
            Type = type;
            Category = category;
            CurrentAmmo = currentAmmo;
            MagazineSize = magazineSize;
            ReserveAmmo = reserveAmmo;
            IsReloading = isReloading;
        }

        public string Name { get; }

        public WeaponType Type { get; }

        public WeaponCategory Category { get; }

        /// <summary>Rounds in the magazine.</summary>
        public int CurrentAmmo { get; }

        public int MagazineSize { get; }

        /// <summary>Spare rounds outside the magazine.</summary>
        public int ReserveAmmo { get; }

        /// <summary>Every round the weapon has: magazine plus reserve.</summary>
        public int TotalAmmo => CurrentAmmo + ReserveAmmo;

        public bool IsReloading { get; }
    }
}
