namespace WeaponSystem.Tests
{
    /// <summary>
    /// Weapon definitions for tests. Fire intervals and reload times are exact binary fractions
    /// (0.125 s, 0.25 s, ...) so timing assertions never depend on floating-point rounding.
    /// </summary>
    internal static class TestWeapons
    {
        // 480 rpm = 0.125 s between shots; 30-round magazine; 90 of 120 reserve; 2 s reload.
        public static readonly WeaponConfig Rifle = new WeaponConfig(
            id: "rifle",
            displayName: "Assault Rifle",
            type: WeaponType.AssaultRifle,
            category: WeaponCategory.Primary,
            magazineSize: 30,
            maxReserveAmmo: 120,
            startingReserveAmmo: 90,
            roundsPerMinute: 480f,
            reloadDurationSeconds: 2f);

        // 960 rpm = 0.0625 s between shots; 25-round magazine; 100 of 150 reserve; 1.5 s reload.
        public static readonly WeaponConfig Smg = new WeaponConfig(
            id: "smg",
            displayName: "SMG",
            type: WeaponType.SubmachineGun,
            category: WeaponCategory.Primary,
            magazineSize: 25,
            maxReserveAmmo: 150,
            startingReserveAmmo: 100,
            roundsPerMinute: 960f,
            reloadDurationSeconds: 1.5f);

        // 240 rpm = 0.25 s between shots; 12-round magazine; 36 of 48 reserve; 1 s reload.
        public static readonly WeaponConfig Pistol = new WeaponConfig(
            id: "pistol",
            displayName: "Pistol",
            type: WeaponType.Pistol,
            category: WeaponCategory.Secondary,
            magazineSize: 12,
            maxReserveAmmo: 48,
            startingReserveAmmo: 36,
            roundsPerMinute: 240f,
            reloadDurationSeconds: 1f);
    }
}
