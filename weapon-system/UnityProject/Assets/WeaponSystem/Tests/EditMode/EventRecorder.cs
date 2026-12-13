using System.Collections.Generic;

namespace WeaponSystem.Tests
{
    /// <summary>Records every event a weapon source raises, in order, with its payload.</summary>
    internal sealed class EventRecorder
    {
        public readonly List<string> Names = new List<string>();
        public readonly List<WeaponSlotEvent> SlotEvents = new List<WeaponSlotEvent>();
        public readonly List<ActiveWeaponChangedEvent> ActiveChanges = new List<ActiveWeaponChangedEvent>();
        public readonly List<ReloadStartedEvent> ReloadStarts = new List<ReloadStartedEvent>();

        public EventRecorder(IWeaponEvents source)
        {
            source.WeaponEquipped += e => RecordSlot("WeaponEquipped", e);
            source.WeaponFired += e => RecordSlot("WeaponFired", e);
            source.AmmoChanged += e => RecordSlot("AmmoChanged", e);
            source.ReloadCompleted += e => RecordSlot("ReloadCompleted", e);
            source.ReloadCancelled += e => RecordSlot("ReloadCancelled", e);
            source.ActiveWeaponChanged += e =>
            {
                Names.Add("ActiveWeaponChanged");
                ActiveChanges.Add(e);
            };
            source.ReloadStarted += e =>
            {
                Names.Add("ReloadStarted");
                ReloadStarts.Add(e);
            };
        }

        public void Clear()
        {
            Names.Clear();
            SlotEvents.Clear();
            ActiveChanges.Clear();
            ReloadStarts.Clear();
        }

        private void RecordSlot(string name, WeaponSlotEvent e)
        {
            Names.Add(name);
            SlotEvents.Add(e);
        }
    }
}
