using System;

namespace WeaponSystem
{
    /// <summary>
    /// A weapon's ammunition: the rounds in the magazine and the spare rounds in reserve.
    /// Pure arithmetic with no timing, so the rules are easy to test and impossible to break:
    /// 0 &lt;= magazine &lt;= capacity and 0 &lt;= reserve &lt;= max reserve, always.
    /// </summary>
    internal sealed class AmmoContainer
    {
        public AmmoContainer(int magazineCapacity, int maxReserve, int magazine, int reserve)
        {
            if (magazineCapacity <= 0)
                throw new ArgumentOutOfRangeException(nameof(magazineCapacity), magazineCapacity, "Must be positive.");
            if (maxReserve < 0)
                throw new ArgumentOutOfRangeException(nameof(maxReserve), maxReserve, "Cannot be negative.");
            if (magazine < 0 || magazine > magazineCapacity)
                throw new ArgumentOutOfRangeException(nameof(magazine), magazine, "Must fit in the magazine.");
            if (reserve < 0 || reserve > maxReserve)
                throw new ArgumentOutOfRangeException(nameof(reserve), reserve, "Must fit in the reserve.");

            MagazineCapacity = magazineCapacity;
            MaxReserve = maxReserve;
            Magazine = magazine;
            Reserve = reserve;
        }

        public int MagazineCapacity { get; }

        public int MaxReserve { get; }

        public int Magazine { get; private set; }

        public int Reserve { get; private set; }

        public int Total => Magazine + Reserve;

        public bool IsMagazineFull => Magazine == MagazineCapacity;

        /// <summary>Takes one round from the magazine; false if it is empty.</summary>
        public bool TryConsumeRound()
        {
            if (Magazine == 0) return false;
            Magazine--;
            return true;
        }

        /// <summary>
        /// Tops up the magazine from the reserve. Rounds still in the magazine are kept (a
        /// "tactical" reload), and a short reserve gives a partial magazine.
        /// </summary>
        /// <returns>The number of rounds moved.</returns>
        public int ReloadFromReserve()
        {
            int moved = Math.Min(MagazineCapacity - Magazine, Reserve);
            Magazine += moved;
            Reserve -= moved;
            return moved;
        }
    }
}
