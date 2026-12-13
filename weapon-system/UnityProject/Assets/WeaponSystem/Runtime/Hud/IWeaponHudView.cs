namespace WeaponSystem
{
    /// <summary>
    /// Whatever draws the weapon HUD. In Unity this is a MonoBehaviour that writes the model into
    /// UI elements (no logic: every value is already prepared by <see cref="WeaponHudPresenter"/>).
    /// Keeping it an interface lets the presenter be tested without Unity, and lets the UI
    /// technology change without touching the weapon system.
    /// </summary>
    public interface IWeaponHudView
    {
        void Render(WeaponHudViewModel model);
    }
}
