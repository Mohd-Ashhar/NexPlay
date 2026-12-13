using System;

namespace WeaponSystem
{
    /// <summary>
    /// Immutable definition of a weapon model: what every copy of the gun has in common.
    /// </summary>
    /// <remarks>
    /// Configuration is kept apart from runtime state (<see cref="Weapon"/>): one config is shared
    /// by every instance of that gun, and nothing at runtime can change it. Guns differ in data,
    /// not behaviour, so there is no subclass per gun type. In a Unity project this maps directly
    /// onto a ScriptableObject that designers edit; the gameplay code would only see this class.
    /// </remarks>
    public sealed class WeaponConfig
    {
        public WeaponConfig(
            string id,
            string displayName,
            WeaponType type,
            WeaponCategory category,
            int magazineSize,
            int maxReserveAmmo,
            int startingReserveAmmo,
            float roundsPerMinute,
            float reloadDurationSeconds)
        {
            if (string.IsNullOrWhiteSpace(id))
                throw new ArgumentException("A weapon needs an id.", nameof(id));
            if (string.IsNullOrWhiteSpace(displayName))
                throw new ArgumentException("A weapon needs a display name.", nameof(displayName));
            if (magazineSize <= 0)
                throw new ArgumentOutOfRangeException(nameof(magazineSize), magazineSize, "Must be positive.");
            if (maxReserveAmmo < 0)
                throw new ArgumentOutOfRangeException(nameof(maxReserveAmmo), maxReserveAmmo, "Cannot be negative.");
            if (startingReserveAmmo < 0 || startingReserveAmmo > maxReserveAmmo)
                throw new ArgumentOutOfRangeException(
                    nameof(startingReserveAmmo), startingReserveAmmo, "Must be between 0 and the maximum reserve.");
            if (!IsPositiveFinite(roundsPerMinute))
                throw new ArgumentOutOfRangeException(nameof(roundsPerMinute), roundsPerMinute, "Must be positive.");
            if (!IsPositiveFinite(reloadDurationSeconds))
                throw new ArgumentOutOfRangeException(
                    nameof(reloadDurationSeconds), reloadDurationSeconds, "Must be positive.");

            Id = id;
            DisplayName = displayName;
            Type = type;
            Category = category;
            MagazineSize = magazineSize;
            MaxReserveAmmo = maxReserveAmmo;
            StartingReserveAmmo = startingReserveAmmo;
            RoundsPerMinute = roundsPerMinute;
            ReloadDurationSeconds = reloadDurationSeconds;
        }

        /// <summary>Stable identifier, e.g. for save data or networking.</summary>
        public string Id { get; }

        public string DisplayName { get; }

        public WeaponType Type { get; }

        public WeaponCategory Category { get; }

        /// <summary>Rounds a full magazine holds.</summary>
        public int MagazineSize { get; }

        /// <summary>Most spare rounds the weapon can carry outside the magazine.</summary>
        public int MaxReserveAmmo { get; }

        /// <summary>Spare rounds a newly created weapon starts with.</summary>
        public int StartingReserveAmmo { get; }

        /// <summary>Maximum fire rate.</summary>
        public float RoundsPerMinute { get; }

        public float ReloadDurationSeconds { get; }

        /// <summary>Minimum time between two shots, derived from <see cref="RoundsPerMinute"/>.</summary>
        public float SecondsBetweenShots => 60f / RoundsPerMinute;

        private static bool IsPositiveFinite(float value) =>
            value > 0f && !float.IsNaN(value) && !float.IsInfinity(value);
    }
}
