using System;
using NUnit.Framework;

namespace WeaponSystem.Tests
{
    public class WeaponControllerTests
    {
        private WeaponController _controller;
        private EventRecorder _events;

        [SetUp]
        public void SetUp()
        {
            _controller = new WeaponController();
            _events = new EventRecorder(_controller);
        }

        /// <summary>Two primaries and a secondary, with the first primary in hand.</summary>
        private (Weapon Rifle, Weapon Smg, Weapon Pistol) EquipFullLoadout()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle);
            Weapon smg = new Weapon(TestWeapons.Smg);
            Weapon pistol = new Weapon(TestWeapons.Pistol);
            _controller.Equip(WeaponSlot.Primary1, rifle);
            _controller.Equip(WeaponSlot.Primary2, smg);
            _controller.Equip(WeaponSlot.Secondary, pistol);
            _events.Clear();
            return (rifle, smg, pistol);
        }

        // --- Equipping -----------------------------------------------------------------------

        [Test]
        public void CarriesTwoPrimariesAndOneSecondaryWithTheFirstOneInHand()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle);

            Assert.That(_controller.Equip(WeaponSlot.Primary1, rifle), Is.EqualTo(EquipResult.Equipped));
            Assert.That(_controller.Equip(WeaponSlot.Primary2, new Weapon(TestWeapons.Smg)), Is.EqualTo(EquipResult.Equipped));
            Assert.That(_controller.Equip(WeaponSlot.Secondary, new Weapon(TestWeapons.Pistol)), Is.EqualTo(EquipResult.Equipped));

            Assert.That(_controller.ActiveSlot, Is.EqualTo(WeaponSlot.Primary1));
            Assert.That(_controller.ActiveWeapon, Is.SameAs(rifle));
            Assert.That(
                _events.Names,
                Is.EqualTo(new[] { "WeaponEquipped", "ActiveWeaponChanged", "WeaponEquipped", "WeaponEquipped" }));
            Assert.That(_events.ActiveChanges[0].Previous, Is.Null);
            Assert.That(_events.ActiveChanges[0].Current, Is.EqualTo(WeaponSlot.Primary1));
        }

        [Test]
        public void RefusesAWeaponInTheWrongKindOfSlotAndChangesNothing()
        {
            Assert.That(
                _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Pistol)),
                Is.EqualTo(EquipResult.InvalidSlotForCategory));
            Assert.That(
                _controller.Equip(WeaponSlot.Secondary, new Weapon(TestWeapons.Rifle)),
                Is.EqualTo(EquipResult.InvalidSlotForCategory));

            Assert.That(_controller.GetWeapon(WeaponSlot.Primary1), Is.Null);
            Assert.That(_controller.ActiveSlot, Is.Null);
            Assert.That(_events.Names, Is.Empty);
        }

        [Test]
        public void RefusesToEquipTheSameWeaponTwice()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle);
            _controller.Equip(WeaponSlot.Primary1, rifle);

            Assert.That(_controller.Equip(WeaponSlot.Primary2, rifle), Is.EqualTo(EquipResult.AlreadyEquipped));
            Assert.That(_controller.GetWeapon(WeaponSlot.Primary2), Is.Null);
        }

        [Test]
        public void ReplacesAWeaponAndHandsBackTheOldOne()
        {
            (Weapon rifle, Weapon smg, Weapon _) = EquipFullLoadout();
            Weapon secondRifle = new Weapon(TestWeapons.Rifle);

            EquipResult result = _controller.Equip(WeaponSlot.Primary2, secondRifle, out Weapon replaced);

            Assert.That(result, Is.EqualTo(EquipResult.Replaced));
            Assert.That(replaced, Is.SameAs(smg));
            Assert.That(_controller.GetWeapon(WeaponSlot.Primary2), Is.SameAs(secondRifle));
            Assert.That(_controller.ActiveWeapon, Is.SameAs(rifle), "replacing a holstered weapon keeps the one in hand");
            Assert.That(_events.Names, Is.EqualTo(new[] { "WeaponEquipped" }));
        }

        [Test]
        public void ReplacingTheWeaponInHandCancelsItsReloadAndPutsTheNewOneInHand()
        {
            Weapon emptyRifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 0, reserveAmmo: 90);
            _controller.Equip(WeaponSlot.Primary1, emptyRifle);
            _controller.TryReload();
            _events.Clear();
            Weapon smg = new Weapon(TestWeapons.Smg);

            _controller.Equip(WeaponSlot.Primary1, smg, out Weapon replaced);

            Assert.That(replaced, Is.SameAs(emptyRifle));
            Assert.That(replaced.IsReloading, Is.False);
            Assert.That(replaced.CurrentAmmo, Is.EqualTo(0), "the cancelled reload moved no ammunition");
            Assert.That(_controller.ActiveWeapon, Is.SameAs(smg));
            Assert.That(
                _events.Names,
                Is.EqualTo(new[] { "ReloadCancelled", "WeaponEquipped", "ActiveWeaponChanged" }));
        }

        [Test]
        public void RejectsANullWeapon()
        {
            Assert.Throws<ArgumentNullException>(() => _controller.Equip(WeaponSlot.Primary1, null));
        }

        // --- Switching -----------------------------------------------------------------------

        [Test]
        public void SwitchesToAnotherSlotAndAnnouncesIt()
        {
            (Weapon _, Weapon _, Weapon pistol) = EquipFullLoadout();

            Assert.That(_controller.TrySwitchTo(WeaponSlot.Secondary), Is.EqualTo(SwitchResult.Switched));

            Assert.That(_controller.ActiveWeapon, Is.SameAs(pistol));
            Assert.That(_events.Names, Is.EqualTo(new[] { "ActiveWeaponChanged" }));
            Assert.That(_events.ActiveChanges[0].Previous, Is.EqualTo(WeaponSlot.Primary1));
            Assert.That(_events.ActiveChanges[0].Current, Is.EqualTo(WeaponSlot.Secondary));
        }

        [Test]
        public void CannotSwitchToAnEmptySlotOrTheSlotAlreadyInHand()
        {
            _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle));
            _events.Clear();

            Assert.That(_controller.TrySwitchTo(WeaponSlot.Secondary), Is.EqualTo(SwitchResult.SlotEmpty));
            Assert.That(_controller.TrySwitchTo(WeaponSlot.Primary1), Is.EqualTo(SwitchResult.AlreadyActive));
            Assert.That(_controller.ActiveSlot, Is.EqualTo(WeaponSlot.Primary1));
            Assert.That(_events.Names, Is.Empty);
        }

        [Test]
        public void SwitchingAwayCancelsAReloadWithoutMovingAmmunition()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 5, reserveAmmo: 90);
            _controller.Equip(WeaponSlot.Primary1, rifle);
            _controller.Equip(WeaponSlot.Secondary, new Weapon(TestWeapons.Pistol));
            _controller.TryReload();
            _controller.Tick(1.5f); // most of the 2 s reload
            _events.Clear();

            _controller.TrySwitchTo(WeaponSlot.Secondary);
            _controller.Tick(5f);

            Assert.That(_events.Names, Is.EqualTo(new[] { "ReloadCancelled", "ActiveWeaponChanged" }));
            Assert.That(rifle.IsReloading, Is.False);
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(5));
            Assert.That(rifle.ReserveAmmo, Is.EqualTo(90));
        }

        // --- Firing --------------------------------------------------------------------------

        [Test]
        public void CannotFireWithNothingEquipped()
        {
            Assert.That(_controller.TryFire(), Is.EqualTo(FireResult.NoActiveWeapon));
            Assert.That(_controller.TryReload(), Is.EqualTo(ReloadResult.NoActiveWeapon));
        }

        [Test]
        public void FiringUsesTheWeaponInHandAndAnnouncesTheShotThenTheAmmunition()
        {
            (Weapon rifle, Weapon smg, Weapon _) = EquipFullLoadout();

            Assert.That(_controller.TryFire(), Is.EqualTo(FireResult.Fired));

            Assert.That(rifle.CurrentAmmo, Is.EqualTo(29));
            Assert.That(smg.CurrentAmmo, Is.EqualTo(25), "holstered weapons are untouched");
            Assert.That(_events.Names, Is.EqualTo(new[] { "WeaponFired", "AmmoChanged" }));
            Assert.That(_events.SlotEvents[1].Slot, Is.EqualTo(WeaponSlot.Primary1));
            Assert.That(_events.SlotEvents[1].Weapon.CurrentAmmo, Is.EqualTo(29));
            Assert.That(_events.SlotEvents[1].Weapon.TotalAmmo, Is.EqualTo(119));
        }

        [Test]
        public void ARefusedShotAnnouncesNothing()
        {
            EquipFullLoadout();
            _controller.TryFire();
            _events.Clear();

            Assert.That(_controller.TryFire(), Is.EqualTo(FireResult.CoolingDown));
            Assert.That(_events.Names, Is.Empty);
        }

        [Test]
        public void PullingTheTriggerOnAnEmptyMagazineStartsAReload()
        {
            _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle, magazineAmmo: 0, reserveAmmo: 90));
            _events.Clear();

            Assert.That(_controller.TryFire(), Is.EqualTo(FireResult.MagazineEmpty));

            Assert.That(_events.Names, Is.EqualTo(new[] { "ReloadStarted" }));
            Assert.That(_events.ReloadStarts[0].DurationSeconds, Is.EqualTo(2f));
            Assert.That(_controller.ActiveWeapon.IsReloading, Is.True);
        }

        [Test]
        public void AnEmptyGunWithNoReserveJustClicks()
        {
            _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle, magazineAmmo: 0, reserveAmmo: 0));
            _events.Clear();

            Assert.That(_controller.TryFire(), Is.EqualTo(FireResult.MagazineEmpty));
            Assert.That(_events.Names, Is.Empty);
        }

        // --- Reloading and time --------------------------------------------------------------

        [Test]
        public void AReloadCompletesOverTimeAndAnnouncesTheNewAmmunition()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 10, reserveAmmo: 90);
            _controller.Equip(WeaponSlot.Primary1, rifle);
            _events.Clear();

            Assert.That(_controller.TryReload(), Is.EqualTo(ReloadResult.Started));
            _controller.Tick(1f);
            _controller.Tick(1f);

            Assert.That(_events.Names, Is.EqualTo(new[] { "ReloadStarted", "ReloadCompleted", "AmmoChanged" }));
            Assert.That(_events.SlotEvents[1].Weapon.CurrentAmmo, Is.EqualTo(30));
            Assert.That(_events.SlotEvents[1].Weapon.ReserveAmmo, Is.EqualTo(70));
        }

        [Test]
        public void ARefusedReloadAnnouncesNothing()
        {
            EquipFullLoadout();

            Assert.That(_controller.TryReload(), Is.EqualTo(ReloadResult.MagazineFull));
            Assert.That(_events.Names, Is.Empty);
        }

        [Test]
        public void HolsteredWeaponsKeepCoolingDown()
        {
            EquipFullLoadout();
            _controller.TryFire(); // rifle: 0.125 s until it may fire again
            _controller.TrySwitchTo(WeaponSlot.Secondary);

            _controller.Tick(0.125f);
            _controller.TrySwitchTo(WeaponSlot.Primary1);

            Assert.That(_controller.TryFire(), Is.EqualTo(FireResult.Fired));
        }

        [Test]
        public void TimeCannotGoBackwards()
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => _controller.Tick(-1f));
        }

        // --- Snapshot ------------------------------------------------------------------------

        [Test]
        public void TheSnapshotDescribesEverySlotAndTheWeaponInHand()
        {
            _controller.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle));
            _controller.Equip(WeaponSlot.Secondary, new Weapon(TestWeapons.Pistol));
            _controller.TrySwitchTo(WeaponSlot.Secondary);

            LoadoutSnapshot snapshot = _controller.GetSnapshot();

            Assert.That(snapshot.ActiveSlot, Is.EqualTo(WeaponSlot.Secondary));
            Assert.That(snapshot.Get(WeaponSlot.Primary1).Value.Name, Is.EqualTo("Assault Rifle"));
            Assert.That(snapshot.Get(WeaponSlot.Primary2).HasValue, Is.False);
            Assert.That(snapshot.Get(WeaponSlot.Secondary).Value.CurrentAmmo, Is.EqualTo(12));
        }
    }
}
