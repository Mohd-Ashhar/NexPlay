using System;
using NUnit.Framework;

namespace WeaponSystem.Tests
{
    public class AmmoContainerTests
    {
        [Test]
        public void ConsumingTakesOneRoundFromTheMagazine()
        {
            AmmoContainer ammo = new AmmoContainer(magazineCapacity: 30, maxReserve: 120, magazine: 2, reserve: 90);

            Assert.That(ammo.TryConsumeRound(), Is.True);
            Assert.That(ammo.Magazine, Is.EqualTo(1));
            Assert.That(ammo.Reserve, Is.EqualTo(90), "firing never touches the reserve");
        }

        [Test]
        public void CannotConsumeFromAnEmptyMagazine()
        {
            AmmoContainer ammo = new AmmoContainer(30, 120, magazine: 0, reserve: 90);

            Assert.That(ammo.TryConsumeRound(), Is.False);
            Assert.That(ammo.Magazine, Is.EqualTo(0));
        }

        [Test]
        public void ReloadingFillsTheMagazineFromTheReserve()
        {
            AmmoContainer ammo = new AmmoContainer(30, 120, magazine: 0, reserve: 90);

            Assert.That(ammo.ReloadFromReserve(), Is.EqualTo(30));
            Assert.That(ammo.Magazine, Is.EqualTo(30));
            Assert.That(ammo.Reserve, Is.EqualTo(60));
        }

        [Test]
        public void ReloadingKeepsTheRoundsAlreadyInTheMagazine()
        {
            AmmoContainer ammo = new AmmoContainer(30, 120, magazine: 12, reserve: 90);

            Assert.That(ammo.ReloadFromReserve(), Is.EqualTo(18));
            Assert.That(ammo.Magazine, Is.EqualTo(30));
            Assert.That(ammo.Reserve, Is.EqualTo(72));
        }

        [Test]
        public void ReloadingWithAShortReserveGivesAPartialMagazine()
        {
            AmmoContainer ammo = new AmmoContainer(30, 120, magazine: 5, reserve: 7);

            Assert.That(ammo.ReloadFromReserve(), Is.EqualTo(7));
            Assert.That(ammo.Magazine, Is.EqualTo(12));
            Assert.That(ammo.Reserve, Is.EqualTo(0));
        }

        [Test]
        public void TotalIsMagazinePlusReserve()
        {
            Assert.That(new AmmoContainer(30, 120, magazine: 30, reserve: 90).Total, Is.EqualTo(120));
        }

        [Test]
        public void RejectsAmmunitionThatDoesNotFit()
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => new AmmoContainer(0, 10, 0, 0));
            Assert.Throws<ArgumentOutOfRangeException>(() => new AmmoContainer(30, 120, magazine: 31, reserve: 0));
            Assert.Throws<ArgumentOutOfRangeException>(() => new AmmoContainer(30, 120, magazine: -1, reserve: 0));
            Assert.Throws<ArgumentOutOfRangeException>(() => new AmmoContainer(30, 120, magazine: 0, reserve: 121));
        }
    }
}
