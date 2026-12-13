namespace WeaponSystem
{
    /// <summary>
    /// The kind of gun, for display and future type-specific rules (e.g. a shotgun's pellet
    /// spread). It does not decide slot rules; <see cref="WeaponCategory"/> does.
    /// </summary>
    public enum WeaponType
    {
        AssaultRifle,
        SubmachineGun,
        Shotgun,
        SniperRifle,
        LightMachineGun,
        Pistol,
    }
}
