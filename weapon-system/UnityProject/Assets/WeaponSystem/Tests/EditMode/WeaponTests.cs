using System;
using NUnit.Framework;

namespace WeaponSystem.Tests
{
    public class WeaponTests
    {
        [Test]
        public void ANewWeaponHasAFullMagazineAndTheStartingReserve()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle);

            Assert.That(rifle.CurrentAmmo, Is.EqualTo(30));
            Assert.That(rifle.ReserveAmmo, Is.EqualTo(90));
            Assert.That(rifle.TotalAmmo, Is.EqualTo(120));
            Assert.That(rifle.IsReloading, Is.False);
        }

        [Test]
        public void CanBeCreatedWithSpecificAmmunition()
        {
            Weapon pickedUp = new Weapon(TestWeapons.Rifle, magazineAmmo: 7, reserveAmmo: 20);

            Assert.That(pickedUp.CurrentAmmo, Is.EqualTo(7));
            Assert.That(pickedUp.ReserveAmmo, Is.EqualTo(20));
        }

        [Test]
        public void RequiresAConfiguration()
        {
            Assert.Throws<ArgumentNullException>(() => new Weapon(null));
            Assert.Throws<ArgumentNullException>(() => new Weapon(null, 0, 0));
        }

        [Test]
        public void FiringUsesOneRound()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle);

            Assert.That(rifle.TryFire(), Is.EqualTo(FireResult.Fired));
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(29));
            Assert.That(rifle.ToSnapshot().CurrentAmmo, Is.EqualTo(29));
        }

        [Test]
        public void TheFireRateLimitsHowSoonItCanFireAgain()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle); // 0.125 s between shots

            Assert.That(rifle.TryFire(), Is.EqualTo(FireResult.Fired));
            Assert.That(rifle.TryFire(), Is.EqualTo(FireResult.CoolingDown));
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(29), "a refused shot uses no ammunition");

            rifle.Tick(0.0625f);
            Assert.That(rifle.TryFire(), Is.EqualTo(FireResult.CoolingDown));

            rifle.Tick(0.0625f);
            Assert.That(rifle.TryFire(), Is.EqualTo(FireResult.Fired));
        }

        [Test]
        public void AnEmptyMagazineCannotFire()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 0, reserveAmmo: 90);

            Assert.That(rifle.TryFire(), Is.EqualTo(FireResult.MagazineEmpty));
            Assert.That(rifle.ReserveAmmo, Is.EqualTo(90));
        }

        [Test]
        public void AReloadTakesItsConfiguredTimeThenRefillsTheMagazine()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 0, reserveAmmo: 90); // 2 s reload

            Assert.That(rifle.TryStartReload(), Is.EqualTo(ReloadResult.Started));
            Assert.That(rifle.IsReloading, Is.True);

            Assert.That(rifle.Tick(1.5f), Is.False);
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(0), "no ammunition moves before the reload finishes");

            Assert.That(rifle.Tick(0.5f), Is.True);
            Assert.That(rifle.IsReloading, Is.False);
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(30));
            Assert.That(rifle.ReserveAmmo, Is.EqualTo(60));
        }

        [Test]
        public void ALongFrameFinishesAReloadOnce()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 10, reserveAmmo: 90);
            rifle.TryStartReload();

            Assert.That(rifle.Tick(5f), Is.True);
            Assert.That(rifle.Tick(5f), Is.False);
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(30));
            Assert.That(rifle.ReserveAmmo, Is.EqualTo(70));
        }

        [Test]
        public void CannotFireWhileReloading()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 10, reserveAmmo: 90);
            rifle.TryStartReload();

            Assert.That(rifle.TryFire(), Is.EqualTo(FireResult.Reloading));
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(10));
            Assert.That(rifle.IsReloading, Is.True, "trying to fire does not interrupt the reload");
        }

        [Test]
        public void RefusesAPointlessOrImpossibleReload()
        {
            Assert.That(new Weapon(TestWeapons.Rifle).TryStartReload(), Is.EqualTo(ReloadResult.MagazineFull));
            Assert.That(
                new Weapon(TestWeapons.Rifle, magazineAmmo: 3, reserveAmmo: 0).TryStartReload(),
                Is.EqualTo(ReloadResult.NoReserveAmmo));

            Weapon reloading = new Weapon(TestWeapons.Rifle, magazineAmmo: 3, reserveAmmo: 90);
            reloading.TryStartReload();
            Assert.That(reloading.TryStartReload(), Is.EqualTo(ReloadResult.AlreadyReloading));
        }

        [Test]
        public void CancellingAReloadMovesNoAmmunition()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 4, reserveAmmo: 90);
            rifle.TryStartReload();
            rifle.Tick(1.75f);

            Assert.That(rifle.CancelReload(), Is.True);
            Assert.That(rifle.IsReloading, Is.False);
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(4));
            Assert.That(rifle.ReserveAmmo, Is.EqualTo(90));

            rifle.Tick(5f);
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(4), "a cancelled reload never completes later");
            Assert.That(rifle.CancelReload(), Is.False);
        }

        [Test]
        public void TimeCannotGoBackwards()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle);

            Assert.Throws<ArgumentOutOfRangeException>(() => rifle.Tick(-0.1f));
            Assert.Throws<ArgumentOutOfRangeException>(() => rifle.Tick(float.NaN));
        }

        [Test]
        public void ASnapshotIsAFrozenCopy()
        {
            Weapon rifle = new Weapon(TestWeapons.Rifle);
            WeaponSnapshot before = rifle.ToSnapshot();

            rifle.TryFire();

            Assert.That(before.CurrentAmmo, Is.EqualTo(30));
            Assert.That(before.Name, Is.EqualTo("Assault Rifle"));
            Assert.That(before.TotalAmmo, Is.EqualTo(120));
            Assert.That(rifle.ToSnapshot().CurrentAmmo, Is.EqualTo(29));
        }
    }
}
