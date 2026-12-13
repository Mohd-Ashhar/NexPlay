using System;
using NUnit.Framework;

namespace WeaponSystem.Tests
{
    public class WeaponConfigTests
    {
        private static WeaponConfig Make(
            string id = "rifle",
            string displayName = "Assault Rifle",
            WeaponCategory category = WeaponCategory.Primary,
            int magazineSize = 30,
            int maxReserveAmmo = 120,
            int startingReserveAmmo = 90,
            float roundsPerMinute = 480f,
            float reloadDurationSeconds = 2f) =>
            new WeaponConfig(
                id,
                displayName,
                WeaponType.AssaultRifle,
                category,
                magazineSize,
                maxReserveAmmo,
                startingReserveAmmo,
                roundsPerMinute,
                reloadDurationSeconds);

        [Test]
        public void ExposesItsValues()
        {
            WeaponConfig config = Make();

            Assert.That(config.Id, Is.EqualTo("rifle"));
            Assert.That(config.DisplayName, Is.EqualTo("Assault Rifle"));
            Assert.That(config.Category, Is.EqualTo(WeaponCategory.Primary));
            Assert.That(config.MagazineSize, Is.EqualTo(30));
            Assert.That(config.StartingReserveAmmo, Is.EqualTo(90));
        }

        [TestCase(480f, 0.125f)]
        [TestCase(240f, 0.25f)]
        [TestCase(60f, 1f)]
        public void DerivesTheTimeBetweenShotsFromTheFireRate(float roundsPerMinute, float expectedSeconds)
        {
            Assert.That(Make(roundsPerMinute: roundsPerMinute).SecondsBetweenShots, Is.EqualTo(expectedSeconds));
        }

        [Test]
        public void RejectsMissingNames()
        {
            Assert.Throws<ArgumentException>(() => Make(id: ""));
            Assert.Throws<ArgumentException>(() => Make(id: null));
            Assert.Throws<ArgumentException>(() => Make(displayName: "   "));
        }

        [Test]
        public void RejectsImpossibleAmmunitionSettings()
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => Make(magazineSize: 0));
            Assert.Throws<ArgumentOutOfRangeException>(() => Make(maxReserveAmmo: -1, startingReserveAmmo: 0));
            Assert.Throws<ArgumentOutOfRangeException>(() => Make(startingReserveAmmo: -1));
            Assert.Throws<ArgumentOutOfRangeException>(() => Make(maxReserveAmmo: 50, startingReserveAmmo: 51));
        }

        [TestCase(0f)]
        [TestCase(-60f)]
        [TestCase(float.NaN)]
        [TestCase(float.PositiveInfinity)]
        public void RejectsAnInvalidFireRate(float roundsPerMinute)
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => Make(roundsPerMinute: roundsPerMinute));
        }

        [TestCase(0f)]
        [TestCase(-1f)]
        [TestCase(float.NaN)]
        public void RejectsAnInvalidReloadDuration(float seconds)
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => Make(reloadDurationSeconds: seconds));
        }
    }
}
