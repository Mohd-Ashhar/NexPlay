using System;

namespace WeaponSystem
{
    /// <summary>
    /// One physical gun: an immutable <see cref="WeaponConfig"/> plus the state that changes during
    /// play (ammunition, fire-rate cooldown, reload progress).
    /// </summary>
    /// <remarks>
    /// <para>
    /// States: Ready, CoolingDown (a timer after each shot) and Reloading. Time only moves through
    /// <see cref="Tick"/>, so the weapon is deterministic: Unity calls it from Update with
    /// Time.deltaTime, tests call it with exact values, and a game server could run the same code
    /// as the authority in a multiplayer match.
    /// </para>
    /// <para>
    /// Everything that changes state is internal: <see cref="WeaponController"/> is the single
    /// write path, so every change is guaranteed to be announced to listeners such as the HUD.
    /// Other code can read the public properties or take a <see cref="WeaponSnapshot"/>.
    /// </para>
    /// </remarks>
    public sealed class Weapon
    {
        private readonly AmmoContainer _ammo;
        private float _cooldownRemaining;
        private float _reloadRemaining;

        /// <summary>A new weapon with a full magazine and the configured starting reserve.</summary>
        public Weapon(WeaponConfig config)
            : this(config, config?.MagazineSize ?? 0, config?.StartingReserveAmmo ?? 0)
        {
        }

        /// <summary>A weapon with specific ammunition, e.g. one picked up from the ground.</summary>
        public Weapon(WeaponConfig config, int magazineAmmo, int reserveAmmo)
        {
            Config = config ?? throw new ArgumentNullException(nameof(config));
            _ammo = new AmmoContainer(config.MagazineSize, config.MaxReserveAmmo, magazineAmmo, reserveAmmo);
        }

        public WeaponConfig Config { get; }

        /// <summary>Rounds in the magazine.</summary>
        public int CurrentAmmo => _ammo.Magazine;

        /// <summary>Spare rounds outside the magazine.</summary>
        public int ReserveAmmo => _ammo.Reserve;

        /// <summary>Every round the weapon has: magazine plus reserve.</summary>
        public int TotalAmmo => _ammo.Total;

        public bool IsReloading { get; private set; }

        public WeaponSnapshot ToSnapshot() =>
            new WeaponSnapshot(
                Config.DisplayName,
                Config.Type,
                Config.Category,
                _ammo.Magazine,
                Config.MagazineSize,
                _ammo.Reserve,
                IsReloading);

        /// <summary>
        /// Fires one round if possible. Checks run in a fixed order: reloading, then fire rate,
        /// then ammunition. Firing does not interrupt a reload.
        /// </summary>
        internal FireResult TryFire()
        {
            if (IsReloading) return FireResult.Reloading;
            if (_cooldownRemaining > 0f) return FireResult.CoolingDown;
            if (!_ammo.TryConsumeRound()) return FireResult.MagazineEmpty;

            _cooldownRemaining = Config.SecondsBetweenShots;
            return FireResult.Fired;
        }

        /// <summary>Starts a timed reload; ammunition moves only when it completes.</summary>
        internal ReloadResult TryStartReload()
        {
            if (IsReloading) return ReloadResult.AlreadyReloading;
            if (_ammo.IsMagazineFull) return ReloadResult.MagazineFull;
            if (_ammo.Reserve == 0) return ReloadResult.NoReserveAmmo;

            IsReloading = true;
            _reloadRemaining = Config.ReloadDurationSeconds;
            return ReloadResult.Started;
        }

        /// <summary>Abandons a reload in progress; no ammunition moves.</summary>
        /// <returns>True if a reload was cancelled.</returns>
        internal bool CancelReload()
        {
            if (!IsReloading) return false;

            IsReloading = false;
            _reloadRemaining = 0f;
            return true;
        }

        /// <summary>Advances the weapon's timers.</summary>
        /// <returns>True if a reload completed during this tick.</returns>
        internal bool Tick(float deltaTime)
        {
            if (deltaTime < 0f || float.IsNaN(deltaTime))
                throw new ArgumentOutOfRangeException(nameof(deltaTime), deltaTime, "Time cannot go backwards.");

            _cooldownRemaining = Math.Max(0f, _cooldownRemaining - deltaTime);

            if (!IsReloading) return false;

            _reloadRemaining -= deltaTime;
            if (_reloadRemaining > 0f) return false;

            _ammo.ReloadFromReserve();
            IsReloading = false;
            _reloadRemaining = 0f;
            return true;
        }
    }
}
