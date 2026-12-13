using System;
using NUnit.Framework;

namespace WeaponSystem.Tests
{
    public class WeaponHudPresenterTests
    {
        private WeaponController _controller;
        private FakeHudView _view;

        [SetUp]
        public void SetUp()
        {
            _controller = new WeaponController();
            _view = new FakeHudView();
        }

        private void EquipFullLoadout()
        {
            _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle));
            _controller.Equip(WeaponSlot.Primary2, new Weapon(TestWeapons.Smg));
            _controller.Equip(WeaponSlot.Secondary, new Weapon(TestWeapons.Pistol));
        }

        [Test]
        public void DrawsTheCurrentLoadoutAsSoonAsItIsCreated()
        {
            EquipFullLoadout();

            using (new WeaponHudPresenter(_controller, _view))
            {
                Assert.That(_view.Rendered.Count, Is.EqualTo(1));
            }
        }

        [Test]
        public void ShowsEveryEquippedWeaponWithItsCurrentAndTotalAmmunition()
        {
            EquipFullLoadout();
            using (new WeaponHudPresenter(_controller, _view))
            {
                WeaponHudViewModel model = _view.Last;

                Assert.That(model.Slots.Count, Is.EqualTo(3));
                AssertSlot(model.Slots[0], "Primary 1", "Assault Rifle", "30 / 120", isActive: true);
                AssertSlot(model.Slots[1], "Primary 2", "SMG", "25 / 125", isActive: false);
                AssertSlot(model.Slots[2], "Secondary", "Pistol", "12 / 48", isActive: false);
                Assert.That(model.Slots[0].CurrentAmmo, Is.EqualTo(30));
                Assert.That(model.Slots[0].ReserveAmmo, Is.EqualTo(90));
                Assert.That(model.Slots[0].TotalAmmo, Is.EqualTo(120));
            }
        }

        [Test]
        public void ShowsEmptySlotsAsEmpty()
        {
            _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle));
            using (new WeaponHudPresenter(_controller, _view))
            {
                WeaponHudSlot empty = _view.Last.Slots[2];

                Assert.That(empty.IsEmpty, Is.True);
                Assert.That(empty.AmmoText, Is.EqualTo("-"));
                Assert.That(empty.IsActive, Is.False);
            }
        }

        [Test]
        public void RedrawsOnceForEachShot()
        {
            EquipFullLoadout();
            using (new WeaponHudPresenter(_controller, _view))
            {
                int before = _view.Rendered.Count;

                _controller.TryFire();

                Assert.That(_view.Rendered.Count, Is.EqualTo(before + 1));
                Assert.That(_view.Last.Slots[0].AmmoText, Is.EqualTo("29 / 119"));
            }
        }

        [Test]
        public void MovesTheHighlightWhenThePlayerSwitchesWeapons()
        {
            EquipFullLoadout();
            using (new WeaponHudPresenter(_controller, _view))
            {
                _controller.TrySwitchTo(WeaponSlot.Secondary);

                Assert.That(_view.Last.ActiveSlot, Is.EqualTo(WeaponSlot.Secondary));
                Assert.That(_view.Last.Slots[0].IsActive, Is.False);
                Assert.That(_view.Last.Slots[2].IsActive, Is.True);
            }
        }

        [Test]
        public void ShowsAReloadWhileItHappensAndTheNewAmmunitionAfterwards()
        {
            _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle, magazineAmmo: 10, reserveAmmo: 90));
            using (new WeaponHudPresenter(_controller, _view))
            {
                _controller.TryReload();
                Assert.That(_view.Last.Slots[0].IsReloading, Is.True);

                _controller.Tick(2f);
                Assert.That(_view.Last.Slots[0].IsReloading, Is.False);
                Assert.That(_view.Last.Slots[0].AmmoText, Is.EqualTo("30 / 100"));
            }
        }

        [Test]
        public void ShowsNewlyEquippedWeapons()
        {
            using (new WeaponHudPresenter(_controller, _view))
            {
                Assert.That(_view.Last.Slots[0].IsEmpty, Is.True);

                _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle));

                Assert.That(_view.Last.Slots[0].WeaponName, Is.EqualTo("Assault Rifle"));
                Assert.That(_view.Last.Slots[0].IsActive, Is.True);
            }
        }

        [Test]
        public void StopsListeningOnceDisposed()
        {
            EquipFullLoadout();
            WeaponHudPresenter presenter = new WeaponHudPresenter(_controller, _view);
            int rendersBeforeDispose = _view.Rendered.Count;

            presenter.Dispose();
            presenter.Dispose(); // safe to call twice
            _controller.TryFire();
            _controller.TrySwitchTo(WeaponSlot.Secondary);
            presenter.Refresh();

            Assert.That(_view.Rendered.Count, Is.EqualTo(rendersBeforeDispose));
        }

        [Test]
        public void RequiresAWeaponSourceAndAView()
        {
            Assert.Throws<ArgumentNullException>(() => new WeaponHudPresenter(null, _view));
            Assert.Throws<ArgumentNullException>(() => new WeaponHudPresenter(_controller, null));
        }

        private static void AssertSlot(WeaponHudSlot slot, string label, string name, string ammoText, bool isActive)
        {
            Assert.That(slot.SlotLabel, Is.EqualTo(label));
            Assert.That(slot.WeaponName, Is.EqualTo(name));
            Assert.That(slot.AmmoText, Is.EqualTo(ammoText));
            Assert.That(slot.IsActive, Is.EqualTo(isActive));
            Assert.That(slot.IsEmpty, Is.False);
        }
    }
}
