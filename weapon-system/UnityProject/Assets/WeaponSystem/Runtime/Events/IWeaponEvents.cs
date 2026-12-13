using System;

namespace WeaponSystem
{
    /// <summary>
    /// The read-only face of a player's weapons: notifications plus the current state. The HUD,
    /// audio and effects depend on this interface, not on <see cref="WeaponController"/>, so they
    /// can observe weapons but never change them (and can be tested with a fake).
    /// </summary>
    /// <remarks>
    /// Event order is part of the contract:
    /// a shot raises <see cref="WeaponFired"/> then <see cref="AmmoChanged"/>;
    /// a finished reload raises <see cref="ReloadCompleted"/> then <see cref="AmmoChanged"/>;
    /// switching away mid-reload raises <see cref="ReloadCancelled"/> then <see cref="ActiveWeaponChanged"/>.
    /// Handlers run synchronously and must not call back into the controller.
    /// </remarks>
    public interface IWeaponEvents
    {
        event Action<WeaponSlotEvent> WeaponEquipped;

        event Action<ActiveWeaponChangedEvent> ActiveWeaponChanged;

        event Action<WeaponSlotEvent> WeaponFired;

        event Action<WeaponSlotEvent> AmmoChanged;

        event Action<ReloadStartedEvent> ReloadStarted;

        event Action<WeaponSlotEvent> ReloadCompleted;

        event Action<WeaponSlotEvent> ReloadCancelled;

        /// <summary>Everything currently carried, e.g. for a HUD's first render.</summary>
        LoadoutSnapshot GetSnapshot();
    }
}
