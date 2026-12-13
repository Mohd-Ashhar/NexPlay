using System;
using NUnit.Framework;

namespace WeaponSystem.Tests
{
    /// <summary>The assignment's scenario end to end: a player, three guns, firing, and a HUD.</summary>
    public class PlayerTests
    {
        [Test]
        public void APlayerCarriesTwoPrimariesAndASecondaryAndTheHudShowsThemAll()
        {
            Player player = new Player("player-1", "Player One");
            FakeHudView view = new FakeHudView();
            using (new WeaponHudPresenter(player.Weapons, view))
            {
                Assert.That(player.Equip(WeaponSlot.Primary1, new Weapon(TestWeapons.Rifle)), Is.EqualTo(EquipResult.Equipped));
                Assert.That(player.Equip(WeaponSlot.Primary2, new Weapon(TestWeapons.Smg)), Is.EqualTo(EquipResult.Equipped));
                Assert.That(player.Equip(WeaponSlot.Secondary, new Weapon(TestWeapons.Pistol)), Is.EqualTo(EquipResult.Equipped));

                Assert.That(player.Fire(), Is.EqualTo(FireResult.Fired));
                player.Tick(0.125f);
                Assert.That(player.Fire(), Is.EqualTo(FireResult.Fired));

                Assert.That(player.SwitchWeapon(WeaponSlot.Secondary), Is.EqualTo(SwitchResult.Switched));
                Assert.That(player.Fire(), Is.EqualTo(FireResult.Fired));

                WeaponHudViewModel hud = view.Last;
                Assert.That(hud.Slots[0].AmmoText, Is.EqualTo("28 / 118"));
                Assert.That(hud.Slots[1].AmmoText, Is.EqualTo("25 / 125"));
                Assert.That(hud.Slots[2].AmmoText, Is.EqualTo("11 / 47"));
                Assert.That(hud.ActiveSlot, Is.EqualTo(WeaponSlot.Secondary));
            }
        }

        [Test]
        public void ReloadAndReplaceGoThroughThePlayer()
        {
            Player player = new Player("player-1", "Player One");
            Weapon rifle = new Weapon(TestWeapons.Rifle, magazineAmmo: 0, reserveAmmo: 90);
            player.Equip(WeaponSlot.Primary1, rifle);

            Assert.That(player.Reload(), Is.EqualTo(ReloadResult.Started));
            player.Tick(2f);
            Assert.That(rifle.CurrentAmmo, Is.EqualTo(30));

            Weapon smg = new Weapon(TestWeapons.Smg);
            Assert.That(player.Equip(WeaponSlot.Primary1, smg, out Weapon dropped), Is.EqualTo(EquipResult.Replaced));
            Assert.That(dropped, Is.SameAs(rifle));
            Assert.That(player.Weapons.ActiveWeapon, Is.SameAs(smg));
        }

        [Test]
        public void RequiresAnIdAndADisplayName()
        {
            Assert.Throws<ArgumentException>(() => new Player("", "Player One"));
            Assert.Throws<ArgumentException>(() => new Player("player-1", " "));
        }
    }
}
