using System.Collections.Generic;

namespace WeaponSystem.Tests
{
    /// <summary>A HUD view that remembers what it was asked to draw.</summary>
    internal sealed class FakeHudView : IWeaponHudView
    {
        public readonly List<WeaponHudViewModel> Rendered = new List<WeaponHudViewModel>();

        public WeaponHudViewModel Last => Rendered[Rendered.Count - 1];

        public void Render(WeaponHudViewModel model) => Rendered.Add(model);
    }
}
