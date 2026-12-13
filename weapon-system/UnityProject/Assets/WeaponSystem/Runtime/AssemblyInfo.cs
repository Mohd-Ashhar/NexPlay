using System.Runtime.CompilerServices;

// Weapon mutators are internal so that WeaponController is the only write path (every change raises
// an event). The test assembly may call them directly to test Weapon in isolation.
[assembly: InternalsVisibleTo("WeaponSystem.Tests")]
