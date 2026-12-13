using System;
using NUnit.Framework;

namespace WeaponSystem.Tests
{
    public class WeaponInventoryTests
    {
        [TestCase(WeaponSlot.Primary1)]
        [TestCase(WeaponSlot.Primary2)]
        public void PrimaryWeaponsFitEitherPrimarySlot(WeaponSlot slot)
        {
            WeaponInventory inventory = new WeaponInventory();
            Assert.That(inventory.CheckEquip(slot, new Weapon(TestWeapons.Rifle)), Is.EqualTo(EquipResult.Equipped));
        }

        [Test]
        public void SecondaryWeaponsFitOnlyTheSecondarySlot()
        {
            WeaponInventory inventory = new WeaponInventory();
            Weapon pistol = new Weapon(TestWeapons.Pistol);

            Assert.That(inventory.CheckEquip(WeaponSlot.Secondary, pistol), Is.EqualTo(EquipResult.Equipped));
            Assert.That(inventory.CheckEquip(WeaponSlot.Primary1, pistol), Is.EqualTo(EquipResult.InvalidSlotForCategory));
            Assert.That(inventory.CheckEquip(WeaponSlot.Primary2, pistol), Is.EqualTo(EquipResult.InvalidSlotForCategory));
        }

        [Test]
        public void PrimaryWeaponsDoNotFitTheSecondarySlot()
        {
            WeaponInventory inventory = new WeaponInventory();
            Assert.That(
                inventory.CheckEquip(WeaponSlot.Secondary, new Weapon(TestWeapons.Rifle)),
                Is.EqualTo(EquipResult.InvalidSlotForCategory));
        }

        [Test]
        public void OneWeaponCannotBeInTwoSlots()
        {
            WeaponInventory inventory = new WeaponInventory();
            Weapon rifle = new Weapon(TestWeapons.Rifle);
            inventory.Set(WeaponSlot.Primary1, rifle);

            Assert.That(inventory.CheckEquip(WeaponSlot.Primary2, rifle), Is.EqualTo(EquipResult.AlreadyEquipped));
            Assert.That(inventory.CheckEquip(WeaponSlot.Primary1, rifle), Is.EqualTo(EquipResult.AlreadyEquipped));
        }

        [Test]
        public void ReportsAReplacementAndReturnsTheReplacedWeapon()
        {
            WeaponInventory inventory = new WeaponInventory();
            Weapon rifle = new Weapon(TestWeapons.Rifle);
            Weapon smg = new Weapon(TestWeapons.Smg);
            inventory.Set(WeaponSlot.Primary1, rifle);

            Assert.That(inventory.CheckEquip(WeaponSlot.Primary1, smg), Is.EqualTo(EquipResult.Replaced));
            Assert.That(inventory.Set(WeaponSlot.Primary1, smg), Is.SameAs(rifle));
            Assert.That(inventory.Get(WeaponSlot.Primary1), Is.SameAs(smg));
        }

        [Test]
        public void HasNoActiveWeaponUntilOneIsTakenInHand()
        {
            WeaponInventory inventory = new WeaponInventory();
            Assert.That(inventory.ActiveSlot, Is.Null);
            Assert.That(inventory.ActiveWeapon, Is.Null);

            Weapon rifle = new Weapon(TestWeapons.Rifle);
            inventory.Set(WeaponSlot.Primary2, rifle);
            inventory.SetActive(WeaponSlot.Primary2);

            Assert.That(inventory.ActiveSlot, Is.EqualTo(WeaponSlot.Primary2));
            Assert.That(inventory.ActiveWeapon, Is.SameAs(rifle));
        }

        [Test]
        public void AnEmptySlotCannotBeTakenInHand()
        {
            Assert.Throws<InvalidOperationException>(() => new WeaponInventory().SetActive(WeaponSlot.Secondary));
        }

        [Test]
        public void RejectsSlotValuesThatDoNotExist()
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => new WeaponInventory().Get((WeaponSlot)7));
            Assert.Throws<ArgumentOutOfRangeException>(() => ((WeaponSlot)7).RequiredCategory());
        }
    }
}
